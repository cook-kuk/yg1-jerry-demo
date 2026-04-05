"use client"

import { useEffect, useMemo, useState } from "react"
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Filter,
  Lock,
  MessageCircle,
  RefreshCw,
  Star,
  User,
  X,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { BarChart3 } from "lucide-react"
import type { FeedbackEntryDto, FeedbackEventEntryDto } from "@/lib/contracts/feedback"
import { FeedbackAnalytics } from "@/components/admin/feedback-analytics"
import { parseFeedbackListResponse } from "@/lib/frontend/feedback/feedback-client"
import { useApp, useT } from "@/lib/store"

const AUTHOR_TYPE_CONFIG = {
  internal: { label: "Internal Dev", cls: "bg-blue-100 text-blue-700" },
  customer: { label: "Customer", cls: "bg-green-100 text-green-700" },
  anonymous: { label: "Anonymous", cls: "bg-gray-100 text-gray-600" },
} as const

const EVENT_TYPE_CONFIG = {
  turn_feedback: { label: "Turn Feedback", cls: "bg-indigo-100 text-indigo-700", icon: MessageCircle },
  success_case: { label: "Success Case", cls: "bg-emerald-100 text-emerald-700", icon: CheckCircle2 },
  failure_case: { label: "Failure Case", cls: "bg-rose-100 text-rose-700", icon: AlertTriangle },
} as const

const TAG_COLORS: Record<string, string> = {
  "wrong-product": "bg-red-100 text-red-700",
  "good-result": "bg-green-100 text-green-700",
  "slow-response": "bg-amber-100 text-amber-700",
  "missing-evidence": "bg-purple-100 text-purple-700",
  "ui-issue": "bg-orange-100 text-orange-700",
  "good-evidence": "bg-emerald-100 text-emerald-700",
  "wrong-condition": "bg-red-100 text-red-700",
}

const PAGE_SIZE = 10

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("ko-KR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function clipText(value: string | null | undefined, maxLength = 120) {
  const text = value?.trim() ?? ""
  if (!text) return "-"
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text
}

function formatFeedbackLabel(value: string | null) {
  if (value === "good") return "Good"
  if (value === "bad") return "Poor"
  if (value === "neutral") return "Normal"
  return null
}

function feedbackTone(value: string | null) {
  if (value === "good") return "bg-emerald-100 text-emerald-700"
  if (value === "bad") return "bg-rose-100 text-rose-700"
  if (value === "neutral") return "bg-gray-100 text-gray-700"
  return "bg-gray-100 text-gray-500"
}

function buildFeedbackFileUrl(filename: string) {
  return `/api/feedback/files/${encodeURIComponent(filename)}`
}

function StarRating({ rating }: { rating: number | null }) {
  if (rating == null) return <span className="text-xs text-gray-400">No Rating</span>
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map(i => (
        <Star
          key={i}
          size={14}
          className={i <= rating ? "fill-yellow-400 text-yellow-400" : "text-gray-300"}
        />
      ))}
    </div>
  )
}

function SectionTitle({ children }: { children: string }) {
  return <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">{children}</h3>
}

function PaginationBar({
  page,
  totalPages,
  totalItems,
  onPageChange,
  t,
}: {
  page: number
  totalPages: number
  totalItems: number
  onPageChange: (nextPage: number) => void
  t: (ko: string, en: string) => string
}) {
  if (totalItems <= PAGE_SIZE || totalPages <= 1) return null

  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-3">
      <div className="text-xs text-gray-500">
        {t(`총 ${totalItems}건 · ${page} / ${totalPages} 페이지`, `Total ${totalItems} · Page ${page} / ${totalPages}`)}
      </div>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="h-8 px-3 text-xs"
        >
          {t("이전", "Prev")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="h-8 px-3 text-xs"
        >
          {t("다음", "Next")}
        </Button>
      </div>
    </div>
  )
}

