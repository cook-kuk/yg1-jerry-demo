/**
 * Recommendation Explanation Builder
 * Builds structured explanations from ScoredProduct + evidence data.
 * Every fact comes from canonical data — never generated.
 * Supports bilingual output (ko/en) via getLLMResponseLanguage().
 */

import type {
  EvidenceSummary,
  MatchedFact,
  RecommendationExplanation,
  RecommendationInput,
  ScoreBreakdown,
  ScoredProduct,
  SupportingEvidence,
  UnmatchedFact,
} from "@/lib/recommendation/domain/types"
import { resolveMaterialTag, getMaterialDisplay } from "@/lib/recommendation/domain/material-resolver"
import { getMaterialDisplayValue } from "@/lib/recommendation/shared/intake-localization"
import { getLLMResponseLanguage } from "@/lib/llm/provider"

function t(ko: string, en: string): string { return getLLMResponseLanguage() === "ko" ? ko : en }

export function buildExplanation(
  scored: ScoredProduct,
  input: RecommendationInput,
  evidenceSummary: EvidenceSummary | null
): RecommendationExplanation {
  const p = scored.product
  const breakdown = scored.scoreBreakdown
  const matchedFacts = buildMatchedFacts(scored, input, breakdown)
  const unmatchedFacts = buildUnmatchedFacts(scored, input, breakdown)
  const supportingEvidence = buildSupportingEvidence(scored, evidenceSummary)
  const warnings = buildExplanationWarnings(scored, input, evidenceSummary)
  const summaryText = buildExplanationSummary(matchedFacts, unmatchedFacts, supportingEvidence, scored)

  return {
    productCode: p.normalizedCode,
    displayCode: p.displayCode,
    matchPct: breakdown?.matchPct ?? 0,
    matchStatus: scored.matchStatus,
    matchedFacts,
    unmatchedFacts,
    supportingEvidence,
    warnings,
    summaryText,
  }
}

function buildMatchedFacts(scored: ScoredProduct, input: RecommendationInput, breakdown: ScoreBreakdown | null): MatchedFact[] {
  const facts: MatchedFact[] = []
  const p = scored.product
  if (!breakdown) return facts

  if (input.diameterMm && p.diameterMm !== null) {
    const diff = Math.abs(p.diameterMm - input.diameterMm)
    if (diff <= 2) {
      facts.push({
        field: "diameter",
        label: t("직경", "Diameter"),
        requestedValue: `${input.diameterMm}mm`,
        productValue: `${p.diameterMm}mm`,
        matchType: diff === 0 ? "exact" : diff <= 0.5 ? "close" : "partial",
        score: breakdown.diameter.score,
        maxScore: breakdown.diameter.max,
      })
    }
  }

  if (input.material) {
    const tag = resolveMaterialTag(input.material)
    if (tag && p.materialTags.includes(tag)) {
      const display = getMaterialDisplay(tag)
      const lang = getLLMResponseLanguage()
      facts.push({
        field: "materialTag",
        label: t("소재군", "Material"),
        requestedValue: `${getMaterialDisplayValue(input.material, lang)} (${tag})`,
        productValue: `${tag} (${lang === "ko" ? display.ko : display.en})`,
        matchType: "exact",
        score: breakdown.materialTag.score,
        maxScore: breakdown.materialTag.max,
      })
    }
  }

  if (input.flutePreference && p.fluteCount === input.flutePreference) {
    facts.push({
      field: "fluteCount",
      label: t("날 수", "Flutes"),
      requestedValue: `${input.flutePreference}${t("날", "F")}`,
      productValue: `${p.fluteCount}${t("날", "F")}`,
      matchType: "exact",
      score: breakdown.flutes.score,
      maxScore: breakdown.flutes.max,
    })
  }

  if (input.coatingPreference && p.coating?.toLowerCase().includes(input.coatingPreference.toLowerCase())) {
    facts.push({
      field: "coating",
      label: t("코팅", "Coating"),
      requestedValue: input.coatingPreference,
      productValue: p.coating!,
      matchType: "exact",
      score: breakdown.coating.score,
      maxScore: breakdown.coating.max,
    })
  }

  if (breakdown.operation.score > 0 && input.operationType) {
    facts.push({
      field: "operation",
      label: t("가공 방식", "Operation"),
      requestedValue: input.operationType,
      productValue: p.applicationShapes.join(", ") || t("정보 없음", "N/A"),
      matchType: breakdown.operation.score === breakdown.operation.max ? "exact" : "partial",
      score: breakdown.operation.score,
      maxScore: breakdown.operation.max,
    })
  }

  return facts
}

