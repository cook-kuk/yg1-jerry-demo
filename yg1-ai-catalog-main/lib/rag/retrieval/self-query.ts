import "server-only"
import { createGrokClient } from "@/lib/llm/provider"

export interface SelfQueryFilters {
  material?: string        // ISO tag or material name
  materialTags?: string[]  // resolved ISO tags: P, M, K, N, S, H
  diameterMm?: number
  operation?: string
  toolType?: string        // endmill, drill, tap
  coating?: string
  fluteCount?: number
  keyword?: string         // remaining free-text
}

const SELF_QUERY_PROMPT = `You are a metadata filter extractor for cutting tool search.
Given a natural language query, extract structured filters. Return JSON only.

Fields to extract:
- material: workpiece material (e.g. "SUS304", "aluminum", "S45C", "titanium")
- materialTags: ISO tags array (P=steel, M=stainless, K=cast iron, N=aluminum, S=superalloy, H=hardened)
- diameterMm: tool diameter in mm (number)
- operation: machining operation (roughing, finishing, side_milling, slotting, profiling, drilling, tapping)
- toolType: tool type (endmill, drill, tap, insert)
- coating: coating type (TiAlN, AlCrN, DLC, TiN, uncoated)
- fluteCount: number of flutes (number)
- keyword: any remaining search terms not captured above

Only include fields that are explicitly mentioned. Return empty {} if nothing can be extracted.

Examples:
"10mm endmill for SUS304 roughing" → {"material":"SUS304","materialTags":["M"],"diameterMm":10,"operation":"roughing","toolType":"endmill"}
"aluminum high speed milling" → {"material":"aluminum","materialTags":["N"],"operation":"finishing","toolType":"endmill","keyword":"high speed"}
"DLC coated 4 flute" → {"coating":"DLC","fluteCount":4}`

export async function extractSelfQueryFilters(query: string): Promise<SelfQueryFilters> {
  const client = createGrokClient()
  if (!client) return { keyword: query }

  try {
    const model = process.env.GROK_FAST_MODEL || process.env.GROK_MODEL || "openai/gpt-oss-120b"
    const res = await client.chat.completions.create({
      model,
      max_tokens: 300,
      temperature: 0,
      messages: [
        { role: "system", content: SELF_QUERY_PROMPT },
        { role: "user", content: query },
      ],
      response_format: { type: "json_object" },
    })

    const text = res.choices[0]?.message?.content?.trim() || "{}"
    const parsed = JSON.parse(text) as SelfQueryFilters
    console.log(`[rag:self-query] "${query}" → ${JSON.stringify(parsed)}`)
    return parsed
  } catch (e) {
    console.warn("[rag:self-query] extraction failed, using keyword fallback:", e)
    return { keyword: query }
  }
}
