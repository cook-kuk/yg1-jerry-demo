/**
 * Troubleshooting Agent
 *
 * Diagnoses machining problems (chatter, poor surface finish, short tool life,
 * chip issues, breakage) and recommends corrective actions.
 * Model: DEFAULT_MODEL
 */

import { DEFAULT_MODEL, createGrokProvider } from "@/lib/llm/provider"


const SYSTEM_PROMPT = `You are an expert machining troubleshooter specializing in cutting tool problems.

Given a problem description, diagnose the root cause and recommend solutions.

Common problem categories:
1. **Chatter/Vibration**: Tool deflection, wrong speed, insufficient rigidity, resonance
2. **Poor Surface Finish**: Wrong parameters, tool wear, BUE, insufficient rigidity
3. **Short Tool Life**: Excessive heat, wrong coating, too aggressive parameters, wrong material grade
4. **Chip Issues**: Long stringy chips (reduce fz, increase speed), chip packing (fewer flutes, more coolant)
5. **Tool Breakage**: Excessive load, incorrect entry, chip recutting, insufficient coolant
6. **Built-Up Edge (BUE)**: Too low speed (increase Vc), wrong coating (use DLC/TiN), use coolant
7. **Work Hardening**: Stainless/superalloy — maintain minimum chip thickness, avoid dwelling

For each diagnosis, consider:
- The specific material being cut (ISO P/M/K/N/S/H behavior)
- Tool geometry (flute count, helix angle, coating)
- Machine setup (rigidity, coolant, clamping)

Return JSON:
{
  "diagnosis": "string - root cause analysis",
  "severity": "critical|warning|info",
  "causes": [{"cause": "string", "likelihood": "high|medium|low"}],
  "solutions": [{"action": "string", "priority": 1, "impact": "high|medium|low"}],
  "parameterAdjustments": {
    "speed": "increase|decrease|maintain|N/A",
    "feed": "increase|decrease|maintain|N/A",
    "depth": "increase|decrease|maintain|N/A",
    "coolant": "string recommendation"
  },
  "toolChangeRecommendation": "string|null - suggest different tool if needed",
  "preventionTips": ["tip1", "tip2"]
}`

export interface TroubleshootingResult {
  diagnosis: string
  severity: "critical" | "warning" | "info"
  causes: Array<{ cause: string; likelihood: "high" | "medium" | "low" }>
  solutions: Array<{ action: string; priority: number; impact: "high" | "medium" | "low" }>
  parameterAdjustments: {
    speed: string
    feed: string
    depth: string
    coolant: string
  }
  toolChangeRecommendation: string | null
  preventionTips: string[]
  modelUsed: string
}

export async function diagnoseMachiningProblem(input: {
  problem: string
  material?: string
  toolType?: string
  currentConditions?: string
  symptoms?: string[]
}): Promise<TroubleshootingResult> {
  const provider = createGrokProvider()
  const query = [
    `Problem: ${input.problem}`,
    input.material ? `Material: ${input.material}` : null,
    input.toolType ? `Tool: ${input.toolType}` : null,
    input.currentConditions ? `Current Conditions: ${input.currentConditions}` : null,
    input.symptoms?.length ? `Symptoms: ${input.symptoms.join(", ")}` : null,
  ].filter(Boolean).join("\n")

  try {
    const result = await provider.complete(
      SYSTEM_PROMPT,
      [{ role: "user", content: query }],
      1500,
      DEFAULT_MODEL,
      "troubleshooting"
    )

    const parsed = JSON.parse(result) as TroubleshootingResult
    return { ...parsed, modelUsed: DEFAULT_MODEL }
  } catch {
    return {
      diagnosis: "Unable to diagnose. Please describe the problem with material and tool information.",
      severity: "info",
      causes: [],
      solutions: [],
      parameterAdjustments: { speed: "N/A", feed: "N/A", depth: "N/A", coolant: "N/A" },
      toolChangeRecommendation: null,
      preventionTips: [],
      modelUsed: DEFAULT_MODEL,
    }
  }
}
