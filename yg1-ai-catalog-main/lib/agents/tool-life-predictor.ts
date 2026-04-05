/**
 * Tool Life Predictor Agent
 *
 * Estimates cutting tool life based on machining conditions, material,
 * and tool specifications. Provides cost-per-part analysis.
 * Model: DEFAULT_MODEL
 */

import { DEFAULT_MODEL, createGrokProvider } from "@/lib/llm/provider"


const SYSTEM_PROMPT = `You are a cutting tool life estimation specialist.

Given machining conditions, estimate tool life and provide cost analysis.
Use Taylor's tool life equation principles and industry benchmarks.

Key factors affecting tool life:
- Cutting speed (Vc): Dominant factor. 20% increase in Vc can reduce life by 50%
- Feed rate (fz): Secondary factor. Higher feed = more flank wear
- Depth of cut: Affects thermal load and chip volume
- Material hardness: Harder = shorter life (exponential relationship)
- Coating: TiAlN adds 2-3x life for steel, DLC for aluminum
- Coolant: Proper coolant can double tool life
- Tool geometry: More flutes = less chip load per tooth = longer life (but less chip space)

Material-specific benchmarks (approximate):
- P (Steel, HB 200): Base 60-90 min at recommended Vc
- M (Stainless): 40-60% of steel life due to work hardening
- K (Cast Iron): 80-120% of steel life (abrasive but predictable)
- N (Aluminum): 200-400% of steel life (soft, but BUE risk)
- S (Superalloy): 15-30% of steel life (extreme thermal load)
- H (Hardened >45HRc): 20-40% of steel life

Return JSON:
{
  "estimatedLifeMinutes": { "min": number, "max": number, "typical": number },
  "estimatedParts": { "min": number, "max": number, "typical": number },
  "costPerPart": {
    "toolCostPerPart": "string",
    "machineTimePerPart": "string",
    "totalEstimate": "string"
  },
  "lifeFactors": [{"factor": "string", "impact": "positive|negative|neutral", "detail": "string"}],
  "optimizationSuggestions": ["string"],
  "wearPattern": "flank|crater|notch|BUE|chipping",
  "regrindPossible": boolean,
  "confidence": "high|medium|low",
  "assumptions": ["string"]
}`

export interface ToolLifePrediction {
  estimatedLifeMinutes: { min: number; max: number; typical: number }
  estimatedParts: { min: number; max: number; typical: number }
  costPerPart: {
    toolCostPerPart: string
    machineTimePerPart: string
    totalEstimate: string
  }
  lifeFactors: Array<{ factor: string; impact: "positive" | "negative" | "neutral"; detail: string }>
  optimizationSuggestions: string[]
  wearPattern: string
  regrindPossible: boolean
  confidence: "high" | "medium" | "low"
  assumptions: string[]
  modelUsed: string
}

export async function predictToolLife(input: {
  material: string
  hardness?: string
  toolType: string
  diameter?: number
  fluteCount?: number
  coating?: string
  vc?: number
  fz?: number
  ap?: number
  ae?: number
  coolantType?: string
  cycleTimePerPart?: number
  toolPrice?: number
}): Promise<ToolLifePrediction> {
  const provider = createGrokProvider()
  const lines = [
    `Material: ${input.material}`,
    input.hardness ? `Hardness: ${input.hardness}` : null,
    `Tool: ${input.toolType}`,
    input.diameter ? `Diameter: ${input.diameter}mm` : null,
    input.fluteCount ? `Flutes: ${input.fluteCount}` : null,
    input.coating ? `Coating: ${input.coating}` : null,
    input.vc ? `Cutting Speed (Vc): ${input.vc} m/min` : null,
    input.fz ? `Feed per tooth (fz): ${input.fz} mm/tooth` : null,
    input.ap ? `Axial depth (ap): ${input.ap}mm` : null,
    input.ae ? `Radial depth (ae): ${input.ae}mm` : null,
    input.coolantType ? `Coolant: ${input.coolantType}` : null,
    input.cycleTimePerPart ? `Cycle time per part: ${input.cycleTimePerPart} min` : null,
    input.toolPrice ? `Tool price: ${input.toolPrice} KRW` : null,
  ].filter(Boolean).join("\n")

  try {
    const result = await provider.complete(
      SYSTEM_PROMPT,
      [{ role: "user", content: lines }],
      1500,
      DEFAULT_MODEL,
      "tool-life-predictor"
    )

    const parsed = JSON.parse(result) as ToolLifePrediction
    return { ...parsed, modelUsed: DEFAULT_MODEL }
  } catch {
    return {
      estimatedLifeMinutes: { min: 0, max: 0, typical: 0 },
      estimatedParts: { min: 0, max: 0, typical: 0 },
      costPerPart: { toolCostPerPart: "-", machineTimePerPart: "-", totalEstimate: "-" },
      lifeFactors: [],
      optimizationSuggestions: [],
      wearPattern: "unknown",
      regrindPossible: false,
      confidence: "low",
      assumptions: ["Insufficient data for prediction"],
      modelUsed: DEFAULT_MODEL,
    }
  }
}
