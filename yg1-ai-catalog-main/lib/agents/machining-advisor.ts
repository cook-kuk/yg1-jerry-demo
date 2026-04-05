/**
 * Machining Advisor Agent
 *
 * Expert cutting strategy advisor for material/tool/operation combinations.
 * Model: DEFAULT_MODEL (openai/gpt-oss-120b)
 */

import { DEFAULT_MODEL, createGrokProvider, type LLMProvider } from "@/lib/llm/provider"


const SYSTEM_PROMPT = `You are a senior machining process engineer with 25+ years of experience in CNC cutting tool applications.

Given a machining scenario (material, tool, operation), provide expert advice including:

1. **Recommended Strategy**: Overall approach (conventional vs climb milling, HSM, trochoidal, etc.)
2. **Starting Parameters**: Vc (m/min), fz (mm/tooth), ap (mm), ae (mm)
3. **Optimization Tips**: How to improve tool life, surface finish, or productivity
4. **Risk Warnings**: Potential issues (chatter, built-up edge, work hardening, chip evacuation)
5. **Coolant Strategy**: Dry, MQL, flood, through-tool — with reasoning

Base your advice on ISO material classifications:
- P (Steel): Moderate speeds, watch for BUE at low speeds
- M (Stainless): Lower speeds than P, sharp edges, avoid work hardening
- K (Cast Iron): Short chips, abrasive wear, can go dry
- N (Aluminum): Very high speeds, DLC/uncoated, watch for welding
- S (Superalloy/Ti): Very low speeds, high-pressure coolant mandatory
- H (Hardened Steel): CBN or coated carbide, light cuts, high rigidity

Return structured JSON:
{
  "strategy": "string - overall machining strategy",
  "parameters": {
    "vc_range": "string - cutting speed range",
    "fz_range": "string - feed per tooth range",
    "ap_range": "string - axial depth range",
    "ae_range": "string - radial depth range",
    "rpm_example": "string - example RPM for given diameter"
  },
  "optimization": ["tip1", "tip2", ...],
  "risks": ["risk1", "risk2", ...],
  "coolant": "string - coolant recommendation",
  "confidence": "high|medium|low"
}`

export interface MachiningAdvice {
  strategy: string
  parameters: {
    vc_range: string
    fz_range: string
    ap_range: string
    ae_range: string
    rpm_example: string
  }
  optimization: string[]
  risks: string[]
  coolant: string
  confidence: "high" | "medium" | "low"
  modelUsed: string
}

export async function getMachiningAdvice(input: {
  material: string
  toolType: string
  diameter?: number
  operation?: string
  fluteCount?: number
  coating?: string
  machineType?: string
}): Promise<MachiningAdvice> {
  const provider = createGrokProvider()
  const query = [
    `Material: ${input.material}`,
    `Tool: ${input.toolType}`,
    input.diameter ? `Diameter: ${input.diameter}mm` : null,
    input.operation ? `Operation: ${input.operation}` : null,
    input.fluteCount ? `Flutes: ${input.fluteCount}` : null,
    input.coating ? `Coating: ${input.coating}` : null,
    input.machineType ? `Machine: ${input.machineType}` : null,
  ].filter(Boolean).join("\n")

  try {
    const result = await provider.complete(
      SYSTEM_PROMPT,
      [{ role: "user", content: query }],
      1500,
      DEFAULT_MODEL,
      "machining-advisor"
    )

    const parsed = JSON.parse(result) as MachiningAdvice
    return { ...parsed, modelUsed: DEFAULT_MODEL }
  } catch {
    return {
      strategy: "Unable to generate advice. Please provide material and tool type.",
      parameters: { vc_range: "-", fz_range: "-", ap_range: "-", ae_range: "-", rpm_example: "-" },
      optimization: [],
      risks: [],
      coolant: "Consult catalog",
      confidence: "low",
      modelUsed: DEFAULT_MODEL,
    }
  }
}
