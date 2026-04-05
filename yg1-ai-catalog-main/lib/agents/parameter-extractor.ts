/**
 * Parameter Extractor Agent
 *
 * Extracts structured parameters from user messages.
 * Strategy: deterministic regex first → LLM only if no deterministic match.
 * Model: DEFAULT_MODEL (openai/gpt-oss-120b)
 */

import { DEFAULT_MODEL, type LLMProvider } from "@/lib/llm/provider"
import type { ExplorationSessionState } from "@/lib/types/exploration"
import type { ExtractedParameters } from "./types"


/**
 * Extract parameters from user message.
 * Uses deterministic patterns — only calls LLM if patterns fail but message seems parameter-rich.
 */
export async function extractParameters(
  message: string,
  sessionState: ExplorationSessionState | null,
  provider: LLMProvider
): Promise<ExtractedParameters> {
  const clean = message.trim().toLowerCase()
  const params: ExtractedParameters = { modelUsed: DEFAULT_MODEL }

  // ── Deterministic extraction ──────────────────────────────

  // "(15개)" chip count suffix removal, "— label" removal
  const chipClean = clean.replace(/\s*\(\d+개\)\s*$/, "").replace(/\s*—\s*.+$/, "").trim()

  // Flute count (validated: 1~20) — Korean "2날" or English "2 flute"
  const fluteMatch = clean.match(/(\d+)\s*날/) || clean.match(/(\d+)\s*flutes?\b/)
  if (fluteMatch) {
    const f = parseInt(fluteMatch[1])
    if (f >= 1 && f <= 20) params.fluteCount = f
  }

  // Diameter (validated: 0.1mm ~ 200mm) — Korean "직경 10mm" or English "10mm diameter"
  const diamMatch = clean.match(/(?:직경|diameter|dia\.?|φ)\s*([\d.]+)\s*mm/) ||
    clean.match(/([\d.]+)\s*mm\s*(?:직경|diameter)/) ||
    clean.match(/([\d.]+)\s*mm/)
  if (diamMatch) {
    const d = parseFloat(diamMatch[1])
    if (d > 0 && d <= 200) params.diameterMm = d
  }

  // Inch diameter → convert to mm (1/4", 1/2 inch, 0.25")
  if (!params.diameterMm) {
    const inchFracMatch = clean.match(/(\d+)\/(\d+)\s*(?:"|inch|인치)/)
    if (inchFracMatch) {
      const d = (parseInt(inchFracMatch[1]) / parseInt(inchFracMatch[2])) * 25.4
      if (d > 0 && d <= 200) params.diameterMm = Math.round(d * 100) / 100
    }
    const inchDecMatch = clean.match(/([\d.]+)\s*(?:"|inch|인치)/)
    if (!params.diameterMm && inchDecMatch) {
      const d = parseFloat(inchDecMatch[1]) * 25.4
      if (d > 0 && d <= 200) params.diameterMm = Math.round(d * 100) / 100
    }
  }

  // Range diameter: 8~12mm, 8-12mm
  const rangeMatch = clean.match(/([\d.]+)\s*[~\-–]\s*([\d.]+)\s*mm/)
  if (rangeMatch) {
    const min = parseFloat(rangeMatch[1])
    const max = parseFloat(rangeMatch[2])
    if (min > 0 && max > min && max <= 200) {
      params.diameterRangeMm = { min, max }
    }
  }

  // Thread specs: M8, M10x1.5, M12
  const threadMatch = clean.match(/\b(m\d+(?:\s*[x×]\s*[\d.]+)?)\b/i)
  if (threadMatch) {
    params.threadSpec = threadMatch[1].toUpperCase().replace(/\s+/g, "")
  }

  // Shank diameter: "생크 10mm", "shank 10mm"
  const shankMatch = clean.match(/(?:생크|shank)\s*([\d.]+)\s*mm/)
  if (shankMatch) {
    const s = parseFloat(shankMatch[1])
    if (s > 0 && s <= 200) params.shankDiameterMm = s
  }

  // Length of cut: "날길이 25mm", "LOC 25mm"
  const locMatch = clean.match(/(?:날길이|날\s*길이|loc)\s*([\d.]+)\s*mm/)
  if (locMatch) {
    const l = parseFloat(locMatch[1])
    if (l > 0 && l <= 500) params.lengthOfCutMm = l
  }

  // Overall length: "전장 100mm", "OAL 100mm"
  const oalMatch = clean.match(/(?:전장|oal)\s*([\d.]+)\s*mm/)
  if (oalMatch) {
    const l = parseFloat(oalMatch[1])
    if (l > 0 && l <= 500) params.overallLengthMm = l
  }

  // Coating
  const coatingMap: Record<string, string> = {
    "altin": "AlTiN", "tialn": "TiAlN", "dlc": "DLC",
    "무코팅": "Uncoated", "uncoated": "Uncoated",
    "y-코팅": "Y-Coating", "y코팅": "Y-Coating", "ticn": "TiCN",
    "tin": "TiN", "tisin": "TiSiN", "naco": "NACo",
  }
  for (const [key, val] of Object.entries(coatingMap)) {
    if (clean.includes(key)) { params.coating = val; break }
  }

  // Tool subtype
  const subtypeMap: Record<string, string> = {
    "square": "Square", "스퀘어": "Square",
    "ball": "Ball", "볼": "Ball",
    "radius": "Radius", "라디우스": "Radius",
    "하이피드": "High-Feed", "high-feed": "High-Feed", "high feed": "High-Feed",
    "황삭": "Roughing", "roughing": "Roughing",
    "정삭": "Finishing", "finishing": "Finishing",
    "테이퍼": "Taper", "taper": "Taper",
  }
  for (const [key, val] of Object.entries(subtypeMap)) {
    if (chipClean.includes(key) || clean.includes(key)) { params.toolSubtype = val; break }
  }

  // Series name
  const seriesMatch = clean.match(/(ce\d+[a-z]*\d*|gnx\d+|sem[a-z]*\d+|e\d+[a-z]\d+)/i)
  if (seriesMatch) params.seriesName = seriesMatch[1].toUpperCase()

  // Product code (more specific)
  const productCodeMatch = clean.match(/^([a-z]{2,4}\d{4,}[a-z]*\d*)/i)
  if (productCodeMatch) params.productCode = productCodeMatch[1].toUpperCase()

  // Comparison targets
  const compareTargets: string[] = []
  const numMatches = clean.matchAll(/(\d+)\s*번/g)
  for (const m of numMatches) compareTargets.push(`${m[1]}번`)
  if (compareTargets.length > 0) params.comparisonTargets = compareTargets

  // Raw value (cleaned chip text)
  params.rawValue = chipClean

  // ── If nothing was extracted deterministically, try LLM ──
  const hasAnything = params.fluteCount || params.diameterMm || params.coating ||
    params.toolSubtype || params.seriesName || params.productCode ||
    params.diameterRangeMm || params.threadSpec || params.shankDiameterMm ||
    params.lengthOfCutMm || params.overallLengthMm
  if (!hasAnything && provider.available() && clean.length > 2) {
    try {
      const llmResult = await extractWithLLM(message, sessionState, provider)
      return { ...params, ...llmResult, modelUsed: DEFAULT_MODEL }
    } catch (e) {
      console.warn("[param-extractor] LLM extraction failed:", e)
    }
  }

  return params
}

async function extractWithLLM(
  message: string,
  sessionState: ExplorationSessionState | null,
  provider: LLMProvider
): Promise<Partial<ExtractedParameters>> {
  const lastField = sessionState?.lastAskedField ?? "unknown"

  const systemPrompt = `You extract cutting tool parameters from Korean/English user messages.
The system just asked about field: "${lastField}".
Extract any relevant values. Convert inch values to mm (×25.4). Respond with JSON only.
{"fluteCount": null, "coating": null, "toolSubtype": null, "seriesName": null, "diameterMm": null, "diameterRangeMm": null, "threadSpec": null, "shankDiameterMm": null, "lengthOfCutMm": null, "overallLengthMm": null, "material": null, "rawValue": "the cleaned value"}`

  const raw = await provider.complete(
    systemPrompt,
    [{ role: "user", content: message }],
    1500,
    DEFAULT_MODEL,
    "parameter-extractor"
  )

  try {
    const parsed = JSON.parse(raw.trim().replace(/```json\n?|\n?```/g, ""))
    const result: Partial<ExtractedParameters> = {}
    if (parsed.fluteCount && Number(parsed.fluteCount) >= 1 && Number(parsed.fluteCount) <= 20) {
      result.fluteCount = Number(parsed.fluteCount)
    }
    if (parsed.coating) result.coating = parsed.coating
    if (parsed.toolSubtype) result.toolSubtype = parsed.toolSubtype
    if (parsed.seriesName) result.seriesName = parsed.seriesName
    if (parsed.diameterMm && Number(parsed.diameterMm) > 0 && Number(parsed.diameterMm) <= 200) {
      result.diameterMm = Number(parsed.diameterMm)
    }
    if (parsed.diameterRangeMm && parsed.diameterRangeMm.min && parsed.diameterRangeMm.max) {
      result.diameterRangeMm = { min: Number(parsed.diameterRangeMm.min), max: Number(parsed.diameterRangeMm.max) }
    }
    if (parsed.threadSpec) result.threadSpec = String(parsed.threadSpec)
    if (parsed.shankDiameterMm && Number(parsed.shankDiameterMm) > 0) {
      result.shankDiameterMm = Number(parsed.shankDiameterMm)
    }
    if (parsed.lengthOfCutMm && Number(parsed.lengthOfCutMm) > 0) {
      result.lengthOfCutMm = Number(parsed.lengthOfCutMm)
    }
    if (parsed.overallLengthMm && Number(parsed.overallLengthMm) > 0) {
      result.overallLengthMm = Number(parsed.overallLengthMm)
    }
    if (parsed.material) result.material = parsed.material
    if (parsed.rawValue) result.rawValue = parsed.rawValue
    return result
  } catch {
    return {}
  }
}
