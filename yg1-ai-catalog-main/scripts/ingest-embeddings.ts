/**
 * RAG Embedding Ingestion Script
 *
 * Usage:
 *   npx tsx scripts/ingest-embeddings.ts
 *   npx tsx scripts/ingest-embeddings.ts --clear   # clear all and re-ingest
 *
 * Reads products from PostgreSQL, generates embeddings via OpenAI,
 * and stores them in pgvector for semantic search.
 */

import { Pool } from "pg"
import dotenv from "dotenv"

dotenv.config()

// We can't use server-only imports in scripts, so inline the logic
import OpenAI from "openai"

const EMBEDDING_MODEL = process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small"
const EMBEDDING_DIMENSIONS = parseInt(process.env.EMBEDDING_DIMENSIONS || "1024", 10)
const BATCH_SIZE = 50

const ISO_LABELS: Record<string, string> = {
  P: "Steel/Carbon Steel", M: "Stainless Steel",
  K: "Cast Iron", N: "Aluminum/Non-ferrous",
  S: "Superalloy/Titanium", H: "Hardened Steel",
}

interface ProductRow {
  edp_no: string
  edp_brand_name: string
  edp_series_name: string | null
  series_feature: string | null
  series_description: string | null
  series_tool_type: string | null
  series_product_type: string | null
  series_application_shape: string | null
  material_tags: string[] | null
  search_diameter_mm: number | null
  search_coating: string | null
  search_subtype: string | null
  option_numberofflute: string | null
  milling_tool_material: string | null
  milling_length_of_cut: string | null
  milling_overall_length: string | null
  milling_shank_dia: string | null
}

function productToChunkText(p: ProductRow): string {
  const specs: string[] = []
  if (p.search_diameter_mm) specs.push(`D${p.search_diameter_mm}mm`)
  if (p.option_numberofflute) specs.push(`${p.option_numberofflute}F`)
  if (p.search_coating) specs.push(`${p.search_coating} coated`)
  if (p.milling_tool_material) specs.push(p.milling_tool_material)
  if (p.milling_length_of_cut) specs.push(`LOC ${p.milling_length_of_cut}mm`)
  if (p.milling_overall_length) specs.push(`OAL ${p.milling_overall_length}mm`)

  const materialDesc = (p.material_tags || [])
    .map(t => `${t} (${ISO_LABELS[t] || t})`)
    .join(", ")

  const lines = [
    `[Series] ${p.edp_series_name || p.edp_no} | [Brand] ${p.edp_brand_name} | [Type] ${[p.series_tool_type, p.search_subtype].filter(Boolean).join(" ")}`,
    specs.length > 0 ? `[Specs] ${specs.join(", ")}` : null,
    materialDesc ? `[Materials] ${materialDesc}` : null,
    p.series_application_shape ? `[Applications] ${p.series_application_shape}` : null,
    p.series_feature ? `[Features] ${String(p.series_feature).slice(0, 300)}` : null,
    p.series_description ? `[Description] ${String(p.series_description).slice(0, 200)}` : null,
  ].filter(Boolean)

  return lines.join("\n")
}

