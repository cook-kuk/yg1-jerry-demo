import "server-only"

export interface ProductChunk {
  productCode: string
  seriesName: string | null
  chunkType: "product_spec" | "cutting_condition" | "feature_description"
  chunkText: string
  metadata: Record<string, unknown>
}

interface ProductRow {
  displayCode: string
  seriesName: string | null
  brand: string
  toolType: string | null
  toolSubtype: string | null
  diameterMm: number | null
  fluteCount: number | null
  coating: string | null
  toolMaterial: string | null
  shankDiameterMm: number | null
  lengthOfCutMm: number | null
  overallLengthMm: number | null
  applicationShapes: string[]
  materialTags: string[]
  description: string | null
  featureText: string | null
}

const ISO_LABELS: Record<string, string> = {
  P: "Steel/Carbon Steel", M: "Stainless Steel",
  K: "Cast Iron", N: "Aluminum/Non-ferrous",
  S: "Superalloy/Titanium", H: "Hardened Steel",
}

export function productToChunk(p: ProductRow): ProductChunk {
  const specs: string[] = []
  if (p.diameterMm) specs.push(`D${p.diameterMm}mm`)
  if (p.fluteCount) specs.push(`${p.fluteCount}F`)
  if (p.coating) specs.push(`${p.coating} coated`)
  if (p.toolMaterial) specs.push(p.toolMaterial)
  if (p.lengthOfCutMm) specs.push(`LOC ${p.lengthOfCutMm}mm`)
  if (p.overallLengthMm) specs.push(`OAL ${p.overallLengthMm}mm`)
  if (p.shankDiameterMm) specs.push(`Shank D${p.shankDiameterMm}mm`)

  const materialDesc = p.materialTags
    .map(t => `${t} (${ISO_LABELS[t] || t})`)
    .join(", ")

  const lines = [
    `[Series] ${p.seriesName || p.displayCode} | [Brand] ${p.brand} | [Type] ${[p.toolType, p.toolSubtype].filter(Boolean).join(" ")}`,
    specs.length > 0 ? `[Specs] ${specs.join(", ")}` : null,
    materialDesc ? `[Materials] ${materialDesc}` : null,
    p.applicationShapes.length > 0 ? `[Applications] ${p.applicationShapes.join(", ")}` : null,
    p.featureText ? `[Features] ${p.featureText.slice(0, 300)}` : null,
    p.description ? `[Description] ${p.description.slice(0, 200)}` : null,
  ].filter(Boolean)

  return {
    productCode: p.displayCode,
    seriesName: p.seriesName,
    chunkType: "product_spec",
    chunkText: lines.join("\n"),
    metadata: {
      brand: p.brand,
      tool_type: p.toolType,
      tool_subtype: p.toolSubtype,
      diameter_mm: p.diameterMm,
      flute_count: p.fluteCount,
      coating: p.coating,
      material_tags: p.materialTags,
      application_shapes: p.applicationShapes,
    },
  }
}

export function featureToChunk(p: ProductRow): ProductChunk | null {
  if (!p.featureText || p.featureText.length < 20) return null
  return {
    productCode: p.displayCode,
    seriesName: p.seriesName,
    chunkType: "feature_description",
    chunkText: `${p.seriesName || p.displayCode} (${p.brand}): ${p.featureText}`,
    metadata: {
      brand: p.brand,
      series_name: p.seriesName,
      material_tags: p.materialTags,
    },
  }
}
