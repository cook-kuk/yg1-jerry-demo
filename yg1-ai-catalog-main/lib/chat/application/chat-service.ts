import OpenAI from "openai"

import { CHAT_TOOLS, executeChatTool } from "@/lib/chat/infrastructure/tools/chat-tools"
import {
  buildStructuredContext,
  buildRetrievalMemory,
  buildStateFromHistory,
  logConversationState,
  type ConversationState,
  type RetrievalMemory,
} from "@/lib/chat/domain/conversation-state"
import { createOpenAIMessageWithLogging } from "@/lib/chat/infrastructure/llm/chat-llm"
import { getLLMResponseLanguage } from "@/lib/llm/provider"

import { buildSystemPrompt } from "./chat-prompt"
import {
  detectIntent,
  extractParams,
  buildAgentPlan,
  executeAgentPlan,
  trimToolResults,
} from "./chat-agent"
import {
  extractBrandInfo,
  extractReferences,
  inferIntent,
  injectBrandHeader,
  injectReferenceBadge,
  type ChatMessage,
  type LLMResponse,
} from "../infrastructure/http/chat-response"

interface ChatServiceDeps {
  client: OpenAI
  model: string
  route: string
}

export interface ChatServiceResult {
  response: LLMResponse
  convState: ConversationState
  retrievalMemory: RetrievalMemory | null
  toolsUsed: string[]
  references: string[] | null
  finalText: string
  durationMs: number
  llmUsage: OpenAI.ChatCompletion["usage"] | undefined
}

const MAX_TOOL_ROUNDS = 5

function toOpenAIMessages(messages: ChatMessage[]): OpenAI.ChatCompletionMessageParam[] {
  return messages
    .filter(message => message.role === "user" || message.role === "ai")
    .map(message => ({
      role: (message.role === "user" ? "user" : "assistant") as "user" | "assistant",
      content: message.text,
    }))
    .filter((_, index, items) => !(index === 0 && items[0]?.role === "assistant"))
}

function mergeSearchProductsInput(
  toolName: string,
  toolInput: Record<string, unknown>,
  convState: ConversationState
): Record<string, unknown> {
  if (toolName !== "search_products" || convState.topicStatus === "new") {
    return toolInput
  }

  const merged = { ...toolInput }
  if (!merged.material && convState.params.material) merged.material = convState.params.material
  if (merged.diameter_mm == null && convState.params.diameterMm != null) merged.diameter_mm = convState.params.diameterMm
  if (merged.flute_count == null && convState.params.fluteCount != null) merged.flute_count = convState.params.fluteCount
  if (!merged.operation_type && convState.params.operation) merged.operation_type = convState.params.operation
  if (!merged.coating && convState.params.coating) merged.coating = convState.params.coating

  console.log(
    `[chat] progressive-narrow: LLM sent [${Object.keys(toolInput).join(",")}] -> merged [${Object.keys(merged).filter(key => merged[key] != null).join(",")}]`
  )

  return merged
}

function detectLanguage(messages: ChatMessage[]): "ko" | "en" {
  const lastUser = [...messages].reverse().find(m => m.role === "user")
  if (!lastUser) return "en"
  return /[\uAC00-\uD7AF]/.test(lastUser.text) ? "ko" : "en"
}

function buildDefaultChips(intent: LLMResponse["intent"], lang: "ko" | "en" = "en"): string[] {
  if (lang === "ko") {
    switch (intent) {
      case "product_recommendation": return ["절삭조건도 알려줘", "다른 직경은?", "경쟁사 비교"]
      case "product_lookup": return ["절삭조건 보기", "유사 제품 더 보기", "재고 확인"]
      case "cutting_condition": return ["다른 소재 조건", "제품 상세 보기", "추천 더 받기"]
      case "cross_reference": return ["상세 스펙 비교", "절삭조건 보기", "다른 대체품"]
      case "web_search": return ["내부 DB에서 검색", "더 자세히 알려줘", "관련 제품 추천"]
      default: return ["제품 추천", "절삭조건 문의", "코팅 비교"]
    }
  }
  switch (intent) {
    case "product_recommendation": return ["Show cutting conditions", "Different diameter?", "Competitor comparison"]
    case "product_lookup": return ["View cutting conditions", "Similar products", "Check stock"]
    case "cutting_condition": return ["Other materials", "Product details", "More recommendations"]
    case "cross_reference": return ["Compare specs", "Cutting conditions", "Other alternatives"]
    case "web_search": return ["Search internal DB", "Tell me more", "Related products"]
    default: return ["Product recommendation", "Cutting conditions", "Coating comparison"]
  }
}

