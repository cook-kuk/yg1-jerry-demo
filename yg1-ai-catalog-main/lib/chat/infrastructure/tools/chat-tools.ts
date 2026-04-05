import OpenAI from "openai"

import { createOpenAIMessageWithLogging } from "@/lib/chat/infrastructure/llm/chat-llm"
import { resolveMaterialTag } from "@/lib/chat/domain/material-resolver"
import { logRuntimeError } from "@/lib/chat/infrastructure/runtime/chat-runtime-log"
import {
  CompetitorRepo,
  EvidenceRepo,
  ProductRepo,
} from "@/lib/chat/infrastructure/repositories/chat-repositories"
import type { AppliedFilter, CanonicalProduct, RecommendationInput } from "@/lib/chat/domain/types"
import { resolveYG1Query, buildNotFoundResponse } from "@/lib/knowledge/knowledge-router"
import { ragSearch } from "@/lib/rag/rag-pipeline"
import { getMachiningAdvice } from "@/lib/agents/machining-advisor"
import { diagnoseMachiningProblem } from "@/lib/agents/troubleshooting"
import { predictToolLife } from "@/lib/agents/tool-life-predictor"

export const CHAT_TOOLS: OpenAI.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "search_products",
      description:
        "YG-1 절삭공구 제품을 검색합니다. 기본 10개 반환. 사용자가 '더 보여줘', '전체 보기' 요청하면 show_all=true로 전체 반환.",
      parameters: {
        type: "object" as const,
        properties: {
          material: {
            type: "string",
            description:
              "가공 소재 (한국어/영어/ISO 태그). 예: '스테인리스', 'SUS304', 'aluminum', 'P', 'M'",
          },
          diameter_mm: {
            type: "string",
            description: "공구 직경 (mm). 숫자를 문자열로 전달. 예: '4', '10.5'",
          },
          flute_count: {
            type: "string",
            description: "날수. 숫자를 문자열로 전달. 예: '2', '4'",
          },
          operation_type: {
            type: "string",
            description:
              "가공 방식. 예: '황삭', '정삭', 'slotting', 'side milling', '측면가공'",
          },
          coating: {
            type: "string",
            description: "코팅 종류. 예: 'TiAlN', 'DLC', '무코팅'",
          },
          keyword: {
            type: "string",
            description:
              "일반 키워드 검색 (시리즈명, 특성 등). 예: 'ALU-POWER', 'V7', '고이송'",
          },
          show_all: {
            type: "string",
            description: "전체 결과 반환 시 'true'. 기본 'false'.",
          },
          offset: {
            type: "string",
            description: "결과 시작 위치 (페이징용). 예: '0', '10'.",
          },
          country: {
            type: "string",
            description: "생산국가 필터. 예: 'KOREA', 'USA', 'CHINA'.",
          },
          exclude_country: {
            type: "string",
            description: "제외할 국가. 예: 'KOREA' (한국 제외).",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_product_by_edp",
      description:
        "EDP 제품 코드로 YG-1 절삭공구를 정확 조회합니다. 정확한 제품 1건과 같은 시리즈의 EDP 변형들을 함께 반환합니다.",
      parameters: {
        type: "object" as const,
        properties: {
          edp_code: {
            type: "string",
            description: "EDP 제품 코드. 공백/하이픈이 있어도 됨. 예: 'CE5G60100', 'AG52340'",
          },
        },
        required: ["edp_code"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_product_detail",
      description:
        "특정 제품의 상세 정보를 조회합니다. EDP 코드 또는 시리즈명으로 검색. 모든 EDP 변형 포함.",
      parameters: {
        type: "object" as const,
        properties: {
          product_code: {
            type: "string",
            description: "EDP 제품 코드. 예: 'CE5G60100', 'AG52340'",
          },
          series_name: {
            type: "string",
            description: "시리즈명. 예: 'ALU-POWER HPC', 'V7 Plus A', '4G Mill'",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_cutting_conditions",
      description:
        "절삭조건(Vc, fz, ap, ae)을 조회합니다. 카탈로그 근거 데이터 기반.",
      parameters: {
        type: "object" as const,
        properties: {
          series_name: {
            type: "string",
            description: "시리즈명",
          },
          product_code: {
            type: "string",
            description: "EDP 제품 코드",
          },
          material: {
            type: "string",
            description: "가공 소재 (한국어/영어/ISO 태그)",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_competitor_mapping",
      description:
        "경쟁사 제품에 대응하는 YG-1 대체품을 찾습니다. 파라미터 없이 호출하면 주요 경쟁사의 유사 제품을 자동 검색합니다.",
      parameters: {
        type: "object" as const,
        properties: {
          competitor_name: {
            type: "string",
            description:
              "경쟁사 이름. 예: 'Sandvik', 'Kennametal', '미쓰비시', 'OSG'. 없으면 자동 검색.",
          },
          competitor_product: {
            type: "string",
            description: "경쟁사 제품 코드. 없으면 자동 검색.",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "query_yg1_knowledge",
      description:
        "YG-1 회사/경영 정보만 조회. 공장위치, 영업소, 매출, CEO, 주가, 연혁 등. ⚠️ 절삭조건/가공조건/공구추천/코팅/제품비교 등 기술 질문에는 절대 사용하지 마라 — 그런 질문에는 get_cutting_conditions, get_machining_advice, search_products를 사용.",
      parameters: {
        type: "object" as const,
        properties: {
          query: {
            type: "string",
            description: "YG-1 회사 관련 질문. 예: '익산공장 어디야?', '매출 얼마?', '2대주주 누구?'",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "웹 검색을 수행합니다. 내부 DB에서 제품/절삭조건을 찾지 못했을 때 카탈로그나 기술 자료를 검색하거나, 절삭공구 관련 일반 전문지식 질문에 답하기 위해 사용합니다. 검색 결과는 내부 DB 데이터가 아님을 반드시 명시해야 합니다.",
      parameters: {
        type: "object" as const,
        properties: {
          query: {
            type: "string",
            description:
              "검색어. 예: 'YG-1 ALU-POWER HPC catalog', '엔드밀 황삭 절삭조건 가이드', 'TiAlN vs AlCrN 코팅 비교'",
          },
          search_purpose: {
            type: "string",
            enum: ["product_catalog", "cutting_knowledge", "general_knowledge"],
            description:
              "검색 목적. product_catalog=내부 DB에 없는 제품/카탈로그 검색, cutting_knowledge=절삭공구 전문지식, general_knowledge=일반 기술 지식",
          },
        },
        required: ["query", "search_purpose"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "semantic_search",
      description:
        "자연어로 제품을 의미론적으로 검색합니다 (RAG 파이프라인). 정확한 스펙이 불분명하거나, 기능/용도 기반 검색이 필요할 때 사용. search_products로 결과가 부족할 때 보완용으로도 사용.",
      parameters: {
        type: "object" as const,
        properties: {
          query: {
            type: "string",
            description:
              "자연어 검색 쿼리. 예: '알루미늄 고속가공에 좋은 엔드밀', 'SUS304 깊은 포켓 가공용 공구', 'high feed milling for titanium'",
          },
          search_type: {
            type: "string",
            enum: ["product", "cutting_condition", "all"],
            description:
              "검색 대상. product=제품 스펙, cutting_condition=절삭조건, all=전체",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_machining_advice",
      description:
        "가공 전략 및 절삭 조건을 전문가 수준으로 조언합니다. 소재+공구 조합에 대한 최적 속도/이송/깊이/쿨란트 전략, 리스크 경고를 제공.",
      parameters: {
        type: "object" as const,
        properties: {
          material: { type: "string", description: "피삭재. 예: 'SUS304', 'aluminum 6061', 'Inconel 718'" },
          tool_type: { type: "string", description: "공구 타입. 예: 'endmill', 'drill', 'tap'" },
          diameter_mm: { type: "string", description: "공구 직경 (mm). 예: '10'" },
          operation: { type: "string", description: "가공 방식. 예: 'roughing', 'finishing', 'slotting'" },
          flute_count: { type: "string", description: "날수. 예: '4'" },
          coating: { type: "string", description: "코팅. 예: 'TiAlN', 'DLC'" },
        },
        required: ["material", "tool_type"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "troubleshoot_machining",
      description:
        "가공 문제를 진단하고 해결책을 제시합니다. 채터/진동, 표면조도 불량, 공구 수명 단축, 칩 문제, 파손 등.",
      parameters: {
        type: "object" as const,
        properties: {
          problem: { type: "string", description: "문제 설명. 예: 'chatter during side milling', '공구 수명이 너무 짧다', 'poor surface finish'" },
          material: { type: "string", description: "피삭재" },
          tool_type: { type: "string", description: "사용 중인 공구" },
          current_conditions: { type: "string", description: "현재 가공 조건 (Vc, fz, ap 등)" },
        },
        required: ["problem"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "predict_tool_life",
      description:
        "공구 수명을 예측하고 파트당 비용을 분석합니다. 소재, 공구, 절삭 조건을 기반으로 예상 수명과 최적화 방안을 제공.",
      parameters: {
        type: "object" as const,
        properties: {
          material: { type: "string", description: "피삭재" },
          tool_type: { type: "string", description: "공구 타입" },
          diameter_mm: { type: "string", description: "직경 (mm). 예: '10'" },
          flute_count: { type: "string", description: "날수. 예: '4'" },
          coating: { type: "string", description: "코팅" },
          vc: { type: "string", description: "절삭속도 Vc (m/min). 예: '120'" },
          fz: { type: "string", description: "이송 fz (mm/tooth). 예: '0.1'" },
          ap: { type: "string", description: "축방향 깊이 ap (mm). 예: '5'" },
          ae: { type: "string", description: "반경방향 깊이 ae (mm). 예: '2'" },
        },
        required: ["material", "tool_type"],
      },
    },
  },
]

interface ChatToolRuntimeDeps {
  chatModel: string
  client: OpenAI | null
  route: string
}

function executeQueryYG1Knowledge(params: { query: string }): string {
  const result = resolveYG1Query(params.query)

  if (result.source === "internal_kb") {
    return JSON.stringify({
      found: true,
      source: "internal_kb",
      answer: result.answer,
      badge: "✓ YG-1 공식 정보",
    })
  }

  if (result.needsWebSearch) {
    return JSON.stringify({
      found: false,
      source: "needs_web_search",
      message: `내부 KB에 "${params.query}" 관련 정보가 없습니다. web_search 도구로 "YG-1 ${params.query}"를 검색해보세요.`,
      suggestedQuery: `YG-1 와이지원 ${params.query}`,
    })
  }

  const notFound = buildNotFoundResponse(params.query)
  return JSON.stringify({
    found: false,
    source: "not_found",
    answer: notFound.answer,
    badge: "ℹ 정보 없음",
  })
}

async function executeWebSearch(
  params: {
    query: string
    search_purpose: string
  },
  deps: ChatToolRuntimeDeps
): Promise<string> {
  if (!deps.client) {
    return JSON.stringify({ found: false, message: "API 키가 설정되지 않았습니다." })
  }

  try {
    const searchQuery = params.search_purpose === "product_catalog"
      ? params.query
      : params.query

    // Use Groq compound model for REAL web search (not LLM hallucination)
    const searchClient = new (await import("openai")).default({
      apiKey: process.env.GROK_API_KEY || process.env.XAI_API_KEY || "",
      baseURL: process.env.GROK_BASE_URL || "https://api.groq.com/openai/v1",
    })

    const resp = await searchClient.chat.completions.create({
      model: "groq/compound-mini",
      max_tokens: 800,
      messages: [{
        role: "user",
        content: searchQuery,
      }],
    })

    const searchText = resp.choices[0]?.message?.content ?? ""
    console.log(`[web-search] query="${searchQuery.slice(0, 80)}" result=${searchText.length}chars`)

    return JSON.stringify({
      found: searchText.length > 20,
      source: "web_search",
      search_purpose: params.search_purpose,
      content: searchText,
      citations: [],
      disclaimer: "이 정보는 웹 검색 결과입니다. 정확한 수치는 공식 카탈로그를 확인하세요.",
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error("Web search error:", msg)
    await logRuntimeError({
      category: "error",
      event: "chat.web_search.error",
      error: err,
      context: {
        route: deps.route,
        params,
      },
    })
    return JSON.stringify({
      found: false,
      source: "web_search",
      message: `웹 검색 중 오류: ${msg}`,
    })
  }
}

function slimProduct(product: CanonicalProduct) {
  return {
    displayCode: product.displayCode,
    seriesName: product.seriesName,
    brand: product.brand,
    diameterMm: product.diameterMm,
    fluteCount: product.fluteCount,
    coating: product.coating,
    materialTags: product.materialTags,
    featureText: product.featureText,
    toolType: product.toolType,
    toolSubtype: product.toolSubtype,
    applicationShapes: product.applicationShapes,
  }
}

function matchesKeyword(product: CanonicalProduct, keyword: string): boolean {
  const q = keyword.toLowerCase()
  return (
    (product.seriesName?.toLowerCase().includes(q) ?? false) ||
    (product.featureText?.toLowerCase().includes(q) ?? false) ||
    (product.description?.toLowerCase().includes(q) ?? false) ||
    product.displayCode.toLowerCase().includes(q) ||
    (product.brand?.toLowerCase().includes(q) ?? false)
  )
}

function normalizeProductCode(code: string | null | undefined): string {
  return (code ?? "").replace(/[\s-]/g, "").toUpperCase()
}

function dedupeProductsBySeries(products: CanonicalProduct[]): CanonicalProduct[] {
  const seriesSeen = new Map<string, CanonicalProduct>()
  for (const product of products) {
    const key = product.seriesName ?? product.displayCode
    if (!seriesSeen.has(key)) {
      seriesSeen.set(key, product)
    }
  }
  return [...seriesSeen.values()]
}

function buildProductSearchOptions(params: {
  material?: string
  diameter_mm?: number
  flute_count?: number
  operation_type?: string
  coating?: string
  keyword?: string
}): { input: RecommendationInput; filters: AppliedFilter[] } {
  const input: RecommendationInput = {
    manufacturerScope: "yg1-only",
    locale: "ko",
  }

  if (params.material) input.material = params.material
  if (params.diameter_mm != null) input.diameterMm = params.diameter_mm
  if (params.operation_type) input.operationType = params.operation_type

  const filters: AppliedFilter[] = []
  if (params.flute_count != null) {
    filters.push({
      field: "fluteCount",
      op: "eq",
      value: `${params.flute_count}날`,
      rawValue: params.flute_count,
      appliedAt: 0,
    })
  }
  if (params.coating) {
    filters.push({
      field: "coating",
      op: "includes",
      value: params.coating,
      rawValue: params.coating,
      appliedAt: 0,
    })
  }
  if (params.keyword) {
    filters.push({
      field: "seriesName",
      op: "includes",
      value: params.keyword,
      rawValue: params.keyword,
      appliedAt: 0,
    })
  }

  return { input, filters }
}

/** Post-filter products by country (include or exclude) */
function filterByCountry(
  products: CanonicalProduct[],
  country?: string,
  excludeCountry?: string
): CanonicalProduct[] {
  let result = products
  if (country) {
    const upper = country.toUpperCase()
    result = result.filter(p => p.country?.toUpperCase() === upper)
  }
  if (excludeCountry) {
    const upper = excludeCountry.toUpperCase()
    result = result.filter(p => p.country?.toUpperCase() !== upper)
  }
  return result
}

async function executeSearchProducts(params: {
  material?: string
  diameter_mm?: number
  flute_count?: number
  operation_type?: string
  coating?: string
  keyword?: string
  show_all?: boolean
  offset?: number
  country?: string
  exclude_country?: string
}): Promise<string> {
  const { input, filters } = buildProductSearchOptions(params)
  let results = await ProductRepo.search(input, filters, 200)

  if (params.material) {
    const tag = resolveMaterialTag(params.material)
    if (tag) {
      const filtered = results.filter(product => product.materialTags.includes(tag))
      if (filtered.length > 0) results = filtered
    }
  }

  const keyword = params.keyword
  if (keyword) {
    const filtered = results.filter(product => matchesKeyword(product, keyword))
    if (filtered.length > 0) results = filtered
  }

  // Apply country filter (include/exclude)
  if (params.country || params.exclude_country) {
    results = filterByCountry(results, params.country, params.exclude_country)
  }

  const deduped = dedupeProductsBySeries(results)
  const totalDeduped = deduped.length

  if (deduped.length === 0) {
    return JSON.stringify({
      count: 0,
      totalMatched: 0,
      products: [],
      message: "내부 DB에서 검색 조건에 맞는 제품을 찾지 못했습니다. web_search 도구로 웹에서 카탈로그를 검색해보세요.",
    })
  }

  const pageSize = params.show_all ? 100 : 10
  const offset = params.offset ?? 0
  const page = deduped.slice(offset, offset + pageSize)

  return JSON.stringify({
    count: page.length,
    totalMatched: totalDeduped,
    showing: `${offset + 1}~${offset + page.length}/${totalDeduped}`,
    hasMore: offset + page.length < totalDeduped,
    remainingCount: Math.max(0, totalDeduped - offset - page.length),
    products: page.map(slimProduct),
  })
}

function buildProductDetailPayload(
  products: CanonicalProduct[],
  representative: CanonicalProduct,
  matchedProduct?: CanonicalProduct
): string {
  const variants = products.map(product => ({
    displayCode: product.displayCode,
    diameterMm: product.diameterMm,
    fluteCount: product.fluteCount,
    coating: product.coating,
    lengthOfCutMm: product.lengthOfCutMm,
    overallLengthMm: product.overallLengthMm,
    shankDiameterMm: product.shankDiameterMm,
  }))

  return JSON.stringify({
    found: true,
    displayCode: matchedProduct?.displayCode ?? representative.displayCode,
    seriesName: representative.seriesName,
    brand: representative.brand,
    toolType: representative.toolType,
    toolSubtype: representative.toolSubtype,
    materialTags: representative.materialTags,
    applicationShapes: representative.applicationShapes,
    featureText: representative.featureText,
    coating: representative.coating,
    coolantHole: representative.coolantHole,
    matchedProduct: matchedProduct
      ? {
          displayCode: matchedProduct.displayCode,
          diameterMm: matchedProduct.diameterMm,
          fluteCount: matchedProduct.fluteCount,
          coating: matchedProduct.coating,
          lengthOfCutMm: matchedProduct.lengthOfCutMm,
          overallLengthMm: matchedProduct.overallLengthMm,
          shankDiameterMm: matchedProduct.shankDiameterMm,
        }
      : null,
    variantCount: variants.length,
    variants: variants.slice(0, 20),
  })
}

async function executeSearchProductByEdp(params: {
  edp_code?: string
}): Promise<string> {
  if (!params.edp_code?.trim()) {
    return JSON.stringify({
      found: false,
      message: "edp_code가 필요합니다.",
    })
  }

  const found = await ProductRepo.findByCode(params.edp_code)
  if (!found) {
    return JSON.stringify({
      found: false,
      edpCode: params.edp_code,
      message: "내부 DB에서 해당 EDP 제품 코드를 찾지 못했습니다. 코드 오타를 확인하거나 web_search 도구로 웹 카탈로그를 검색해보세요.",
    })
  }

  const products = found.seriesName
    ? await ProductRepo.findBySeries(found.seriesName)
    : [found]

  return buildProductDetailPayload(products, products[0] ?? found, found)
}

async function executeGetProductDetail(params: {
  product_code?: string
  series_name?: string
}): Promise<string> {
  let products: CanonicalProduct[] = []

  if (params.product_code) {
    const found = await ProductRepo.findByCode(params.product_code)
    if (found) {
      if (found.seriesName) {
        products = await ProductRepo.findBySeries(found.seriesName)
      } else {
        products = [found]
      }
    }
  }

  if (products.length === 0 && params.series_name) {
    products = await ProductRepo.findBySeries(params.series_name)
  }

  if (products.length === 0) {
    return JSON.stringify({
      found: false,
      message: "내부 DB에서 해당 제품을 찾지 못했습니다. web_search 도구로 웹에서 검색해보세요.",
    })
  }

  return buildProductDetailPayload(
    products,
    products[0],
    products.find(product => normalizeProductCode(product.displayCode) === normalizeProductCode(params.product_code))
  )
}

async function executeGetCuttingConditions(params: {
  series_name?: string
  product_code?: string
  material?: string
}): Promise<string> {
  const isoGroup = params.material ? resolveMaterialTag(params.material) : null

  if (params.product_code) {
    const product = await ProductRepo.findByCode(params.product_code)
    const chunks = await EvidenceRepo.findForProduct(params.product_code, {
      seriesName: product?.seriesName,
      isoGroup,
      diameterMm: product?.diameterMm,
    })
    if (chunks.length > 0) {
      return JSON.stringify({
        found: true,
        source: "product_code",
        productCode: params.product_code,
        matchedSeriesName: product?.seriesName ?? null,
        matchedDiameterMm: product?.diameterMm ?? null,
        conditions: chunks.slice(0, 5).map(chunk => ({
          isoGroup: chunk.isoGroup,
          cuttingType: chunk.cuttingType,
          diameterMm: chunk.diameterMm,
          Vc: chunk.conditions.Vc,
          fz: chunk.conditions.fz,
          ap: chunk.conditions.ap,
          ae: chunk.conditions.ae,
          n: chunk.conditions.n,
          vf: chunk.conditions.vf,
          confidence: chunk.confidence,
          sourceFile: chunk.sourceFile,
        })),
      })
    }
  }

  if (params.series_name) {
    const chunks = await EvidenceRepo.findBySeriesName(params.series_name, { isoGroup })
    let filtered = chunks
    if (isoGroup) {
      const isoFiltered = chunks.filter(
        chunk => chunk.isoGroup?.toUpperCase() === isoGroup.toUpperCase()
      )
      if (isoFiltered.length > 0) filtered = isoFiltered
    }
    filtered.sort((a, b) => b.confidence - a.confidence)

    if (filtered.length > 0) {
      return JSON.stringify({
        found: true,
        source: "series_name",
        seriesName: params.series_name,
        conditions: filtered.slice(0, 5).map(chunk => ({
          isoGroup: chunk.isoGroup,
          cuttingType: chunk.cuttingType,
          diameterMm: chunk.diameterMm,
          Vc: chunk.conditions.Vc,
          fz: chunk.conditions.fz,
          ap: chunk.conditions.ap,
          ae: chunk.conditions.ae,
          n: chunk.conditions.n,
          vf: chunk.conditions.vf,
          confidence: chunk.confidence,
          sourceFile: chunk.sourceFile,
        })),
      })
    }
  }

  if (isoGroup) {
    const chunks = await EvidenceRepo.filterByConditions({ isoGroup })
    if (chunks.length > 0) {
      chunks.sort((a, b) => b.confidence - a.confidence)
      return JSON.stringify({
        found: true,
        source: "material_filter",
        isoGroup,
        note: "특정 제품/시리즈를 지정하지 않아 해당 소재 그룹의 일반적인 절삭조건 샘플입니다.",
        conditions: chunks.slice(0, 5).map(chunk => ({
          seriesName: chunk.seriesName,
          productCode: chunk.productCode,
          isoGroup: chunk.isoGroup,
          cuttingType: chunk.cuttingType,
          diameterMm: chunk.diameterMm,
          Vc: chunk.conditions.Vc,
          fz: chunk.conditions.fz,
          ap: chunk.conditions.ap,
          ae: chunk.conditions.ae,
          confidence: chunk.confidence,
        })),
      })
    }
  }

  return JSON.stringify({
    found: false,
    message: "내부 DB에서 해당 조건의 절삭조건 데이터를 찾지 못했습니다. web_search 도구로 웹에서 카탈로그 절삭조건을 검색해보세요.",
  })
}

async function executeGetCompetitorMapping(
  params: {
    competitor_name?: string
    competitor_product?: string
  },
  deps: ChatToolRuntimeDeps
): Promise<string> {
  // Build search query — if no specific competitor given, search for major competitors' similar products
  const query = params.competitor_product
    ? `${params.competitor_product} cutting tool specifications diameter flute coating material`
    : params.competitor_name
      ? `${params.competitor_name} cutting tool endmill drill tap product lineup specifications`
      : "Sandvik Coromant OSG Mitsubishi Kennametal Walter cutting tool endmill popular product series comparison specifications 2024"

  // No early return — always search, even without specific competitor name

  // Step 1: Real web search for competitor specs via Groq compound
  let webSpecs: string | null = null
  try {
    const searchClient = new (await import("openai")).default({
      apiKey: process.env.GROK_API_KEY || process.env.XAI_API_KEY || "",
      baseURL: process.env.GROK_BASE_URL || "https://api.groq.com/openai/v1",
    })
    const resp = await searchClient.chat.completions.create({
      model: "groq/compound-mini",
      max_tokens: 1500,
      messages: [{
        role: "user",
        content: `Find specifications for this cutting tool: ${query}\n\nExtract: diameter (mm), number of flutes, coating type, applicable materials (ISO P/M/K/N/S/H), tool type (endmill/drill/tap). Return as structured text.`,
      }],
    })
    webSpecs = resp.choices[0]?.message?.content ?? null
    console.log(`[competitor-search] query="${query.slice(0, 60)}" result=${webSpecs?.length ?? 0}chars`)
  } catch (err) {
    console.warn("[competitor-mapping] web search failed:", err)
  }

  // Step 2: LLM 결과에서 스펙 추출 → YG-1 대체품 검색
  if (webSpecs && deps.client) {
    try {
      const extractResp = await createOpenAIMessageWithLogging({
        client: deps.client,
        route: deps.route,
        operation: "competitor_spec_extract",
        request: {
          model: deps.chatModel,
          max_tokens: 1500,
          messages: [{
            role: "user",
            content: `From this text, extract cutting tool specs as JSON. Only include fields you're confident about.\n\n${webSpecs.slice(0, 1500)}\n\nJSON: {"diameter_mm":null,"flute_count":null,"coating":null,"material":"","tool_type":""}`,
          }],
        },
      })
      const extractText = extractResp.choices[0]?.message?.content ?? ""

      const cleaned = extractText.replace(/```json\n?|\n?```/g, "").trim()
      const specs = JSON.parse(cleaned)

      // Step 3: 추출된 스펙으로 YG-1 내부 DB 검색
      const searchInput: RecommendationInput = { manufacturerScope: "yg1-only", locale: "ko" }
      if (specs.diameter_mm) searchInput.diameterMm = specs.diameter_mm
      if (specs.material) searchInput.material = specs.material

      const searchFilters: AppliedFilter[] = []
      if (specs.flute_count) {
        searchFilters.push({ field: "fluteCount", op: "eq", value: `${specs.flute_count}날`, rawValue: specs.flute_count, appliedAt: 0 })
      }
      if (specs.coating) {
        searchFilters.push({ field: "coating", op: "includes", value: specs.coating, rawValue: specs.coating, appliedAt: 0 })
      }

      let alternatives = await ProductRepo.search(searchInput, searchFilters, 100)
      if (specs.diameter_mm) {
        const diam = specs.diameter_mm
        alternatives = alternatives.filter(p => p.diameterMm != null && Math.abs(p.diameterMm - diam) <= 1)
      }
      const deduped = dedupeProductsBySeries(alternatives)

      return JSON.stringify({
        found: true,
        source: "llm_then_internal_db",
        competitorQuery: params.competitor_product ?? params.competitor_name,
        extractedSpecs: specs,
        llmSearchSummary: webSpecs.slice(0, 500),
        yg1Alternatives: deduped.slice(0, 5).map(slimProduct),
        note: deduped.length > 0
          ? `LLM으로 경쟁사 제품 스펙을 확인한 뒤, 유사한 YG-1 제품 ${deduped.length}개를 찾았습니다.`
          : "LLM으로 스펙을 확인했지만, 정확히 매칭되는 YG-1 제품이 없습니다. 조건을 완화해서 search_products로 재검색해보세요.",
        disclaimer: "⚠️ 경쟁사 스펙은 LLM 응답 기반이며, 정확한 수치는 해당 제조사 카탈로그를 확인하세요.",
      })
    } catch (err) {
      console.warn("[competitor-mapping] Spec extraction failed:", err)
    }
  }

  // Fallback: LLM 결과만 반환
  if (webSpecs) {
    return JSON.stringify({
      found: true,
      source: "llm_only",
      competitorQuery: params.competitor_product ?? params.competitor_name,
      llmSearchResult: webSpecs.slice(0, 800),
      note: "경쟁사 제품 정보를 LLM에서 찾았습니다. 스펙 추출이 어려워 자동 매칭은 하지 못했습니다. search_products 도구로 유사 스펙을 직접 검색해보세요.",
      disclaimer: "⚠️ LLM 응답 기반 — 정확한 수치는 해당 제조사 카탈로그를 확인하세요.",
    })
  }

  return JSON.stringify({
    found: false,
    message: "경쟁사 제품 정보를 찾지 못했습니다. 제품 코드나 정확한 경쟁사명을 입력해주세요.",
    knownCompetitors: ["Sandvik Coromant", "Kennametal", "OSG", "Walter", "Mitsubishi", "Hitachi", "Nachi", "IMC(이스카)"],
  })
}

/** Coerce LLM tool-call params to match schema types (LLMs often send "4" instead of 4) */
function coerceToolParams(input: Record<string, unknown>): Record<string, unknown> {
  const coerced = { ...input }
  for (const key of ["diameter_mm", "flute_count", "offset", "shank_diameter_mm", "length_of_cut_mm", "overall_length_mm", "helix_angle_deg", "limit", "vc", "fz", "ap", "ae"]) {
    if (key in coerced && typeof coerced[key] === "string") {
      const n = Number(coerced[key])
      if (!isNaN(n)) coerced[key] = n
    }
  }
  for (const key of ["show_all", "coolant_hole"]) {
    if (key in coerced && typeof coerced[key] === "string") {
      coerced[key] = coerced[key] === "true"
    }
  }
  return coerced
}

export async function executeChatTool(
  toolName: string,
  toolInput: Record<string, unknown>,
  deps: ChatToolRuntimeDeps
): Promise<string> {
  try {
    toolInput = coerceToolParams(toolInput)
    switch (toolName) {
      case "search_products":
        return await executeSearchProducts(
          toolInput as Parameters<typeof executeSearchProducts>[0]
        )
      case "search_product_by_edp":
        return await executeSearchProductByEdp(
          toolInput as Parameters<typeof executeSearchProductByEdp>[0]
        )
      case "get_product_detail":
        return await executeGetProductDetail(
          toolInput as Parameters<typeof executeGetProductDetail>[0]
        )
      case "get_cutting_conditions":
        return executeGetCuttingConditions(
          toolInput as Parameters<typeof executeGetCuttingConditions>[0]
        )
      case "get_competitor_mapping":
        return await executeGetCompetitorMapping(
          toolInput as Parameters<typeof executeGetCompetitorMapping>[0],
          deps
        )
      case "query_yg1_knowledge":
        return executeQueryYG1Knowledge(
          toolInput as Parameters<typeof executeQueryYG1Knowledge>[0]
        )
      case "web_search":
        return await executeWebSearch(
          toolInput as Parameters<typeof executeWebSearch>[0],
          deps
        )
      case "semantic_search":
        return await executeSemanticSearch(
          toolInput as { query: string; search_type?: string }
        )
      case "get_machining_advice":
        return JSON.stringify(await getMachiningAdvice({
          material: toolInput.material as string,
          toolType: toolInput.tool_type as string,
          diameter: toolInput.diameter_mm as number | undefined,
          operation: toolInput.operation as string | undefined,
          fluteCount: toolInput.flute_count as number | undefined,
          coating: toolInput.coating as string | undefined,
        }))
      case "troubleshoot_machining":
        return JSON.stringify(await diagnoseMachiningProblem({
          problem: toolInput.problem as string,
          material: toolInput.material as string | undefined,
          toolType: toolInput.tool_type as string | undefined,
          currentConditions: toolInput.current_conditions as string | undefined,
        }))
      case "predict_tool_life":
        return JSON.stringify(await predictToolLife({
          material: toolInput.material as string,
          toolType: toolInput.tool_type as string,
          diameter: toolInput.diameter_mm as number | undefined,
          fluteCount: toolInput.flute_count as number | undefined,
          coating: toolInput.coating as string | undefined,
          vc: toolInput.vc as number | undefined,
          fz: toolInput.fz as number | undefined,
          ap: toolInput.ap as number | undefined,
          ae: toolInput.ae as number | undefined,
        }))
      default:
        return JSON.stringify({ error: `Unknown tool: ${toolName}` })
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error(`Tool ${toolName} error:`, msg)
    await logRuntimeError({
      category: "error",
      event: "chat.tool.error",
      error: err,
      context: {
        route: deps.route,
        toolName,
        toolInput,
      },
    })
    return JSON.stringify({ error: msg })
  }
}

// ── Semantic Search (RAG Pipeline) ──────────────────────────

async function executeSemanticSearch(
  params: { query: string; search_type?: string }
): Promise<string> {
  const chunkTypeMap: Record<string, string | undefined> = {
    product: "product_spec",
    cutting_condition: "cutting_condition",
    all: undefined,
  }
  const chunkType = chunkTypeMap[params.search_type || "all"]

  const result = await ragSearch(params.query, {
    chunkType,
    topK: 10,
    enableQueryExpansion: true,
    enableSelfQuery: true,
    enableReranking: true,
  })

  if (result.results.length === 0) {
    return JSON.stringify({
      found: false,
      message: result.embeddingCount === 0
        ? "RAG embeddings not yet ingested. Run: npx tsx scripts/ingest-embeddings.ts"
        : "No matching products found via semantic search.",
      embeddingCount: result.embeddingCount,
      pipelineStages: result.pipelineStages,
    })
  }

  const products = result.results.map((r, i) => ({
    rank: i + 1,
    productCode: r.productCode,
    seriesName: r.seriesName,
    chunkText: r.chunkText,
    relevanceScore: Math.round(r.rrfScore * 1000) / 1000,
    metadata: r.metadata,
  }))

  return JSON.stringify({
    found: true,
    count: products.length,
    totalCandidates: result.totalCandidates,
    durationMs: result.durationMs,
    pipelineStages: result.pipelineStages,
    products,
  })
}
