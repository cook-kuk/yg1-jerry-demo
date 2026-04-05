import "server-only"
import { Pool } from "pg"
import type { ProductChunk } from "../ingestion/product-chunker"

declare global {
  // eslint-disable-next-line no-var
  var __yg1RagDbPool: Pool | undefined
}

function getPool(): Pool {
  const connectionString =
    process.env.DATABASE_URL ||
    `postgresql://${process.env.PGUSER}:${process.env.PGPASSWORD}@${process.env.PGHOST}:${process.env.PGPORT}/${process.env.PGDATABASE}`
  if (!globalThis.__yg1RagDbPool) {
    globalThis.__yg1RagDbPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    })
  }
  return globalThis.__yg1RagDbPool
}

// ── Schema Setup ──────────────────────────────────────────────

export async function ensureSchema(): Promise<void> {
  const pool = getPool()
  await pool.query(`CREATE EXTENSION IF NOT EXISTS vector`)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS product_embeddings (
      id SERIAL PRIMARY KEY,
      product_code TEXT NOT NULL,
      series_name TEXT,
      chunk_type TEXT NOT NULL,
      chunk_text TEXT NOT NULL,
      embedding vector(1024) NOT NULL,
      metadata JSONB DEFAULT '{}',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `)
  // Create indexes (idempotent)
  await pool.query(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_pe_embedding_hnsw') THEN
        CREATE INDEX idx_pe_embedding_hnsw ON product_embeddings
          USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 200);
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_pe_chunk_type') THEN
        CREATE INDEX idx_pe_chunk_type ON product_embeddings (chunk_type);
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_pe_metadata_gin') THEN
        CREATE INDEX idx_pe_metadata_gin ON product_embeddings USING gin (metadata);
      END IF;
    END $$
  `)
  console.log("[rag] pgvector schema ensured")
}

// ── Insert ────────────────────────────────────────────────────

export async function insertChunkWithEmbedding(
  chunk: ProductChunk,
  embedding: number[]
): Promise<void> {
  const pool = getPool()
  const vecStr = `[${embedding.join(",")}]`
  await pool.query(
    `INSERT INTO product_embeddings (product_code, series_name, chunk_type, chunk_text, embedding, metadata)
     VALUES ($1, $2, $3, $4, $5::vector, $6)`,
    [chunk.productCode, chunk.seriesName, chunk.chunkType, chunk.chunkText, vecStr, JSON.stringify(chunk.metadata)]
  )
}

export async function clearAllEmbeddings(): Promise<void> {
  await getPool().query(`TRUNCATE product_embeddings`)
}

// ── Vector Search ─────────────────────────────────────────────

export interface VectorSearchResult {
  id: number
  productCode: string
  seriesName: string | null
  chunkType: string
  chunkText: string
  metadata: Record<string, unknown>
  score: number // cosine similarity (1 = identical)
}

export async function vectorSearch(
  queryEmbedding: number[],
  opts: {
    chunkType?: string
    materialTags?: string[]
    diameterMm?: number
    diameterTolerance?: number
    limit?: number
  } = {}
): Promise<VectorSearchResult[]> {
  const pool = getPool()
  const vecStr = `[${queryEmbedding.join(",")}]`
  const limit = opts.limit || 20

  const conditions: string[] = []
  const params: unknown[] = [vecStr, limit]
  let paramIdx = 3

  if (opts.chunkType) {
    conditions.push(`chunk_type = $${paramIdx}`)
    params.push(opts.chunkType)
    paramIdx++
  }

  if (opts.materialTags?.length) {
    // metadata->'material_tags' contains any of the given tags
    conditions.push(`metadata->'material_tags' ?| $${paramIdx}`)
    params.push(opts.materialTags)
    paramIdx++
  }

  if (opts.diameterMm != null) {
    const tol = opts.diameterTolerance ?? 2
    conditions.push(`(metadata->>'diameter_mm')::float BETWEEN $${paramIdx} AND $${paramIdx + 1}`)
    params.push(opts.diameterMm - tol, opts.diameterMm + tol)
    paramIdx += 2
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : ""

  const result = await pool.query<{
    id: number; product_code: string; series_name: string | null
    chunk_type: string; chunk_text: string; metadata: Record<string, unknown>
    similarity: number
  }>(`
    SELECT id, product_code, series_name, chunk_type, chunk_text, metadata,
           1 - (embedding <=> $1::vector) AS similarity
    FROM product_embeddings
    ${whereClause}
    ORDER BY embedding <=> $1::vector
    LIMIT $2
  `, params)

  return result.rows.map(r => ({
    id: r.id,
    productCode: r.product_code,
    seriesName: r.series_name,
    chunkType: r.chunk_type,
    chunkText: r.chunk_text,
    metadata: r.metadata,
    score: r.similarity,
  }))
}

// ── Keyword Search (for hybrid) ───────────────────────────────

export async function keywordSearch(
  query: string,
  opts: { chunkType?: string; limit?: number } = {}
): Promise<VectorSearchResult[]> {
  const pool = getPool()
  const limit = opts.limit || 20

  const conditions: string[] = [
    `to_tsvector('simple', chunk_text) @@ plainto_tsquery('simple', $1)`
  ]
  const params: unknown[] = [query, limit]
  let paramIdx = 3

  if (opts.chunkType) {
    conditions.push(`chunk_type = $${paramIdx}`)
    params.push(opts.chunkType)
    paramIdx++
  }

  const result = await pool.query<{
    id: number; product_code: string; series_name: string | null
    chunk_type: string; chunk_text: string; metadata: Record<string, unknown>
    rank: number
  }>(`
    SELECT id, product_code, series_name, chunk_type, chunk_text, metadata,
           ts_rank(to_tsvector('simple', chunk_text), plainto_tsquery('simple', $1)) AS rank
    FROM product_embeddings
    WHERE ${conditions.join(" AND ")}
    ORDER BY rank DESC
    LIMIT $2
  `, params)

  return result.rows.map(r => ({
    id: r.id,
    productCode: r.product_code,
    seriesName: r.series_name,
    chunkType: r.chunk_type,
    chunkText: r.chunk_text,
    metadata: r.metadata,
    score: r.rank,
  }))
}

export async function getEmbeddingCount(): Promise<number> {
  const result = await getPool().query<{ cnt: string }>(`SELECT COUNT(*) as cnt FROM product_embeddings`)
  return parseInt(result.rows[0].cnt, 10)
}
