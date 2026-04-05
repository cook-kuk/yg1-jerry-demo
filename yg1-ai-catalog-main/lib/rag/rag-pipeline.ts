import "server-only"
import { hybridSearch, type HybridSearchResult } from "./retrieval/hybrid-search"
import { rerankResults } from "./retrieval/reranker"
import { getEmbeddingCount } from "./db/pgvector-store"

export interface RAGSearchResult {
  results: HybridSearchResult[]
  totalCandidates: number
  embeddingCount: number
  durationMs: number
  pipelineStages: string[]
}

export async function ragSearch(
  query: string,
  opts: {
    chunkType?: string
    topK?: number
    enableQueryExpansion?: boolean
    enableSelfQuery?: boolean
    enableReranking?: boolean
  } = {}
): Promise<RAGSearchResult> {
  const startMs = Date.now()
  const topK = opts.topK || 10
  const stages: string[] = []

  // Check if embeddings exist
  let embeddingCount = 0
  try {
    embeddingCount = await getEmbeddingCount()
  } catch {
    return {
      results: [],
      totalCandidates: 0,
      embeddingCount: 0,
      durationMs: Date.now() - startMs,
      pipelineStages: ["error: pgvector not available"],
    }
  }

  if (embeddingCount === 0) {
    return {
      results: [],
      totalCandidates: 0,
      embeddingCount: 0,
      durationMs: Date.now() - startMs,
      pipelineStages: ["error: no embeddings ingested yet"],
    }
  }

  // Stage 1-4: Self-Query → Query Expansion → Hybrid Search (vector + keyword)
  stages.push("self_query", "query_expansion", "vector_search", "keyword_search", "rrf_fusion")
  const hybridResults = await hybridSearch(query, {
    chunkType: opts.chunkType,
    limit: topK * 2, // get more for reranking
    enableQueryExpansion: opts.enableQueryExpansion,
    enableSelfQuery: opts.enableSelfQuery,
  })

  // Stage 5: Reranking
  let finalResults: HybridSearchResult[]
  if (opts.enableReranking !== false && hybridResults.length > topK) {
    stages.push("llm_rerank")
    finalResults = await rerankResults(query, hybridResults, topK)
  } else {
    finalResults = hybridResults.slice(0, topK)
  }

  const durationMs = Date.now() - startMs
  console.log(
    `[rag:pipeline] query="${query.slice(0, 50)}" embeddings=${embeddingCount} ` +
    `candidates=${hybridResults.length} final=${finalResults.length} ${durationMs}ms`
  )

  return {
    results: finalResults,
    totalCandidates: hybridResults.length,
    embeddingCount,
    durationMs,
    pipelineStages: stages,
  }
}
