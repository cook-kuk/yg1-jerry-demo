/**
 * Safe Summary Generator
 * Generates deterministic summaries from real data — no hallucination.
 * LLM summary is optional and layered on top.
 */

import type { RecommendationResult, ScoredProduct, RecommendationInput } from "@/lib/recommendation/domain/types"

// ── Current language (set by serve-engine before calling) ────
let _summaryLanguage: "ko" | "en" = "en"
export function setSummaryLanguage(lang: "ko" | "en") { _summaryLanguage = lang }

function t(ko: string, en: string): string { return _summaryLanguage === "ko" ? ko : en }

function formatDiameter(mm: number | null): string {
  if (mm === null) return t("직경 미정", "diameter TBD")
  return `φ${mm}mm`
}

function formatStock(status: string, total: number | null): string {
  if (status === "instock") return total !== null ? t(`재고 ${total}개 (즉시 출하)`, `${total} in stock (immediate)`) : t("재고 있음", "In stock")
  if (status === "limited") return total !== null ? t(`재고 ${total}개 (소량)`, `${total} in stock (limited)`) : t("소량 재고", "Limited stock")
  if (status === "outofstock") return t("재고 없음", "Out of stock")
  return t("재고 정보 없음", "Stock info N/A")
}

function formatLeadTime(days: number | null): string {
  if (days === null) return t("납기 정보 없음", "Lead time N/A")
  if (days === 0) return t("즉시 출하", "Immediate shipment")
  return t(`표준 납기 ${days}일`, `Standard lead time ${days} days`)
}

export function buildDeterministicSummary(result: RecommendationResult): string {
  const { status, query, primaryProduct, alternatives, warnings, totalCandidatesConsidered } = result

  if (status === "none") {
    const hasCandidatePool = totalCandidatesConsidered > 0 || !!primaryProduct || alternatives.length > 0
    if (hasCandidatePool) {
      return query.diameterMm
        ? t(
            `조건에 완전히 맞는 제품은 없지만, ${formatDiameter(query.diameterMm)} 기준으로 검토해볼 만한 유사 후보 ${totalCandidatesConsidered}개를 찾았습니다.`,
            `No exact match, but found ${totalCandidatesConsidered} similar candidates near ${formatDiameter(query.diameterMm)}. Try reviewing current candidates or adjusting conditions.`
          )
        : t(
            `조건에 완전히 맞는 제품은 없지만, 검토해볼 만한 유사 후보 ${totalCandidatesConsidered}개를 찾았습니다.`,
            `No exact match, but found ${totalCandidatesConsidered} similar candidates. Try reviewing or adjusting conditions.`
          )
    }
    return t(
      "현재 조건으로는 맞는 제품을 찾지 못했습니다. 직경이나 소재 조건을 조정해보세요.",
      "No products found for current conditions. Try adjusting diameter or material."
    )
  }

  if (!primaryProduct) return t("추천 결과가 없습니다.", "No recommendation results.")

  const p = primaryProduct.product
  const leadingReasonParts: string[] = []
  if (p.toolSubtype) leadingReasonParts.push(`${p.toolSubtype}`)
  if (p.fluteCount !== null) leadingReasonParts.push(t(`${p.fluteCount}날`, `${p.fluteCount}F`))
  if (p.diameterMm !== null) leadingReasonParts.push(formatDiameter(p.diameterMm))

  const firstSentence = status === "exact"
    ? t(
        `이 조건이면 ${p.displayCode}${p.seriesName ? ` (${p.seriesName})` : ""}를 먼저 보시면 됩니다.`,
        `For these conditions, ${p.displayCode}${p.seriesName ? ` (${p.seriesName})` : ""} is the top recommendation.`
      )
    : t(
        `가장 가까운 후보로는 ${p.displayCode}${p.seriesName ? ` (${p.seriesName})` : ""}를 먼저 검토해보시면 됩니다.`,
        `The closest match is ${p.displayCode}${p.seriesName ? ` (${p.seriesName})` : ""}.`
      )

  const secondSentence = leadingReasonParts.length > 0
    ? t(
        `${leadingReasonParts.join(", ")} 기준에 잘 맞고${p.coating ? `, 코팅은 ${p.coating}` : ""}${p.materialTags.length > 0 ? `으로 ${p.materialTags.map(tag => `${tag}군`).join(", ")} 소재 대응 범위를 확인할 수 있습니다` : " 선택 기준을 무난하게 충족합니다"}.`,
        `It matches well on ${leadingReasonParts.join(", ")}${p.coating ? `, with ${p.coating} coating` : ""}${p.materialTags.length > 0 ? `, covering ${p.materialTags.join(", ")} material groups` : ""}.`
      )
    : p.coating
      ? t(`코팅은 ${p.coating} 기준으로 확인되며, 현재 조건에 맞는 우선 후보입니다.`, `${p.coating} coating confirmed. This is the top candidate for current conditions.`)
      : t("현재 조건에 맞는 우선 후보입니다.", "This is the top candidate for current conditions.")

  const tailParts: string[] = []
  const stockText = formatStock(primaryProduct.stockStatus, primaryProduct.totalStock)
  const leadTimeText = formatLeadTime(primaryProduct.minLeadTimeDays)
  const noStock = _summaryLanguage === "ko" ? "재고 정보 없음" : "Stock info N/A"
  const noLead = _summaryLanguage === "ko" ? "납기 정보 없음" : "Lead time N/A"
  if (stockText !== noStock || leadTimeText !== noLead) {
    tailParts.push([stockText, leadTimeText].filter(text => text !== noStock && text !== noLead).join(", "))
  }
  if (warnings.length > 0) {
    tailParts.push(warnings[0])
  } else if (alternatives.length > 0) {
    tailParts.push(t(
      `대안 ${alternatives.length}개도 함께 확인하시면 좋겠습니다.`,
      `${alternatives.length} alternative(s) also available for review.`
    ))
  }

  return [firstSentence, secondSentence, ...tailParts].filter(Boolean).join(" ")
}

export function buildRationale(
  primary: ScoredProduct,
  input: RecommendationInput
): string[] {
  const rationale: string[] = []
  const sb = primary.scoreBreakdown
  if (sb.diameter.score > 0) rationale.push(sb.diameter.detail)
  if (sb.flutes.score > 0) rationale.push(sb.flutes.detail)
  if (sb.materialTag.score > 0) rationale.push(sb.materialTag.detail)
  if (sb.operation.score > 0) rationale.push(sb.operation.detail)
  if (sb.coating.score > 0) rationale.push(sb.coating.detail)
  return rationale
}

export function buildWarnings(
  primary: ScoredProduct,
  input: RecommendationInput
): string[] {
  const warnings: string[] = []
  const sb = primary.scoreBreakdown
  if (sb.diameter.score === 0 && input.diameterMm) {
    warnings.push(t(
      `직경 ${input.diameterMm}mm와 정확히 일치하는 제품은 없습니다. 가장 가까운 후보입니다.`,
      `No exact match for ${input.diameterMm}mm diameter. This is the closest candidate.`
    ))
  }
  if (sb.materialTag.score === 0 && input.material) {
    warnings.push(t(
      `${input.material} 소재에 대한 적합성 데이터가 부족합니다.`,
      `Compatibility data for ${input.material} material is insufficient.`
    ))
  }
  return warnings
}