function buildUnmatchedFacts(scored: ScoredProduct, input: RecommendationInput, breakdown: ScoreBreakdown | null): UnmatchedFact[] {
  const facts: UnmatchedFact[] = []
  const p = scored.product
  if (!breakdown) return facts

  if (input.diameterMm && p.diameterMm !== null) {
    const diff = Math.abs(p.diameterMm - input.diameterMm)
    if (diff > 2) {
      facts.push({
        field: "diameter", label: t("직경", "Diameter"),
        requestedValue: `${input.diameterMm}mm`, productValue: `${p.diameterMm}mm`,
        reason: t(`요청 직경과 ${diff.toFixed(1)}mm 차이 (허용 범위 초과)`, `${diff.toFixed(1)}mm difference from requested (exceeds tolerance)`),
        impact: "critical",
      })
    }
  } else if (input.diameterMm && p.diameterMm === null) {
    facts.push({
      field: "diameter", label: t("직경", "Diameter"),
      requestedValue: `${input.diameterMm}mm`, productValue: null,
      reason: t("제품 직경 정보 없음", "Product diameter info N/A"),
      impact: "moderate",
    })
  }

  if (input.material) {
    const tag = resolveMaterialTag(input.material)
    if (tag && !p.materialTags.includes(tag)) {
      const lang = getLLMResponseLanguage()
      facts.push({
        field: "materialTag", label: t("소재군", "Material"),
        requestedValue: `${getMaterialDisplayValue(input.material, lang)} (${tag})`,
        productValue: p.materialTags.length > 0 ? p.materialTags.join(", ") : null,
        reason: t(`${tag}군 소재에 대한 적합성 미확인`, `Compatibility with ${tag} group not confirmed`),
        impact: "critical",
      })
    }
  }

  if (input.flutePreference && p.fluteCount !== null && p.fluteCount !== input.flutePreference) {
    facts.push({
      field: "fluteCount", label: t("날 수", "Flutes"),
      requestedValue: `${input.flutePreference}${t("날", "F")}`,
      productValue: `${p.fluteCount}${t("날", "F")}`,
      reason: t(`요청 ${input.flutePreference}날 vs 제품 ${p.fluteCount}날`, `Requested ${input.flutePreference}F vs product ${p.fluteCount}F`),
      impact: "moderate",
    })
  }

  if (input.coatingPreference && p.coating && !p.coating.toLowerCase().includes(input.coatingPreference.toLowerCase())) {
    facts.push({
      field: "coating", label: t("코팅", "Coating"),
      requestedValue: input.coatingPreference, productValue: p.coating,
      reason: t(`요청 코팅 (${input.coatingPreference})과 제품 코팅 (${p.coating}) 불일치`, `Requested (${input.coatingPreference}) vs product (${p.coating}) mismatch`),
      impact: "minor",
    })
  }

  return facts
}

