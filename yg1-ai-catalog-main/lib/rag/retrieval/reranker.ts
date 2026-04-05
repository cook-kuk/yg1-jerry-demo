import "server-only"
import { createGrokClient } from "@/lib/llm/provider"
import type { HybridSearchResult } from "./hybrid-search"

const RERANK_PROMPT = `You are a relevance reranker for cutting tool search results.
Given a user query and a list of product chunks, score each chunk 1-10 for relevance.
10 = perfect match, 1 = completely irrelevant.

Return a JSON object: { "scores": [score1, score2, ...] }
The scores array MUST have exactly the same length as the chunks array.
Be strict: only give 8+ for close matches on material, diameter, tool type, and operation.`

export async function rerankResults(
  query: string,
  results: HybridSearchResult[],
  topK: number = 10
): Promise<HybridSearchResult[]> {
  if (results.length <= topK) return results

  const client = createGrokClient()
  if (!client) return results.slice(0, topK)

  try {
    // Prepare chunks for reranking (limit to top 20 to keep tokens manageable)
    const candidates = results.slice(0, 20)
    const chunksText = candidates
      .map((r, i) => `[${i}] ${r.chunkText.slice(0, 200)}`)
      .join("\n\n")

    const model = process.env.GROK_FAST_MODEL || process.env.GROK_MODEL || "openai/gpt-oss-120b"
    const res = await client.chat.completions.create({
      model,
      max_tokens: 200,
      temperature: 0,
      messages: [
        { role: "system", content: RERANK_PROMPT },
        { role: "user", content: `Query: "${query}"\n\nChunks:\n${chunksText}` },
      ],
      response_format: { type: "json_object" },
    })

    const text = res.choices[0]?.message?.content?.trim() || "{}"
    const parsed = JSON.parse(text)
    const scores: number[] = parsed.scores || []

    if (scores.length !== candidates.length) {
      console.warn(`[rag:rerank] score count mismatch: got ${scores.length}, expected ${candidates.length}`)
      return results.slice(0, topK)
    }

    // Combine rerank scores with RRF scores
    const reranked = candidates
      .map((r, i) => ({
        ...r,
        rrfScore: r.rrfScore * 0.4 + (scores[i] / 10) * 0.6, // 60% rerank, 40% original
      }))
      .sort((a, b) => b.rrfScore - a.rrfScore)
      .slice(0, topK)

    console.log(`[rag:rerank] reranked ${candidates.length} → top ${reranked.length}`)
    return reranked
  } catch (e) {
    console.warn("[rag:rerank] reranking failed, using original order:", e)
    return results.slice(0, topK)
  }
}
