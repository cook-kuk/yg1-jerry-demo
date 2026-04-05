import "server-only"
import { embedText } from "../ingestion/embedding-service"
import { vectorSearch, keywordSearch, type VectorSearchResult } from "../db/pgvector-store"
import { expandQuery } from "./query-expander"
import { extractSelfQueryFilters } from "./self-query"

export interface HybridSearchResult {
  productCode: string
  seriesName: string | null
  chunkType: string
  chunkText: string
  metadata: Record<string, unknown>
  vectorScore: number
  keywordScore: number
  rrfScore: number
}

const RRF_K = 60 // Reciprocal Rank Fusion constant

function reciprocalRankFusion(
  vectorResults: VectorSearchResult[],
  keywordResults: VectorSearchResult[]
): HybridSearchResult[] {
  const combined = new Map<number, HybridSearchResult>()

  // Assign RRF scores from vector results
  vectorResults.forEach((r, rank) => {
    combined.set(r.id, {
      productCode: r.productCode,
      seriesName: r.seriesName,
      chunkType: r.chunkType,
      chunkText: r.chunkText,
      metadata: r.metadata,
      vectorScore: r.score,
      keywordScore: 0,
      rrfScore: 1 / (RRF_K + rank + 1),
    })
  })

  // Add RRF scores from keyword results
  keywordResults.forEach((r, rank) => {
    const existing = combined.get(r.id)
    if (existing) {
      existing.keywordScore = r.score
      existing.rrfScore += 1 / (RRF_K + rank + 1)
    } else {
      combined.set(r.id, {
        productCode: r.productCode,
        seriesName: r.seriesName,
        chunkType: r.chunkType,
        chunkText: r.chunkText,
        metadata: r.metadata,
        vectorScore: 0,
        keywordScore: r.score,
        rrfScore: 1 / (RRF_K + rank + 1),
      })
    }
  })

  return [...combined.values()].sort((a, b) => b.rrfScore - a.rrfScore)
}

export async function hybridSearch(
  query: string,
  opts: {
    chunkType?: string
    limit?: number
    enableQueryExpansion?: boolean
    enableSelfQuery?: boolean
  } = {}
): Promise<HybridSearchResult[]> {
  const limit = opts.limit || 20
  const startMs = Date.now()

  // Step 1: Self-Query (extract metadata filters)
  const filters = opts.enableSelfQuery !== false
    ? await extractSelfQueryFilters(query)
    : { keyword: query }

  // Step 2: Query Expansion
  const queries = opts.enableQueryExpansion !== false
    ? await expandQuery(query)
    : [query]

  // Step 3: Vector search for each expanded query (parallel)
  const vectorPromises = queries.map(async (q) => {
    const emb = await embedText(q)
    return vectorSearch(emb, {
      chunkType: opts.chunkType,
      materialTags: filters.materialTags,
      diameterMm: filters.diameterMm,
      limit: Math.ceil(limit * 1.5),
    })
  })

  // Step 4: Keyword search (parallel with vector)
  const keywordPromise = keywordSearch(query, {
    chunkType: opts.chunkType,
    limit: Math.ceil(limit * 1.5),
  })

  const [vectorResultsArrays, kwResults] = await Promise.all([
    Promise.all(vectorPromises),
    keywordPromise,
  ])

  // Merge all vector results (deduplicate by id, keep best score)
  const mergedVector = new Map<number, VectorSearchResult>()
  for (const results of vectorResultsArrays) {
    for (const r of results) {
      const existing = mergedVector.get(r.id)
      if (!existing || r.score > existing.score) {
        mergedVector.set(r.id, r)
      }
    }
  }
  const allVectorResults = [...mergedVector.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.ceil(limit * 1.5))

  // Step 5: RRF fusion
  const fused = reciprocalRankFusion(allVectorResults, kwResults)

  // Deduplicate by series name (keep highest RRF score)
  const seenSeries = new Set<string>()
  const deduped: HybridSearchResult[] = []
  for (const r of fused) {
    const key = r.seriesName || r.productCode
    if (seenSeries.has(key)) continue
    seenSeries.add(key)
    deduped.push(r)
    if (deduped.length >= limit) break
  }

  const durationMs = Date.now() - startMs
  console.log(
    `[rag:hybrid] query="${query.slice(0, 50)}" queries=${queries.length} ` +
    `vector=${allVectorResults.length} keyword=${kwResults.length} ` +
    `fused=${fused.length} final=${deduped.length} ${durationMs}ms`
  )

  return deduped
}
