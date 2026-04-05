"use client"

import { useState, useEffect } from "react"
import { useRouter, usePathname } from "next/navigation"
import { X, ArrowRight, ChevronLeft, ChevronRight, Play, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { useApp } from "@/lib/store"
import { demoScenarios } from "@/lib/mock-data"
import { cn } from "@/lib/utils"

interface DemoStep {
  id: number
  title: string
  titleEn: string
  description: string
  descriptionEn: string
  path: string
  highlight?: string
  action?: string
  actionEn?: string
}

const scenarioSteps: Record<string, DemoStep[]> = {
  A: [
    { id: 1, title: "문의함 확인", titleEn: "Check Inbox", description: "정보가 부족한 문의 INQ-001을 확인합니다.", descriptionEn: "Review incomplete inquiry INQ-001.", path: "/inbox", highlight: "INQ-001", action: "상세 보기 클릭", actionEn: "Click to view details" },
    { id: 2, title: "문의 상세", titleEn: "Inquiry Detail", description: "AI가 누락 필드를 분석하고 추가 질문을 생성합니다.", descriptionEn: "AI analyzes missing fields and generates follow-up questions.", path: "/inbox/INQ-001", action: "추가 질문 자동 생성 클릭", actionEn: "Click auto-generate questions" },
    { id: 3, title: "추천 확인", titleEn: "Check Recommendations", description: "추가 정보 입력 후 AI 추천 정확도가 상승합니다.", descriptionEn: "AI recommendation accuracy improves after additional input.", path: "/inbox/INQ-001", action: "신뢰도 변화 확인", actionEn: "Verify confidence change" },
    { id: 4, title: "견적 작성", titleEn: "Create Quote", description: "추천 제품으로 견적을 작성합니다.", descriptionEn: "Create a quote with recommended products.", path: "/quotes", action: "견적서 생성", actionEn: "Generate quote" }
  ],
  B: [
    { id: 1, title: "제품 탐색", titleEn: "Product Search", description: "경쟁사 제품으로 YG-1 대응 제품을 찾습니다.", descriptionEn: "Find YG-1 alternatives for competitor products.", path: "/products", action: "Sandvik 입력", actionEn: "Enter Sandvik" },
    { id: 2, title: "매칭 결과", titleEn: "Match Results", description: "경쟁사 제품에 대응하는 YG-1 제품이 표시됩니다.", descriptionEn: "YG-1 products matching competitor specs are displayed.", path: "/products", action: "비교함에 추가", actionEn: "Add to compare" },
    { id: 3, title: "제품 비교", titleEn: "Compare Products", description: "선택한 제품들을 비교합니다.", descriptionEn: "Compare selected products side by side.", path: "/products/compare", action: "스펙 비교", actionEn: "Compare specs" },
    { id: 4, title: "견적 작성", titleEn: "Create Quote", description: "선택한 제품으로 견적을 작성합니다.", descriptionEn: "Create a quote with selected products.", path: "/quotes", action: "견적서 생성", actionEn: "Generate quote" }
  ],
  C: [
    { id: 1, title: "문의 확인", titleEn: "Check Inquiry", description: "가격/납기 문의가 포함된 케이스를 확인합니다.", descriptionEn: "Review case with price/delivery inquiry.", path: "/inbox/INQ-002", action: "상세 보기", actionEn: "View details" },
    { id: 2, title: "가격/납기 표시", titleEn: "Price/Delivery Display", description: "확정/추정 가격과 납기가 표시됩니다.", descriptionEn: "Confirmed/estimated price and delivery are shown.", path: "/inbox/INQ-002", action: "태그 확인", actionEn: "Check tags" },
    { id: 3, title: "승인 요청", titleEn: "Request Approval", description: "추정 가격이 포함된 경우 승인이 필요합니다.", descriptionEn: "Approval required when estimated prices are included.", path: "/quotes", action: "검토 요청", actionEn: "Request Review" },
    { id: 4, title: "승인 후 발송", titleEn: "Send After Approval", description: "승인 완료 후 고객에게 발송합니다.", descriptionEn: "Send to customer after approval.", path: "/quotes", action: "시뮬레이션 발송", actionEn: "Simulation send" }
  ],
  D: [
    { id: 1, title: "문의 확인", titleEn: "Check Inquiry", description: "AI 신뢰도가 낮은 케이스를 확인합니다.", descriptionEn: "Review case with low AI confidence.", path: "/inbox/INQ-003", action: "상세 보기", actionEn: "View details" },
    { id: 2, title: "전문가 이관", titleEn: "Specialist Escalation", description: "전문가에게 이관하여 검토를 요청합니다.", descriptionEn: "Escalate to specialist for review.", path: "/inbox/INQ-003", action: "이관 요청", actionEn: "Request escalation" },
    { id: 3, title: "전문가 검토", titleEn: "Specialist Review", description: "R&D 전문가가 추천을 검토하고 승인합니다.", descriptionEn: "R&D specialist reviews and approves recommendation.", path: "/escalation", action: "승인/반려", actionEn: "Approve/Reject" },
    { id: 4, title: "결과 확인", titleEn: "Check Result", description: "승인 후 영업 담당자에게 알림이 전송됩니다.", descriptionEn: "Notification sent to sales rep after approval.", path: "/inbox/INQ-003", action: "고객 발송", actionEn: "Send to customer" }
  ],
  E: [
    { id: 1, title: "발송 완료 견적", titleEn: "Sent Quotes", description: "발송된 견적을 확인합니다.", descriptionEn: "Review sent quotes.", path: "/quotes", action: "견적 선택", actionEn: "Select quote" },
    { id: 2, title: "결과 입력", titleEn: "Enter Result", description: "수주/실주 결과를 입력합니다.", descriptionEn: "Enter won/lost result.", path: "/admin", action: "결과 기록", actionEn: "Record result" },
    { id: 3, title: "대시보드 확인", titleEn: "Check Dashboard", description: "결과가 대시보드 지표에 반영됩니다.", descriptionEn: "Results are reflected in dashboard metrics.", path: "/", action: "지표 확인", actionEn: "Check metrics" },
    { id: 4, title: "품질 모니터", titleEn: "Quality Monitor", description: "AI 추천 품질 변화를 확인합니다.", descriptionEn: "Monitor AI recommendation quality changes.", path: "/admin", action: "추이 확인", actionEn: "Check trends" }
  ]
}

export function DemoGuide() {
  const router = useRouter()
  const pathname = usePathname()
  const { demoScenario, setDemoScenario, language } = useApp()
  const [currentStep, setCurrentStep] = useState(0)
  const [isMinimized, setIsMinimized] = useState(false)
  const isKo = language === "ko"

  const steps = demoScenario ? scenarioSteps[demoScenario] : null
  const scenarioInfo = demoScenario ? demoScenarios[demoScenario] : null

  useEffect(() => {
    setCurrentStep(0)
  }, [demoScenario])

  if (!demoScenario || !steps || !scenarioInfo) return null

  const step = steps[currentStep]
  if (!step) return null

  const isOnCorrectPage = pathname === step.path || pathname.startsWith(step.path + "/")

  if (isMinimized) {
    return (
      <div className="fixed bottom-4 right-4 z-50">
        <Button
          onClick={() => setIsMinimized(false)}
          className="rounded-full bg-[#ed1c24] hover:bg-[#d01920] shadow-lg h-12 w-12 p-0"
        >
          <Play className="h-5 w-5 text-white" />
        </Button>
      </div>
    )
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 w-80">
      <Card className="shadow-2xl border-[#ed1c24]/20">
        <CardContent className="p-4">
          {/* Header */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#ed1c24]" />
              <span className="text-xs font-semibold">{isKo ? "데모 가이드" : "Demo Guide"}</span>
              <Badge variant="outline" className="text-[10px]">{isKo ? (scenarioInfo as { nameKo?: string }).nameKo ?? scenarioInfo.name : scenarioInfo.name}</Badge>
            </div>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setIsMinimized(true)}>
                <ChevronRight className="h-3 w-3" />
              </Button>
              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setDemoScenario(null)}>
                <X className="h-3 w-3" />
              </Button>
            </div>
          </div>

          {/* Step Info */}
          <div className="mb-3">
            <div className="flex items-center gap-2 mb-1">
              <Badge className="bg-[#ed1c24] text-white text-[10px] h-5 min-w-5 justify-center">{step.id}</Badge>
              <span className="text-sm font-semibold">{isKo ? step.title : step.titleEn}</span>
            </div>
            <p className="text-xs text-muted-foreground">{isKo ? step.description : step.descriptionEn}</p>
          </div>

          {/* Action */}
          {step.action && (
            <div className="bg-muted/50 rounded-md px-3 py-2 mb-3">
              <p className="text-[10px] text-muted-foreground">{isKo ? "다음 액션" : "Next Action"}</p>
              <p className="text-xs font-medium">{isKo ? step.action : (step.actionEn ?? step.action)}</p>
            </div>
          )}

          {/* Navigation */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              {steps.map((_, i) => (
                <div
                  key={i}
                  className={cn(
                    "h-1.5 rounded-full transition-all",
                    i === currentStep ? "w-4 bg-[#ed1c24]" : "w-1.5 bg-muted-foreground/20"
                  )}
                />
              ))}
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                disabled={currentStep === 0}
                onClick={() => setCurrentStep(prev => prev - 1)}
              >
                <ChevronLeft className="h-3 w-3 mr-1" />
                {isKo ? "이전" : "Prev"}
              </Button>
              {!isOnCorrectPage ? (
                <Button
                  size="sm"
                  className="h-7 text-xs bg-[#ed1c24] hover:bg-[#d01920]"
                  onClick={() => router.push(step.path)}
                >
                  {isKo ? "이동" : "Go"}
                  <ArrowRight className="h-3 w-3 ml-1" />
                </Button>
              ) : currentStep < steps.length - 1 ? (
                <Button
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setCurrentStep(prev => prev + 1)}
                >
                  {isKo ? "다음" : "Next"}
                  <ChevronRight className="h-3 w-3 ml-1" />
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => setDemoScenario(null)}
                >
                  {isKo ? "완료" : "Done"}
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
