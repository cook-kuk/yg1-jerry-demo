/**
 * Chat Agent Framework
 *
 * Each agent follows: Purpose → Plan → Act → Reflect
 * Replaces blind LLM tool-calling with deterministic pre-routing.
 *
 * Flow:
 *   1. PLAN: KG + regex → determine intent + extract params (0ms)
 *   2. ACT: Execute tools in parallel (DB + web simultaneously)
 *   3. COMPOSE: Single LLM call to format response from tool results
 *
 * Before: LLM(route) → tool → LLM(respond) = 2+ LLM calls
 * After:  KG(route) → tools‖ → LLM(respond) = 1 LLM call
 */

import type { ConversationState } from "@/lib/chat/domain/conversation-state"
import { executeChatTool, type ChatToolRuntimeDeps } from "@/lib/chat/infrastructure/tools/chat-tools"

// ── Intent Detection (deterministic, no LLM) ─────────────────

export type ChatIntent =
  | "product_recommendation"
  | "cutting_condition"
  | "competitor_comparison"
  | "product_lookup"
  | "company_info"
  | "web_search"
  | "general_chat"

interface ExtractedParams {
  material?: string
  diameterMm?: number
  fluteCount?: number
  coating?: string
  operation?: string
  toolType?: string
  competitorProduct?: string
  edpCode?: string
  seriesName?: string
  country?: string
  excludeCountry?: string
}

const INTENT_PATTERNS: Array<{
  intent: ChatIntent
  patterns: RegExp[]
  priority: number
}> = [
  {
    intent: "product_lookup",
    patterns: [/[A-Z]{2,5}\d{3,}/i, /EDP|edp/],
    priority: 1,
  },
  {
    intent: "competitor_comparison",
    patterns: [
      /(?:sandvik|mitsubishi|kennametal|iscar|seco|walter|kyocera|sumitomo|tungaloy|OSG|nachi|hitachi)/i,
      /대체|대신|교체|바꿀|replacement|alternative|substitute/iu,
      /(?:경쟁사|타사|competitor)/iu,
    ],
    priority: 2,
  },
  {
    intent: "web_search",
    patterns: [
      /(?:웹|web|인터넷|internet|온라인|online)\s*(?:검색|search|찾|조회)/iu,
      /(?:검색|찾아|search|find|look\s*up).*(?:정보|info|스펙|spec|가격|price)/iu,
      /(?:최신|latest|new|신제품|2024|2025|2026).*(?:제품|공구|tool)/iu,
      /(?:다른\s*나라|해외|외국|글로벌|global).*(?:제품|공구|tool|브랜드|업체|회사)/iu,
      /(?:한국|국내)\s*(?:말고|빼고|제외|외에|아닌).*(?:나라|국가|해외|제품)/iu,
    ],
    priority: 2,
  },
  {
    intent: "cutting_condition",
    patterns: [
      /절삭\s*조건|가공\s*조건|cutting\s*condition/iu,
      /(?:Vc|fz|ap|ae|rpm|회전수|이송|절입)\s*(?:은|는|이|가|를|알려|추천|얼마)/iu,
      /어떤\s*(?:속도|이송|절입)/iu,
    ],
    priority: 3,
  },
  {
    intent: "product_recommendation",
    patterns: [
      /추천|recommend/iu,
      /(?:엔드밀|드릴|탭|인서트|공구).*(?:있|줘|주세요|알려)/iu,
      /(?:스테인리스|알루미늄|탄소강|주철|티타늄).*(?:가공|밀링|드릴)/iu,
      /\d+(?:mm|파이).*(?:날|flute)/iu,
      /(?:가장|제일|최대|최소|최고|제일)\s*(?:큰|작은|긴|짧은|좋은|비싼|싼)/iu,
      /(?:더|좀더|좀|조금)\s*(?:큰|작은|긴|짧은|큰거|작은거)/iu,
      /(?:제일|가장).*(?:제품|공구|엔드밀|드릴)/iu,
      /(?:다른|다양한|다른종류)\s*(?:직경|소재|코팅|날수|형상|제품|사이즈)/iu,
      /(?:직경|소재|코팅|날수|형상).*(?:다른|변경|바꿔|옵션)/iu,
    ],
    priority: 4,
  },
  {
    intent: "company_info",
    patterns: [
      /(?:yg-?1|와이지원).*(?:회사|공장|영업소|매출|대표|CEO|주가|상장)/iu,
      /(?:회사|공장|영업소|전화|연락처).*(?:정보|알려|어디)/iu,
    ],
    priority: 5,
  },
]

