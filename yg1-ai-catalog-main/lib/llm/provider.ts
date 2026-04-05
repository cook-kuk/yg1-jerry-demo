/**
 * LLM Provider Abstraction
 * Supports Grok (xAI, OpenAI-compatible), OpenAI, Azure OpenAI.
 * Falls back to deterministic summary if no key available.
 */

import { createOpenAIMessageWithLogging } from "@/lib/llm/openai-tracer"
import { logRuntimeError } from "@/lib/runtime-logger"
import {
  traceRecommendation,
  traceRecommendationError,
} from "@/lib/recommendation/infrastructure/observability/recommendation-trace"
import OpenAI from "openai"

export interface LLMMessage { role: "user" | "assistant"; content: string }

export interface LLMTool {
  name: string
  description: string
  input_schema: Record<string, unknown>
}

export interface LLMToolResult {
  toolName: string
  input: Record<string, unknown>
}

/** Model tier (legacy — now all tiers resolve to the same model) */
export type ModelTier = string
export type ModelSpecifier = string

/** Agent name for per-agent model override */
export type AgentName =
  | "intent-classifier"
  | "parameter-extractor"
  | "comparison"
  | "response-composer"
  | "ambiguity-resolver"
  | "llm-filter-extractor"
  | "semantic-turn-extractor"
  | "unified-judgment"
  | "query-decomposer"
  | "turn-orchestrator"
  | "tool-use-router"
  | "machining-advisor"
  | "troubleshooting"
  | "tool-life-predictor"
  | "technical-report"
  | "quote-assistant"

export interface LLMProvider {
  complete(systemPrompt: string, messages: LLMMessage[], maxTokens?: number, model?: ModelSpecifier, agentName?: AgentName): Promise<string>
  completeWithTools(
    systemPrompt: string,
    messages: LLMMessage[],
    tools: LLMTool[],
    maxTokens?: number,
    model?: ModelSpecifier,
    agentName?: AgentName
  ): Promise<{ text: string | null; toolUse: LLMToolResult | null }>
  available(): boolean
}

function summarizeMessages(messages: LLMMessage[]) {
  const lastUser = [...messages].reverse().find(message => message.role === "user")
  const lastAssistant = [...messages].reverse().find(message => message.role === "assistant")
  return {
    count: messages.length,
    roles: messages.map(message => message.role),
    lastUserPreview: lastUser?.content.slice(0, 180) ?? null,
    lastUserLength: lastUser?.content.length ?? 0,
    lastAssistantPreview: lastAssistant?.content.slice(0, 180) ?? null,
    lastAssistantLength: lastAssistant?.content.length ?? 0,
  }
}

/** Default model — single model for all agents */
export const DEFAULT_MODEL = process.env.GROK_MODEL
  || process.env.OPENAI_MODEL
  || "openai/gpt-oss-120b"

/** Global response language — set by the request handler */
let _globalResponseLanguage: "ko" | "en" = "en"
export function setLLMResponseLanguage(lang: "ko" | "en") { _globalResponseLanguage = lang }
export function getLLMResponseLanguage(): "ko" | "en" { return _globalResponseLanguage }

/** Inject language instruction into system prompt */
function injectLanguageInstruction(systemPrompt: string): string {
  if (_globalResponseLanguage === "en") {
    return systemPrompt + "\n\n[CRITICAL LANGUAGE OVERRIDE] You MUST respond in ENGLISH ONLY. Zero Korean characters in your response. All output text must be English."
  }
  return systemPrompt + "\n\n[CRITICAL LANGUAGE OVERRIDE] You MUST respond in KOREAN ONLY (한국어로만 응답). 제품 코드/브랜드명 외에는 모두 한국어로 작성하세요."
}

/** Agent-specific env var mapping */
const AGENT_MODEL_ENV: Record<AgentName, string> = {
  "intent-classifier":    "AGENT_INTENT_CLASSIFIER_MODEL",
  "parameter-extractor":  "AGENT_PARAMETER_EXTRACTOR_MODEL",
  "comparison":           "AGENT_COMPARISON_MODEL",
  "response-composer":    "AGENT_RESPONSE_COMPOSER_MODEL",
  "ambiguity-resolver":   "AGENT_AMBIGUITY_RESOLVER_MODEL",
  "llm-filter-extractor": "AGENT_LLM_FILTER_EXTRACTOR_MODEL",
  "semantic-turn-extractor": "AGENT_SEMANTIC_TURN_EXTRACTOR_MODEL",
  "unified-judgment":        "AGENT_UNIFIED_JUDGMENT_MODEL",
  "query-decomposer":        "AGENT_QUERY_DECOMPOSER_MODEL",
  "turn-orchestrator":       "AGENT_TURN_ORCHESTRATOR_MODEL",
  "tool-use-router":         "AGENT_TOOL_USE_ROUTER_MODEL",
  "machining-advisor":       "AGENT_MACHINING_ADVISOR_MODEL",
  "troubleshooting":         "AGENT_TROUBLESHOOTING_MODEL",
  "tool-life-predictor":     "AGENT_TOOL_LIFE_PREDICTOR_MODEL",
  "technical-report":        "AGENT_TECHNICAL_REPORT_MODEL",
  "quote-assistant":         "AGENT_QUOTE_ASSISTANT_MODEL",
}

