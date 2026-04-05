"use client"

import { useState, useRef, useEffect } from "react"
import { useSearchParams } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Markdown } from "@/components/ui/markdown"
import { Separator } from "@/components/ui/separator"
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip"
import {
  Send, Sparkles, HelpCircle, CheckCircle2,
  Package, Settings, Layers, Ruler,
  Upload, MessageSquare, Zap,
  Target, BarChart3, Globe, BookOpen,
  Search, Database, AlertCircle, RefreshCw,
} from "lucide-react"
import { wowScenarios, wowScenariosKo } from "@/lib/demo-data"
import { parseChatResponse } from "@/lib/frontend/chat/chat-client"
import type { ChatResponseDto, ChatPurpose } from "@/lib/contracts/chat"
import { cn } from "@/lib/utils"
import { useApp, useT } from "@/lib/store"
import { DealerPopupTriggerButton } from "@/components/DealerLocator/DealerPopupTriggerButton"
import { LocationPermissionBanner } from "@/components/DealerLocator/LocationPermissionBanner"

// ===== TYPES =====

interface ChatMessage {
  id: string
  role: "user" | "ai" | "system"
  text: string
  purpose?: string
  chips?: string[]
  intent?: ChatPurpose
  references?: string[]
  timestamp: string
}

// ===== Intent/Reference UI Config =====

const INTENT_CONFIG: Record<ChatPurpose, { label: string; labelKo: string; icon: typeof Sparkles; color: string }> = {
  general:                { label: "General",           labelKo: "일반 대화",    icon: MessageSquare, color: "text-slate-500" },
  product_recommendation: { label: "Product Recommend", labelKo: "제품 추천",    icon: Package,       color: "text-[#ed1c24]" },
  product_lookup:         { label: "Product Lookup",    labelKo: "제품 조회",    icon: Search,        color: "text-blue-600" },
  cutting_condition:      { label: "Cutting Condition", labelKo: "절삭조건",     icon: Settings,      color: "text-emerald-600" },
  cross_reference:        { label: "Cross Reference",   labelKo: "경쟁사 비교",  icon: Layers,        color: "text-purple-600" },
  coating_material_qa:    { label: "Coating/Material",  labelKo: "코팅/소재 Q&A", icon: Ruler,         color: "text-amber-600" },
  web_search:             { label: "Web Search",        labelKo: "웹 검색",      icon: Globe,         color: "text-sky-600" },
}

const REFERENCE_ICONS: Record<string, typeof Database> = {
  "YG-1 Internal DB": Database,
  "YG-1 Official Info": BookOpen,
  "Web Search": Globe,
  "AI General Knowledge": Sparkles,
}

function getRefIcon(refText: string) {
  for (const [key, Icon] of Object.entries(REFERENCE_ICONS)) {
    if (refText.includes(key)) return Icon
  }
  return Database
}

// ===== COMPONENT =====

