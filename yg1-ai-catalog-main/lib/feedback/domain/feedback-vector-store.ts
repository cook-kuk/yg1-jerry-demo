import "server-only"

/**
 * Feedback Vector Store
 *
 * In-memory vector database for feedback-based learning.
 * Converts feedback entries into embeddings and enables
 * similarity search to inject learned context into LLM prompts.
 *
 * Architecture:
 *   1. Load feedback JSON files from data/feedback/
 *   2. Generate text embeddings via LLM (or TF-IDF fallback)
 *   3. Store as vectors in memory with metadata
 *   4. On each recommendation, search similar past feedback
 *   5. Inject relevant feedback as context into system prompt
 */

import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from "fs"
import { join } from "path"
import { createGrokClient } from "@/lib/llm/provider"

// ── Types ────────────────────────────────────────────────────

export interface FeedbackVector {
  id: string
  text: string              // Searchable text representation
  embedding: number[]       // Vector embedding
  metadata: FeedbackMetadata
  createdAt: string
}

export interface FeedbackMetadata {
  eventType: string         // turn_feedback, success_case, failure_case, general_feedback
  feedback: string          // positive, negative, neutral
  material?: string         // ISO tag (P/M/K/N/S/H)
  diameter?: number
  operation?: string
  coating?: string
  fluteCount?: number
  productCodes: string[]    // Recommended product codes
  tags: string[]            // User-assigned tags
  comment?: string          // User comment
  sessionId?: string
  turnNumber?: number
  candidateCount?: number
  score?: number            // Top product score
}

export interface SimilarFeedback {
  vector: FeedbackVector
  similarity: number
}

// ── TF-IDF Embedding (no external API needed) ───────────────

const VOCAB_SIZE = 512
const _idfMap = new Map<string, number>()
let _docCount = 0

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9가-힣\s]/g, " ")
    .split(/\s+/)
    .filter(t => t.length > 1)
}

function buildIDF(documents: string[]): void {
  _docCount = documents.length
  const df = new Map<string, number>()
  for (const doc of documents) {
    const tokens = new Set(tokenize(doc))
    for (const token of tokens) {
      df.set(token, (df.get(token) ?? 0) + 1)
    }
  }
  _idfMap.clear()
  for (const [token, count] of df) {
    _idfMap.set(token, Math.log((_docCount + 1) / (count + 1)) + 1)
  }
}

function tfidfEmbed(text: string): number[] {
  const tokens = tokenize(text)
  const tf = new Map<string, number>()
  for (const token of tokens) {
    tf.set(token, (tf.get(token) ?? 0) + 1)
  }

  // Build sparse vector, then hash to fixed size
  const vec = new Array(VOCAB_SIZE).fill(0)
  for (const [token, count] of tf) {
    const idf = _idfMap.get(token) ?? 1
    const tfidf = (count / tokens.length) * idf
    const hash = Math.abs(simpleHash(token)) % VOCAB_SIZE
    vec[hash] += tfidf
  }

  // L2 normalize
  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0))
  if (norm > 0) {
    for (let i = 0; i < vec.length; i++) vec[i] /= norm
  }
  return vec
}

function simpleHash(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0
  }
  return hash
}

// ── LLM Embedding (if API available) ────────────────────────

async function llmEmbed(texts: string[]): Promise<number[][] | null> {
  const client = createGrokClient()
  if (!client) return null

  try {
    // Groq doesn't have embeddings API, use TF-IDF instead
    return null
  } catch {
    return null
  }
}

// ── Cosine Similarity ────────────────────────────────────────

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, normA = 0, normB = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB)
  return denom > 0 ? dot / denom : 0
}

// ── Feedback → Text Conversion ──────────────────────────────

