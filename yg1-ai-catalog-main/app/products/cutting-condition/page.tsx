"use client"

import { useState, useMemo } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ArrowLeft, Gauge, Loader2, BarChart3 } from "lucide-react"
import Link from "next/link"
import { useT } from "@/lib/store"
import PdfReportView from "@/components/pdf-report-view"

const MATERIALS = [
  { value: "P", label: "탄소강 (P)", color: "#3b82f6" }, { value: "M", label: "스테인리스 (M)", color: "#eab308" },
  { value: "K", label: "주철 (K)", color: "#ef4444" }, { value: "N", label: "알루미늄 (N)", color: "#22c55e" },
  { value: "S", label: "내열합금 (S)", color: "#a855f7" }, { value: "H", label: "고경도강 (H)", color: "#6b7280" },
]
const OPERATIONS = [
  { value: "side_milling", label: "측면 가공" }, { value: "slotting", label: "슬롯 가공" },
  { value: "finishing", label: "정삭" }, { value: "roughing", label: "황삭" }, { value: "drilling", label: "드릴링" },
]
const DIAMETERS = [4, 6, 8, 10, 12, 16, 20]

export default function CuttingConditionPage() {
  const t = useT()
  const [material, setMaterial] = useState<string | null>(null)
  const [operation, setOperation] = useState<string | null>(null)
  const [diameter, setDiameter] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [resultText, setResultText] = useState("")
  const [searchedAt, setSearchedAt] = useState<string | null>(null)
  const [conditions, setConditions] = useState<{ vc: number | null; fz: number | null; ap: number | null; ae: number | null } | null>(null)

  async function handleSearch() {
    if (!material) return
    setLoading(true); setResultText(""); setConditions(null)
    try {
      const matLabel = MATERIALS.find(m => m.value === material)?.label ?? material
      const opLabel = OPERATIONS.find(o => o.value === operation)?.label ?? ""
      const res = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", text: `${matLabel} ${opLabel} ${diameter ? `직경 ${diameter}mm` : ""} 엔드밀 절삭조건 Vc fz ap ae 추천값. 표로 정리하고 주의사항도 알려줘.` }] }),
      })
      const data = await res.json()
      const text = data.text ?? ""
      if (text) {
        setResultText(text); setSearchedAt(new Date().toLocaleString("ko-KR"))
        const vc = text.match(/[Vv]c\s*[:=]?\s*(\d+)/)?.[1]
        const fz = text.match(/fz\s*[:=]?\s*([\d.]+)/i)?.[1]
        const ap = text.match(/ap\s*[:=]?\s*([\d.]+)/i)?.[1]
        const ae = text.match(/ae\s*[:=]?\s*([\d.]+)/i)?.[1]
        if (vc || fz) setConditions({ vc: vc ? parseInt(vc) : null, fz: fz ? parseFloat(fz) : null, ap: ap ? parseFloat(ap) : null, ae: ae ? parseFloat(ae) : null })
      }
    } catch { /* ignore */ }
    finally { setLoading(false) }
  }

  const materialColor = MATERIALS.find(m => m.value === material)?.color ?? "#6b7280"
  const bars = useMemo(() => {
    if (!conditions) return []
    return [
      { label: "Vc", value: conditions.vc, unit: "m/min", max: 500 },
      { label: "fz", value: conditions.fz, unit: "mm/t", max: 0.3 },
      { label: "ap", value: conditions.ap, unit: "mm", max: 20 },
      { label: "ae", value: conditions.ae, unit: "mm", max: 20 },
    ].filter(i => i.value != null).map(i => ({ ...i, pct: Math.min(100, ((i.value ?? 0) / i.max) * 100) }))
  }, [conditions])

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50/50">
      <div className="max-w-4xl mx-auto px-6 py-6 space-y-6">
        <div className="flex items-center gap-3">
          <Link href="/products" className="p-2 rounded-lg hover:bg-gray-100 transition-colors"><ArrowLeft className="h-5 w-5" /></Link>
          <div>
            <h1 className="text-2xl font-bold">{t("가공 조건 참고", "Cutting Condition Reference")}</h1>
            <p className="text-muted-foreground text-sm">{t("소재와 가공 조건을 선택하면 적정 절삭조건을 시각화합니다", "Select material and operation to visualize cutting conditions")}</p>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          <Card className="border-2" style={{ borderColor: material ? materialColor + "40" : undefined }}>
            <CardHeader className="pb-2"><CardTitle className="text-sm">{t("가공 소재", "Material")} *</CardTitle></CardHeader>
            <CardContent className="space-y-1.5">
              {MATERIALS.map(m => (
                <button key={m.value} onClick={() => setMaterial(m.value)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-all flex items-center gap-2 ${material === m.value ? "font-medium ring-2 ring-offset-1" : "hover:bg-gray-50"}`}
                  style={material === m.value ? { backgroundColor: m.color + "15" } : {}}>
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: m.color }} />{m.label}
                </button>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">{t("가공 종류", "Operation")}</CardTitle></CardHeader>
            <CardContent className="space-y-1.5">
              {OPERATIONS.map(o => (
                <button key={o.value} onClick={() => setOperation(operation === o.value ? null : o.value)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-all ${operation === o.value ? "bg-blue-50 font-medium ring-2 ring-blue-300 ring-offset-1" : "hover:bg-gray-50"}`}>{o.label}</button>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">{t("공구 직경", "Diameter")}</CardTitle></CardHeader>
            <CardContent><div className="grid grid-cols-2 gap-1.5">
              {DIAMETERS.map(d => (
                <button key={d} onClick={() => setDiameter(diameter === d ? null : d)}
                  className={`px-3 py-2 rounded-lg text-sm transition-all ${diameter === d ? "bg-blue-50 font-medium ring-2 ring-blue-300 ring-offset-1" : "hover:bg-gray-50"}`}>{d}mm</button>
              ))}
            </div></CardContent>
          </Card>
        </div>

        <Button onClick={handleSearch} disabled={loading || !material} className="w-full gap-2" size="lg">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gauge className="h-4 w-4" />}{t("절삭조건 조회", "Get Cutting Conditions")}
        </Button>

        {bars.length > 0 && (
          <Card className="border-2" style={{ borderColor: materialColor + "30" }}>
            <CardHeader><CardTitle className="text-lg flex items-center gap-2"><BarChart3 className="h-5 w-5" style={{ color: materialColor }} />{t("절삭조건 시각화", "Visualization")}</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {bars.map(bar => (
                <div key={bar.label} className="space-y-1">
                  <div className="flex justify-between text-sm"><span className="font-medium">{bar.label}</span><span className="font-mono">{bar.value} <span className="text-muted-foreground">{bar.unit}</span></span></div>
                  <div className="h-6 bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-700 ease-out flex items-center justify-end pr-2" style={{ width: `${Math.max(8, bar.pct)}%`, backgroundColor: materialColor }}>
                      <span className="text-[10px] font-bold text-white">{bar.pct.toFixed(0)}%</span>
                    </div>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {resultText && (
          <PdfReportView
            resultText={resultText}
            title={t("절삭조건 분석 보고서", "Cutting Condition Report")}
            subtitle={t("최적 가공 조건 추천", "Optimal Machining Conditions")}
            searchQuery={`${MATERIALS.find(m => m.value === material)?.label ?? ""} ${OPERATIONS.find(o => o.value === operation)?.label ?? ""} ${diameter ? diameter + "mm" : ""}`.trim()}
            searchedAt={searchedAt}
            sourceBadge={t("AI + DB", "AI + DB")}
            language={t("ko", "en") as "ko" | "en"}
          />
        )}
      </div>
    </div>
  )
}
