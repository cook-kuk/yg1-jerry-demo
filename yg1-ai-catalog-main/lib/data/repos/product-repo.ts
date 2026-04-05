/**
 * Product Repository
 * Uses PostgreSQL at runtime. Falls back to in-memory mock data when DB unavailable.
 */

import "server-only"

import type { RecommendationInput, CanonicalProduct } from "@/lib/types/canonical"
import type { AppliedFilter } from "@/lib/types/exploration"
import {
  getProductByCodeFromDatabase,
  getSeriesOverviewFromDatabase,
  queryProductsPageFromDatabase,
  queryProductsFromDatabase,
  shouldUseDatabaseSource,
  type ProductSearchPageResult,
  type ProductSeriesOverview,
} from "@/lib/data/repos/product-db-source"

// ── Material name → ISO tag mapping ────────────────────────
const MATERIAL_TO_ISO: Record<string, string> = {
  // Korean
  "스틸": "P", "합금강": "P", "연강": "P", "S45C": "P",
  "스테인리스": "M", "SUS304": "M", "SUS316": "M",
  "주철": "K", "FC": "K", "FCD": "K",
  "알루미늄": "N", "비철금속": "N", "구리": "N", "황동": "N", "플라스틱": "N",
  "티타늄": "S", "인코넬": "S", "내열합금": "S",
  "고경도강": "H", "SKD": "H", "SKD11": "H", "SKD61": "H", "DAC": "H", "경화강": "H",
  // English / ISO
  "steel": "P", "alloy": "P", "carbon steel": "P",
  "stainless": "M", "stainless steel": "M", "sus": "M",
  "cast iron": "K", "iron": "K",
  "aluminum": "N", "aluminium": "N", "copper": "N", "brass": "N", "non-ferrous": "N", "plastic": "N",
  "titanium": "S", "inconel": "S", "heat-resistant": "S", "superalloy": "S",
  "hardened steel": "H", "hard steel": "H", "die steel": "H",
  "P": "P", "M": "M", "K": "K", "N": "N", "S": "S", "H": "H",
}

// ── Application → applicationShapes mapping ────────────────
const APP_TO_SHAPES: Record<string, string[]> = {
  "일반 가공": ["Side_Milling", "Slotting"],
  "황삭 가공": ["Roughing", "Side_Milling"],
  "정삭 가공": ["Finishing", "Side_Milling"],
  "고속 가공": ["High_Speed", "Side_Milling"],
  "금형 가공": ["Mold", "3D_Contouring"],
  "홀 가공": ["Drilling"],
  "일반 홀 가공": ["Drilling"],
  "깊은 홀 가공": ["Deep_Drilling"],
  "나사 가공": ["Threading"],
  "스테인리스 나사": ["Threading"],
  "소성 가공 나사": ["Form_Threading"],
  "모따기": ["Chamfering"],
  "비철금속 가공": ["Non_Ferrous", "Side_Milling"],
  "정밀 홀 가공": ["Reaming"],
  "알루미늄 가공": ["Non_Ferrous", "High_Speed"],
  "알루미늄 홀": ["Drilling", "Non_Ferrous"],
  "고온 가공": ["Heat_Resistant", "Side_Milling"],
  "고경도 가공": ["Hard_Milling"],
  "3D 곡면 가공": ["3D_Contouring", "Finishing"],
  "T-홈 가공": ["T_Slot"],
  "주철 가공": ["Side_Milling"],
  "깊은 포켓 가공": ["Deep_Pocket", "Side_Milling"],
  "램핑 가공": ["Ramping"],
  "램핑": ["Ramping"],
  "포켓 가공": ["Pocketing", "Side_Milling"],
  "플런징 가공": ["Plunging"],
  "프로파일링": ["Profiling"],
  "프로파일 가공": ["Profiling"],
  "트로코이달 가공": ["Trochoidal"],
  "헬리컬 가공": ["Helical_Interpolation"],
  "페이싱 가공": ["Facing"],
}

function materialsToISOTags(materials: string[]): string[] {
  const tags = new Set<string>()
  for (const mat of materials) {
    const tag = MATERIAL_TO_ISO[mat]
    if (tag) tags.add(tag)
  }
  return [...tags]
}