/** Resolve model ID — returns DEFAULT_MODEL (agent env override if set) */
export function resolveModel(_tier?: string, agentName?: AgentName): string {
  if (agentName) {
    const envKey = AGENT_MODEL_ENV[agentName]
    const agentModel = envKey ? process.env[envKey] : undefined
    if (agentModel) return agentModel
  }
  return DEFAULT_MODEL
}

export function resolveModelInput(model?: ModelSpecifier, agentName?: AgentName): string {
  if (model) return model
  // Use agent-specific model if available
  return resolveModel(undefined, agentName)
}

/** Create OpenAI client for Grok (xAI) or standard OpenAI */
export function createGrokClient(): OpenAI | null {
  const apiKey = process.env.GROK_API_KEY || process.env.XAI_API_KEY || process.env.OPENAI_API_KEY
  if (!apiKey) return null
  const baseURL = process.env.GROK_BASE_URL || process.env.OPENAI_BASE_URL || "https://api.groq.com/openai/v1"
  return new OpenAI({ apiKey, baseURL })
}

/** Convert LLMTool to OpenAI function tool format */
function toOpenAITools(tools: LLMTool[]): OpenAI.ChatCompletionTool[] {
  return tools.map(tool => ({
    type: "function" as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.input_schema,
    },
  }))
}

