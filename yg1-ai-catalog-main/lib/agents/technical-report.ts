/**
 * Technical Report Generator Agent
 *
 * Generates structured technical reports for escalation cases,
 * product evaluations, and customer technical proposals.
 * Model: DEFAULT_MODEL
 */

import { DEFAULT_MODEL, createGrokProvider } from "@/lib/llm/provider"
import { getLLMResponseLanguage } from "@/lib/llm/provider"


const SYSTEM_PROMPT = `You are a technical documentation specialist for YG-1 cutting tools.

Generate professional technical reports. Match the language of the input.

Report types:
1. **Escalation Report**: For specialist review cases — summarize customer need, AI recommendation, risk assessment, suggested action
2. **Product Evaluation**: Compare multiple products for a specific application — specs, pros/cons, recommendation
3. **Customer Proposal**: Technical proposal for customer — application analysis, recommended tools, expected performance

Report structure:
{
  "reportType": "escalation|evaluation|proposal",
  "title": "string",
  "summary": "string - 2-3 sentence executive summary",
  "sections": [
    {
      "heading": "string",
      "content": "string - markdown formatted",
      "data": {} // optional structured data (tables, comparisons)
    }
  ],
  "conclusion": "string",
  "actionItems": [{"item": "string", "assignee": "string", "priority": "high|medium|low"}],
  "generatedAt": "ISO date string"
}`

export interface TechnicalReport {
  reportType: "escalation" | "evaluation" | "proposal"
  title: string
  summary: string
  sections: Array<{
    heading: string
    content: string
    data?: Record<string, unknown>
  }>
  conclusion: string
  actionItems: Array<{ item: string; assignee: string; priority: "high" | "medium" | "low" }>
  generatedAt: string
  modelUsed: string
}

export async function generateTechnicalReport(input: {
  type: "escalation" | "evaluation" | "proposal"
  context: string
  products?: Array<{ name: string; code: string; specs?: string }>
  customerName?: string
  application?: string
  requirements?: string[]
}): Promise<TechnicalReport> {
  const provider = createGrokProvider()
  const lang = getLLMResponseLanguage()

  const langInstruction = lang === "ko"
    ? "반드시 한국어로 리포트를 작성하세요."
    : "Write the report in English."

  const query = [
    `Report Type: ${input.type}`,
    `Context: ${input.context}`,
    input.customerName ? `Customer: ${input.customerName}` : null,
    input.application ? `Application: ${input.application}` : null,
    input.requirements?.length ? `Requirements:\n${input.requirements.map(r => `- ${r}`).join("\n")}` : null,
    input.products?.length ? `Products:\n${input.products.map(p => `- ${p.name} (${p.code}) ${p.specs || ""}`).join("\n")}` : null,
    `\n${langInstruction}`,
  ].filter(Boolean).join("\n")

  try {
    const result = await provider.complete(
      SYSTEM_PROMPT,
      [{ role: "user", content: query }],
      3000,
      DEFAULT_MODEL,
      "technical-report"
    )

    const parsed = JSON.parse(result) as TechnicalReport
    return { ...parsed, generatedAt: new Date().toISOString(), modelUsed: DEFAULT_MODEL }
  } catch {
    return {
      reportType: input.type,
      title: "Report Generation Failed",
      summary: "Unable to generate report. Please provide more context.",
      sections: [],
      conclusion: "",
      actionItems: [],
      generatedAt: new Date().toISOString(),
      modelUsed: DEFAULT_MODEL,
    }
  }
}
