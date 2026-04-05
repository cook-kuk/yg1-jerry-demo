/**
 * Quote Assistant Agent
 *
 * Assists in generating quote drafts with appropriate pricing terms,
 * delivery estimates, and professional formatting based on customer
 * profile, order volume, and product selection.
 * Model: DEFAULT_MODEL
 */

import { DEFAULT_MODEL, createGrokProvider } from "@/lib/llm/provider"
import { getLLMResponseLanguage } from "@/lib/llm/provider"


const SYSTEM_PROMPT = `You are YG-1's quote drafting assistant. Help sales representatives create professional quotations.

Your responsibilities:
1. Structure the quote based on products, quantities, and customer type
2. Suggest appropriate tone and terms based on customer relationship
3. Flag potential issues (MOQ, lead time, special pricing approval needed)
4. Generate bilingual (Korean/English) quote body text

Pricing rules (internal reference):
- Standard list price: Use as-is for new customers
- Volume discount: 5-15% for orders >500 units (needs manager approval >10%)
- Strategic account: Up to 20% (needs director approval)
- Price type "estimated": Add disclaimer about final price confirmation
- Lead time "estimated": Add buffer (+3-5 business days)

Return JSON:
{
  "quoteBody": "string - formatted quote text",
  "tone": "formal|concise|friendly",
  "lineItems": [{
    "product": "string",
    "quantity": number,
    "unitPrice": "string",
    "priceType": "confirmed|estimated",
    "subtotal": "string",
    "leadTime": "string",
    "notes": "string|null"
  }],
  "totalAmount": "string",
  "discountApplied": "string|null",
  "approvalRequired": boolean,
  "approvalReason": "string|null",
  "deliveryTerms": "string",
  "paymentTerms": "string",
  "validityPeriod": "string",
  "warnings": ["string"],
  "followUpSuggestions": ["string"]
}`

export interface QuoteDraft {
  quoteBody: string
  tone: "formal" | "concise" | "friendly"
  lineItems: Array<{
    product: string
    quantity: number
    unitPrice: string
    priceType: "confirmed" | "estimated"
    subtotal: string
    leadTime: string
    notes: string | null
  }>
  totalAmount: string
  discountApplied: string | null
  approvalRequired: boolean
  approvalReason: string | null
  deliveryTerms: string
  paymentTerms: string
  validityPeriod: string
  warnings: string[]
  followUpSuggestions: string[]
  modelUsed: string
}

export async function generateQuoteDraft(input: {
  customerName: string
  customerType: "new" | "existing" | "strategic"
  products: Array<{
    name: string
    code: string
    quantity: number
    unitPrice?: number
    priceType?: "confirmed" | "estimated"
    leadTime?: string
  }>
  tone?: "formal" | "concise" | "friendly"
  specialRequirements?: string
  urgency?: "normal" | "urgent"
}): Promise<QuoteDraft> {
  const provider = createGrokProvider()
  const lang = getLLMResponseLanguage()

  const langInstruction = lang === "ko"
    ? "견적서 본문을 한국어로 작성하세요."
    : "Write the quote body in English."

  const productLines = input.products.map(p =>
    `- ${p.name} (${p.code}): ${p.quantity}ea` +
    (p.unitPrice ? ` @ ${p.unitPrice.toLocaleString()} KRW` : "") +
    (p.priceType ? ` [${p.priceType}]` : "") +
    (p.leadTime ? ` / Lead: ${p.leadTime}` : "")
  ).join("\n")

  const query = [
    `Customer: ${input.customerName} (${input.customerType})`,
    `Tone: ${input.tone || "formal"}`,
    `Products:\n${productLines}`,
    input.specialRequirements ? `Special Requirements: ${input.specialRequirements}` : null,
    input.urgency === "urgent" ? "URGENT ORDER - expedite delivery" : null,
    langInstruction,
  ].filter(Boolean).join("\n")

  try {
    const result = await provider.complete(
      SYSTEM_PROMPT,
      [{ role: "user", content: query }],
      2000,
      DEFAULT_MODEL,
      "quote-assistant"
    )

    const parsed = JSON.parse(result) as QuoteDraft
    return { ...parsed, modelUsed: DEFAULT_MODEL }
  } catch {
    return {
      quoteBody: "Quote generation failed. Please fill in manually.",
      tone: input.tone || "formal",
      lineItems: input.products.map(p => ({
        product: p.name,
        quantity: p.quantity,
        unitPrice: p.unitPrice ? `${p.unitPrice.toLocaleString()} KRW` : "TBD",
        priceType: p.priceType || "estimated",
        subtotal: p.unitPrice ? `${(p.unitPrice * p.quantity).toLocaleString()} KRW` : "TBD",
        leadTime: p.leadTime || "TBD",
        notes: null,
      })),
      totalAmount: "TBD",
      discountApplied: null,
      approvalRequired: false,
      approvalReason: null,
      deliveryTerms: "TBD",
      paymentTerms: "TBD",
      validityPeriod: "30 days",
      warnings: ["Auto-generation failed — manual review required"],
      followUpSuggestions: [],
      modelUsed: DEFAULT_MODEL,
    }
  }
}