const PARAM_EXTRACTORS: Array<{
  field: keyof ExtractedParams
  patterns: RegExp[]
  transform: (match: RegExpMatchArray) => string | number
}> = [
  { field: "material", patterns: [/스테인리스|SUS|stainless/i], transform: () => "stainless" },
  { field: "material", patterns: [/알루미늄|aluminum|aluminium/i], transform: () => "aluminum" },
  { field: "material", patterns: [/탄소강|carbon\s*steel/i], transform: () => "carbon steel" },
  { field: "material", patterns: [/주철|cast\s*iron/i], transform: () => "cast iron" },
  { field: "material", patterns: [/티타늄|titanium/i], transform: () => "titanium" },
  { field: "material", patterns: [/인코넬|inconel/i], transform: () => "inconel" },
  { field: "diameterMm", patterns: [/(\d+(?:\.\d+)?)\s*(?:mm|파이)/i, /(?:직경|지름|φ|ø)\s*(\d+(?:\.\d+)?)/i], transform: (m) => parseFloat(m[1]) },
  { field: "fluteCount", patterns: [/(\d+)\s*(?:날|f|플루트|flute)/i], transform: (m) => parseInt(m[1]) },
  { field: "coating", patterns: [/(TiAlN|AlTiN|AlCrN|DLC|TiCN)/i], transform: (m) => m[1] },
  { field: "coating", patterns: [/무코팅|uncoated|브라이트/iu], transform: () => "Uncoated" },
  { field: "operation", patterns: [/황삭|roughing/i], transform: () => "roughing" },
  { field: "operation", patterns: [/정삭|finishing/i], transform: () => "finishing" },
  { field: "operation", patterns: [/슬롯|slot/i], transform: () => "slotting" },
  { field: "competitorProduct", patterns: [/((?:CoroMill|CoroDrill|DIAEDGE|KCM|IC\d+|TungSix)\s*\S+)/i], transform: (m) => m[1] },
  { field: "edpCode", patterns: [/([A-Z]{2,5}\d{5,}[A-Z]?)/], transform: (m) => m[1] },
  // Series name extraction
  { field: "seriesName", patterns: [/(ALU-?POWER|V7\s*Plus|4G\s*MILL|X5070|TitaNox|E-?FORCE|X1-?EH|I-?Xmill|3S\s*MILL|ALU-?CUT|G-?CUT)/i], transform: (m) => m[1] },
  // JIS steel grades → material
  { field: "material", patterns: [/SKD\s*\d+/i], transform: () => "hardened steel" },
  { field: "material", patterns: [/SCM\s*\d+|SNCM\s*\d+/i], transform: () => "alloy steel" },
  { field: "material", patterns: [/SUS\s*\d+|STS\s*\d+/i], transform: () => "stainless" },
  { field: "material", patterns: [/S\d{2}C/i], transform: () => "carbon steel" },
  // Internal coating names
  { field: "coating", patterns: [/X-?(?:Coat(?:ing)?|코팅)/i], transform: () => "TiAlN" },
  { field: "coating", patterns: [/Y-?(?:Coat(?:ing)?|코팅)/i], transform: () => "AlCrN" },
  { field: "coating", patterns: [/C-?(?:Coat(?:ing)?|코팅)/i], transform: () => "TiCN" },
  // Country (exclude patterns: "한국말고" → excludeCountry=KOREA)
  { field: "excludeCountry", patterns: [/(?:한국|국내|korea)\s*(?:말고|빼고|제외|외에|아닌)/iu], transform: () => "KOREA" },
  { field: "excludeCountry", patterns: [/(?:미국|usa)\s*(?:말고|빼고|제외|외에|아닌)/iu], transform: () => "USA" },
  { field: "country", patterns: [/(?:한국|국내|korea)\s*(?:제품|생산|만든)/iu], transform: () => "KOREA" },
  { field: "country", patterns: [/(?:미국|usa)\s*(?:제품|생산|만든)/iu], transform: () => "USA" },
  { field: "country", patterns: [/(?:중국|china)\s*(?:제품|생산|만든)/iu], transform: () => "CHINA" },
]

/** Deterministic intent detection — no LLM needed */
export function detectIntent(message: string): ChatIntent {
  for (const { intent, patterns } of INTENT_PATTERNS.sort((a, b) => a.priority - b.priority)) {
    if (patterns.some(p => p.test(message))) return intent
  }
  return "general_chat"
}