function feedbackToText(entry: Record<string, unknown>): string {
  const parts: string[] = []

  const eventType = entry.eventType ?? entry.type ?? "unknown"
  const feedback = entry.feedback ?? entry.extraction?.feedback ?? "neutral"
  parts.push(`[${eventType}] [${feedback}]`)

  // User message
  const userMsg = entry.userMessage ?? entry.extraction?.question ?? ""
  if (userMsg) parts.push(`User: ${userMsg}`)

  // AI response
  const aiResp = entry.aiResponse ?? entry.extraction?.answer ?? ""
  if (aiResp) parts.push(`AI: ${String(aiResp).slice(0, 300)}`)

  // Comment
  const comment = entry.comment ?? entry.extraction?.comment ?? ""
  if (comment) parts.push(`Comment: ${comment}`)

  // Tags
  const tags = entry.tags ?? entry.extraction?.tags ?? []
  if (Array.isArray(tags) && tags.length > 0) parts.push(`Tags: ${tags.join(", ")}`)

  // Form snapshot
  const form = entry.formSnapshot ?? entry.rawBody?.formSnapshot
  if (form && typeof form === "object") {
    const f = form as Record<string, { status?: string; value?: string }>
    if (f.material?.value) parts.push(`Material: ${f.material.value}`)
    if (f.diameterInfo?.value) parts.push(`Diameter: ${f.diameterInfo.value}`)
    if (f.operationType?.value) parts.push(`Operation: ${f.operationType.value}`)
    if (f.toolTypeOrCurrentProduct?.value) parts.push(`ToolType: ${f.toolTypeOrCurrentProduct.value}`)
  }

  // Products
  const products = entry.recommendedProducts ?? entry.extraction?.recommendedProducts ?? []
  if (Array.isArray(products) && products.length > 0) {
    const top = products.slice(0, 3).map((p: Record<string, unknown>) =>
      `${p.displayCode ?? p.productCode ?? "?"} (score:${p.score ?? "?"})`
    ).join(", ")
    parts.push(`Products: ${top}`)
  }

  // Session summary
  const session = entry.sessionSummary ?? entry.extraction?.sessionSummary
  if (session && typeof session === "object") {
    const s = session as Record<string, unknown>
    if (s.candidateCount) parts.push(`Candidates: ${s.candidateCount}`)
    if (s.resolutionStatus) parts.push(`Status: ${s.resolutionStatus}`)
  }

  return parts.join(" | ")
}

function extractMetadata(entry: Record<string, unknown>): FeedbackMetadata {
  const form = (entry.formSnapshot ?? entry.rawBody?.formSnapshot ?? {}) as Record<string, { status?: string; value?: string }>
  const products = (entry.recommendedProducts ?? entry.extraction?.recommendedProducts ?? []) as Array<Record<string, unknown>>
  const session = (entry.sessionSummary ?? entry.extraction?.sessionSummary ?? {}) as Record<string, unknown>

  return {
    eventType: String(entry.eventType ?? entry.type ?? "unknown"),
    feedback: String(entry.feedback ?? entry.extraction?.feedback ?? "neutral"),
    material: form.material?.value,
    diameter: form.diameterInfo?.value ? parseFloat(String(form.diameterInfo.value)) : undefined,
    operation: form.operationType?.value,
    coating: undefined,
    fluteCount: undefined,
    productCodes: products.map((p) => String(p.displayCode ?? p.productCode ?? "")).filter(Boolean),
    tags: (entry.tags ?? entry.extraction?.tags ?? []) as string[],
    comment: String(entry.comment ?? entry.extraction?.comment ?? ""),
    sessionId: String(entry.sessionId ?? entry.identifiers?.sessionId ?? ""),
    turnNumber: Number(entry.turnNumber ?? entry.identifiers?.turnNumber ?? 0),
    candidateCount: Number(session.candidateCount ?? 0),
    score: products.length > 0 ? Number(products[0].score ?? 0) : undefined,
  }
}

// ── Vector Store ─────────────────────────────────────────────

let _vectors: FeedbackVector[] = []
let _initialized = false

const VECTOR_CACHE_PATH = join(process.cwd(), "data", "feedback", "_vector_cache.json")

function loadVectorCache(): FeedbackVector[] {
  try {
    if (existsSync(VECTOR_CACHE_PATH)) {
      const raw = readFileSync(VECTOR_CACHE_PATH, "utf-8")
      return JSON.parse(raw)
    }
  } catch { /* ignore */ }
  return []
}

function saveVectorCache(vectors: FeedbackVector[]): void {
  try {
    const dir = join(process.cwd(), "data", "feedback")
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    writeFileSync(VECTOR_CACHE_PATH, JSON.stringify(vectors, null, 2))
  } catch (e) {
    console.warn("[feedback-vector] Failed to save cache:", e)
  }
}

export function initFeedbackVectorStore(): number {
  if (_initialized && _vectors.length > 0) return _vectors.length

  // Load existing feedback files
  const feedbackDir = join(process.cwd(), "data", "feedback")
  const entries: Array<{ id: string; data: Record<string, unknown> }> = []

  try {
    const files = readdirSync(feedbackDir).filter(f => f.endsWith(".json") && !f.startsWith("_"))
    for (const file of files) {
      try {
        const raw = readFileSync(join(feedbackDir, file), "utf-8")
        const data = JSON.parse(raw) as Record<string, unknown>
        entries.push({ id: file.replace(".json", ""), data })
      } catch { /* skip invalid files */ }
    }
  } catch { /* no feedback dir */ }

  if (entries.length === 0) {
    _initialized = true
    console.log("[feedback-vector] No feedback data found, store empty")
    return 0
  }

  // Build text representations
  const texts = entries.map(e => feedbackToText(e.data))

  // Build IDF from all documents
  buildIDF(texts)

  // Generate embeddings
  _vectors = entries.map((entry, i) => ({
    id: entry.id,
    text: texts[i],
    embedding: tfidfEmbed(texts[i]),
    metadata: extractMetadata(entry.data),
    createdAt: String(entry.data.createdAt ?? new Date().toISOString()),
  }))

  // Save cache
  saveVectorCache(_vectors)

  _initialized = true
  console.log(`[feedback-vector] Initialized: ${_vectors.length} vectors from ${entries.length} feedback entries`)
  return _vectors.length
}

