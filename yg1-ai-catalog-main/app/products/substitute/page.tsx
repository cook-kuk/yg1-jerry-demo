"use client"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { ArrowLeft, Search, ArrowRight, Globe, Database, Loader2, FileText, AlertTriangle } from "lucide-react"
import Link from "next/link"
import { useT } from "@/lib/store"
import PdfReportView from "@/components/pdf-report-view"

export default function SubstituteSearchPage() {
  const t = useT()
  const [query, setQuery] = useState("")
  const [loading, setLoading] = useState(false)
  const [resultText, setResultText] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [searchedAt, setSearchedAt] = useState<string | null>(null)

  async function handleSearch() {
    if (!query.trim()) return
    setLoading(true); setError(null); setResultText("")
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [{ role: "user", text: `${query} 제품의 YG-1 대체품을 찾아줘. 스펙 비교를 표로 정리해줘.` }],
        }),
      })
      const data = await res.json()
      if (data.text) {
        setResultText(data.text)
        setSearchedAt(new Date().toLocaleString("ko-KR"))
      }
      else setError(data.error ?? t("결과를 찾지 못했습니다.", "No results found."))
    } catch { setError(t("검색 중 오류가 발생했습니다.", "Search failed.")) }
    finally { setLoading(false) }
  }

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50/50">
      <div className="max-w-4xl mx-auto px-6 py-6 space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Link href="/products" className="p-2 rounded-lg hover:bg-gray-100 transition-colors"><ArrowLeft className="h-5 w-5" /></Link>
          <div className="flex-1">
            <h1 className="text-2xl font-bold">{t("YG-1 대체품 찾기", "Find YG-1 Substitute")}</h1>
            <p className="text-muted-foreground text-sm">{t("경쟁사 제품명 또는 코드를 입력하면 YG-1 대체품을 찾아드립니다", "Enter a competitor product to find matching YG-1 alternatives")}</p>
          </div>
        </div>

        {/* Search Card */}
        <Card className="border-2 border-blue-100 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2"><Search className="h-5 w-5 text-blue-500" />{t("경쟁사 제품 검색", "Competitor Product Search")}</CardTitle>
            <CardDescription>{t("제품명, 코드, 시리즈명 중 아무거나 입력하세요", "Enter product name, code, or series")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-2">
              <Input placeholder={t("예: Sandvik CoroMill Plura, OSG AE-VMS...", "e.g., Sandvik CoroMill Plura...")} value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => e.key === "Enter" && handleSearch()} className="text-base" />
              <Button onClick={handleSearch} disabled={loading || !query.trim()} className="gap-2 px-6">
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}{t("검색", "Search")}
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {["Sandvik CoroMill", "OSG AE-VMS", "Mitsubishi VQ", "Kennametal HARVI", "Walter MC326"].map(ex => (
                <button key={ex} onClick={() => setQuery(ex)} className="px-3 py-1 rounded-full text-xs bg-gray-100 hover:bg-gray-200 transition-colors">{ex}</button>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Loading */}
        {loading && (
          <Card className="border-blue-100"><CardContent className="py-16 text-center">
            <div className="relative inline-block mb-4">
              <div className="w-16 h-16 rounded-full border-4 border-blue-100 border-t-blue-500 animate-spin" />
              <Search className="h-6 w-6 text-blue-500 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
            </div>
            <p className="font-medium text-gray-700">{t("대체품 분석 중...", "Analyzing substitutes...")}</p>
            <div className="flex justify-center gap-8 mt-6 text-xs">
              <span className="flex items-center gap-1.5 text-blue-600"><Globe className="h-3.5 w-3.5" />{t("웹 검색", "Web Search")}</span>
              <ArrowRight className="h-3.5 w-3.5 text-gray-300" />
              <span className="flex items-center gap-1.5 text-gray-400"><Database className="h-3.5 w-3.5" />{t("DB 매칭", "DB Match")}</span>
              <ArrowRight className="h-3.5 w-3.5 text-gray-300" />
              <span className="flex items-center gap-1.5 text-gray-400"><FileText className="h-3.5 w-3.5" />{t("보고서 생성", "Report")}</span>
            </div>
          </CardContent></Card>
        )}

        {/* Error */}
        {error && (
          <Card className="border-red-200 bg-red-50/50"><CardContent className="py-6 flex items-center gap-3 justify-center">
            <AlertTriangle className="h-5 w-5 text-red-500" />
            <span className="text-red-700">{error}</span>
          </CardContent></Card>
        )}

        {resultText && (
          <PdfReportView
            resultText={resultText}
            title={t("대체품 비교 분석 보고서", "Substitute Comparison Report")}
            subtitle={t("경쟁사 제품 vs YG-1 대체품", "Competitor vs YG-1 Alternative")}
            searchQuery={query}
            searchedAt={searchedAt}
            sourceBadge={t("웹 검색 + 내부 DB", "Web + Internal DB")}
            language={t("ko", "en") as "ko" | "en"}
          />
        )}
      </div>
    </div>
  )
}