/** Extract parameters from message — no LLM needed */
export function extractParams(message: string, existing?: Partial<ExtractedParams>): ExtractedParams {
  const params: ExtractedParams = { ...existing }
  for (const { field, patterns, transform } of PARAM_EXTRACTORS) {
    if (params[field] != null) continue // don't overwrite
    for (const pattern of patterns) {
      const match = message.match(pattern)
      if (match) {
        (params as Record<string, unknown>)[field] = transform(match)
        break
      }
    }
  }
  return params
}

// ── Agent Execution Plans ────────────────────────────────────

interface AgentPlan {
  intent: ChatIntent
  tools: Array<{
    name: string
    input: Record<string, unknown>
  }>
  parallel: boolean  // can tools run in parallel?
  composePrompt: string  // instruction for final LLM response
}

/** Build execution plan based on intent + params (no LLM needed) */
export function buildAgentPlan(
  intent: ChatIntent,
  params: ExtractedParams,
  convState: ConversationState,
  language: "ko" | "en"
): AgentPlan {
  switch (intent) {
    case "product_recommendation": {
      const toolInput: Record<string, unknown> = {}
      if (params.material) toolInput.material = params.material
      if (params.diameterMm != null) toolInput.diameter_mm = String(params.diameterMm)
      if (params.fluteCount != null) toolInput.flute_count = String(params.fluteCount)
      if (params.coating) toolInput.coating = params.coating
      if (params.operation) toolInput.operation_type = params.operation
      // Country filters
      if (params.country) toolInput.country = params.country
      if (params.excludeCountry) toolInput.exclude_country = params.excludeCountry
      // Merge with conversation state
      if (!toolInput.material && convState.params.material) toolInput.material = convState.params.material
      if (toolInput.diameter_mm == null && convState.params.diameterMm != null) toolInput.diameter_mm = String(convState.params.diameterMm)
      if (toolInput.flute_count == null && convState.params.fluteCount != null) toolInput.flute_count = String(convState.params.fluteCount)

      // Detect superlative/comparative intent
      const userMsg = convState.lastUserMessage ?? ""
      const wantsLargest = /(?:가장|제일|최대)\s*(?:큰|긴)|제일큰|가장큰/i.test(userMsg)
      const wantsSmallest = /(?:가장|제일|최소)\s*(?:작은|짧은)|제일작은|가장작은/i.test(userMsg)
      const wantsBigger = /(?:더|좀더|좀)\s*(?:큰|긴)/i.test(userMsg)
      const wantsSmaller = /(?:더|좀더|좀)\s*(?:작은|짧은)/i.test(userMsg)
      const hasSuperlative = wantsLargest || wantsSmallest || wantsBigger || wantsSmaller

      // If no params at all → Top3 general recommendation
      const hasAnyParam = Object.values(toolInput).some(v => v != null && v !== "")

      let prompt: string
      if (hasSuperlative) {
        const direction = (wantsLargest || wantsBigger) ? "가장 큰 직경" : "가장 작은 직경"
        prompt = language === "ko"
          ? `사용자가 "${direction}" 제품을 요청했습니다. 아래 검색 결과에서 직경이 ${(wantsLargest || wantsBigger) ? "큰 순서대로" : "작은 순서대로"} 상위 3-5개 제품을 추천하세요. 직경(mm)을 반드시 명시하고 표 형식으로 정리하세요.`
          : `User wants the ${(wantsLargest || wantsBigger) ? "largest" : "smallest"} products. Sort by diameter ${(wantsLargest || wantsBigger) ? "descending" : "ascending"} and show top 3-5.`
      } else if (hasAnyParam) {
        prompt = language === "ko"
          ? "아래 검색 결과에서 상위 3-5개 제품을 추천해줘. 각 제품의 브랜드, 코드, 코팅, 날수, 특장점을 간결하게 설명. 추천 이유를 1줄로 먼저 제시. 표 형식 사용."
          : "Recommend top 3-5 products. Start with 1-line reason for each recommendation. Use table format."
      } else {
        prompt = language === "ko"
          ? "조건이 없으므로 YG-1의 가장 범용적이고 인기있는 대표 엔드밀 Top 3을 추천해줘. 각 제품이 어떤 소재/가공에 적합한지 1줄 설명 포함. 추가 정보(소재, 직경 등)를 알려주시면 더 정확한 추천이 가능합니다."
          : "No specific criteria given. Recommend top 3 most versatile YG-1 endmills. Note what each is best for. Ask for material/diameter for better recommendations."
      }

      return {
        intent,
        tools: [{ name: "search_products", input: toolInput }],
        parallel: false,
        composePrompt: prompt,
      }
    }

    case "cutting_condition": {
      const toolInput: Record<string, unknown> = {}
      if (params.material) toolInput.material = params.material
      if (params.edpCode) toolInput.product_code = params.edpCode
      if (params.seriesName) toolInput.series_name = params.seriesName
      if (!toolInput.material && convState.params.material) toolInput.material = convState.params.material

      // DB-first: get_cutting_conditions (real data), fallback to get_machining_advice (AI)
      const fallbackInput: Record<string, unknown> = { ...toolInput }
      fallbackInput.tool_type = params.toolType ?? convState.params.toolType ?? "endmill"
      if (params.diameterMm != null) fallbackInput.diameter_mm = String(params.diameterMm)
      if (params.operation) fallbackInput.operation = params.operation

      return {
        intent,
        tools: [
          { name: "get_cutting_conditions", input: toolInput },
          { name: "get_machining_advice", input: fallbackInput },
        ],
        parallel: false,
        composePrompt: language === "ko"
          ? "아래 절삭조건 데이터를 표 형식으로 정리해줘. Vc, fz, ap, ae 포함.\n★ 중요: get_cutting_conditions 결과가 found:true이면 '📋 카탈로그 근거' 표시하고 그 값만 사용. found:false이면 get_machining_advice 결과를 사용하되 반드시 '⚠️ AI 추정값 (카탈로그 미확인)' 표시. 두 데이터를 절대 혼합하지 마."
          : "Present cutting conditions in a table (Vc, fz, ap, ae). Mark DB data as '📋 Catalog-based' and AI data as '⚠️ AI estimate (unverified)'. Never mix both.",
      }
    }

    case "competitor_comparison": {
      const competitorQuery = params.competitorProduct
        ?? extractCompetitorName(convState.lastUserMessage ?? "")
        ?? convState.lastUserMessage ?? ""

      return {
        intent,
        tools: [
          { name: "get_competitor_mapping", input: { competitor_product: competitorQuery } },
        ],
        parallel: false,
        composePrompt: language === "ko"
          ? "경쟁사 제품과 YG-1 대체품을 비교해줘. 스펙 차이, 장점, 추천 이유를 표 형식으로."
          : "Compare competitor product with YG-1 alternatives. Show spec differences and advantages in table.",
      }
    }

    case "product_lookup": {
      return {
        intent,
        tools: [{ name: "search_product_by_edp", input: { edp_code: params.edpCode ?? "" } }],
        parallel: false,
        composePrompt: language === "ko"
          ? "제품 상세 정보를 정리해줘."
          : "Present product details.",
      }
    }

    case "web_search": {
      const userMsg = convState.lastUserMessage ?? ""

      // Dynamically build search query from user's actual intent
      const searchQuery = buildSmartWebQuery(userMsg)
      const composeInstruction = language === "ko"
        ? `사용자 질문: "${userMsg}"\n\n아래 웹 검색 결과를 기반으로 답변해줘. 국가별 제품을 묻는 경우 반드시 국가명, 제조사명, 대표 제품명을 표 형식으로 정리해. 사용자가 제외한 국가만 빼고, 나머지 모든 주요 국가를 포함해(한국 YG-1 포함). 출처를 명시하고 정확하지 않을 수 있다고 안내.`
        : `User question: "${userMsg}"\n\nAnswer based on web search results. For country-based product queries, include all major countries in a table (only exclude what user explicitly excluded). Cite sources.`

      return {
        intent,
        tools: [{ name: "web_search", input: { query: searchQuery, search_purpose: "general" } }],
        parallel: false,
        composePrompt: composeInstruction,
      }
    }

    case "company_info": {
      return {
        intent,
        tools: [{ name: "query_yg1_knowledge", input: { query: convState.lastUserMessage ?? "" } }],
        parallel: false,
        composePrompt: language === "ko"
          ? "회사 정보를 간결하게 답변해줘."
          : "Answer the company info question concisely.",
      }
    }

    default: {
      return {
        intent,
        tools: [],
        parallel: false,
        composePrompt: language === "ko"
          ? "절삭공구 전문가로서 질문에 답변해줘. 도구 결과가 없으면 추가 정보를 요청해."
          : "Answer as a cutting tool expert. If no tool results, ask for more info.",
      }
    }
  }
}