// ── Convert mock Product → CanonicalProduct ────────────────
interface MockProduct {
  id: string
  sku: string
  name: string
  toolType: string
  diameter: number
  flute: number
  coating: string
  application: string
  compatibleMaterials: string[]
  keySellingPoints: string[]
  unitPrice: number
  priceType: string
  leadTime: string
  leadTimeType: string
  leadTimeDays?: number
  availability?: string
  moq: number
  competitorEquivalents?: string[]
  imageUrl?: string
  modelNumber?: string
}

function mockToCanonical(p: MockProduct): CanonicalProduct {
  const materialTags = materialsToISOTags(p.compatibleMaterials)
  const applicationShapes = APP_TO_SHAPES[p.application] ?? ["Side_Milling"]
  const toolSubtype = p.toolType === "볼엔드밀" ? "Ball"
    : p.toolType === "챔퍼밀" ? "Chamfer"
    : p.toolType === "T-슬롯밀" ? "T-Slot"
    : p.name.includes("황삭") ? "Roughing"
    : p.name.includes("롱넥") ? "Long-Neck"
    : "Square"

  return {
    id: p.id,
    manufacturer: "YG-1",
    brand: "YG-1",
    sourcePriority: 2 as const,
    sourceType: "catalog-csv" as const,
    rawSourceFile: "YG-1 Product DB",
    rawSourceSheet: null,
    normalizedCode: p.sku.replace(/[\s-]/g, "").toUpperCase(),
    displayCode: p.sku,
    seriesName: p.name,
    productName: p.name,
    toolType: p.toolType === "인서트" ? "Indexable" : "Solid",
    toolSubtype,
    diameterMm: p.diameter,
    diameterInch: +(p.diameter / 25.4).toFixed(4),
    fluteCount: p.flute,
    coating: p.coating,
    toolMaterial: p.coating === "CBN" ? "CBN" : p.coating === "PCD" ? "PCD" : "Carbide",
    shankDiameterMm: p.diameter,
    lengthOfCutMm: p.diameter * 2,
    overallLengthMm: p.diameter * 5,
    helixAngleDeg: p.toolType === "드릴" ? 30 : 35,
    ballRadiusMm: p.toolType === "볼엔드밀" ? p.diameter / 2 : null,
    taperAngleDeg: null,
    coolantHole: p.name.includes("쿨런트") || p.application.includes("깊은"),
    applicationShapes,
    materialTags,
    country: "KR",
    description: `${p.name} — ${p.keySellingPoints.join(", ")}`,
    featureText: p.keySellingPoints.join(". "),
    seriesIconUrl: p.imageUrl ?? null,
    sourceConfidence: "high",
    dataCompletenessScore: 0.85,
    evidenceRefs: [p.sku],
  } as CanonicalProduct
}

// ── Generate diameter variants for each product ────────────
// Creates realistic product variants at common diameters
const COMMON_DIAMETERS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 14, 16, 20, 25, 32]
const DRILL_DIAMETERS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 8, 9, 10, 10.2, 11, 12, 13, 14, 16, 18, 20]
const TAP_DIAMETERS = [3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 24]

function generateVariants(base: MockProduct): MockProduct[] {
  const diameters = base.toolType === "드릴" ? DRILL_DIAMETERS
    : base.toolType === "탭" ? TAP_DIAMETERS
    : COMMON_DIAMETERS

  return diameters
    .filter(d => d !== base.diameter) // skip the original diameter
    .map((d, i) => ({
      ...base,
      id: `${base.id}-V${String(i + 1).padStart(2, "0")}`,
      sku: base.sku.replace(/D[\d.]+/, `D${d}`).replace(/M[\d.]+/, `M${d}`),
      name: base.name.replace(/D[\d.]+/, `D${d}`).replace(/M[\d.]+/, `M${d}`),
      diameter: d,
      unitPrice: Math.round(base.unitPrice * (d / base.diameter) * (0.9 + Math.random() * 0.2)),
    }))
}

// ── In-memory product store ────────────────────────────────
let _memoryProducts: CanonicalProduct[] | null = null

function getMemoryProducts(): CanonicalProduct[] {
  if (_memoryProducts) return _memoryProducts

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { mockProducts } = require("@/lib/mock-data") as { mockProducts: MockProduct[] }

  // Generate base + variants for comprehensive diameter coverage
  const allProducts: MockProduct[] = []
  for (const base of mockProducts) {
    allProducts.push(base) // original
    allProducts.push(...generateVariants(base)) // diameter variants
  }

  _memoryProducts = allProducts.map(mockToCanonical)
  console.log(`[product-repo] in-memory fallback loaded: ${_memoryProducts.length} products (${mockProducts.length} base + ${_memoryProducts.length - mockProducts.length} variants)`)
  return _memoryProducts
}