function MessageBubble({
  role,
  text,
  chips,
}: {
  role: string
  text: string
  chips?: string[]
}) {
  const isUser = role === "user"
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm shadow-sm ${
          isUser ? "bg-blue-600 text-white" : "bg-white text-gray-800 border border-gray-200"
        }`}
      >
        <div className={`mb-1 text-[11px] font-semibold ${isUser ? "text-blue-100" : "text-gray-500"}`}>
          {isUser ? "User" : "AI"}
        </div>
        <div className="whitespace-pre-wrap break-words">{text}</div>
        {chips && chips.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {chips.map(chip => (
              <span
                key={chip}
                className={`rounded-full px-2 py-0.5 text-[11px] ${
                  isUser ? "bg-white/15 text-blue-50" : "bg-gray-100 text-gray-600"
                }`}
              >
                {chip}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

type ConversationRecommendedProduct = NonNullable<FeedbackEventEntryDto["recommendedProducts"]>[number]

function messageContainsRecommendedProduct(
  text: string,
  products: ConversationRecommendedProduct[]
) {
  const normalizedText = text.toLowerCase()
  return products.some(product => {
    const productCode = product.productCode.trim().toLowerCase()
    const displayCode = product.displayCode.trim().toLowerCase()
    return Boolean(
      (productCode && normalizedText.includes(productCode)) ||
      (displayCode && normalizedText.includes(displayCode))
    )
  })
}

function buildFallbackConversationRecommendations(entry: FeedbackEventEntryDto) {
  if (!entry.candidateHighlights || entry.candidateHighlights.length === 0) return []

  const targetText = entry.aiResponse ?? entry.lastAiResponse
  if (!targetText?.trim()) return []

  const normalizedTargetText = targetText.toLowerCase()
  const products = entry.candidateHighlights
    .filter(candidate => {
      const productCode = candidate.productCode.trim().toLowerCase()
      const displayCode = candidate.displayCode.trim().toLowerCase()
      return Boolean(
        (productCode && normalizedTargetText.includes(productCode)) ||
        (displayCode && normalizedTargetText.includes(displayCode))
      )
    })
    .map(candidate => ({
      rank: candidate.rank ?? 0,
      productCode: candidate.productCode,
      displayCode: candidate.displayCode,
      brand: null,
      seriesName: null,
      diameterMm: null,
      fluteCount: null,
      coating: null,
      toolMaterial: null,
      score: candidate.score ?? 0,
      matchStatus: "approximate",
    }))

  if (products.length === 0) return []

  const matchedIndex = entry.conversationSnapshot?.findIndex(
    message => message.role === "ai" && message.text === targetText
  ) ?? -1

  return [{
    messageIndex: matchedIndex >= 0 ? matchedIndex : Number.MAX_SAFE_INTEGER,
    anchorText: targetText,
    products,
  }]
}

function findConversationRecommendationIndex(
  entry: FeedbackEventEntryDto,
  products: ConversationRecommendedProduct[],
  anchorText?: string | null
) {
  const messages = entry.conversationSnapshot?.filter(message => message.role === "ai") ?? []
  if (messages.length === 0) return Number.MAX_SAFE_INTEGER

  if (anchorText?.trim()) {
    const exactMatch = messages.find(message => message.text === anchorText)
    if (exactMatch?.index != null) return exactMatch.index
  }

  const loweredCodes = products.flatMap(product => [
    product.productCode.trim().toLowerCase(),
    product.displayCode.trim().toLowerCase(),
  ]).filter(Boolean)

  if (loweredCodes.length > 0) {
    const codeMatched = messages.find(message => {
      const text = message.text.toLowerCase()
      return loweredCodes.some(code => text.includes(code))
    })
    if (codeMatched?.index != null) return codeMatched.index
  }

  return messages[messages.length - 1]?.index ?? Number.MAX_SAFE_INTEGER
}

function getConversationRecommendations(entry: FeedbackEventEntryDto) {
  if (entry.conversationRecommendations && entry.conversationRecommendations.length > 0) {
    return entry.conversationRecommendations
  }

  if (entry.recommendedProducts && entry.recommendedProducts.length > 0) {
    const targetText = entry.aiResponse ?? entry.lastAiResponse ?? null
    const matchedIndex = findConversationRecommendationIndex(entry, entry.recommendedProducts, targetText)

    return [{
      messageIndex: matchedIndex,
      anchorText: targetText,
      products: entry.recommendedProducts,
    }]
  }

  return buildFallbackConversationRecommendations(entry)
}

function getInlineRecommendedProductsForMessage(
  entry: FeedbackEventEntryDto,
  message: NonNullable<FeedbackEventEntryDto["conversationSnapshot"]>[number]
) {
  if (message.role !== "ai") return []

  const messageRecommendations = getConversationRecommendations(entry)
  const exactMatch = message.index != null
    ? messageRecommendations.find(recommendation => recommendation.messageIndex === message.index)
    : null
  if (exactMatch) return exactMatch.products

  if (messageRecommendations.length > 0) {
    const textMatched = messageRecommendations.find(recommendation => {
      if (recommendation.anchorText?.trim() && recommendation.anchorText === message.text) {
        return true
      }

      return messageContainsRecommendedProduct(message.text, recommendation.products)
    })
    if (textMatched) return textMatched.products
  }

  if (entry.recommendedProducts && entry.recommendedProducts.length > 0) {
    if (messageContainsRecommendedProduct(message.text, entry.recommendedProducts)) {
      return entry.recommendedProducts
    }
  }

  return []
}

function RecommendedProductSummary({
  product,
}: {
  product: ConversationRecommendedProduct
}) {
  return (
    <div className="rounded-2xl border border-blue-200 bg-blue-50 p-3">
      <div className="mb-1.5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] text-gray-500">#{product.rank || "-"}</div>
          <div className="truncate text-lg font-bold text-gray-900">{product.displayCode || product.productCode}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
            {product.brand && <span className="font-semibold text-purple-700">{product.brand}</span>}
            {product.seriesName && <span className="text-blue-700 font-medium">{product.seriesName}</span>}
          </div>
        </div>
        <div className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-blue-700">
          {product.score}점
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-xs text-gray-700">
        {product.diameterMm != null && <span>φ{product.diameterMm}mm</span>}
        {product.fluteCount != null && <span>{product.fluteCount}날</span>}
        {product.coating && <span>{product.coating}</span>}
        {product.toolMaterial && <span>{product.toolMaterial}</span>}
      </div>
      <div className="mt-1.5 text-[11px] text-gray-500">
        {product.matchStatus === "exact" ? "정확 매칭" : "근사 후보"}
      </div>
    </div>
  )
}

function InlineRecommendedProducts({
  products,
}: {
  products: ConversationRecommendedProduct[]
}) {
  if (products.length === 0) return null

  return (
    <div className="mt-2 space-y-2 pl-4">
      <div className="text-xs font-semibold text-blue-700">추천 제품</div>
      <div className="space-y-2">
        {products.map(product => (
          <RecommendedProductSummary
            key={`${product.productCode}-${product.rank}`}
            product={product}
          />
        ))}
      </div>
    </div>
  )
}

export default function FeedbackViewerPage() {
  const { currentUser } = useApp()
  const t = useT()
  const [generalEntries, setGeneralEntries] = useState<FeedbackEntryDto[]>([])
  const [feedbackEntries, setFeedbackEntries] = useState<FeedbackEventEntryDto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [generalPage, setGeneralPage] = useState(1)
  const [historyPage, setHistoryPage] = useState(1)
  const [successPage, setSuccessPage] = useState(1)
  const [filterDept, setFilterDept] = useState("")
  const [filterAuthor, setFilterAuthor] = useState("")
  const [selectedGeneralEntry, setSelectedGeneralEntry] = useState<FeedbackEntryDto | null>(null)
  const [selectedFeedbackEntry, setSelectedFeedbackEntry] = useState<FeedbackEventEntryDto | null>(null)

  // ── 코너스톤 피드백 관리자 필드 ──
  const [adminFields, setAdminFields] = useState<Record<string, { csComment: string; dueDate: string; completed: string }>>({})
  const [savingId, setSavingId] = useState<string | null>(null)

  useEffect(() => {
    fetch("/api/feedback/admin").then(r => r.json()).then(d => {
      const raw = d.fields ?? {}
      const migrated: Record<string, { csComment: string; dueDate: string; completed: string }> = {}
      for (const [id, af] of Object.entries(raw) as [string, Record<string, unknown>][]) {
        const c = af.completed
        migrated[id] = {
          csComment: (af.csComment as string) ?? "",
          dueDate: (af.dueDate as string) ?? "",
          completed: typeof c === "boolean" ? (c ? "Done" : "Incomplete") : (c as string) ?? "Incomplete",
        }
      }
      setAdminFields(migrated)
    }).catch(() => {})
  }, [])

  const saveAdminField = async (id: string, field: string, value: string) => {
    const current = adminFields[id] ?? { csComment: "", dueDate: "", completed: "Incomplete" }
    const updated = { ...current, [field]: value }
    setAdminFields(prev => ({ ...prev, [id]: updated }))
    setSavingId(id)
    try {
      await fetch("/api/feedback/admin", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedbackId: id, ...updated }),
      })
    } catch {}
    setTimeout(() => setSavingId(prev => prev === id ? null : prev), 800)
  }

  const fetchFeedback = async () => {
    setLoading(true)
    setError(null)
    try {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 10000)
      const res = await fetch("/api/feedback", { signal: controller.signal })
      clearTimeout(timeout)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = parseFeedbackListResponse(await res.json())
      setGeneralEntries(data.generalEntries ?? [])
      setFeedbackEntries(data.feedbackEntries ?? [])
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setError("Request timed out. Please refresh.")
      } else {
        setError(err instanceof Error ? err.message : "Failed to load")
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchFeedback()
  }, [])

  const averageRating = useMemo(() => {
    const ratedEntries = generalEntries.filter(entry => entry.rating != null)
    if (ratedEntries.length === 0) return "-"
    const total = ratedEntries.reduce((sum, entry) => sum + (entry.rating ?? 0), 0)
    return (total / ratedEntries.length).toFixed(1)
  }, [generalEntries])

  const historyEntries = useMemo(
    () => [...feedbackEntries]
      .filter(entry => entry.type !== "success_case")
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
    [feedbackEntries]
  )
  const successEntries = useMemo(
    () => [...feedbackEntries]
      .filter(entry => entry.type === "success_case")
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
    [feedbackEntries]
  )
  const parsedGeneralEntries = useMemo(
    () => generalEntries.map(e => {
      const m = e.authorName?.match(/^\[(.+?)\]\s*(.+)$/)
      return { entry: e, department: m?.[1] ?? "", author: m?.[2] ?? e.authorName ?? "" }
    }),
    [generalEntries]
  )
  const deptOptions = useMemo(() => [...new Set(parsedGeneralEntries.map(p => p.department).filter(Boolean))].sort(), [parsedGeneralEntries])
  const authorOptions = useMemo(() => [...new Set(parsedGeneralEntries.map(p => p.author).filter(Boolean))].sort(), [parsedGeneralEntries])

  const sortedGeneralEntries = useMemo(
    () => parsedGeneralEntries
      .filter(p => (!filterDept || p.department === filterDept) && (!filterAuthor || p.author === filterAuthor))
      .map(p => p.entry)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
    [parsedGeneralEntries, filterDept, filterAuthor]
  )

  const turnFeedbackCount = historyEntries.filter(entry => entry.type === "turn_feedback").length
  const successCaseCount = successEntries.length

  const generalTotalPages = Math.max(1, Math.ceil(generalEntries.length / PAGE_SIZE))
  const historyTotalPages = Math.max(1, Math.ceil(historyEntries.length / PAGE_SIZE))
  const successTotalPages = Math.max(1, Math.ceil(successEntries.length / PAGE_SIZE))

  useEffect(() => {
    if (generalPage > generalTotalPages) setGeneralPage(generalTotalPages)
  }, [generalPage, generalTotalPages])

  useEffect(() => {
    if (historyPage > historyTotalPages) setHistoryPage(historyTotalPages)
  }, [historyPage, historyTotalPages])

  useEffect(() => {
    if (successPage > successTotalPages) setSuccessPage(successTotalPages)
  }, [successPage, successTotalPages])

  const pagedGeneralEntries = useMemo(
    () => sortedGeneralEntries.slice((generalPage - 1) * PAGE_SIZE, generalPage * PAGE_SIZE),
    [sortedGeneralEntries, generalPage]
  )
  const pagedHistoryEntries = useMemo(
    () => historyEntries.slice((historyPage - 1) * PAGE_SIZE, historyPage * PAGE_SIZE),
    [historyEntries, historyPage]
  )
  const pagedSuccessEntries = useMemo(
    () => successEntries.slice((successPage - 1) * PAGE_SIZE, successPage * PAGE_SIZE),
    [successEntries, successPage]
  )

  if (currentUser.role !== "admin") {
    return (
      <div className="min-h-screen bg-gray-50 px-6 py-12">
        <div className="mx-auto max-w-2xl">
          <Card className="border-gray-200 py-0">
            <CardContent className="flex flex-col items-center gap-4 px-8 py-12 text-center">
              <div className="rounded-full bg-gray-100 p-4 text-gray-500">
                <Lock className="h-8 w-8" />
              </div>
              <div className="space-y-1">
                <h1 className="text-xl font-semibold text-gray-900">{t("관리자 모드에서만 확인할 수 있습니다", "Admin access required")}</h1>
                <p className="text-sm text-gray-500">{t("피드백 탭은 관리자 권한에서만 열 수 있도록 제한되어 있습니다.", "Feedback tab is restricted to admin users only.")}</p>
              </div>
              <Button variant="outline" onClick={() => window.history.back()} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                {t("돌아가기", "Go Back")}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="border-b bg-white px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" className="gap-1" onClick={() => window.history.back()}>
              <ArrowLeft size={14} />
              {t("돌아가기", "Go Back")}
            </Button>
            <div>
              <h1 className="text-lg font-bold text-gray-900">{t("피드백 관리", "Feedback Management")}</h1>
              <p className="text-xs text-gray-500">
                {t("의견 남기기와 대화 피드백을 관리자 모드에서 검토합니다.", "Review general feedback and conversation feedback in admin mode.")}
                <span className="ml-2 text-gray-400">
                  최종 업데이트: {process.env.NEXT_PUBLIC_BUILD_TIMESTAMP ?? "dev"}
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/feedback/table"
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 rounded-lg hover:bg-blue-100 border border-blue-200"
            >
              <BarChart3 size={12} />
              {t("평가 테이블", "Evaluation Table")}
            </a>
            <Button variant="outline" size="sm" onClick={fetchFeedback} className="gap-1">
              <RefreshCw size={12} />
              {t("새로고침", "Refresh")}
            </Button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl p-6">
        <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Card className="py-0">
            <CardContent className="p-4 text-center">
              <div className="text-2xl font-bold text-gray-900">{generalEntries.length}</div>
              <div className="text-xs text-gray-500">General Feedback</div>
            </CardContent>
          </Card>
          <Card className="py-0">
            <CardContent className="p-4 text-center">
              <div className="text-2xl font-bold text-indigo-600">{turnFeedbackCount}</div>
              <div className="text-xs text-gray-500">Turn Feedback</div>
            </CardContent>
          </Card>
          <Card className="py-0">
            <CardContent className="p-4 text-center">
              <div className="text-2xl font-bold text-emerald-600">{successCaseCount}</div>
              <div className="text-xs text-gray-500">Success Case</div>
            </CardContent>
          </Card>
          <Card className="py-0">
            <CardContent className="p-4 text-center">
              <div className="text-2xl font-bold text-amber-600">{averageRating}</div>
              <div className="text-xs text-gray-500">Avg. Rating</div>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="general" className="gap-4">
          <TabsList className="w-full justify-start bg-transparent p-0">
            <TabsTrigger value="general" className="border border-gray-200 bg-white px-4 data-[state=active]:border-blue-200 data-[state=active]:bg-blue-50">
              {t("의견 남기기", "General Feedback")}
            </TabsTrigger>
            <TabsTrigger value="history" className="border border-gray-200 bg-white px-4 data-[state=active]:border-blue-200 data-[state=active]:bg-blue-50">
              {t("피드백 내역", "Feedback History")}
            </TabsTrigger>
            <TabsTrigger value="success" className="border border-gray-200 bg-white px-4 data-[state=active]:border-blue-200 data-[state=active]:bg-blue-50">
              {t("좋은 사례 공유", "Success Cases")}
            </TabsTrigger>
            <TabsTrigger value="analytics" className="border border-gray-200 bg-white px-4 data-[state=active]:border-purple-200 data-[state=active]:bg-purple-50 gap-1">
              <BarChart3 className="h-3.5 w-3.5" />
              {t("피드백 분석", "Feedback Analytics")}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="general">
            {/* ── 부서 / 작성자 필터 ── */}
            {!loading && !error && generalEntries.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Filter size={14} className="text-gray-400" />
                <select value={filterDept} onChange={e => { setFilterDept(e.target.value); setGeneralPage(1) }} className="text-xs border rounded-lg px-2 py-1.5 text-gray-600 bg-white">
                  <option value="">{t("부서 전체", "All Departments")}</option>
                  {deptOptions.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
                <select value={filterAuthor} onChange={e => { setFilterAuthor(e.target.value); setGeneralPage(1) }} className="text-xs border rounded-lg px-2 py-1.5 text-gray-600 bg-white">
                  <option value="">{t("작성자 전체", "All Authors")}</option>
                  {authorOptions.map(a => <option key={a} value={a}>{a}</option>)}
                </select>
                {(filterDept || filterAuthor) && (
                  <button onClick={() => { setFilterDept(""); setFilterAuthor(""); setGeneralPage(1) }} className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 px-2 py-1 rounded hover:bg-gray-100">
                    <X size={12} /> {t("초기화", "Reset")}
                  </button>
                )}
                <span className="text-xs text-gray-400 ml-auto">{sortedGeneralEntries.length}건</span>
              </div>
            )}
            {loading ? (
              <div className="py-12 text-center text-gray-500">Loading...</div>
            ) : error ? (
              <div className="py-12 text-center text-red-500">{t("오류", "Error")}: {error}</div>
            ) : sortedGeneralEntries.length === 0 ? (
              <div className="py-12 text-center text-gray-400">
                <MessageCircle className="mx-auto mb-2 h-8 w-8 opacity-50" />
                <div>{t("저장된 의견이 없습니다.", "No feedback entries found.")}</div>
              </div>
            ) : (
              <div className="space-y-3">
                {pagedGeneralEntries.map(entry => {
                  const authorConfig = AUTHOR_TYPE_CONFIG[entry.authorType]
                  const deptMatch = entry.authorName?.match(/^\[(.+?)\]\s*(.+)$/)
                  const department = deptMatch?.[1]
                  const authorDisplay = deptMatch?.[2] ?? entry.authorName
                  const af = adminFields[entry.id] ?? { csComment: "", dueDate: "", completed: "Incomplete" }
                  return (
                    <div key={entry.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedGeneralEntry(entry)}
                        className="block w-full text-left"
                      >
                        <Card className={`py-0 transition-shadow hover:shadow-md ${af.completed === "Done" ? "border-emerald-300 bg-emerald-50/30" : af.completed === "DB Error" ? "border-amber-300 bg-amber-50/30" : "border-gray-200"}`}>
                          <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
                            <div className="min-w-0 flex-1">
                              <div className="mb-2 flex flex-wrap items-center gap-2">
                                <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${authorConfig.cls}`}>
                                  {authorConfig.label}
                                </span>
                                {department && (
                                  <span className="rounded-lg bg-indigo-100 text-indigo-700 px-2 py-0.5 text-[11px] font-bold border border-indigo-200">
                                    {department}
                                  </span>
                                )}
                                {authorDisplay && (
                                  <span className="flex items-center gap-1 text-xs font-medium text-gray-700">
                                    <User size={12} />
                                    {authorDisplay}
                                  </span>
                                )}
                                <StarRating rating={entry.rating} />
                              </div>
                              <div className="line-clamp-1 text-sm font-medium text-gray-900">
                                {clipText(entry.comment, 90)}
                              </div>
                              <div className="mt-1 line-clamp-1 text-xs text-gray-500">
                                {entry.tags.length > 0 ? entry.tags.join(" · ") : t("태그 없음", "No tags")}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 text-xs text-gray-400">
                              <Clock size={12} />
                              {formatDateTime(entry.timestamp)}
                            </div>
                          </CardContent>
                        </Card>
                      </button>
                      {/* ── 코너스톤 피드백 관리자 영역 ── */}
                      <div className="ml-2 mr-2 -mt-1 rounded-b-xl border border-t-0 border-violet-200 bg-violet-50/60 px-4 py-2.5 flex flex-wrap items-center gap-3">
                        <span className="text-[10px] font-bold text-violet-600 whitespace-nowrap">Cornerstone Feedback</span>
                        <div className="flex-1 min-w-[200px] flex items-center gap-1.5">
                          <input
                            type="text"
                            value={af.csComment}
                            onChange={e => setAdminFields(prev => ({ ...prev, [entry.id]: { ...af, csComment: e.target.value } }))}
                            onKeyDown={e => { if (e.key === "Enter") saveAdminField(entry.id, "csComment", (e.target as HTMLInputElement).value) }}
                            placeholder={t("개발팀 의견 입력...", "Enter dev team comment...")}
                            className="flex-1 px-2.5 py-1.5 text-xs border border-violet-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-400 bg-white placeholder-violet-300"
                          />
                          <button
                            onClick={() => saveAdminField(entry.id, "csComment", af.csComment)}
                            className={`px-2.5 py-1.5 text-[10px] font-bold rounded-lg transition-colors whitespace-nowrap ${
                              savingId === entry.id
                                ? "bg-emerald-500 text-white"
                                : "bg-violet-600 text-white hover:bg-violet-700"
                            }`}
                          >
                            {savingId === entry.id ? t("✓ 저장됨", "✓ Saved") : t("저장", "Save")}
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] text-violet-500">Due</span>
                          <input
                            type="date"
                            value={af.dueDate}
                            onChange={e => saveAdminField(entry.id, "dueDate", e.target.value)}
                            className="px-2 py-1 text-xs border border-violet-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-400 bg-white"
                          />
                        </div>
                        <div className="flex items-center gap-1.5">
                          {af.completed === "Done" ? (
                            <CheckCircle2 size={14} className="text-emerald-500" />
                          ) : af.completed === "DB Error" ? (
                            <AlertTriangle size={14} className="text-amber-500" />
                          ) : (
                            <X size={14} className="text-rose-400" />
                          )}
                          <select
                            value={af.completed}
                            onChange={e => saveAdminField(entry.id, "completed", e.target.value)}
                            className={`px-2 py-1 text-xs border rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-400 cursor-pointer ${
                              af.completed === "Done" ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                              : af.completed === "DB Error" ? "bg-amber-50 text-amber-700 border-amber-300"
                              : "bg-rose-50 text-rose-700 border-rose-300"
                            }`}
                          >
                            <option value="Incomplete">Incomplete</option>
                            <option value="Done">Complete</option>
                            <option value="DB Error">DB Error</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  )
                })}
                <PaginationBar
                  page={generalPage}
                  totalPages={generalTotalPages}
                  totalItems={generalEntries.length}
                  onPageChange={setGeneralPage}
                  t={t}
                />
              </div>
            )}
          </TabsContent>

          <TabsContent value="history">
            {loading ? (
              <div className="py-12 text-center text-gray-500">Loading...</div>
            ) : error ? (
              <div className="py-12 text-center text-red-500">{t("오류", "Error")}: {error}</div>
            ) : historyEntries.length === 0 ? (
              <div className="py-12 text-center text-gray-400">
                <MessageCircle className="mx-auto mb-2 h-8 w-8 opacity-50" />
                <div>{t("저장된 피드백 내역이 없습니다.", "No feedback history found.")}</div>
              </div>
            ) : (
              <div className="space-y-3">
                {pagedHistoryEntries.map(entry => {
                  const eventConfig = EVENT_TYPE_CONFIG[entry.type]
                  const EventIcon = eventConfig.icon
                  const responseTone = formatFeedbackLabel(entry.responseFeedback ?? entry.feedback)
                  const chipTone = formatFeedbackLabel(entry.chipFeedback)

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setSelectedFeedbackEntry(entry)}
                      className="block w-full text-left"
                    >
                      <Card className="border-gray-200 py-0 transition-shadow hover:shadow-md">
                        <CardContent className="space-y-3 p-4">
                          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                            <div className="min-w-0 flex-1 space-y-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${eventConfig.cls}`}>
                                  <EventIcon className="h-3 w-3" />
                                  {eventConfig.label}
                                </span>
                                {responseTone && (
                                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${feedbackTone(entry.responseFeedback ?? entry.feedback)}`}>
                                    {t("응답", "Response")} {responseTone}
                                  </span>
                                )}
                                {chipTone && (
                                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${feedbackTone(entry.chipFeedback)}`}>
                                    {t("선택지", "Chips")} {chipTone}
                                  </span>
                                )}
                                {entry.turnNumber != null && (
                                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600">
                                    Turn {entry.turnNumber}
                                  </span>
                                )}
                              </div>
                              <div className="line-clamp-1 text-sm font-medium text-gray-900">
                                질문: {clipText(entry.userMessage ?? entry.lastUserMessage, 80)}
                              </div>
                              <div className="line-clamp-2 text-sm text-gray-600">
                                응답: {clipText(entry.aiResponse ?? entry.lastAiResponse, 180)}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 text-xs text-gray-400">
                              <Clock size={12} />
                              {formatDateTime(entry.timestamp)}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    </button>
                  )
                })}
                <PaginationBar
                  page={historyPage}
                  totalPages={historyTotalPages}
                  totalItems={historyEntries.length}
                  onPageChange={setHistoryPage}
                  t={t}
                />
              </div>
            )}
          </TabsContent>

          <TabsContent value="success">
            {loading ? (
              <div className="py-12 text-center text-gray-500">Loading...</div>
            ) : error ? (
              <div className="py-12 text-center text-red-500">{t("오류", "Error")}: {error}</div>
            ) : successEntries.length === 0 ? (
              <div className="py-12 text-center text-gray-400">
                <MessageCircle className="mx-auto mb-2 h-8 w-8 opacity-50" />
                <div>{t("저장된 좋은 사례가 없습니다.", "No success cases found.")}</div>
              </div>
            ) : (
              <div className="space-y-3">
                {pagedSuccessEntries.map(entry => {
                  const eventConfig = EVENT_TYPE_CONFIG[entry.type]
                  const EventIcon = eventConfig.icon

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setSelectedFeedbackEntry(entry)}
                      className="block w-full text-left"
                    >
                      <Card className="border-gray-200 py-0 transition-shadow hover:shadow-md">
                        <CardContent className="space-y-3 p-4">
                          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                            <div className="min-w-0 flex-1 space-y-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${eventConfig.cls}`}>
                                  <EventIcon className="h-3 w-3" />
                                  {eventConfig.label}
                                </span>
                                {entry.mode && (
                                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600">
                                    {entry.mode}
                                  </span>
                                )}
                              </div>
                              <div className="line-clamp-1 text-sm font-medium text-gray-900">
                                마지막 질문: {clipText(entry.lastUserMessage ?? entry.userMessage, 80)}
                              </div>
                              <div className="line-clamp-2 text-sm text-gray-600">
                                추천 요약: {clipText(entry.lastAiResponse ?? entry.aiResponse, 180)}
                              </div>
                              {entry.conditions && (
                                <div className="line-clamp-1 text-xs text-gray-500">
                                  조건: {entry.conditions}
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-1 text-xs text-gray-400">
                              <Clock size={12} />
                              {formatDateTime(entry.timestamp)}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    </button>
                  )
                })}
                <PaginationBar
                  page={successPage}
                  totalPages={successTotalPages}
                  totalItems={successEntries.length}
                  onPageChange={setSuccessPage}
                  t={t}
                />
              </div>
            )}
          </TabsContent>

          <TabsContent value="analytics">
            <FeedbackAnalytics hideBackButton />
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={selectedGeneralEntry != null} onOpenChange={open => !open && setSelectedGeneralEntry(null)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-hidden p-0">
          {selectedGeneralEntry && (
            <>
              <DialogHeader className="border-b px-6 py-5">
                <DialogTitle>General Feedback 상세</DialogTitle>
                <DialogDescription>
                  {formatDateTime(selectedGeneralEntry.timestamp)} · {AUTHOR_TYPE_CONFIG[selectedGeneralEntry.authorType].label}
                </DialogDescription>
              </DialogHeader>
              <ScrollArea className="max-h-[calc(90vh-88px)]">
                <div className="space-y-6 px-6 py-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <StarRating rating={selectedGeneralEntry.rating} />
                    {selectedGeneralEntry.authorName && (
                      <span className="rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-700">
                        작성자 {selectedGeneralEntry.authorName}
                      </span>
                    )}
                    {selectedGeneralEntry.tags.map(tag => (
                      <span key={tag} className={`rounded-full px-2 py-1 text-xs ${TAG_COLORS[tag] ?? "bg-gray-100 text-gray-600"}`}>
                        {tag}
                      </span>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <SectionTitle>{t("의견 내용", "Feedback Content")}</SectionTitle>
                    <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4 text-sm whitespace-pre-wrap text-gray-800">
                      {selectedGeneralEntry.comment}
                    </div>
                  </div>

                  {selectedGeneralEntry.intakeSummary && (
                    <div className="space-y-2">
                      <SectionTitle>선택 조건</SectionTitle>
                      <div className="rounded-2xl border border-gray-200 bg-white p-4 text-sm whitespace-pre-wrap text-gray-700">
                        {selectedGeneralEntry.intakeSummary}
                      </div>
                    </div>
                  )}

                  {selectedGeneralEntry.recommendationSummary && (
                    <div className="space-y-2">
                      <SectionTitle>추천 요약</SectionTitle>
                      <div className="rounded-2xl border border-gray-200 bg-white p-4 text-sm whitespace-pre-wrap text-gray-700">
                        {selectedGeneralEntry.recommendationSummary}
                      </div>
                    </div>
                  )}

                  {selectedGeneralEntry.chatHistory && selectedGeneralEntry.chatHistory.length > 0 && (
                    <div className="space-y-2">
                      <SectionTitle>{t("대화 내역", "Conversation History")}</SectionTitle>
                      <div className="space-y-3 rounded-3xl border border-gray-200 bg-slate-50 p-4">
                        {selectedGeneralEntry.chatHistory.map((message, index) => (
                          <MessageBubble key={`${selectedGeneralEntry.id}-${index}`} role={message.role} text={message.text} />
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedGeneralEntry.screenshotPaths && selectedGeneralEntry.screenshotPaths.length > 0 && (
                    <div className="space-y-2">
                      <SectionTitle>첨부 파일</SectionTitle>
                      <div className="grid gap-3 rounded-2xl border border-gray-200 bg-white p-4 sm:grid-cols-2">
                        {selectedGeneralEntry.screenshotPaths.map(path => (
                          <a
                            key={path}
                            href={buildFeedbackFileUrl(path)}
                            target="_blank"
                            rel="noreferrer"
                            className="group overflow-hidden rounded-2xl border border-gray-200 bg-gray-50 transition-colors hover:border-blue-200 hover:bg-blue-50"
                          >
                            <img
                              src={buildFeedbackFileUrl(path)}
                              alt={path}
                              className="h-48 w-full object-contain bg-white"
                            />
                            <div className="border-t border-gray-200 px-3 py-2 text-xs text-gray-600 group-hover:text-blue-700">
                              {path}
                            </div>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="rounded-2xl border border-gray-200 bg-white p-4 text-xs text-gray-500">
                    ID: {selectedGeneralEntry.id}
                    <br />
                    Session: {selectedGeneralEntry.sessionId ?? "N/A"}
                  </div>
                </div>
              </ScrollArea>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={selectedFeedbackEntry != null} onOpenChange={open => !open && setSelectedFeedbackEntry(null)}>
        <DialogContent className="max-h-[92vh] w-[96vw] max-w-[96vw] sm:max-w-[96vw] xl:w-[1400px] xl:max-w-[1400px] overflow-hidden p-0">
          {selectedFeedbackEntry && (
            <>
              <DialogHeader className="border-b px-6 py-5">
                <DialogTitle className="flex items-center gap-2">
                  <span className={`rounded-full px-2 py-1 text-xs ${EVENT_TYPE_CONFIG[selectedFeedbackEntry.type].cls}`}>
                    {EVENT_TYPE_CONFIG[selectedFeedbackEntry.type].label}
                  </span>
                  {t("피드백 상세", "Feedback Detail")}
                </DialogTitle>
                <DialogDescription>
                  {formatDateTime(selectedFeedbackEntry.timestamp)}
                  {selectedFeedbackEntry.sessionId ? ` · ${selectedFeedbackEntry.sessionId}` : ""}
                </DialogDescription>
              </DialogHeader>
              <ScrollArea className="max-h-[calc(92vh-88px)]">
                <div className="grid gap-6 px-6 py-5 lg:grid-cols-[1.35fr_0.85fr]">
                  <div className="space-y-4">
                    <SectionTitle>대화 흐름</SectionTitle>
                    <div className="space-y-3 rounded-3xl border border-gray-200 bg-slate-50 p-4">
                      {selectedFeedbackEntry.conversationSnapshot && selectedFeedbackEntry.conversationSnapshot.length > 0 ? (
                        selectedFeedbackEntry.conversationSnapshot.map(message => (
                          <div key={`${selectedFeedbackEntry.id}-${message.index ?? message.createdAt ?? message.text.slice(0, 10)}`}>
                            <MessageBubble
                              role={message.role}
                              text={message.text}
                              chips={message.chips}
                            />
                            <InlineRecommendedProducts
                              products={getInlineRecommendedProductsForMessage(selectedFeedbackEntry, message)}
                            />
                          </div>
                        ))
                      ) : selectedFeedbackEntry.chatHistory && selectedFeedbackEntry.chatHistory.length > 0 ? (
                        selectedFeedbackEntry.chatHistory.map((message, index) => (
                          <MessageBubble key={`${selectedFeedbackEntry.id}-history-${index}`} role={message.role} text={message.text} />
                        ))
                      ) : (
                        <>
                          {(selectedFeedbackEntry.userMessage ?? selectedFeedbackEntry.lastUserMessage) && (
                            <MessageBubble role="user" text={selectedFeedbackEntry.userMessage ?? selectedFeedbackEntry.lastUserMessage ?? ""} />
                          )}
                          {(selectedFeedbackEntry.aiResponse ?? selectedFeedbackEntry.lastAiResponse) && (
                            <div>
                              <MessageBubble role="ai" text={selectedFeedbackEntry.aiResponse ?? selectedFeedbackEntry.lastAiResponse ?? ""} chips={selectedFeedbackEntry.chips} />
                              <InlineRecommendedProducts
                                products={getConversationRecommendations(selectedFeedbackEntry)[0]?.products ?? []}
                              />
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="space-y-6">
                    <div className="space-y-3">
                      <SectionTitle>{t("피드백 결과", "Feedback Results")}</SectionTitle>
                      <div className="grid gap-3 rounded-2xl border border-gray-200 bg-white p-4">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-sm text-gray-600">Response 평가</span>
                          <span className={`rounded-full px-2 py-1 text-xs font-medium ${feedbackTone(selectedFeedbackEntry.responseFeedback ?? selectedFeedbackEntry.feedback)}`}>
                            {formatFeedbackLabel(selectedFeedbackEntry.responseFeedback ?? selectedFeedbackEntry.feedback) ?? "-"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-sm text-gray-600">Options 평가</span>
                          <span className={`rounded-full px-2 py-1 text-xs font-medium ${feedbackTone(selectedFeedbackEntry.chipFeedback)}`}>
                            {formatFeedbackLabel(selectedFeedbackEntry.chipFeedback) ?? "-"}
                          </span>
                        </div>
                        {selectedFeedbackEntry.userComment && (
                          <div className="space-y-1">
                            <div className="text-sm text-gray-600">User 코멘트</div>
                            <div className="rounded-xl bg-gray-50 p-3 text-sm whitespace-pre-wrap text-gray-800">
                              {selectedFeedbackEntry.userComment}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <SectionTitle>요약 정보</SectionTitle>
                      <div className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4 text-sm">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-gray-500">Question</span>
                          <span className="max-w-[70%] text-right text-gray-800">{clipText(selectedFeedbackEntry.userMessage ?? selectedFeedbackEntry.lastUserMessage, 70)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-gray-500">Response</span>
                          <span className="max-w-[70%] text-right text-gray-800">{clipText(selectedFeedbackEntry.aiResponse ?? selectedFeedbackEntry.lastAiResponse, 90)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-gray-500">후보 수</span>
                          <span className="text-gray-800">{selectedFeedbackEntry.candidateCount ?? "-"}</span>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-gray-500">대화 길이</span>
                          <span className="text-gray-800">{selectedFeedbackEntry.conversationLength ?? "-"}</span>
                        </div>
                        {selectedFeedbackEntry.turnNumber != null && (
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-gray-500">Turn</span>
                            <span className="text-gray-800">{selectedFeedbackEntry.turnNumber}</span>
                          </div>
                        )}
                        {selectedFeedbackEntry.conditions && (
                          <div className="space-y-1">
                            <div className="text-gray-500">선택 조건</div>
                            <div className="rounded-xl bg-gray-50 p-3 text-sm whitespace-pre-wrap text-gray-800">
                              {selectedFeedbackEntry.conditions}
                            </div>
                          </div>
                        )}
                        {selectedFeedbackEntry.appliedFilters.length > 0 && (
                          <div className="space-y-2">
                            <div className="text-gray-500">적용 필터</div>
                            <div className="flex flex-wrap gap-1.5">
                              {selectedFeedbackEntry.appliedFilters.map(filter => (
                                <span key={filter} className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-700">
                                  {filter}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                  </div>
                </div>
              </ScrollArea>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