/**
 * Build a smart web query from user's natural language.
 * Interprets "X말고 다른 나라" dynamically — no hardcoded country lists.
 */
function buildSmartWebQuery(userMessage: string): string {
  const msg = userMessage.trim()

  // Detect exclude pattern: "X말고/빼고/제외 다른 나라 제품"
  const excludeMatch = msg.match(/(\S+?)(?:이|가|을|를)?\s*(?:말고|빼고|제외|외에|아닌)/u)
  const excludeCountry = excludeMatch?.[1] ?? null

  // Detect if this is a country-based product search
  const isCountryProductSearch = /(?:나라|국가|해외|외국|글로벌|global|country)/iu.test(msg)
    || /(?:제품|공구|tool|brand|브랜드)/.test(msg)

  if (isCountryProductSearch) {
    const excludeNote = excludeCountry ? ` (exclude ${excludeCountry})` : ""
    return `top cutting tool manufacturers by country worldwide${excludeNote}. For each: country, company name, flagship endmill product, key specs. Include: Korea YG-1, Sweden Sandvik, USA Kennametal, Japan Mitsubishi OSG, Germany Walter, Israel Iscar, and others.`
  }

  return msg
}

function extractCompetitorName(message: string): string | null {
  const match = message.match(/(sandvik|mitsubishi|kennametal|iscar|seco|walter|kyocera|sumitomo|tungaloy|OSG|nachi|hitachi)\s*(\S+)?/i)
  return match ? match[0].trim() : null
}

