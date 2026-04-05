"use client"

import { useState, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Printer, Clock, CheckCircle2, Search, Globe } from "lucide-react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"

const PROSE_CLASSES = `
  prose prose-sm max-w-none
  prose-headings:text-[#C8102E] prose-headings:font-bold prose-headings:tracking-tight
  prose-h2:text-base prose-h2:mt-6 prose-h2:mb-3 prose-h2:pb-1 prose-h2:border-b prose-h2:border-gray-200
  prose-h3:text-sm prose-h3:mt-4 prose-h3:mb-2
  prose-p:text-[13px] prose-p:leading-relaxed prose-p:text-gray-700
  prose-strong:text-[#C8102E]
  prose-table:border-collapse prose-table:w-full prose-table:text-xs
  prose-th:bg-gray-100 prose-th:border prose-th:border-gray-200 prose-th:px-3 prose-th:py-2 prose-th:text-left prose-th:font-semibold prose-th:text-gray-700
  prose-td:border prose-td:border-gray-200 prose-td:px-3 prose-td:py-2
  prose-tr:even:bg-gray-50/50
  prose-li:text-[13px] prose-li:text-gray-700
  prose-code:bg-gray-100 prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded prose-code:text-[12px] prose-code:text-[#C8102E]
  prose-a:text-blue-600 prose-a:no-underline hover:prose-a:underline
`

export default function PdfReportView({
  resultText,
  title,
  subtitle,
  searchQuery,
  searchedAt,
  sourceBadge,
  language = "ko",
}: {
  resultText: string
  title: string
  subtitle: string
  searchQuery?: string
  searchedAt: string | null
  sourceBadge?: string
  language?: "ko" | "en"
}) {
  const t = (ko: string, en: string) => language === "ko" ? ko : en
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const reportRef = useRef<HTMLDivElement>(null)

  function handlePrint() {
    if (!reportRef.current) return
    const w = window.open("", "_blank")
    if (!w) return
    w.document.write(`<!DOCTYPE html><html><head><title>${title}</title>
    <style>
      *{margin:0;padding:0;box-sizing:border-box}
      body{font-family:'Pretendard',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#1a1a1a;padding:40px;max-width:800px;margin:0 auto}
      h1{font-size:22px;border-bottom:3px solid #C8102E;padding-bottom:8px;margin-bottom:16px}
      h2{font-size:16px;color:#C8102E;margin-top:24px;margin-bottom:8px}
      h3{font-size:14px;margin-top:16px;margin-bottom:6px}
      p{font-size:13px;line-height:1.7;margin-bottom:8px}
      table{width:100%;border-collapse:collapse;margin:12px 0;font-size:12px}
      th{background:#f8f9fa;border:1px solid #dee2e6;padding:8px 10px;text-align:left;font-weight:600}
      td{border:1px solid #dee2e6;padding:7px 10px}
      tr:nth-child(even){background:#f8f9fa}
      .header{display:flex;justify-content:space-between;align-items:center;margin-bottom:24px}
      .logo{font-size:28px;font-weight:800;color:#C8102E}
      .meta{font-size:11px;color:#888;text-align:right}
      .footer{margin-top:32px;padding-top:12px;border-top:1px solid #dee2e6;font-size:10px;color:#999}
      strong{color:#C8102E}
      @media print{body{padding:20px}}
    </style></head><body>
    <div class="header"><div class="logo">YG-1</div><div class="meta">${title}<br/>${searchedAt ?? ""}<br/>${searchQuery ? "검색: " + searchQuery : ""}</div></div>
    <h1>${title}</h1>
    ${reportRef.current.innerHTML}
    <div class="footer">본 보고서는 AI 분석 기반이며, 정확한 스펙은 제조사 카탈로그를 참조하세요. | YG-1 Co., Ltd. | www.yg1.kr</div>
    </body></html>`)
    w.document.close()
    w.print()
  }

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
          <span>{t("분석 완료", "Analysis Complete")}</span>
          {searchedAt && <><span className="mx-1">|</span><Clock className="h-3 w-3" /><span>{searchedAt}</span></>}
        </div>
        <div className="flex gap-1.5">
          <Button variant="outline" size="sm" className="text-xs h-8 px-2" onClick={() => setIsCollapsed(c => !c)}>
            {isCollapsed ? "▼" : "▲"}
          </Button>
          <Button variant="outline" size="sm" className="text-xs h-8 px-2" onClick={() => setIsFullscreen(f => !f)}>
            {isFullscreen ? "⊡" : "⊞"}
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5 text-xs h-8" onClick={handlePrint}>
            <Printer className="h-3.5 w-3.5" />{t("인쇄", "Print")}
          </Button>
        </div>
      </div>

      {/* Fullscreen backdrop */}
      {isFullscreen && <div className="fixed inset-0 bg-black/40 z-40" onClick={() => setIsFullscreen(false)} />}

      {/* Report card */}
      <div className={`bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden transition-all duration-300 ${isFullscreen ? "fixed inset-4 z-50 rounded-2xl shadow-2xl flex flex-col" : ""} ${isCollapsed ? "max-h-[72px]" : ""}`}>
        {/* Fullscreen exit bar */}
        {isFullscreen && (
          <div className="bg-gray-900 px-4 py-2 flex items-center justify-between shrink-0">
            <span className="text-white/60 text-xs">{t("전체화면 모드", "Fullscreen Mode")}</span>
            <button onClick={() => setIsFullscreen(false)} className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors">
              ✕ {t("원래 크기로", "Exit Fullscreen")}
            </button>
          </div>
        )}

        {/* Red header */}
        <div className="bg-gradient-to-r from-[#C8102E] to-[#E31937] px-8 py-5 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-white font-bold text-lg tracking-tight">{title}</h2>
            <p className="text-white/70 text-xs mt-0.5">{subtitle}</p>
          </div>
          <div className="text-right">
            <div className="text-white font-extrabold text-2xl tracking-tight">YG-1</div>
            <p className="text-white/60 text-[10px]">Cutting Tool Solutions</p>
          </div>
        </div>

        {/* Info bar */}
        <div className="bg-gray-50 border-b px-8 py-3 flex items-center gap-4 text-xs shrink-0">
          {searchQuery && <Badge variant="outline" className="gap-1"><Search className="h-3 w-3" />{searchQuery}</Badge>}
          {searchedAt && <span className="text-muted-foreground">{searchedAt}</span>}
          {sourceBadge && <Badge className="bg-blue-50 text-blue-700 border-blue-200 gap-1"><Globe className="h-3 w-3" />{sourceBadge}</Badge>}
        </div>

        {/* Content — resizable */}
        <div className={`overflow-auto ${isCollapsed ? "hidden" : ""}`}
          style={{ resize: isFullscreen ? "none" : "vertical", minHeight: 120, maxHeight: isFullscreen ? undefined : "80vh", height: isFullscreen ? "calc(100% - 180px)" : undefined }}>
          <div ref={reportRef} className="px-8 py-6">
            <div className={PROSE_CLASSES}>
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{resultText}</ReactMarkdown>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-gray-50 border-t px-8 py-3 flex items-center justify-between text-[10px] text-gray-400 shrink-0">
          <span>{t("본 보고서는 AI 분석 기반이며, 정확한 스펙은 제조사 카탈로그를 참조하세요.", "AI-based analysis. Verify specs with manufacturer catalogs.")}</span>
          <span>YG-1 Co., Ltd. | www.yg1.kr</span>
        </div>
      </div>
    </div>
  )
}