function buildSupportingEvidence(scored: ScoredProduct, evidenceSummary: EvidenceSummary | null): SupportingEvidence[] {
  const evidence: SupportingEvidence[] = []

  const sourceLabel = scored.product.rawSourceFile === "mock-data.ts"
    ? "YG-1 Product DB"
    : scored.product.rawSourceFile.replace("raw_catalog.", "").replace("prod_edp", "YG-1 Product DB")

  evidence.push({
    type: "catalog_spec",
    summary: t(
      `${sourceLabel} 카탈로그 데이터 (신뢰도: ${scored.product.sourceConfidence ?? "unknown"})`,
      `${sourceLabel} catalog data (confidence: ${scored.product.sourceConfidence ?? "unknown"})`
    ),
    conditions: null,
    confidence: scored.product.dataCompletenessScore,
    source: scored.product.rawSourceFile,
    sourceCount: 1,
  })

  if (evidenceSummary && evidenceSummary.chunks.length > 0) {
    evidence.push({
      type: "cutting_condition",
      summary: t(
        `절삭조건 ${evidenceSummary.sourceCount}건 (신뢰도: ${Math.round(evidenceSummary.bestConfidence * 100)}%)`,
        `${evidenceSummary.sourceCount} cutting condition(s) (confidence: ${Math.round(evidenceSummary.bestConfidence * 100)}%)`
      ),
      conditions: evidenceSummary.bestCondition,
      confidence: evidenceSummary.bestConfidence,
      source: evidenceSummary.chunks[0]?.sourceFile ?? "unknown",
      sourceCount: evidenceSummary.sourceCount,
    })
  }

  if (scored.inventory.length > 0) {
    evidence.push({
      type: "inventory",
      summary: t(`재고 정보 ${scored.inventory.length}건 (${scored.stockStatus})`, `${scored.inventory.length} stock record(s) (${scored.stockStatus})`),
      conditions: null, confidence: 1.0, source: "inventory-db", sourceCount: scored.inventory.length,
    })
  }

  if (scored.leadTimes.length > 0) {
    const minLT = scored.minLeadTimeDays
    evidence.push({
      type: "lead_time",
      summary: t(`납기 정보 ${scored.leadTimes.length}건 (최소 ${minLT ?? "?"}일)`, `${scored.leadTimes.length} lead time record(s) (min ${minLT ?? "?"} days)`),
      conditions: null, confidence: 1.0, source: "lead-time-db", sourceCount: scored.leadTimes.length,
    })
  }

  return evidence
}

function buildExplanationWarnings(scored: ScoredProduct, input: RecommendationInput, evidenceSummary: EvidenceSummary | null): string[] {
  const warnings: string[] = []
  if (scored.matchStatus === "approximate") warnings.push(t("정확 일치 없음 — 근사 후보입니다", "No exact match — approximate candidate"))
  if (scored.product.dataCompletenessScore < 0.5) warnings.push(t("제품 데이터 불완전 (일부 스펙 누락)", "Incomplete product data (some specs missing)"))
  if (scored.stockStatus === "outofstock") warnings.push(t("현재 재고 없음", "Currently out of stock"))
  if (scored.stockStatus === "unknown") warnings.push(t("재고 정보 확인 불가", "Stock info unavailable"))
  if (!evidenceSummary || evidenceSummary.chunks.length === 0) warnings.push(t("절삭조건 데이터 없음 — 카탈로그에서 별도 확인 필요", "No cutting condition data — check catalog separately"))
  if (evidenceSummary && evidenceSummary.bestConfidence < 0.7) warnings.push(t(`절삭조건 신뢰도 낮음 (${Math.round(evidenceSummary.bestConfidence * 100)}%)`, `Low cutting condition confidence (${Math.round(evidenceSummary.bestConfidence * 100)}%)`))
  if (!input.material) warnings.push(t("소재 미지정 — 소재 적합성 미확인", "Material not specified — compatibility not verified"))
  return warnings
}

function buildExplanationSummary(matched: MatchedFact[], unmatched: UnmatchedFact[], evidence: SupportingEvidence[], scored: ScoredProduct): string {
  const parts: string[] = []
  const matchCount = matched.length
  const unmatchCount = unmatched.filter(f => f.impact === "critical").length

  if (matchCount > 0) {
    const matchLabels = matched.map(f => f.label).join(", ")
    parts.push(t(`${matchLabels} 일치 (${matchCount}개 조건)`, `${matchLabels} match (${matchCount} condition${matchCount > 1 ? "s" : ""})`))
  }
  if (unmatchCount > 0) {
    const unmatchLabels = unmatched.filter(f => f.impact === "critical").map(f => f.label).join(", ")
    parts.push(t(`${unmatchLabels} 불일치 (${unmatchCount}개 주의)`, `${unmatchLabels} mismatch (${unmatchCount} warning${unmatchCount > 1 ? "s" : ""})`))
  }

  const pct = scored.scoreBreakdown?.matchPct ?? 0
  parts.push(t(`매칭률 ${pct}%`, `Match rate ${pct}%`))

  return parts.join(" | ")
}
