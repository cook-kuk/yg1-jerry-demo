import "server-only"
import OpenAI from "openai"

const EMBEDDING_MODEL = process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small"
const EMBEDDING_DIMENSIONS = parseInt(process.env.EMBEDDING_DIMENSIONS || "1024", 10)

let _embeddingClient: OpenAI | null = null

function getEmbeddingClient(): OpenAI {
  if (!_embeddingClient) {
    const apiKey = process.env.OPENAI_API_KEY
    if (!apiKey) throw new Error("OPENAI_API_KEY required for embeddings")
    _embeddingClient = new OpenAI({ apiKey, baseURL: "https://api.openai.com/v1" })
  }
  return _embeddingClient
}

export async function embedText(text: string): Promise<number[]> {
  const client = getEmbeddingClient()
  const res = await client.embeddings.create({
    model: EMBEDDING_MODEL,
    input: text,
    dimensions: EMBEDDING_DIMENSIONS,
  })
  return res.data[0].embedding
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return []
  const client = getEmbeddingClient()
  // OpenAI supports batch embedding (max 2048 inputs)
  const batches: string[][] = []
  for (let i = 0; i < texts.length; i += 2000) {
    batches.push(texts.slice(i, i + 2000))
  }
  const allEmbeddings: number[][] = []
  for (const batch of batches) {
    const res = await client.embeddings.create({
      model: EMBEDDING_MODEL,
      input: batch,
      dimensions: EMBEDDING_DIMENSIONS,
    })
    // Sort by index to maintain order
    const sorted = res.data.sort((a, b) => a.index - b.index)
    for (const item of sorted) {
      allEmbeddings.push(item.embedding)
    }
  }
  return allEmbeddings
}

export { EMBEDDING_MODEL, EMBEDDING_DIMENSIONS }
