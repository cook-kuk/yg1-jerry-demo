"use client"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { ArrowLeft, Package, Globe, Loader2, AlertTriangle } from "lucide-react"
import Link from "next/link"
import { useT } from "@/lib/store"
import PdfReportView from "@/components/pdf-report-view"

export default function InventoryAltPage() {
  const t = useT()
  const [query, setQuery] = useState("")
  const [material, setMaterial] = useState("")
  const [loading, setLoading] = useState(false)
  const [resultText, setResultText] = useState("")
  const [searchedAt, setSearchedAt] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const MATERIALS = [
    { value: "스테인리스", label: "스테인리스(SUS)" }, { value: "알루미늄", label: "알루미늄" },
    { value: "탄소강", label: "탄소강" }, { value: "주철", label: "주철" },
    { value: "티타늄", label: "티타늄" }, { value: "고경도강", label: "고경도강" },
  ]

  async function handleSearch() {
    if (!material && !query.trim()) return
    setLoading(true); setError(null); setResultText("")
    try {
      const res = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", text: `${material} ${query} 절삭공구 재고 있는 경쟁사 제품을 찾아줘. Sandvik OSG Mitsubishi Kennametal Walter 중에서 구매 가능한 것. 브랜드, 모델명, 직경, 날수, 코팅, 특징을 표로 정리해줘.` }] }),
      })
      const data = await res.json()
      if (data.text) { setResultText(data.text); setSearchedAt(new Date().toLocaleString("ko-KR")) }
      else setError(data.error ?? t("검색 결과가 없습니다.", "No results."))
    } catch { setError(t("검색 실패", "Search failed.")) }
    finally { setLoading(false) }
  }

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50/50">
      <div className="max-w-4xl mx-auto px-6 py-6 space-y-6">
        <div className="flex items-center gap-3">
          <Link href="/products" className="p-2 rounded-lg hover:bg-gray-100 transition-colors"><ArrowLeft className="h-5 w-5" /></Link>
          <div>
            <h1 className="text-2xl font-bold">{t("재고 있는 대체품 검색", "Find In-Stock Alternatives")}</h1>
            <p className="text-muted-foreground text-sm">{t("다른 브랜드에서 재고 있는 유사 절삭공구를 웹에서 검색합니다", "Search web for in-stock alternatives")}</p>
          </div>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
          <p className="text-sm text-amber-800">{t("웹 검색 기반입니다. 실제 재고/가격은 해당 업체에 직접 확인하세요.", "Web-based. Verify stock/pricing with suppliers.")}</p>
        </div>

        <Card className="border-2 border-orange-100">
          <CardHeader className="pb-3"><CardTitle className="text-lg flex items-center gap-2"><Package className="h-5 w-5 text-orange-500" />{t("검색 조건", "Search Criteria")}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-1.5 block">{t("가공 소재", "Material")}</label>
              <div className="flex flex-wrap gap-2">
                {MATERIALS.map(m => (
                  <button key={m.value} onClick={() => setMaterial(material === m.value ? "" : m.value)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${material === m.value ? "bg-orange-500 text-white border-orange-500" : "bg-white border-gray-200 hover:border-orange-300"}`}>{m.label}</button>
                ))}
              </div>
            </div>
            <Input placeholder={t("예: 직경 10mm, 4날, TiAlN...", "e.g., 10mm, 4F, TiAlN...")} value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => e.key === "Enter" && handleSearch()} />
            <Button onClick={handleSearch} disabled={loading || (!material && !query.trim())} className="w-full gap-2">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}{t("웹에서 대체품 검색", "Search Web")}
            </Button>
          </CardContent>
        </Card>

        {loading && <Card><CardContent className="py-12 text-center"><Loader2 className="h-8 w-8 animate-spin mx-auto mb-3 text-orange-500" /><p className="text-muted-foreground">{t("전 세계 공급업체에서 검색 중...", "Searching global suppliers...")}</p></CardContent></Card>}
        {error && <Card className="border-red-200 bg-red-50/50"><CardContent className="py-6 flex items-center gap-3 justify-center"><AlertTriangle className="h-5 w-5 text-red-500" /><span className="text-red-700">{error}</span></CardContent></Card>}

        {resultText && (
          <PdfReportView
            resultText={resultText}
            title={t("재고 대체품 검색 보고서", "In-Stock Alternative Report")}
            subtitle={t("타사 재고 있는 유사 절삭공구", "In-stock similar cutting tools from other brands")}
            searchQuery={`${material} ${query}`.trim()}
            searchedAt={searchedAt}
            sourceBadge={t("웹 검색", "Web Search")}
            language={t("ko", "en") as "ko" | "en"}
          />
        )}
      </div>
    </div>
  )
}