async function main() {
  const shouldClear = process.argv.includes("--clear")

  const connectionString = process.env.DATABASE_URL ||
    `postgresql://${process.env.PGUSER}:${process.env.PGPASSWORD}@${process.env.PGHOST}:${process.env.PGPORT}/${process.env.PGDATABASE}`

  console.log(`[ingest] Connecting to database...`)
  const pool = new Pool({ connectionString, max: 3, connectionTimeoutMillis: 10_000 })

  // Ensure pgvector extension and table
  console.log(`[ingest] Ensuring pgvector schema...`)
  await pool.query(`CREATE EXTENSION IF NOT EXISTS vector`)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS product_embeddings (
      id SERIAL PRIMARY KEY,
      product_code TEXT NOT NULL,
      series_name TEXT,
      chunk_type TEXT NOT NULL,
      chunk_text TEXT NOT NULL,
      embedding vector(${EMBEDDING_DIMENSIONS}) NOT NULL,
      metadata JSONB DEFAULT '{}',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `)

  // Create indexes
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

  if (shouldClear) {
    console.log(`[ingest] Clearing existing embeddings...`)
    await pool.query(`TRUNCATE product_embeddings`)
  }

  // Check existing count
  const existingCount = await pool.query<{ cnt: string }>(`SELECT COUNT(*) as cnt FROM product_embeddings`)
  console.log(`[ingest] Existing embeddings: ${existingCount.rows[0].cnt}`)

  // Load products — deduplicate by series name
  console.log(`[ingest] Loading products from DB...`)
  const productsResult = await pool.query<ProductRow>(`
    SELECT DISTINCT ON (edp_series_name)
      edp_no, edp_brand_name, edp_series_name,
      series_feature, series_description, series_tool_type, series_product_type,
      series_application_shape, material_tags,
      search_diameter_mm, search_coating, search_subtype,
      option_numberofflute, milling_tool_material,
      milling_length_of_cut, milling_overall_length, milling_shank_dia
    FROM catalog_app.product_recommendation_mv
    WHERE edp_series_name IS NOT NULL
    ORDER BY edp_series_name, edp_no
  `)
  console.log(`[ingest] Found ${productsResult.rows.length} unique series`)

  // Skip already ingested (if not clearing)
  let toIngest = productsResult.rows
  if (!shouldClear && parseInt(existingCount.rows[0].cnt, 10) > 0) {
    const existingCodes = await pool.query<{ product_code: string }>(
      `SELECT DISTINCT product_code FROM product_embeddings`
    )
    const existingSet = new Set(existingCodes.rows.map(r => r.product_code))
    toIngest = toIngest.filter(p => !existingSet.has(p.edp_no))
    console.log(`[ingest] Skipping ${productsResult.rows.length - toIngest.length} already ingested, ${toIngest.length} to process`)
  }

  if (toIngest.length === 0) {
    console.log(`[ingest] Nothing to ingest. Done.`)
    await pool.end()
    return
  }

  // Create OpenAI client for embeddings
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    console.error("[ingest] OPENAI_API_KEY required for embeddings")
    await pool.end()
    process.exit(1)
  }
  const openai = new OpenAI({ apiKey, baseURL: "https://api.openai.com/v1" })

  // Batch process
  let processed = 0
  for (let i = 0; i < toIngest.length; i += BATCH_SIZE) {
    const batch = toIngest.slice(i, i + BATCH_SIZE)
    const texts = batch.map(productToChunkText)

    // Generate embeddings
    const embRes = await openai.embeddings.create({
      model: EMBEDDING_MODEL,
      input: texts,
      dimensions: EMBEDDING_DIMENSIONS,
    })
    const embeddings = embRes.data.sort((a, b) => a.index - b.index).map(d => d.embedding)

    // Insert into DB
    for (let j = 0; j < batch.length; j++) {
      const p = batch[j]
      const vecStr = `[${embeddings[j].join(",")}]`
      const metadata = {
        brand: p.edp_brand_name,
        tool_type: p.series_tool_type,
        tool_subtype: p.search_subtype,
        diameter_mm: p.search_diameter_mm,
        flute_count: p.option_numberofflute ? parseInt(p.option_numberofflute, 10) : null,
        coating: p.search_coating,
        material_tags: p.material_tags || [],
        application_shapes: p.series_application_shape ? p.series_application_shape.split(",").map(s => s.trim()) : [],
      }

      await pool.query(
        `INSERT INTO product_embeddings (product_code, series_name, chunk_type, chunk_text, embedding, metadata)
         VALUES ($1, $2, $3, $4, $5::vector, $6)`,
        [p.edp_no, p.edp_series_name, "product_spec", texts[j], vecStr, JSON.stringify(metadata)]
      )
    }

    processed += batch.length
    console.log(`[ingest] ${processed}/${toIngest.length} (${Math.round(processed / toIngest.length * 100)}%)`)
  }

  // Final count
  const finalCount = await pool.query<{ cnt: string }>(`SELECT COUNT(*) as cnt FROM product_embeddings`)
  console.log(`[ingest] Done! Total embeddings: ${finalCount.rows[0].cnt}`)

  await pool.end()
}

main().catch(e => {
  console.error("[ingest] Fatal error:", e)
  process.exit(1)
})