// ── Grok/OpenAI Provider ─────────────────────────────────────
export function createGrokProvider(): LLMProvider {
  return {
    available() {
      return !!(process.env.GROK_API_KEY || process.env.XAI_API_KEY || process.env.OPENAI_API_KEY)
    },

    async complete(systemPrompt, messages, maxTokens = 1500, model?, agentName?) {
      if (!this.available()) throw new Error("No GROK_API_KEY / XAI_API_KEY / OPENAI_API_KEY")
      const resolvedModel = resolveModelInput(model, agentName)
      if (!resolvedModel) throw new Error("No model configured in environment")
      systemPrompt = injectLanguageInstruction(systemPrompt)
      const startMs = Date.now()
      traceRecommendation("llm.provider.complete:input", {
        model: resolvedModel,
        agentName: agentName ?? null,
        maxTokens,
        systemPromptPreview: systemPrompt.slice(0, 180),
        systemPromptLength: systemPrompt.length,
        messages: summarizeMessages(messages),
      })
      try {
        const client = createGrokClient()!
        const response = await createOpenAIMessageWithLogging({
          client,
          route: "/api/recommend",
          operation: "provider.complete",
          request: {
            model: resolvedModel,
            max_tokens: maxTokens,
            messages: [
              { role: "system", content: systemPrompt },
              ...messages.map(m => ({ role: m.role as "user" | "assistant", content: m.content })),
            ],
          },
        })

        const content = response.choices[0]?.message?.content ?? ""

        // Slack LLM 알림 (비동기)
        import("@/lib/slack-notifier").then(({ notifyLlmCall }) =>
          notifyLlmCall({
            model: resolvedModel,
            route: "/api/recommend",
            promptPreview: messages[messages.length - 1]?.content ?? "",
            responsePreview: content,
            durationMs: Date.now() - startMs,
          }).catch(() => {})
        )

        traceRecommendation("llm.provider.complete:output", {
          model: resolvedModel,
          agentName: agentName ?? null,
          durationMs: Date.now() - startMs,
          textPreview: content.slice(0, 180),
          textLength: content.length,
          usage: response.usage ?? null,
        })
        return content
      } catch (error) {
        traceRecommendationError("llm.provider.complete:error", error, {
          model: resolvedModel,
          agentName: agentName ?? null,
          maxTokens,
        })
        await logRuntimeError({
          category: "llm",
          event: "provider.complete.error",
          error,
          context: {
            route: "/api/recommend",
            model: resolvedModel,
            maxTokens,
          },
        })
        throw error
      }
    },

    async completeWithTools(systemPrompt, messages, tools, maxTokens = 1500, model?, agentName?) {
      if (!this.available()) throw new Error("No GROK_API_KEY / XAI_API_KEY / OPENAI_API_KEY")
      const resolvedModel = resolveModelInput(model, agentName)
      if (!resolvedModel) throw new Error("No model configured in environment")
      systemPrompt = injectLanguageInstruction(systemPrompt)
      const startMs = Date.now()
      traceRecommendation("llm.provider.completeWithTools:input", {
        model: resolvedModel,
        agentName: agentName ?? null,
        maxTokens,
        systemPromptPreview: systemPrompt.slice(0, 180),
        systemPromptLength: systemPrompt.length,
        messages: summarizeMessages(messages),
        toolCount: tools.length,
        toolNames: tools.map(tool => tool.name),
      })
      try {
        const client = createGrokClient()!
        const resp = await client.chat.completions.create({
          model: resolvedModel,
          max_tokens: maxTokens,
          messages: [
            { role: "system", content: systemPrompt },
            ...messages.map(m => ({ role: m.role as "user" | "assistant", content: m.content })),
          ],
          tools: toOpenAITools(tools),
          tool_choice: "auto",
        })

        let text: string | null = resp.choices[0]?.message?.content ?? null
        let toolUse: LLMToolResult | null = null

        const toolCalls = resp.choices[0]?.message?.tool_calls
        if (toolCalls && toolCalls.length > 0) {
          const firstCall = toolCalls[0]
          toolUse = {
            toolName: firstCall.function.name,
            input: JSON.parse(firstCall.function.arguments || "{}"),
          }
        }

        // Slack: send prompt + tool choice for debugging
        const durationMs = Date.now() - startMs
        const lastUserMsg = messages[messages.length - 1]?.content ?? ""
        const toolNames = tools.map((t: LLMTool) => t.name).join(", ")
        import("@/lib/slack-notifier").then(({ notifyLlmCall }) =>
          notifyLlmCall({
            model: resolvedModel,
            route: "tool-use-router",
            promptPreview: `[system: ${systemPrompt.slice(0, 200)}...]\n[tools: ${toolNames}]\n[user: ${typeof lastUserMsg === "string" ? lastUserMsg.slice(0, 150) : JSON.stringify(lastUserMsg).slice(0, 150)}]`,
            responsePreview: toolUse
              ? `TOOL: ${toolUse.toolName}(${JSON.stringify(toolUse.input).slice(0, 200)})`
              : `TEXT: ${(text ?? "").slice(0, 300)}`,
            durationMs,
            inputTokens: resp.usage?.prompt_tokens,
            outputTokens: resp.usage?.completion_tokens,
          }).catch(() => {})
        )

        traceRecommendation("llm.provider.completeWithTools:output", {
          model: resolvedModel,
          agentName: agentName ?? null,
          durationMs,
          textPreview: text?.slice(0, 180) ?? null,
          textLength: text?.length ?? 0,
          toolUse: toolUse
            ? {
                toolName: toolUse.toolName,
                inputKeys: Object.keys(toolUse.input),
              }
            : null,
          usage: resp.usage ?? null,
        })
        return { text, toolUse }
      } catch (error) {
        traceRecommendationError("llm.provider.completeWithTools:error", error, {
          model: resolvedModel,
          agentName: agentName ?? null,
          maxTokens,
          toolCount: tools.length,
        })
        await logRuntimeError({
          category: "llm",
          event: "provider.completeWithTools.error",
          error,
          context: {
            route: "/api/recommend",
            model: resolvedModel,
            maxTokens,
            toolCount: tools.length,
          },
        })
        throw error
      }
    },
  }
}

// ── Legacy aliases (backward compat) ─────────────────────────
export const createClaudeProvider = createGrokProvider
export const createOpenAIProvider = createGrokProvider
export const createAzureProvider = createGrokProvider

// ── Auto-select best available provider ───────────────────────
export function getProvider(): LLMProvider {
  const grok = createGrokProvider()
  if (grok.available()) return grok

  // Deterministic fallback (no LLM, always works)
  traceRecommendation("llm.getProvider:fallback", {
    reason: "No GROK_API_KEY / XAI_API_KEY / OPENAI_API_KEY available",
  }, "warn")
  return {
    available() { return true },
    async complete() { return "" },
    async completeWithTools() { return { text: null, toolUse: null } },
  }
}
