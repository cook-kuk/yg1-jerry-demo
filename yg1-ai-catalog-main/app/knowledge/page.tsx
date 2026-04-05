"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import {
  Network, Search, ArrowRight, Database, Layers,
  GitBranch, Box, Tag, Wrench, CircleDot, Link2
} from "lucide-react"
import { cn } from "@/lib/utils"
import { useT } from "@/lib/store"
import KnowledgeGraphVisualizer from "@/components/knowledge-graph-visualizer"

// ── Knowledge Graph Structure ──────────────────────────────────

interface KGNode {
  id: string
  type: "field" | "value" | "material" | "operation"
  label: string
  labelKo: string
  detail?: string
  detailKo?: string
  aliases?: string[]
  connections: string[]
}

const KG_NODES: KGNode[] = [
  // Filter Fields (hub nodes) — connect to ALL related categories
  { id: "f-toolSubtype", type: "field", label: "Tool Subtype", labelKo: "공구 형상", connections: ["v-square","v-ball","v-radius","v-roughing","v-taper","v-chamfer","v-highfeed","f-operation","f-material","f-fluteCount","f-diameter"] },
  { id: "f-coating", type: "field", label: "Coating", labelKo: "코팅", connections: ["v-tialn","v-altin","v-alcrn","v-dlc","v-uncoated","f-material","f-operation"] },
  { id: "f-material", type: "field", label: "Material (ISO)", labelKo: "피삭재 (ISO)", connections: ["m-P","m-M","m-K","m-N","m-S","m-H","f-coating","f-toolSubtype","f-fluteCount"] },
  { id: "f-fluteCount", type: "field", label: "Flute Count", labelKo: "날 수", connections: ["v-2f","v-3f","v-4f","v-6f","f-material","f-toolSubtype"] },
  { id: "f-diameter", type: "field", label: "Diameter", labelKo: "직경 (mm)", connections: ["f-toolSubtype","f-operation","v-ball","v-square","op-drilling"] },
  { id: "f-operation", type: "field", label: "Operation", labelKo: "가공 종류", connections: ["op-milling","op-drilling","op-threading","op-turning","f-toolSubtype","f-coating","f-diameter"] },
  // Tool Subtypes — connect to operations + recommended materials + flute counts
  { id: "v-square", type: "value", label: "Square", labelKo: "스퀘어", aliases: ["스퀘어","평엔드밀"], connections: ["f-toolSubtype","op-milling","v-4f","v-3f","m-P","m-M","m-N","f-diameter"] },
  { id: "v-ball", type: "value", label: "Ball", labelKo: "볼", aliases: ["볼","볼노즈","볼엔드밀"], connections: ["f-toolSubtype","op-milling","v-2f","m-P","m-H","f-diameter"] },
  { id: "v-radius", type: "value", label: "Radius", labelKo: "라디우스", aliases: ["라디우스","코너R","코너반경"], connections: ["f-toolSubtype","op-milling","v-4f","m-P","m-M","m-S"] },
  { id: "v-roughing", type: "value", label: "Roughing", labelKo: "황삭", aliases: ["황삭","러핑"], connections: ["f-toolSubtype","op-milling","v-4f","v-6f","m-P","m-K"] },
  { id: "v-taper", type: "value", label: "Taper", labelKo: "테이퍼", aliases: ["테이퍼"], connections: ["f-toolSubtype","op-milling","m-P","m-H"] },
  { id: "v-chamfer", type: "value", label: "Chamfer", labelKo: "챔퍼", aliases: ["챔퍼","모따기","면취"], connections: ["f-toolSubtype","op-milling","op-drilling","m-P"] },
  { id: "v-highfeed", type: "value", label: "High-Feed", labelKo: "하이피드", aliases: ["하이피드","고이송"], connections: ["f-toolSubtype","op-milling","v-6f","m-P","m-M","m-K"] },
  // Coatings — connect to compatible materials + operations
  { id: "v-tialn", type: "value", label: "TiAlN", labelKo: "TiAlN", aliases: ["티알엔"], connections: ["f-coating","m-P","m-M","m-K","op-milling","op-drilling","op-threading","op-turning"] },
  { id: "v-altin", type: "value", label: "AlTiN", labelKo: "AlTiN", aliases: ["알틴"], connections: ["f-coating","m-M","m-S","m-H","op-milling","op-turning"] },
  { id: "v-alcrn", type: "value", label: "AlCrN", labelKo: "AlCrN", aliases: ["알크롬"], connections: ["f-coating","m-H","m-S","op-milling"] },
  { id: "v-dlc", type: "value", label: "DLC", labelKo: "DLC", aliases: ["디엘씨"], connections: ["f-coating","m-N","op-milling","v-2f"] },
  { id: "v-uncoated", type: "value", label: "Uncoated", labelKo: "무코팅", aliases: ["무코팅","브라이트"], connections: ["f-coating","m-N","v-2f","v-3f"] },
  // Materials — connect to recommended coatings + flute counts + tool subtypes + operations
  { id: "m-P", type: "material", label: "ISO P", labelKo: "ISO P", detail: "Carbon/Alloy Steel", detailKo: "탄소강/합금강", aliases: ["탄소강","합금강","steel","S45C","SCM440"], connections: ["f-material","v-tialn","v-4f","v-square","v-ball","v-radius","v-roughing","v-taper","v-chamfer","v-highfeed","op-milling","op-drilling","op-turning","op-threading"] },
  { id: "m-M", type: "material", label: "ISO M", labelKo: "ISO M", detail: "Stainless Steel", detailKo: "스테인리스강", aliases: ["스테인리스","스텐","SUS","SUS304"], connections: ["f-material","v-tialn","v-altin","v-4f","v-3f","v-square","v-radius","v-highfeed","op-milling","op-drilling","op-threading","op-turning"] },
  { id: "m-K", type: "material", label: "ISO K", labelKo: "ISO K", detail: "Cast Iron", detailKo: "주철", aliases: ["주철","주물","FC","FCD"], connections: ["f-material","v-tialn","v-4f","v-6f","v-roughing","v-highfeed","op-milling","op-drilling","op-turning"] },
  { id: "m-N", type: "material", label: "ISO N", labelKo: "ISO N", detail: "Non-ferrous / Aluminum", detailKo: "비철/알루미늄", aliases: ["알루미늄","비철","AL","구리","황동"], connections: ["f-material","v-dlc","v-uncoated","v-2f","v-3f","v-square","op-milling","op-drilling","op-threading"] },
  { id: "m-S", type: "material", label: "ISO S", labelKo: "ISO S", detail: "Heat-resistant / Titanium", detailKo: "내열합금/티타늄", aliases: ["티타늄","인코넬","Ti","Inconel"], connections: ["f-material","v-altin","v-alcrn","v-4f","v-radius","op-milling","op-turning"] },
  { id: "m-H", type: "material", label: "ISO H", labelKo: "ISO H", detail: "Hardened Steel", detailKo: "경화강", aliases: ["경화강","열처리강","HRC","SKD","금형강"], connections: ["f-material","v-altin","v-alcrn","v-6f","v-4f","v-ball","v-taper","op-milling","op-turning"] },
  // Flute counts — connect to recommended materials + tool subtypes
  { id: "v-2f", type: "value", label: "2F", labelKo: "2날", aliases: ["2날"], connections: ["f-fluteCount","m-N","v-ball","v-dlc","v-uncoated","op-milling"] },
  { id: "v-3f", type: "value", label: "3F", labelKo: "3날", aliases: ["3날"], connections: ["f-fluteCount","m-N","m-M","v-square","v-uncoated","op-milling"] },
  { id: "v-4f", type: "value", label: "4F", labelKo: "4날", aliases: ["4날"], connections: ["f-fluteCount","m-P","m-M","m-K","m-S","m-H","v-square","v-radius","v-roughing","op-milling"] },
  { id: "v-6f", type: "value", label: "6F", labelKo: "6날", aliases: ["6날"], connections: ["f-fluteCount","m-H","m-K","v-roughing","v-highfeed","op-milling"] },
  // Operations — connect to tool subtypes + materials + coatings
  { id: "op-milling", type: "operation", label: "Milling", labelKo: "밀링", aliases: ["밀링","엔드밀","사이드밀링","슬롯가공"], connections: ["f-operation","v-square","v-ball","v-radius","v-roughing","v-highfeed","v-taper","v-chamfer","m-P","m-M","m-K","m-N","m-S","m-H","v-tialn","v-altin","v-alcrn","v-dlc","v-2f","v-3f","v-4f","v-6f"] },
  { id: "op-drilling", type: "operation", label: "Drilling", labelKo: "드릴링", aliases: ["드릴링","홀가공","보링"], connections: ["f-operation","v-chamfer","m-P","m-M","m-K","m-N","v-tialn","f-diameter"] },
  { id: "op-threading", type: "operation", label: "Threading", labelKo: "탭핑", aliases: ["탭핑","나사가공","태핑"], connections: ["f-operation","m-P","m-M","m-N","v-tialn"] },
  { id: "op-turning", type: "operation", label: "Turning", labelKo: "선삭", aliases: ["선삭","터닝","CNC선반"], connections: ["f-operation","m-P","m-M","m-K","m-S","m-H","v-tialn","v-altin"] },
]