function resolveChips(intent: LLMResponse["intent"], responseText: string, lang: "ko" | "en" = "en"): string[] | null {
  const chipPatterns = responseText.match(
    /(?:추가 질문|다른 질문|더 궁금|참고로|도움이 되셨|다음과 같은).*$/m
  )
  if (chipPatterns) return null
  return buildDefaultChips(intent, lang)
}

/**
 * Agent fast-path: Purpose → Plan → Act → Reflect
 * Skips LLM tool-routing entirely for known intents.
 * Returns null if intent is ambiguous → falls back to legacy LLM path.
 */
async function tryAgentPath(
  userMessage: string,
  convState: ConversationState,
  deps: ChatServiceDeps,
  language: "ko" | "en"
): Promise<ChatServiceResult | null> {
  const startedAt = Date.now()

  // 1. PURPOSE: What does the user want?
  const intent = detectIntent(userMessage)
  if (intent === "general_chat") return null // ambiguous → LLM path

  // 2. PLAN: Extract params + build tool execution plan
  const params = extractParams(userMessage, convState.params as Record<string, unknown>)
  const plan = buildAgentPlan(intent, params, convState, language)

  // Check if we have enough info to execute
  if (plan.tools.length === 0) return null // no tools → LLM path
  // Allow agent path for most intents — bare "추천해주세요" should also work
  const hasMinParams = intent === "company_info" || intent === "product_lookup" || intent === "web_search"
    || intent === "product_recommendation"  // always allow — gives Top3 if no params
    || (intent === "cutting_condition" && (params.material || params.edpCode || params.seriesName))
    || intent === "competitor_comparison"  // always allow — auto-searches major competitors if no specific name
  if (!hasMinParams) return null // not enough params → LLM will ask for more

  console.log(`[agent:fast-path] intent=${intent} params=${JSON.stringify(params)} tools=[${plan.tools.map(t => t.name).join(",")}]`)

  // 3. ACT: Execute tools (parallel when possible)
  const { toolResults, durationMs: actMs } = await executeAgentPlan(plan, {
    chatModel: deps.model,
    client: deps.client,
    route: deps.route,
  })

  const toolsUsed = toolResults.map(r => r.name)
  const trimmedResults = trimToolResults(toolResults)

  // 4. COMPOSE: Single LLM call to format response from tool data
  const systemPrompt = language === "ko"
    ? "당신은 YG-1 절삭공구 전문가입니다. 아래 도구 결과를 바탕으로 사용자에게 답변하세요. 도구 결과에 없는 정보는 절대 만들지 마세요. 한국어로 답변하세요."
    : "You are a YG-1 cutting tool expert. Answer based ONLY on tool results below. Never fabricate information. Respond in English."

  const composeResponse = await createOpenAIMessageWithLogging({
    client: deps.client,
    route: deps.route,
    operation: "agent.compose",
    request: {
      model: deps.model,
      max_tokens: 2048,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: `${plan.composePrompt}\n\n${trimmedResults}\n\n사용자 질문: ${userMessage}` },
      ],
    },
  })

  const responseText = composeResponse.choices[0]?.message?.content ?? ""

  // 5. REFLECT: Log and build result
  const totalMs = Date.now() - startedAt
  console.log(`[agent:fast-path] done in ${totalMs}ms (act=${actMs}ms, compose=${totalMs - actMs}ms) tools=[${toolsUsed.join(",")}]`)

  const retrievalMemory = buildRetrievalMemory(toolResults, convState)
  if (retrievalMemory) {
    convState.retrievalMemory = retrievalMemory
    logConversationState(convState, retrievalMemory)
  }

  const inferredIntent = inferIntent(toolsUsed)
  const references = extractReferences(toolResults)
  const brandProducts = extractBrandInfo(toolResults)

  const withBrand = (inferredIntent === "product_recommendation" || inferredIntent === "product_lookup" || inferredIntent === "cross_reference")
    ? injectBrandHeader(responseText, brandProducts)
    : responseText
  const finalText = injectReferenceBadge(withBrand, toolsUsed, toolResults, undefined, language)

  return {
    response: {
      intent: inferredIntent,
      text: finalText,
      chips: resolveChips(inferredIntent, responseText, language),
      extractedField: null,
      isComplete: true,
      recommendationIds: null,
      references,
    },
    convState,
    retrievalMemory,
    toolsUsed,
    references,
    finalText,
    durationMs: totalMs,
    llmUsage: composeResponse.usage,
  }
}

