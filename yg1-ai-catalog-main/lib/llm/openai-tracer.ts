import "server-only"

import OpenAI from "openai"
import { appendRuntimeLog, logRuntimeError } from "@/lib/runtime-logger"
import {
  traceRecommendation,
  traceRecommendationError,
} from "@/lib/recommendation/infrastructure/observability/recommendation-trace"

type OpenAICreateParams = OpenAI.ChatCompletionCreateParamsNonStreaming
type OpenAICreateResult = OpenAI.ChatCompletion

function summarizeOpenAIRequest(request: OpenAICreateParams) {
  const textMessages = request.messages.map(message => {
    const content = "content" in message ? message.content : undefined
    const contentStr = typeof content === "string" ? content
      : content != null ? JSON.stringify(content)
      : ""
    return {
      role: message.role,
      preview: contentStr.slice(0, 180),
      length: contentStr.length,
    }
  })
  const lastUser = [...textMessages].reverse().find(message => message.role === "user")
  const lastAssistant = [...textMessages].reverse().find(message => message.role === "assistant")
  const systemMsg = request.messages.find(m => m.role === "system")
  const systemContent = systemMsg && "content" in systemMsg && typeof systemMsg.content === "string" ? systemMsg.content : ""
  return {
    model: request.model,
    max_tokens: request.max_tokens,
    systemPreview: systemContent.slice(0, 180),
    systemLength: systemContent.length,
    messageCount: request.messages.length,
    messageRoles: request.messages.map(message => message.role),
    lastUserPreview: lastUser?.preview ?? null,
    lastAssistantPreview: lastAssistant?.preview ?? null,
    toolCount: Array.isArray(request.tools) ? request.tools.length : 0,
    toolNames: Array.isArray(request.tools) ? request.tools.map(tool => tool.function.name) : [],
  }
}

function summarizeOpenAIResponse(response: OpenAICreateResult) {
  const choice = response.choices[0]
  const text = choice?.message?.content ?? ""
  const toolCalls = choice?.message?.tool_calls ?? []
  return {
    model: response.model,
    id: response.id,
    textPreview: text.slice(0, 180),
    textLength: text.length,
    finishReason: choice?.finish_reason ?? null,
    toolCallCount: toolCalls.length,
    toolCallNames: toolCalls.map(tc => tc.function.name),
    usage: response.usage ?? null,
  }
}

export async function createOpenAIMessageWithLogging(params: {
  client: OpenAI
  request: OpenAICreateParams
  route: string
  operation: string
}): Promise<OpenAICreateResult> {
  const startedAt = Date.now()
  traceRecommendation("llm.openai.request", {
    route: params.route,
    operation: params.operation,
    request: summarizeOpenAIRequest(params.request),
  })

  await appendRuntimeLog({
    category: "llm",
    event: "openai.request",
    context: {
      provider: "grok-openai",
      route: params.route,
      operation: params.operation,
      request: params.request,
    },
  })

  try {
    const response = await params.client.chat.completions.create(params.request)
    traceRecommendation("llm.openai.response", {
      route: params.route,
      operation: params.operation,
      durationMs: Date.now() - startedAt,
      response: summarizeOpenAIResponse(response),
    })

    await appendRuntimeLog({
      category: "llm",
      event: "openai.response",
      context: {
        provider: "grok-openai",
        route: params.route,
        operation: params.operation,
        durationMs: Date.now() - startedAt,
        response,
      },
    })

    return response
  } catch (error) {
    traceRecommendationError("llm.openai.error", error, {
      route: params.route,
      operation: params.operation,
      durationMs: Date.now() - startedAt,
      request: params.request,
    })
    await logRuntimeError({
      category: "llm",
      event: "openai.error",
      error,
      context: {
        provider: "grok-openai",
        route: params.route,
        operation: params.operation,
        durationMs: Date.now() - startedAt,
        request: params.request,
      },
    })
    throw error
  }
}

/** @deprecated Backward-compat alias — use createOpenAIMessageWithLogging instead */
export const createAnthropicMessageWithLogging = createOpenAIMessageWithLogging