// ── Agent Execution ──────────────────────────────────────────

export interface AgentResult {
  intent: ChatIntent
  params: ExtractedParams
  toolResults: Array<{ name: string; result: string }>
  planTimeMs: number
  actTimeMs: number
}

/** Execute agent plan: run tools, collect results */
export async function executeAgentPlan(
  plan: AgentPlan,
  deps: ChatToolRuntimeDeps
): Promise<{ toolResults: Array<{ name: string; result: string }>; durationMs: number }> {
  const start = Date.now()
  const toolResults: Array<{ name: string; result: string }> = []

  if (plan.tools.length === 0) {
    return { toolResults, durationMs: 0 }
  }

  if (plan.parallel && plan.tools.length > 1) {
    // Parallel execution
    const results = await Promise.all(
      plan.tools.map(async (tool) => {
        try {
          const result = await executeChatTool(tool.name, tool.input, deps)
          return { name: tool.name, result }
        } catch (err) {
          return { name: tool.name, result: JSON.stringify({ error: String(err) }) }
        }
      })
    )
    toolResults.push(...results)
  } else {
    // Sequential execution with smart chaining:
    // If first tool returns found:false, continue to next (fallback)
    // If first tool returns found:true, skip remaining tools
    for (const tool of plan.tools) {
      try {
        const result = await executeChatTool(tool.name, tool.input, deps)
        toolResults.push({ name: tool.name, result })

        // Smart chain: if DB tool succeeded, skip LLM fallback
        try {
          const parsed = JSON.parse(result)
          if (parsed.found === true && toolResults.length < plan.tools.length) {
            console.log(`[agent:chain] ${tool.name} found data — skipping fallback tools`)
            break
          }
        } catch { /* not JSON, continue */ }
      } catch (err) {
        toolResults.push({ name: tool.name, result: JSON.stringify({ error: String(err) }) })
      }
    }
  }

  return { toolResults, durationMs: Date.now() - start }
}

/** Trim tool results to avoid overwhelming LLM with data */
export function trimToolResults(results: Array<{ name: string; result: string }>): string {
  return results.map(r => {
    let data = r.result
    // Limit product search results to top 10
    try {
      const parsed = JSON.parse(data)
      if (parsed.products && Array.isArray(parsed.products) && parsed.products.length > 10) {
        parsed.products = parsed.products.slice(0, 10)
        parsed._trimmed = `Showing 10 of ${parsed.totalCount ?? "many"} results`
        data = JSON.stringify(parsed)
      }
    } catch { /* not JSON, use as-is */ }
    // Hard limit: 4000 chars per tool result
    if (data.length > 4000) data = data.slice(0, 4000) + "\n...(truncated)"
    return `[Tool: ${r.name}]\n${data}`
  }).join("\n\n")
}