const nodeMap = new Map(KG_NODES.map(n => [n.id, n]))

const TYPE_COLORS: Record<string, { bg: string; border: string; text: string; icon: React.ReactNode }> = {
  field: { bg: "bg-blue-50 dark:bg-blue-950", border: "border-blue-300 dark:border-blue-700", text: "text-blue-700 dark:text-blue-300", icon: <Database className="h-4 w-4" /> },
  value: { bg: "bg-green-50 dark:bg-green-950", border: "border-green-300 dark:border-green-700", text: "text-green-700 dark:text-green-300", icon: <Tag className="h-4 w-4" /> },
  material: { bg: "bg-orange-50 dark:bg-orange-950", border: "border-orange-300 dark:border-orange-700", text: "text-orange-700 dark:text-orange-300", icon: <Box className="h-4 w-4" /> },
  operation: { bg: "bg-purple-50 dark:bg-purple-950", border: "border-purple-300 dark:border-purple-700", text: "text-purple-700 dark:text-purple-300", icon: <Wrench className="h-4 w-4" /> },
}

// ── Query trace simulation ─────────────────────────────────────

interface TraceStep { step: number; input: string; matchedNode: string | null; field: string | null; result: string; resultKo: string; timeMs: number }

function simulateQueryTrace(query: string): TraceStep[] {
  const steps: TraceStep[] = []
  const lower = query.toLowerCase()
  let step = 0
  steps.push({ step: ++step, input: query, matchedNode: null, field: null, result: `Tokenized: "${lower}"`, resultKo: `토큰화: "${lower}"`, timeMs: 0 })

  for (const node of KG_NODES) {
    if (node.type === "field") continue
    const aliases = [node.label.toLowerCase(), ...(node.aliases ?? []).map(a => a.toLowerCase())]
    for (const alias of aliases) {
      if (lower.includes(alias) && alias.length > 1) {
        const parentField = node.connections.find(c => c.startsWith("f-"))
        const fieldNode = parentField ? nodeMap.get(parentField) : null
        steps.push({
          step: ++step, input: alias, matchedNode: node.id,
          field: fieldNode?.label ?? null,
          result: `"${alias}" → ${node.label} (${fieldNode?.label ?? "?"})`,
          resultKo: `"${alias}" → ${node.labelKo} (${fieldNode?.labelKo ?? "?"})`,
          timeMs: 1,
        })
        break
      }
    }
  }
  if (steps.length === 1) {
    steps.push({ step: ++step, input: query, matchedNode: null, field: null, result: "No KG match → LLM fallback", resultKo: "KG 매칭 없음 → LLM 폴백", timeMs: 300 })
  }
  return steps
}