// ── In-memory search engine ────────────────────────────────
function searchMemory(
  input: RecommendationInput,
  filters: AppliedFilter[] = [],
  limit?: number
): CanonicalProduct[] {
  let results = getMemoryProducts()
  console.log(`[product-repo:memory] start=${results.length} input.material=${input.material} input.diameterMm=${input.diameterMm} input.operationType=${input.operationType}`)

  // Material filter
  if (input.material) {
    const queryMat = input.material.toUpperCase()
    const isoTag = MATERIAL_TO_ISO[input.material] ?? MATERIAL_TO_ISO[input.material.toLowerCase()] ?? queryMat
    const before = results.length
    results = results.filter(p =>
      p.materialTags.includes(isoTag) ||
      p.materialTags.includes(queryMat) ||
      p.description?.toLowerCase().includes(input.material!.toLowerCase())
    )
    console.log(`[product-repo:memory] material=${input.material} isoTag=${isoTag} ${before}→${results.length}`)
  }

  // Diameter filter — try exact first, then widen tolerance
  if (input.diameterMm != null) {
    const d = input.diameterMm
    const before = results.length
    // Try exact ±0.5 first
    let filtered = results.filter(p => p.diameterMm != null && Math.abs(p.diameterMm - d) <= 0.5)
    // Widen to ±2 if nothing found
    if (filtered.length === 0) filtered = results.filter(p => p.diameterMm != null && Math.abs(p.diameterMm - d) <= 2)
    // Widen to ±5 if still nothing
    if (filtered.length === 0) filtered = results.filter(p => p.diameterMm != null && Math.abs(p.diameterMm - d) <= 5)
    if (filtered.length > 0) results = filtered
    console.log(`[product-repo:memory] diameter=${d} ${before}→${results.length}`)
  }

  // Operation type filter — skip generic categories like "Milling" that are too broad
  const GENERIC_CATEGORIES = ["milling", "holemaking", "threading", "turning"]
  if (input.operationType && !GENERIC_CATEGORIES.includes(input.operationType.toLowerCase())) {
    const op = input.operationType.toLowerCase()
    const before = results.length
    const filtered = results.filter(p =>
      p.applicationShapes.some(s => s.toLowerCase().includes(op)) ||
      p.description?.toLowerCase().includes(op) ||
      p.featureText?.toLowerCase().includes(op)
    )
    // Only apply if it doesn't eliminate everything
    if (filtered.length > 0) results = filtered
    console.log(`[product-repo:memory] operation=${op} ${before}→${results.length}`)
  }

  // Applied filters
  for (const f of filters) {
    if (f.field === "fluteCount" && f.rawValue != null) {
      const count = typeof f.rawValue === "number" ? f.rawValue : parseInt(String(f.rawValue))
      if (!isNaN(count)) {
        results = results.filter(p => p.fluteCount === count)
      }
    }
    if (f.field === "coating" && f.rawValue) {
      const coat = String(f.rawValue).toLowerCase()
      results = results.filter(p => p.coating?.toLowerCase().includes(coat))
    }
    if (f.field === "seriesName" && f.rawValue) {
      const kw = String(f.rawValue).toLowerCase()
      results = results.filter(p =>
        p.seriesName?.toLowerCase().includes(kw) ||
        p.displayCode.toLowerCase().includes(kw) ||
        p.featureText?.toLowerCase().includes(kw)
      )
    }
  }

  console.log(`[product-repo:memory] final=${results.length} edps=${results.map(p=>p.displayCode).join(",")}`)
  return limit ? results.slice(0, limit) : results
}

function findByCodeMemory(code: string): CanonicalProduct | null {
  const norm = code.replace(/[\s-]/g, "").toUpperCase()
  return getMemoryProducts().find(p =>
    p.normalizedCode === norm ||
    p.displayCode.toUpperCase() === code.toUpperCase() ||
    p.seriesName?.toUpperCase().includes(code.toUpperCase())
  ) ?? null
}

function findBySeriesMemory(seriesName: string, limit = 200): CanonicalProduct[] {
  const q = seriesName.toLowerCase()
  return getMemoryProducts()
    .filter(p => p.seriesName?.toLowerCase().includes(q))
    .slice(0, limit)
}