// ── Search ───────────────────────────────────────────────────

export function searchSimilarFeedback(
  query: string,
  topK = 5,
  filters?: { material?: string; feedback?: string }
): SimilarFeedback[] {
  if (!_initialized) initFeedbackVectorStore()
  if (_vectors.length === 0) return []

  const queryEmb = tfidfEmbed(query)

  let candidates = _vectors

  // Apply metadata filters
  if (filters?.material) {
    const mat = filters.material.toUpperCase()
    candidates = candidates.filter(v => v.metadata.material?.toUpperCase() === mat)
  }
  if (filters?.feedback) {
    candidates = candidates.filter(v => v.metadata.feedback === filters.feedback)
  }

  // Compute similarities
  const scored = candidates.map(v => ({
    vector: v,
    similarity: cosineSimilarity(queryEmb, v.embedding),
  }))

  // Sort by similarity, return topK
  scored.sort((a, b) => b.similarity - a.similarity)
  return scored.slice(0, topK).filter(s => s.similarity > 0.05)
}

// ── Add New Feedback ─────────────────────────────────────────

export function addFeedbackVector(entry: Record<string, unknown>): FeedbackVector {
  if (!_initialized) initFeedbackVectorStore()

  const id = String(entry.id ?? `fb-${Date.now()}`)
  const text = feedbackToText(entry)
  const embedding = tfidfEmbed(text)
  const metadata = extractMetadata(entry)

  const vector: FeedbackVector = {
    id,
    text,
    embedding,
    metadata,
    createdAt: new Date().toISOString(),
  }

  _vectors.push(vector)
  saveVectorCache(_vectors)

  console.log(`[feedback-vector] Added vector: ${id} (total: ${_vectors.length})`)
  return vector
}

// ── Context Builder for LLM Prompts ──────────────────────────

export function buildFeedbackContext(
  material?: string,
  diameter?: number,
  operation?: string
): string {
  if (!_initialized) initFeedbackVectorStore()
  if (_vectors.length === 0) return ""

  // Build query from current recommendation context
  const queryParts: string[] = []
  if (material) queryParts.push(`Material: ${material}`)
  if (diameter) queryParts.push(`Diameter: ${diameter}mm`)
  if (operation) queryParts.push(`Operation: ${operation}`)
  if (queryParts.length === 0) return ""

  const query = queryParts.join(" | ")
  const similar = searchSimilarFeedback(query, 3, { material })

  if (similar.length === 0) return ""

  const lines = similar.map((s, i) => {
    const m = s.vector.metadata
    const feedbackLabel = m.feedback === "positive" ? "POSITIVE"
      : m.feedback === "negative" ? "NEGATIVE"
      : "NEUTRAL"
    const parts = [
      `[${feedbackLabel}]`,
      m.comment ? `Comment: "${m.comment}"` : null,
      m.productCodes.length > 0 ? `Products: ${m.productCodes.join(", ")}` : null,
      m.tags.length > 0 ? `Issues: ${m.tags.join(", ")}` : null,
      m.candidateCount ? `Candidates: ${m.candidateCount}` : null,
    ].filter(Boolean).join(" | ")
    return `  ${i + 1}. ${parts}`
  })

  return [
    "═══ FEEDBACK LEARNING CONTEXT ═══",
    `Found ${similar.length} similar past feedback entries:`,
    ...lines,
    "Use this feedback to improve recommendation quality.",
    "If past feedback was NEGATIVE, avoid similar issues.",
    "If past feedback was POSITIVE, reinforce similar patterns.",
    "═══════════════════════════════════",
  ].join("\n")
}

// ── Stats ────────────────────────────────────────────────────

export function getFeedbackVectorStats(): {
  totalVectors: number
  positive: number
  negative: number
  neutral: number
  materials: Record<string, number>
  topTags: Array<{ tag: string; count: number }>
} {
  if (!_initialized) initFeedbackVectorStore()

  const stats = {
    totalVectors: _vectors.length,
    positive: 0,
    negative: 0,
    neutral: 0,
    materials: {} as Record<string, number>,
    topTags: [] as Array<{ tag: string; count: number }>,
  }

  const tagCounts = new Map<string, number>()

  for (const v of _vectors) {
    if (v.metadata.feedback === "positive") stats.positive++
    else if (v.metadata.feedback === "negative") stats.negative++
    else stats.neutral++

    if (v.metadata.material) {
      stats.materials[v.metadata.material] = (stats.materials[v.metadata.material] ?? 0) + 1
    }

    for (const tag of v.metadata.tags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
    }
  }

  stats.topTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([tag, count]) => ({ tag, count }))

  return stats
}