export default function AssistantNewPage() {
  const searchParams = useSearchParams()
  const scenarioId = searchParams.get("scenario")
  const scenario = wowScenarios.find(s => s.id === scenarioId)
  const { language } = useApp()
  const t = useT()
  const isKo = language === "ko"

  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState("")
  const [typing, setTyping] = useState(false)

  // Conversation analysis state (derived from API responses)
  const [conversationIntents, setConversationIntents] = useState<ChatPurpose[]>([])
  const [allReferences, setAllReferences] = useState<string[]>([])
  const [turnCount, setTurnCount] = useState(0)
  const [lastRefBadge, setLastRefBadge] = useState<string | null>(null)

  const chatEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages, typing])

  // Build welcome message based on current language
  const buildWelcomeMessage = (lang: "ko" | "en"): ChatMessage => ({
    id: `ai-welcome-${Date.now()}`,
    role: "ai",
    text: lang === "ko"
      ? "안녕하세요! YG-1 AI 추천 에이전트입니다.\n\n가공 관련 문의를 자유롭게 입력해 주세요.\n경쟁사 품번, 소재, 가공 조건 등 어떤 형식이든 괜찮습니다."
      : "Hello! I am the YG-1 AI Recommendation Agent.\n\nFeel free to enter any machining-related inquiry.\nCompetitor part numbers, materials, machining conditions — any format works.",
    chips: lang === "ko"
      ? ["SUS304 엔드밀 추천", "경쟁사 제품 대체", "알루미늄 고속가공", "코팅 종류 비교"]
      : ["Recommend SUS304 endmill", "Replace competitor product", "Aluminum high-speed machining", "Compare coating types"],
    timestamp: new Date().toISOString(),
  })

  // Initialize with scenario or welcome
  useEffect(() => {
    if (scenario) {
      const ko = wowScenariosKo[scenario.id]
      setMessages([{
        id: "sys-0", role: "system",
        text: isKo
          ? `시나리오: ${ko?.title ?? scenario.title}`
          : `Scenario: ${scenario.title}`,
        timestamp: new Date().toISOString()
      }])
      setTimeout(() => {
        handleSend(isKo ? (ko?.input ?? scenario.input) : scenario.input)
      }, 500)
    } else {
      setMessages([buildWelcomeMessage(language)])
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Re-generate welcome message when language changes (only if chat hasn't started)
  useEffect(() => {
    if (turnCount === 0 && messages.length <= 1 && !scenario) {
      setMessages([buildWelcomeMessage(language)])
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language])

  const callLLM = async (currentMessages: ChatMessage[]) => {
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: currentMessages.map(m => ({ role: m.role, text: m.text })),
        }),
      })
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}))
        throw new Error(errBody.detail || errBody.error || `API error ${res.status}`)
      }
      const data: ChatResponseDto = parseChatResponse(await res.json())

      setTyping(false)

      // Track intents
      if (data.intent && data.intent !== "general") {
        setConversationIntents(prev => {
          const updated = [...prev, data.intent]
          return [...new Set(updated)]
        })
      }

      // Track references
      if (data.references?.length) {
        setAllReferences(prev => {
          const merged = [...new Set([...prev, ...data.references!])]
          return merged
        })
      }

      // Extract reference badge from response text
      const refMatch = data.text.match(/📋\s*Reference:\s*(.+)$/m)
      if (refMatch) {
        setLastRefBadge(refMatch[1].trim())
      }

      setTurnCount(prev => prev + 1)

      // Add AI message to chat
      setMessages(prev => [...prev, {
        id: `ai-${Date.now()}`,
        role: "ai",
        text: data.text,
        purpose: data.purpose,
        chips: data.chips ?? undefined,
        intent: data.intent,
        references: data.references ?? undefined,
        timestamp: new Date().toISOString(),
      }])
    } catch (err) {
      setTyping(false)
      const errMsg = err instanceof Error ? err.message : "Unknown error"
      setMessages(prev => [...prev, {
        id: `ai-err-${Date.now()}`,
        role: "ai",
        text: isKo
          ? `죄송합니다, 응답을 가져오는데 실패했습니다.\n\n**오류:** ${errMsg}\n\n다시 시도해 주세요.`
          : `Sorry, failed to fetch response.\n\n**Error:** ${errMsg}\n\nPlease try again.`,
        timestamp: new Date().toISOString(),
      }])
    }
  }

  const handleSend = (text?: string) => {
    const msg = text || input.trim()
    if (!msg || typing) return
    setInput("")

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: msg,
      timestamp: new Date().toISOString()
    }
    const updatedMessages = [...messages, userMsg]
    setMessages(updatedMessages)
    setTyping(true)
    callLLM(updatedMessages)
  }

  const handleReset = () => {
    setMessages([buildWelcomeMessage(language)])
    setConversationIntents([])
    setAllReferences([])
    setTurnCount(0)
    setLastRefBadge(null)
  }

  // Derive current intent from last AI message
  const lastAiMessage = [...messages].reverse().find(m => m.role === "ai" && m.intent)
  const currentIntent = lastAiMessage?.intent ?? "general"

  return (
    <TooltipProvider>
      <div className="flex flex-1 h-full min-h-0">
        {/* LEFT PANEL: Conversation Context */}
        <div className="w-56 border-r bg-muted/20 flex flex-col">
          <div className="p-3 border-b">
            <div className="flex items-center gap-2 mb-1">
              <Sparkles className="h-3.5 w-3.5 text-[#ed1c24]" />
              <span className="text-xs font-semibold">{t("대화 컨텍스트", "Conversation Context")}</span>
            </div>
            <div className="text-[10px] text-muted-foreground">
              {t(`${turnCount}턴 진행됨`, `${turnCount} turns`)}
            </div>
          </div>

          {/* Current Intent */}
          <div className="p-3 border-b">
            <p className="text-[10px] text-muted-foreground mb-2 uppercase tracking-wider font-medium">
              {t("현재 의도", "Current Intent")}
            </p>
            {(() => {
              const config = INTENT_CONFIG[currentIntent]
              const Icon = config.icon
              return (
                <div className="flex items-center gap-2 rounded-lg p-2 bg-background border">
                  <Icon className={cn("h-4 w-4", config.color)} />
                  <span className="text-xs font-medium">{isKo ? config.labelKo : config.label}</span>
                </div>
              )
            })()}
          </div>

          {/* Intent History */}
          <div className="p-3 border-b">
            <p className="text-[10px] text-muted-foreground mb-2 uppercase tracking-wider font-medium">
              {t("사용된 기능", "Features Used")}
            </p>
            {conversationIntents.length === 0 ? (
              <p className="text-[10px] text-muted-foreground">{t("대화를 시작해 주세요", "Start a conversation")}</p>
            ) : (
              <div className="space-y-1">
                {conversationIntents.map(intent => {
                  const config = INTENT_CONFIG[intent]
                  const Icon = config.icon
                  return (
                    <div key={intent} className="flex items-center gap-2 text-[11px]">
                      <CheckCircle2 className="h-3 w-3 text-green-500" />
                      <Icon className={cn("h-3 w-3", config.color)} />
                      <span>{isKo ? config.labelKo : config.label}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Data Source */}
          <div className="p-3 border-b">
            <p className="text-[10px] text-muted-foreground mb-2 uppercase tracking-wider font-medium">
              {t("데이터 출처", "Data Source")}
            </p>
            {lastRefBadge ? (
              <div className="flex items-start gap-2 rounded-lg p-2 bg-background border text-[11px]">
                {(() => {
                  const RefIcon = getRefIcon(lastRefBadge)
                  return <RefIcon className="h-3.5 w-3.5 text-blue-600 shrink-0 mt-0.5" />
                })()}
                <span className="leading-relaxed">{lastRefBadge}</span>
              </div>
            ) : (
              <p className="text-[10px] text-muted-foreground">{t("응답 시 출처가 표시됩니다", "Source shown after response")}</p>
            )}
          </div>

          {/* Quick Scenarios */}
          <div className="flex-1 overflow-y-auto p-3">
            <p className="text-[10px] text-muted-foreground mb-2 uppercase tracking-wider font-medium">
              {t("빠른 시작", "Quick Start")}
            </p>
            <div className="space-y-1.5">
              {[
                { ko: "SUS304 엔드밀 추천해줘", en: "Recommend SUS304 endmill" },
                { ko: "Sandvik 대체품 찾아줘", en: "Find Sandvik alternative" },
                { ko: "알루미늄 10mm 고속가공", en: "Aluminum 10mm high-speed" },
                { ko: "TiAlN 코팅 설명해줘", en: "Explain TiAlN coating" },
                { ko: "YG-1 회사 정보", en: "YG-1 company info" },
              ].map((q, i) => (
                <Button
                  key={i}
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start text-[11px] h-7 px-2 text-muted-foreground hover:text-foreground"
                  onClick={() => handleSend(isKo ? q.ko : q.en)}
                  disabled={typing}
                >
                  <Target className="h-3 w-3 mr-1.5 shrink-0" />
                  <span className="truncate">{isKo ? q.ko : q.en}</span>
                </Button>
              ))}
            </div>
          </div>

          {/* New Chat */}
          <div className="p-3 border-t">
            <Button
              variant="outline"
              size="sm"
              className="w-full text-xs bg-transparent"
              onClick={handleReset}
            >
              <RefreshCw className="h-3 w-3 mr-1.5" />
              {t("새 대화", "New Chat")}
            </Button>
          </div>
        </div>

        {/* CENTER: Chat */}
        <div className="flex-1 flex flex-col min-w-0 relative">
          {/* Location Permission Banner */}
          <LocationPermissionBanner />
          {/* Chat header */}
          <div className="h-12 border-b flex items-center justify-between px-4">
            <div className="flex items-center gap-3">
              <Sparkles className="h-4 w-4 text-[#ed1c24]" />
              <span className="font-medium text-sm">{t("AI 추천 대화", "AI Recommendation Chat")}</span>
              {scenario && (
                <Badge variant="outline" className="text-xs">
                  {isKo ? (wowScenariosKo[scenario.id]?.title ?? scenario.title) : scenario.title}
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-2">
              {currentIntent !== "general" && (
                <Badge variant="secondary" className="text-[10px] gap-1">
                  {(() => {
                    const config = INTENT_CONFIG[currentIntent]
                    const Icon = config.icon
                    return <><Icon className="h-3 w-3" />{isKo ? config.labelKo : config.label}</>
                  })()}
                </Badge>
              )}
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.map(msg => (
              <div key={msg.id} className={cn(
                "flex",
                msg.role === "user" ? "justify-end" : "justify-start"
              )}>
                <div className={cn(
                  "max-w-[85%] rounded-xl px-4 py-2.5",
                  msg.role === "user" ? "bg-[#ed1c24] text-white" :
                  msg.role === "system" ? "bg-amber-50 border border-amber-200 text-amber-800" :
                  "bg-muted"
                )}>
                  {msg.role === "ai" ? (
                    (() => {
                      const markerRegex = /\{"action":"offer_dealer_popup","region":"([^"]+)","top_dealer":"([^"]+)"\}/;
                      const match = msg.text.match(markerRegex);
                      if (match) {
                        const cleanText = msg.text.replace(markerRegex, '').trim();
                        const [, region, topDealer] = match;
                        return (
                          <div>
                            <div className="text-sm"><Markdown stripDoubleTilde disableStrikethrough>{cleanText}</Markdown></div>
                            <DealerPopupTriggerButton region={region} topDealer={topDealer} />
                          </div>
                        );
                      }
                      return <div className="text-sm"><Markdown stripDoubleTilde disableStrikethrough>{msg.text}</Markdown></div>;
                    })()
                  ) : (
                    <p className="text-sm whitespace-pre-wrap">{msg.text}</p>
                  )}

                  {/* Purpose tooltip */}
                  {msg.purpose && (
                    <div className="mt-2 flex items-start gap-1.5 text-xs opacity-70">
                      <HelpCircle className="h-3 w-3 shrink-0 mt-0.5" />
                      <span>{msg.purpose}</span>
                    </div>
                  )}

                  {/* Quick reply chips */}
                  {msg.chips && (() => {
                    const lastAiMsg = [...messages].reverse().find(m => m.role === "ai")
                    const isLatestAi = lastAiMsg?.id === msg.id
                    return (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {msg.chips.map((chip, i) => (
                          <Button
                            key={i}
                            variant="outline"
                            size="sm"
                            className={cn(
                              "text-xs h-7",
                              isLatestAi
                                ? "bg-transparent hover:bg-gray-50"
                                : "opacity-35 pointer-events-none bg-gray-50/50 border-gray-200 text-gray-400",
                            )}
                            onClick={() => isLatestAi && handleSend(chip)}
                          >
                            {chip}
                          </Button>
                        ))}
                      </div>
                    )
                  })()}
                </div>
              </div>
            ))}

            {typing && (
              <div className="flex justify-start">
                <div className="bg-muted rounded-xl px-4 py-3 flex items-center gap-2">
                  <div className="flex gap-1">
                    <span className="w-2 h-2 rounded-full bg-muted-foreground/40 animate-bounce" style={{ animationDelay: "0ms" }} />
                    <span className="w-2 h-2 rounded-full bg-muted-foreground/40 animate-bounce" style={{ animationDelay: "150ms" }} />
                    <span className="w-2 h-2 rounded-full bg-muted-foreground/40 animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {t("분석 중...", "Analyzing...")}
                  </span>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Input */}
          <div className="border-t p-3">
            <div className="flex gap-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="outline" size="icon" className="shrink-0 bg-transparent">
                    <Upload className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("도면/이미지 업로드", "Upload drawing/image")}</TooltipContent>
              </Tooltip>
              <Input
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => e.key === "Enter" && !e.nativeEvent.isComposing && handleSend()}
                placeholder={t(
                  "가공 조건이나 문의사항을 입력하세요...",
                  "Enter machining conditions or inquiries..."
                )}
                className="flex-1"
                disabled={typing}
              />
              <Button
                onClick={() => handleSend()}
                className="bg-[#ed1c24] hover:bg-[#d01920]"
                disabled={typing || !input.trim()}
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* RIGHT PANEL: References & Info */}
        <div className="w-72 border-l bg-muted/10 flex flex-col overflow-y-auto">
          {/* References */}
          <div className="p-3 border-b">
            <h4 className="text-xs font-semibold mb-2 flex items-center gap-1.5">
              <BarChart3 className="h-3.5 w-3.5" />
              {t("참조된 제품/시리즈", "Referenced Products")}
            </h4>
            {allReferences.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                {t("대화에서 언급된 제품이 여기 표시됩니다", "Products mentioned in chat appear here")}
              </p>
            ) : (
              <div className="space-y-1">
                {allReferences.map((ref, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs bg-background rounded px-2 py-1.5 border">
                    <Package className="h-3 w-3 text-[#ed1c24] shrink-0" />
                    <span className="font-medium truncate">{ref}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Grounding Info */}
          <div className="p-3 border-b">
            <h4 className="text-xs font-semibold mb-2 flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5" />
              {t("데이터 근거", "Data Grounding")}
            </h4>
            <div className="space-y-2">
              <div className="flex items-start gap-2 text-[11px] text-muted-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-green-500 shrink-0 mt-0.5" />
                <span>{t(
                  "모든 제품 정보는 YG-1 내부 DB에서 검색됩니다",
                  "All product info retrieved from YG-1 internal DB"
                )}</span>
              </div>
              <div className="flex items-start gap-2 text-[11px] text-muted-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-green-500 shrink-0 mt-0.5" />
                <span>{t(
                  "절삭조건은 카탈로그 데이터 기반입니다",
                  "Cutting conditions based on catalog data"
                )}</span>
              </div>
              <div className="flex items-start gap-2 text-[11px] text-muted-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-green-500 shrink-0 mt-0.5" />
                <span>{t(
                  "출처 배지가 매 응답에 자동 표시됩니다",
                  "Source badge auto-attached to every response"
                )}</span>
              </div>
              <div className="flex items-start gap-2 text-[11px] text-muted-foreground">
                <AlertCircle className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
                <span>{t(
                  "AI 일반 지식 응답은 카탈로그로 검증 필요",
                  "AI general knowledge needs catalog verification"
                )}</span>
              </div>
            </div>
          </div>

          {/* Available Tools */}
          <div className="p-3 border-b">
            <h4 className="text-xs font-semibold mb-2 flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5" />
              {t("사용 가능한 기능", "Available Features")}
            </h4>
            <div className="space-y-1.5">
              {[
                { icon: Search,   ko: "제품 검색 (소재/직경/용도)",       en: "Product search (material/diameter/use)" },
                { icon: Package,  ko: "EDP 코드 조회",                   en: "EDP code lookup" },
                { icon: Settings, ko: "절삭조건 조회 (Vc, fz, ap, ae)",  en: "Cutting conditions (Vc, fz, ap, ae)" },
                { icon: Layers,   ko: "경쟁사 제품 대체품 매칭",          en: "Competitor cross-reference" },
                { icon: BookOpen, ko: "YG-1 회사 정보",                  en: "YG-1 company knowledge" },
                { icon: Globe,    ko: "웹 검색 (내부 DB에 없을 때)",       en: "Web search (when not in DB)" },
              ].map((tool, i) => (
                <div key={i} className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <tool.icon className="h-3 w-3 shrink-0" />
                  <span>{isKo ? tool.ko : tool.en}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Usage Tips */}
          <div className="p-3 flex-1">
            <h4 className="text-xs font-semibold mb-2">
              {t("사용 팁", "Tips")}
            </h4>
            <div className="space-y-2 text-[11px] text-muted-foreground">
              <p>{t(
                "💡 소재와 직경을 알려주면 즉시 제품을 검색합니다",
                "💡 Provide material + diameter for instant product search"
              )}</p>
              <p>{t(
                "💡 경쟁사 품번을 입력하면 YG-1 대체품을 찾아줍니다",
                "💡 Enter competitor part number to find YG-1 alternatives"
              )}</p>
              <p>{t(
                "💡 한국어와 영어 모두 지원됩니다",
                "💡 Both Korean and English are supported"
              )}</p>
            </div>
          </div>
        </div>
      </div>
    </TooltipProvider>
  )
}