export async function runChatConversation(
  messages: ChatMessage[],
  deps: ChatServiceDeps
): Promise<ChatServiceResult> {
  const apiMessages = toOpenAIMessages(messages)
  const convState = buildStateFromHistory(messages)
  logConversationState(convState, null)

  // ── Agent fast-path: deterministic routing → parallel tools → single LLM compose ──
  const lastUserMsg = [...messages].reverse().find(m => m.role === "user")?.text ?? ""
  const userLang = detectLanguage(messages)
  convState.lastUserMessage = lastUserMsg

  const agentResult = await tryAgentPath(lastUserMsg, convState, deps, userLang)
  if (agentResult) return agentResult

  // ── Legacy path: LLM tool-calling (for complex/ambiguous queries) ──
  const baseSystemPrompt = await buildSystemPrompt()
  const structuredCtx = buildStructuredContext(convState, null)
  const lang = getLLMResponseLanguage()
  const langOverride = lang === "en"
    ? "\n\n[CRITICAL LANGUAGE OVERRIDE] You MUST respond in ENGLISH ONLY. Zero Korean characters in your response."
    : "\n\n[CRITICAL LANGUAGE OVERRIDE] 반드시 한국어로만 응답하세요. 제품 코드/브랜드명 외에는 모두 한국어로 작성. English text is forbidden except product codes."
  const systemPrompt = `${baseSystemPrompt}\n\n${structuredCtx}${langOverride}`

  let currentMessages: OpenAI.ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt },
    ...apiMessages,
  ]
  const toolsUsed: string[] = []
  const toolResults: { name: string; result: string }[] = []

  const startedAt = Date.now()

  // Helper: call LLM with tool-error recovery (retry without tools on 400)
  async function safeLLMCall(
    operation: string,
    messages: OpenAI.ChatCompletionMessageParam[],
    useTools: boolean
  ): Promise<OpenAI.ChatCompletion> {
    try {
      return await createOpenAIMessageWithLogging({
        client: deps.client,
        route: deps.route,
        operation,
        request: {
          model: deps.model,
          max_tokens: 2048,
          ...(useTools ? { tools: CHAT_TOOLS } : {}),
          messages,
        },
      })
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      // On tool call validation error → retry without tools (text-only response)
      if (msg.includes("400") || msg.includes("tool") || msg.includes("failed_generation") || msg.includes("schema")) {
        console.warn(`[chat:tool-error-recovery] ${operation}: ${msg.slice(0, 120)} → retrying text-only`)
        // Strip tool messages AND override system prompt to prevent tool calls
        const cleanMessages = (messages as unknown as Array<Record<string, unknown>>)
          .filter(m => m.role !== "tool" && !(m.role === "assistant" && (m as Record<string, unknown>).tool_calls))
          .map(m => {
            if (m.role === "system") {
              return { ...m, content: String(m.content ?? "").replace(/MUST call.*?tool[^.]*\./gi, "").replace(/NEVER respond with just text[^.]*\./gi, "") + "\n\nIMPORTANT: Do NOT call any tools. Respond with text only." }
            }
            return m
          }) as unknown as typeof messages
        try {
          return await createOpenAIMessageWithLogging({
            client: deps.client,
            route: deps.route,
            operation: `${operation}.no-tools-fallback`,
            request: {
              model: deps.model,
              max_tokens: 2048,
              messages: cleanMessages,
            },
          })
        } catch (fallbackError) {
          // Last resort: return a plain text response
          console.warn(`[chat:fallback-failed] ${operation}: ${fallbackError}`)
          return {
            id: "fallback",
            object: "chat.completion" as const,
            created: Date.now(),
            model: deps.model,
            choices: [{
              index: 0,
              message: { role: "assistant" as const, content: "주요 경쟁사로는 Sandvik Coromant, OSG, Mitsubishi Materials, Kennametal, Walter 등이 있습니다. 구체적인 제품 비교를 원하시면 경쟁사 이름이나 제품 코드를 알려주세요." },
              finish_reason: "stop" as const,
            }],
            usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
          } as unknown as Awaited<ReturnType<typeof createOpenAIMessageWithLogging>>
        }
      }
      throw error
    }
  }

  let llmResponse = await safeLLMCall("chat.initial", currentMessages, true)

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const choice = llmResponse.choices[0]
    const toolCalls = choice?.message?.tool_calls ?? []

    if (toolCalls.length === 0) break

    // Add assistant message with tool calls
    currentMessages = [
      ...currentMessages,
      choice.message as OpenAI.ChatCompletionMessageParam,
    ]

    for (const toolCall of toolCalls) {
      const toolName = toolCall.function.name
      let toolInput: Record<string, unknown> = {}
      try {
        toolInput = JSON.parse(toolCall.function.arguments || "{}")
      } catch {
        toolInput = {}
      }
      const mergedInput = mergeSearchProductsInput(toolName, toolInput, convState)
      let result: string
      try {
        result = await executeChatTool(toolName, mergedInput, {
          chatModel: deps.model,
          client: deps.client,
          route: deps.route,
        })
      } catch (toolError) {
        console.warn(`[chat:tool-exec-error] ${toolName}:`, toolError instanceof Error ? toolError.message : toolError)
        result = JSON.stringify({ error: "Tool execution failed", tool: toolName })
      }

      toolsUsed.push(toolName)
      toolResults.push({ name: toolName, result })

      // Add tool result message
      currentMessages = [
        ...currentMessages,
        {
          role: "tool" as const,
          tool_call_id: toolCall.id,
          content: result,
        },
      ]
    }

    llmResponse = await safeLLMCall(`chat.tool_round.${round + 1}`, currentMessages, true)

    if (llmResponse.choices[0]?.finish_reason === "stop") break
  }

  const responseText =
    llmResponse.choices[0]?.message?.content ||
    "죄송합니다, 응답을 생성하지 못했습니다."

  const retrievalMemory = buildRetrievalMemory(toolResults, convState)
  if (retrievalMemory) {
    convState.retrievalMemory = retrievalMemory
    logConversationState(convState, retrievalMemory)
  }

  const intent = inferIntent(toolsUsed)
  const references = extractReferences(toolResults)
  const brandProducts = extractBrandInfo(toolResults)
  const legacyLang = detectLanguage(messages)

  // 1) Brand header injection
  const withBrand =
    intent === "product_recommendation" ||
    intent === "product_lookup" ||
    intent === "cross_reference"
      ? injectBrandHeader(responseText, brandProducts)
      : responseText

  // 2) Reference badge injection (language-aware)
  const finalText = injectReferenceBadge(withBrand, toolsUsed, toolResults, undefined, legacyLang)

  return {
    response: {
      intent,
      text: finalText,
      chips: resolveChips(intent, responseText, legacyLang),
      extractedField: null,
      isComplete: intent !== "general",
      recommendationIds: null,
      references,
    },
    convState,
    retrievalMemory,
    toolsUsed,
    references,
    finalText,
    durationMs: Date.now() - startedAt,
    llmUsage: llmResponse.usage ?? undefined,
  }
}
