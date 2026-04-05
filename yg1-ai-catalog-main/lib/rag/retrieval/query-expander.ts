import "server-only"
import { createGrokClient } from "@/lib/llm/provider"

const EXPAND_PROMPT = `You are a query expansion module for cutting tool search.
Given a user query, generate 2-3 alternative search queries that capture different aspects.
Each query should search for the same intent but use different terminology or focus.
Return a JSON array of strings. Keep queries short (under 20 words each).

Examples:
Input: "good endmill for stainless steel roughing"
Output: ["stainless steel SUS304 roughing endmill heavy cut", "M material high feed milling tool chip evacuation", "endmill ISO M roughing TiAlN coated"]

Input: "알루미늄 고속가공 공구"
Output: ["aluminum high speed milling endmill N material", "non-ferrous DLC coated endmill high RPM", "aluminum alloy finishing endmill 2-3 flute"]`

export async function expandQuery(query: string): Promise<string[]> {
  const client = createGrokClient()
  if (!client) return [query]

  try {
    const model = process.env.GROK_FAST_MODEL || process.env.GROK_MODEL || "openai/gpt-oss-120b"
    const res = await client.chat.completions.create({
      model,
      max_tokens: 300,
      temperature: 0.3,
      messages: [
        { role: "system", content: EXPAND_PROMPT },
        { role: "user", content: query },
      ],
      response_format: { type: "json_object" },
    })

    const text = res.choices[0]?.message?.content?.trim() || "[]"
    const parsed = JSON.parse(text)
    const queries: string[] = Array.isArray(parsed) ? parsed : parsed.queries || [query]
    console.log(`[rag:query-expand] "${query}" → ${queries.length} sub-queries`)
    return [query, ...queries].slice(0, 4) // original + expanded, max 4
  } catch (e) {
    console.warn("[rag:query-expand] expansion failed, using original:", e)
    return [query]
  }
}