// ── Public ProductRepo ─────────────────────────────────────
export const ProductRepo = {
  async search(input: RecommendationInput, filters: AppliedFilter[] = [], limit?: number): Promise<CanonicalProduct[]> {
    if (shouldUseDatabaseSource()) {
      console.log(`[product-repo] search source=db filters=${filters.length} limit=${limit ?? "auto"}`)
      try {
        const dbResult = await queryProductsFromDatabase({ input, filters, limit })
        if (dbResult.length > 0) return dbResult
      } catch (error) {
        console.warn(`[product-repo] DB search failed, falling back to memory: ${error instanceof Error ? error.message : String(error)}`)
      }
    }

    // In-memory fallback
    console.log(`[product-repo] search source=memory filters=${filters.length} limit=${limit ?? "all"}`)
    return searchMemory(input, filters, limit)
  },

  async searchPage(
    input: RecommendationInput,
    filters: AppliedFilter[] = [],
    options: { limit?: number; offset?: number } = {}
  ): Promise<ProductSearchPageResult> {
    if (shouldUseDatabaseSource()) {
      console.log(`[product-repo] searchPage source=db filters=${filters.length} limit=${options.limit ?? "auto"} offset=${options.offset ?? 0}`)
      try {
        const dbResult = await queryProductsPageFromDatabase({ input, filters, limit: options.limit, offset: options.offset })
        if (dbResult.products.length > 0) return dbResult
      } catch (error) {
        console.warn(`[product-repo] DB searchPage failed, falling back to memory: ${error instanceof Error ? error.message : String(error)}`)
      }
    }

    // In-memory fallback
    const all = searchMemory(input, filters)
    const offset = options.offset ?? 0
    const limited = options.limit ? all.slice(offset, offset + options.limit) : all.slice(offset)
    return { products: limited, totalCount: all.length }
  },

  async findByCode(code: string): Promise<CanonicalProduct | null> {
    if (shouldUseDatabaseSource()) {
      console.log(`[product-repo] findByCode source=db code=${code}`)
      try {
        const dbResult = await getProductByCodeFromDatabase(code)
        if (dbResult) return dbResult
      } catch (error) {
        console.warn(`[product-repo] DB findByCode failed, falling back to memory: ${error instanceof Error ? error.message : String(error)}`)
      }
    }

    console.log(`[product-repo] findByCode source=memory code=${code}`)
    return findByCodeMemory(code)
  },

  async findBySeries(seriesName: string, limit = 200): Promise<CanonicalProduct[]> {
    if (shouldUseDatabaseSource()) {
      console.log(`[product-repo] findBySeries source=db series=${seriesName} limit=${limit}`)
      try {
        const dbResult = await queryProductsFromDatabase({ seriesName, limit })
        if (dbResult.length > 0) return dbResult
      } catch (error) {
        console.warn(`[product-repo] DB findBySeries failed, falling back to memory: ${error instanceof Error ? error.message : String(error)}`)
      }
    }

    console.log(`[product-repo] findBySeries source=memory series=${seriesName} limit=${limit}`)
    return findBySeriesMemory(seriesName, limit)
  },

  async getSeriesOverview(limit = 120): Promise<ProductSeriesOverview[]> {
    if (shouldUseDatabaseSource()) {
      console.log(`[product-repo] getSeriesOverview source=db limit=${limit}`)
      try {
        const dbResult = await getSeriesOverviewFromDatabase(limit)
        if (dbResult.length > 0) return dbResult
      } catch (error) {
        console.warn(`[product-repo] DB getSeriesOverview failed, falling back to memory: ${error instanceof Error ? error.message : String(error)}`)
      }
    }

    // In-memory fallback
    const products = getMemoryProducts()
    const seriesMap = new Map<string, { count: number; representative: CanonicalProduct }>()
    for (const p of products) {
      const key = p.seriesName ?? p.displayCode
      if (!seriesMap.has(key)) {
        seriesMap.set(key, { count: 1, representative: p })
      } else {
        seriesMap.get(key)!.count++
      }
    }
    return [...seriesMap.entries()].slice(0, limit).map(([name, { count, representative }]) => ({
      seriesName: name,
      productCount: count,
      toolType: representative.toolType,
      toolSubtype: representative.toolSubtype,
      materialTags: representative.materialTags,
      applicationShapes: representative.applicationShapes,
      coating: representative.coating,
      diameterRange: representative.diameterMm ? [representative.diameterMm, representative.diameterMm] : null,
    })) as ProductSeriesOverview[]
  },
}
