"use client"

import { useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { ArrowLeft, Search, Package, Loader2, Filter, AlertTriangle } from "lucide-react"
import Link from "next/link"
import { useT } from "@/lib/store"
import PdfReportView from "@/components/pdf-report-view"

export default function ProductLookupPage() {
  const t = useT()
  const [search, setSearch] = useState("")
  const [loading, setLoading] = useState(false)
  const [resultText, setResultText] = useState("")
  const [searchedAt, setSearchedAt] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [typeFilter, setTypeFilter] = useState<string | null>(null)

  async function fetchProducts(query?: string) {
    const q = query ?? search
    if (!q.trim() && !typeFilter) return
    setLoading(true); setError(null); setResultText("")
    try {
      const filterPart = typeFilter ? ` ${typeFilter} 계열` : ""
      const searchText = q.trim()
        ? `${q}${filterPart} 제품 정보를 알려줘. 코드, 브랜드, 시리즈, 직경, 날수, 코팅, 소재태그를 표로 정리해줘.`
        : `YG-1${filterPart} 인기 제품 목록을 보여줘. 코드, 브랜드, 시리즈, 직경, 날수, 코팅을 표로 정리. 최대 15개.`
      const res = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", text: searchText }] }),
      })
      const data = await res.json()
      if (data.text) { setResultText(data.text); setSearchedAt(new Date().toLocaleString("ko-KR")) }
      else setError(data.error ?? t("검색 결과가 없습니다.", "No results."))
    } catch { setError(t("검색 실패", "Search failed.")) }
    finally { setLoading(false) }
  }

  const TOOL_TYPES = ["Milling", "Holemaking", "Threading", "Turning"]

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50/50">
      <div className="max-w-5xl mx-auto px-6 py-6 space-y-6">
        <div className="flex items-center gap-3">
          <Link href="/products" className="p-2 rounded-lg hover:bg-gray-100 transition-colors"><ArrowLeft className="h-5 w-5" /></Link>
          <div>
            <h1 className="text-2xl font-bold">{t("제품 정보 확인", "Product Lookup")}</h1>
            <p className="text-muted-foreground text-sm">{t("YG-1 제품 DB에서 검색하고 상세 정보를 확인하세요", "Browse and search the YG-1 product database")}</p>
          </div>
        </div>

        <div className="flex gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder={t("제품 코드, 시리즈명, 브랜드로 검색...", "Search by code, series, brand...")} className="pl-9" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === "Enter") fetchProducts() }} />
          </div>
          <button onClick={() => fetchProducts()} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 flex items-center gap-1.5">
            <Search className="h-4 w-4" />{t("검색", "Search")}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-muted-foreground" />
          <div className="flex gap-1.5">
            <button onClick={() => { setTypeFilter(null) }} className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${!typeFilter ? "bg-blue-500 text-white" : "bg-gray-100 hover:bg-gray-200"}`}>{t("전체", "All")}</button>
            {TOOL_TYPES.map(tt => (
              <button key={tt} onClick={() => setTypeFilter(typeFilter === tt ? null : tt)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${typeFilter === tt ? "bg-blue-500 text-white" : "bg-gray-100 hover:bg-gray-200"}`}>{tt}</button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <span className="text-xs text-muted-foreground">{t("빠른 검색:", "Quick:")}</span>
          {["E5E83", "GAA31", "CG3S37", "TiAlN 4날", "알루미늄 엔드밀", "φ10mm 스퀘어"].map(ex => (
            <button key={ex} onClick={() => { setSearch(ex); fetchProducts(ex) }} className="px-2.5 py-0.5 rounded-full text-xs bg-gray-100 hover:bg-gray-200 transition-colors">{ex}</button>
          ))}
        </div>

        {loading && <div className="py-12 text-center"><Loader2 className="h-8 w-8 animate-spin mx-auto mb-3 text-blue-500" /><p className="text-muted-foreground text-sm">{t("제품 데이터를 검색 중...", "Searching...")}</p></div>}
        {error && <Card className="border-red-200 bg-red-50/50"><CardContent className="py-6 flex items-center gap-3 justify-center"><AlertTriangle className="h-5 w-5 text-red-500" /><span className="text-red-700">{error}</span></CardContent></Card>}

        {resultText && (
          <PdfReportView
            resultText={resultText}
            title={t("제품 정보 보고서", "Product Information Report")}
            subtitle={t("YG-1 내부 DB 검색 결과", "YG-1 Internal DB Search Results")}
            searchQuery={`${search} ${typeFilter ?? ""}`.trim()}
            searchedAt={searchedAt}
            sourceBadge={t("내부 DB", "Internal DB")}
            language={t("ko", "en") as "ko" | "en"}
          />
        )}

        {!loading && !resultText && !error && (
          <Card><CardContent className="py-12 text-center">
            <Package className="h-10 w-10 mx-auto mb-3 text-muted-foreground/40" />
            <p className="text-muted-foreground">{t("검색어를 입력하거나 카테고리를 선택하세요", "Enter a search term or select a category")}</p>
          </CardContent></Card>
        )}
      </div>
    </div>
  )
}