// ── Type label helpers ─────────────────────────────────────────

const TYPE_LABELS: Record<string, { en: string; ko: string }> = {
  field: { en: "Filter Fields (Hub)", ko: "필터 필드 (허브)" },
  value: { en: "Canonical Values", ko: "정규 값" },
  material: { en: "ISO Materials", ko: "ISO 소재" },
  operation: { en: "Operations", ko: "가공 종류" },
}

// ── Component ──────────────────────────────────────────────────

export default function KnowledgeGraphPage() {
  const t = useT()
  const [search, setSearch] = useState("")
  const [selectedNode, setSelectedNode] = useState<string | null>(null)
  const [traceQuery, setTraceQuery] = useState("")
  const [traceResult, setTraceResult] = useState<TraceStep[]>([])
  const [dynamicNodes, setDynamicNodes] = useState<KGNode[]>(KG_NODES)
  const [syncStatus, setSyncStatus] = useState<{ source: string; syncedAt: string; stats?: Record<string, number> } | null>(null)
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])

  // Auto-sync: fetch dynamic KG from DB on mount
  useEffect(() => {
    let cancelled = false
    async function syncKG() {
      try {
        const res = await fetch("/api/knowledge-graph")
        if (!res.ok) return
        const data = await res.json()
        if (cancelled) return
        if (data.nodes && data.nodes.length > 0) {
          // Merge: DB nodes take priority, keep hardcoded as fallback
          const dbNodeMap = new Map(data.nodes.map((n: KGNode) => [n.id, n]))
          const merged: KGNode[] = []
          const seen = new Set<string>()
          // DB nodes first
          for (const node of data.nodes as KGNode[]) {
            merged.push(node)
            seen.add(node.id)
          }
          // Hardcoded nodes that DB doesn't have
          for (const node of KG_NODES) {
            if (!seen.has(node.id)) {
              merged.push(node)
            }
          }
          setDynamicNodes(merged)
          setSyncStatus({ source: data.source, syncedAt: data.syncedAt, stats: data.stats })
        }
      } catch {
        // Silently fall back to hardcoded
      }
    }
    syncKG()
    return () => { cancelled = true }
  }, [])

  const activeNodeMap = new Map(dynamicNodes.map(n => [n.id, n]))
  const selected = selectedNode ? activeNodeMap.get(selectedNode) : null
  const connectedNodes = selected ? selected.connections.map(id => activeNodeMap.get(id)).filter(Boolean) as KGNode[] : []

  const filteredNodes = search
    ? dynamicNodes.filter(n =>
        n.label.toLowerCase().includes(search.toLowerCase()) ||
        n.labelKo.includes(search) ||
        n.aliases?.some(a => a.toLowerCase().includes(search.toLowerCase())) ||
        n.detail?.toLowerCase().includes(search.toLowerCase()) ||
        n.detailKo?.includes(search)
      )
    : dynamicNodes

  function handleTrace() {
    if (!traceQuery.trim()) return
    setTraceResult(simulateQueryTrace(traceQuery))
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-7xl mx-auto px-6 py-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Network className="h-7 w-7 text-blue-500" />
            {t("지식 그래프", "Knowledge Graph")}
          </h1>
          <p className="text-muted-foreground mt-1">
            {t(
              "제품 엔티티, 소재 관계, 필터 매핑 — 결정론적 의사결정을 가능하게 하는 지식 구조",
              "Product entities, material relationships, and filter mappings that power deterministic decisions"
            )}
          </p>
          {syncStatus && (
            <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
              <div className={cn("w-2 h-2 rounded-full", syncStatus.source === "database" ? "bg-green-500" : "bg-yellow-500")} />
              {syncStatus.source === "database"
                ? t(`DB 자동 동기화 완료 (${syncStatus.syncedAt?.slice(0, 19)})`, `Auto-synced from DB (${syncStatus.syncedAt?.slice(0, 19)})`)
                : t("하드코딩 데이터 사용 중", "Using hardcoded data")
              }
              {syncStatus.stats && (
                <span className="opacity-60">
                  — {t(
                    `형상 ${syncStatus.stats.subtypes}종, 코팅 ${syncStatus.stats.coatings}종, 소재 ${syncStatus.stats.materials}종, 날수 ${syncStatus.stats.fluteCounts}종`,
                    `${syncStatus.stats.subtypes} subtypes, ${syncStatus.stats.coatings} coatings, ${syncStatus.stats.materials} materials, ${syncStatus.stats.fluteCounts} flute counts`
                  )}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { en: "Field Nodes", ko: "필드 노드", count: dynamicNodes.filter(n => n.type === "field").length },
            { en: "Value Nodes", ko: "값 노드", count: dynamicNodes.filter(n => n.type === "value").length },
            { en: "Material Nodes", ko: "소재 노드", count: dynamicNodes.filter(n => n.type === "material").length },
            { en: "Operation Nodes", ko: "가공 노드", count: dynamicNodes.filter(n => n.type === "operation").length },
            { en: "Total Aliases", ko: "전체 Alias", count: dynamicNodes.reduce((sum, n) => sum + (n.aliases?.length ?? 0), 0) },
          ].map(s => (
            <Card key={s.en}>
              <CardContent className="pt-4 pb-3 text-center">
                <div className="text-2xl font-bold">{s.count}</div>
                <div className="text-xs text-muted-foreground">{t(s.ko, s.en)}</div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Interactive Graph Visualization */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <GitBranch className="h-5 w-5 text-indigo-500" /> {t("인터랙티브 지식 그래프", "Interactive Knowledge Graph")}
            </CardTitle>
            <CardDescription>
              {t(
                "노드를 클릭하면 연결된 데이터 관계가 하이라이트됩니다. 드래그로 노드를 이동할 수 있습니다.",
                "Click a node to highlight its data relationships. Drag nodes to rearrange."
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {mounted ? (
              <KnowledgeGraphVisualizer
                nodes={dynamicNodes}
                selectedNodeId={selectedNode}
                onSelectNode={setSelectedNode}
                language={t("ko", "en") as "ko" | "en"}
              />
            ) : (
              <div className="w-full h-[550px] bg-slate-900 rounded-lg flex items-center justify-center text-white/40 text-sm">Loading 3D Graph...</div>
            )}
          </CardContent>
        </Card>

        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            {/* Graph Explorer */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Layers className="h-5 w-5" /> {t("엔티티 그래프 탐색기", "Entity Graph Explorer")}
                </CardTitle>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder={t("노드 검색 (예: 스퀘어, TiAlN, aluminum)...", "Search nodes (e.g., Square, TiAlN, aluminum)...")}
                    className="pl-9"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                  />
                </div>
              </CardHeader>
              <CardContent>
                {(["field", "value", "material", "operation"] as const).map(type => {
                  const nodes = filteredNodes.filter(n => n.type === type)
                  if (nodes.length === 0) return null
                  const tc = TYPE_COLORS[type]
                  return (
                    <div key={type} className="mb-4">
                      <div className={cn("text-xs font-semibold uppercase tracking-wide mb-2", tc.text)}>
                        {t(TYPE_LABELS[type].ko, TYPE_LABELS[type].en)}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {nodes.map(node => (
                          <button
                            key={node.id}
                            onClick={() => setSelectedNode(selectedNode === node.id ? null : node.id)}
                            className={cn(
                              "flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-sm transition-all",
                              tc.bg, tc.border,
                              selectedNode === node.id && "ring-2 ring-offset-1 ring-blue-500 shadow-md scale-105",
                              "hover:shadow-sm"
                            )}
                          >
                            {tc.icon}
                            <span className="font-medium">{t(node.labelKo, node.label)}</span>
                            {node.aliases && node.aliases.length > 0 && (
                              <span className="text-xs opacity-60">({node.aliases.length})</span>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </CardContent>
            </Card>

            {/* Query Trace */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-lg flex items-center gap-2">
                  <GitBranch className="h-5 w-5 text-purple-500" /> {t("실시간 쿼리 추적", "Live Query Trace")}
                </CardTitle>
                <CardDescription>{t("사용자 메시지를 입력하면 KG가 어떻게 해석하는지 보여줍니다", "Enter a user message to see how the KG resolves it")}</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex gap-2 mb-4">
                  <Input
                    placeholder={t('예: "4날 스퀘어 TiAlN" 또는 "알루미늄 볼엔드밀"', 'e.g., "4F Square TiAlN" or "aluminum ball endmill"')}
                    value={traceQuery}
                    onChange={e => setTraceQuery(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && handleTrace()}
                  />
                  <button onClick={handleTrace} className="px-4 py-2 bg-purple-600 text-white rounded-md text-sm hover:bg-purple-700 shrink-0">
                    {t("추적", "Trace")}
                  </button>
                </div>
                {traceResult.length > 0 && (
                  <div className="space-y-1">
                    {traceResult.map((tr, i) => (
                      <div key={i} className={cn(
                        "flex items-center gap-3 p-2 rounded text-sm",
                        tr.matchedNode ? "bg-green-50 dark:bg-green-950" : tr.timeMs > 100 ? "bg-red-50 dark:bg-red-950" : "bg-muted/50"
                      )}>
                        <span className="text-xs font-mono text-muted-foreground w-6">#{tr.step}</span>
                        {tr.matchedNode && <CircleDot className="h-3.5 w-3.5 text-green-500 shrink-0" />}
                        <span className="flex-1">{t(tr.resultKo, tr.result)}</span>
                        <span className="text-xs font-mono text-muted-foreground">{tr.timeMs}ms</span>
                      </div>
                    ))}
                    <div className="text-xs text-muted-foreground mt-2 pl-9">
                      {t("총", "Total")}: {traceResult.reduce((s, tr) => s + tr.timeMs, 0)}ms
                      {traceResult.every(tr => tr.timeMs < 10) && t(" (모두 KG로 해결, LLM 불필요)", " (all resolved by KG, no LLM needed)")}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Node Detail */}
          <div>
            <Card className="sticky top-6">
              <CardHeader className="pb-3">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Link2 className="h-5 w-5" /> {t("노드 상세", "Node Detail")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {!selected ? (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    {t("노드를 클릭하면 관계와 별칭을 볼 수 있습니다", "Click a node to see its relationships and aliases")}
                  </p>
                ) : (
                  <div className="space-y-4">
                    <div className={cn("rounded-lg p-4 border", TYPE_COLORS[selected.type].bg, TYPE_COLORS[selected.type].border)}>
                      <div className="flex items-center gap-2 mb-1">
                        {TYPE_COLORS[selected.type].icon}
                        <span className="font-bold text-lg">{t(selected.labelKo, selected.label)}</span>
                      </div>
                      {(selected.detail || selected.detailKo) && <p className="text-sm opacity-70">{t(selected.detailKo ?? "", selected.detail ?? "")}</p>}
                      <Badge variant="outline" className="mt-2 text-xs">{selected.type}</Badge>
                    </div>

                    {selected.aliases && selected.aliases.length > 0 && (
                      <div>
                        <div className="text-xs font-semibold text-muted-foreground mb-2">{t("별칭 (한국어/영어)", "ALIASES (Korean/English)")}</div>
                        <div className="flex flex-wrap gap-1.5">
                          {selected.aliases.map(a => (
                            <Badge key={a} variant="secondary" className="text-xs font-mono">{a}</Badge>
                          ))}
                        </div>
                        <p className="text-xs text-muted-foreground mt-2">
                          {t("사용자가 이 별칭 중 아무거나 입력하면 이 엔티티로 매칭됩니다", "User can type any alias to match this entity")}
                        </p>
                      </div>
                    )}

                    <div>
                      <div className="text-xs font-semibold text-muted-foreground mb-2">
                        {t(`연결 (${connectedNodes.length}개)`, `CONNECTIONS (${connectedNodes.length})`)}
                      </div>
                      <div className="space-y-1.5">
                        {connectedNodes.map(cNode => {
                          const tc = TYPE_COLORS[cNode.type]
                          return (
                            <button
                              key={cNode.id}
                              onClick={() => setSelectedNode(cNode.id)}
                              className={cn(
                                "w-full flex items-center gap-2 p-2 rounded border text-sm text-left hover:shadow-sm transition-shadow",
                                tc.bg, tc.border
                              )}
                            >
                              <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" />
                              {tc.icon}
                              <span className="font-medium">{t(cNode.labelKo, cNode.label)}</span>
                              {(cNode.detail || cNode.detailKo) && <span className="text-xs opacity-60 ml-auto">{t(cNode.detailKo ?? "", cNode.detail ?? "")}</span>}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    <div className="bg-muted/50 rounded-lg p-3 text-xs text-muted-foreground">
                      <strong>{t("데이터 흐름:", "Data Flow:")}</strong>{" "}
                      {t(
                        `사용자가 "${selected.aliases?.[0] ?? selected.labelKo}"를 언급하면, KG가 LLM 호출 없이 즉시 해석합니다 (0ms 지연).`,
                        `When a user mentions "${selected.aliases?.[0] ?? selected.label}", the KG instantly resolves it without any LLM call (0ms latency).`
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}
