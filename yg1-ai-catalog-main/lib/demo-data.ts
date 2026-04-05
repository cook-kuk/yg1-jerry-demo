//
// YG-1 AI Agent - Complete Demo Data Model
//

// ======== TYPES ========

export type UserRole = "customer" | "dealer" | "sales" | "cs"

export interface MachineProfile {
  type: string
  spindle: string
  rpmMax: number
  power: number
  holder: string
  coolant: string
  stability: "high" | "medium" | "low"
}

export interface MaterialProfile {
  isoGroup: string
  grade: string
  hardness: string
  condition: string
  machinability: "easy" | "normal" | "hard" | "extreme"
  riskTags: string[]
}

export interface OperationProfile {
  type: string
  mode: "roughing" | "finishing" | "semi-finishing"
  priority: "cost" | "time" | "quality"
  tolerance?: string
  roughness?: string
}

export interface ConstraintProfile {
  diameter: number
  depth?: number
  overhang?: string
  clampingIssue: boolean
  interruptedCut: boolean
}

export interface ScoreBreakdown {
  gatePass: boolean
  performance: number
  stability: number
  delivery: number
  cost: number
  total: number
  changeReason?: string
}

export interface CandidateProduct {
  id: string
  sku: string
  name: string
  imageUrl: string
  fitTag: string
  score: ScoreBreakdown
  metrics: {
    cycleTime: number
    toolLife: number
    costIndex: number
    co2Index: number
  }
  reasons: string[]
  risks: { text: string; mitigation: string }[]
  alternatives: string[]
  competitorEquivalents: { brand: string; model: string; level: "equivalent" | "upgrade" }[]
  price: {
    customer: string
    dealer: string
    internal: string
  }
  stock: "instock" | "limited" | "outofstock"
  stockQty?: number
  leadTimeDays: number
  warehouse: string
}

export interface SpecialTicket {
  id: string
  reason: string
  summary: string
  missingInfo: string[]
  reviewReason: string
  priority: "urgent" | "normal" | "low"
  status: "open" | "assigned" | "resolved"
}

export interface CrossReference {
  competitorBrand: string
  competitorModel: string
  ygSku: string
  ygName: string
  confidence: number
  level: "equivalent" | "upgrade" | "cost-optimized"
}

export interface WowScenario {
  id: string
  title: string
  subtitle: string
  input: string
  tags: string[]
  kpis: { label: string; value: string; delta: string }[]
  flow: string[]
}

// ======== DATA ========

export const crossReferences: CrossReference[] = [
  { competitorBrand: "SANDVIK", competitorModel: "2P160-1000", ygSku: "YG-EM4-SUS-10", ygName: "I-Xmill 4F", confidence: 95, level: "equivalent" },
  { competitorBrand: "SANDVIK", competitorModel: "R216.34-16050", ygSku: "YG-EM6-HF-10", ygName: "Hi-Feed 6F", confidence: 90, level: "upgrade" },
  { competitorBrand: "MITSUBISHI", competitorModel: "VCMHD1000", ygSku: "YG-EM4-STL-10", ygName: "Gen-Mill 4F", confidence: 88, level: "cost-optimized" },
  { competitorBrand: "KENNAMETAL", competitorModel: "HARVI-III", ygSku: "YG-EM-INCONEL", ygName: "Inconel-Master", confidence: 85, level: "equivalent" },
  { competitorBrand: "OSG", competitorModel: "A-TAP-M8", ygSku: "YG-TAP-M8", ygName: "Synchro-Tap M8", confidence: 92, level: "equivalent" },
  { competitorBrand: "WALTER", competitorModel: "MC166-10", ygSku: "YG-EM4-STL-10", ygName: "Gen-Mill 4F", confidence: 87, level: "upgrade" },
  { competitorBrand: "HITACHI", competitorModel: "EPBP-10", ygSku: "YG-BEM-SKD-10", ygName: "Mold-Max Ball Endmill", confidence: 91, level: "equivalent" },
  { competitorBrand: "NACHI", competitorModel: "L6520-065", ygSku: "YG-DR-SUS-10", ygName: "Inox-Drill", confidence: 89, level: "upgrade" },
]

export const candidateProducts: CandidateProduct[] = [
  {
    id: "C001", sku: "YG-EM4-SUS-10", name: "I-Xmill 4F SUS Endmill D10",
    imageUrl: "/images/tools/endmill-4flute.jpg",
    fitTag: "Best Fit",
    score: { gatePass: true, performance: 92, stability: 88, delivery: 95, cost: 78, total: 89, changeReason: "SUS-specific coating boosts performance weight" },
    metrics: { cycleTime: 82, toolLife: 91, costIndex: 75, co2Index: 80 },
    reasons: ["SUS304/316 TiAlN coating maximizes heat resistance", "4-flute rigid design minimizes vibration on difficult materials", "Optimized chip evacuation geometry ensures stability"],
    risks: [{ text: "Micro-chipping possible during interrupted cutting", mitigation: "Limit depth of cut to 0.5D or less" }],
    alternatives: ["YG-EM4-SUS-08"],
    competitorEquivalents: [{ brand: "SANDVIK", model: "2P160-1000", level: "equivalent" }, { brand: "MITSUBISHI", model: "VCMHD1000", level: "equivalent" }],
    price: { customer: "Est. price (contract terms) 58,000KRW", dealer: "Channel price 46,400KRW (discount applied)", internal: "Base price 52,200KRW (margin 12%)" },
    stock: "instock", stockQty: 150, leadTimeDays: 0, warehouse: "Hwaseong Central WH"
  },
  {
    id: "C002", sku: "YG-EM4-SUS-08", name: "I-Xmill 4F SUS Endmill D8",
    imageUrl: "/images/tools/endmill-4flute.jpg",
    fitTag: "Good Fit",
    score: { gatePass: true, performance: 85, stability: 90, delivery: 95, cost: 82, total: 87, changeReason: "Small diameter boosts precision weight" },
    metrics: { cycleTime: 78, toolLife: 88, costIndex: 80, co2Index: 82 },
    reasons: ["Optimized for small-diameter precision", "Same SUS-specific coating applied", "Excellent price-performance ratio"],
    risks: [{ text: "May lack rigidity for deep groove machining", mitigation: "L/D ratio of 4 or less recommended" }],
    alternatives: ["YG-EM4-SUS-06"],
    competitorEquivalents: [{ brand: "SANDVIK", model: "2P160-0800", level: "equivalent" }],
    price: { customer: "Est. price (contract terms) 48,000KRW", dealer: "Channel price 38,400KRW", internal: "Base price 43,200KRW (margin 12%)" },
    stock: "instock", stockQty: 200, leadTimeDays: 0, warehouse: "Hwaseong Central WH"
  },
  {
    id: "C003", sku: "YG-EM6-HF-10", name: "Hi-Feed 6F High-Feed Endmill D10",
    imageUrl: "/images/tools/endmill-4flute.jpg",
    fitTag: "High Perf",
    score: { gatePass: true, performance: 95, stability: 82, delivery: 70, cost: 65, total: 82, changeReason: "High-feed mode drastically reduces cycle time" },
    metrics: { cycleTime: 60, toolLife: 85, costIndex: 65, co2Index: 70 },
    reasons: ["6-flute high-feed design increases productivity by 40%", "AlCrN coating for stable high-temp machining", "Speed advantage over competitors for roughing difficult materials"],
    risks: [{ text: "Unfavorable finishing surface roughness", mitigation: "Separate finishing pass recommended after roughing" }, { text: "5-day delivery lead time", mitigation: "Use alternative C001 for urgent cases" }],
    alternatives: ["YG-EM4-SUS-10"],
    competitorEquivalents: [{ brand: "SANDVIK", model: "R216.34-16050", level: "equivalent" }, { brand: "KENNAMETAL", model: "HARVI-III", level: "equivalent" }],
    price: { customer: "Est. price (contract terms) 85,000KRW", dealer: "Channel price 68,000KRW", internal: "Base price 76,500KRW (margin 10%)" },
    stock: "limited", stockQty: 12, leadTimeDays: 5, warehouse: "Osan Logistics Center"
  },
]

export const wowScenarios: WowScenario[] = [
  {
    id: "S1",
    title: "Turn Vague Inquiry into Sales Opportunity",
    subtitle: "Incomplete inquiry → AI follow-up → 3 candidates → Quote conversion",
    input: "Poor machining quality and short tool life. Need quick fix.",
    tags: ["Info Gap", "2-Turn", "Quote"],
    kpis: [
      { label: "Inquiry→Quote", value: "87%", delta: "+32%p" },
      { label: "Avg Response", value: "45s", delta: "-85%" },
      { label: "Est. Win Rate", value: "62%", delta: "+18%p" },
    ],
    flow: ["NL Inquiry", "AI 2 Key Questions", "120→18→3 Candidates", "Recommendation+Quote CTA"],
  },
  {
    id: "S2",
    title: "Competitor Replacement in 30s",
    subtitle: "Competitor P/N → Cross-reference → Equal/Superior alternatives",
    input: "Can you replace SANDVIK 2P160-1000?",
    tags: ["Cross-Ref", "Alternative", "30s"],
    kpis: [
      { label: "Replace Rate", value: "94%", delta: "+25%p" },
      { label: "Revenue Conv.", value: "73%", delta: "+28%p" },
      { label: "Process Time", value: "28s", delta: "-92%" },
    ],
    flow: ["Competitor P/N Recognition", "Cross-Ref Mapping", "Equal/Superior/Savings 3 Options", "Instant Stock+Delivery"],
  },
  {
    id: "S3",
    title: "Drawing Upload Auto-Assessment",
    subtitle: "Drawing → Shape extraction → Standard/Custom assessment → Special ticket",
    input: "Is this possible as a standard product?",
    tags: ["Drawing", "Auto-Assess", "Custom Branch"],
    kpis: [
      { label: "Assessment Acc.", value: "96%", delta: "+15%p" },
      { label: "Custom Lead", value: "2min", delta: "-90%" },
      { label: "Failure Prevention", value: "100%", delta: "Safety" },
    ],
    flow: ["Drawing Upload", "Auto Shape Extraction", "Standard/Caution/Custom", "Auto Ticket if Custom"],
  },
  {
    id: "S4",
    title: "Urgent Delivery Response",
    subtitle: "Filter in-stock only → Auto-suggest alternatives → Connect sales",
    input: "Show only items available for shipping this week",
    tags: ["Urgent", "Stock Filter", "Alternative"],
    kpis: [
      { label: "Urgent Response", value: "98%", delta: "+40%p" },
      { label: "Ship Lead Time", value: "Same Day", delta: "-7d" },
      { label: "Alt. Acceptance", value: "81%", delta: "+35%p" },
    ],
    flow: ["Urgent Filter", "In-Stock Filtering", "OOS → Alternatives", "Nearest Dealer Connect"],
  },
  {
    id: "S5",
    title: "Sales/CS Collaboration Demo",
    subtitle: "Same recommendation → Role-based price/action diff → Governance proof",
    input: "Recommend SUS304 endmill 10mm",
    tags: ["Role-Based", "Price Policy", "Governance"],
    kpis: [
      { label: "Info Control", value: "100%", delta: "Perfect" },
      { label: "Margin Protection", value: "12%+", delta: "Maintained" },
      { label: "Policy Compliance", value: "100%", delta: "Automated" },
    ],
    flow: ["Same Inquiry Input", "Switch Customer/Dealer/Sales/CS", "Verify Price Display Change", "Check Action Button Diff"],
  },
  {
    id: "S6",
    title: "Precision Mode Engineer Response",
    subtitle: "Detailed equipment/material/constraints → Deep analysis → Tech report",
    input: "DMG MORI DMU 50, SUS316L, Ra0.8 or less, interrupted cutting",
    tags: ["Precision", "Deep Tech", "Report"],
    kpis: [
      { label: "Tech Match", value: "98%", delta: "+20%p" },
      { label: "Re-selection", value: "3%", delta: "-85%" },
      { label: "Customer Trust", value: "Top", delta: "Engineer-grade" },
    ],
    flow: ["Detailed Spec Input", "6-Step Deep Analysis", "Score Rationale Disclosed", "Tech Summary Report"],
  },
]

export const warehouses = [
  { id: "WH1", name: "Hwaseong Central WH", region: "Gyeonggi South", address: "123 Dongtan Industrial Rd, Hwaseong" },
  { id: "WH2", name: "Osan Logistics Center", region: "Gyeonggi Central", address: "456 Gajang-dong, Osan" },
  { id: "WH3", name: "Busan South WH", region: "Gyeongnam", address: "789 Noksan-dong, Gangseo-gu, Busan" },
]

export const distributors = [
  { id: "D1", name: "Seoul Tools", region: "Seoul/North Gyeonggi", tel: "02-1234-5678", stock: true },
  { id: "D2", name: "Incheon Precision", region: "Incheon/West Gyeonggi", tel: "032-1234-5678", stock: true },
  { id: "D3", name: "Daejeon Tool Industry", region: "Daejeon/Chungnam", tel: "042-1234-5678", stock: false },
  { id: "D4", name: "Daegu Precision Tools", region: "Daegu/Gyeongbuk", tel: "053-1234-5678", stock: true },
  { id: "D5", name: "Busan Tool Center", region: "Busan/Gyeongnam", tel: "051-1234-5678", stock: true },
  { id: "D6", name: "Gwangju Tool Mart", region: "Gwangju/Jeonnam", tel: "062-1234-5678", stock: false },
]

// ── Korean translations for wowScenarios ────────────────────
export const wowScenariosKo: Record<string, { title: string; subtitle: string; input: string }> = {
  S1: { title: "모호한 문의를 매출 기회로", subtitle: "정보 부족한 문의 → AI 질문 → 3후보 추천 → 견적 전환", input: "가공 품질 안 좋고 수명도 짧아요. 빨리 해결 원함." },
  S2: { title: "경쟁사 품번 대체 30초 제안", subtitle: "경쟁사 파트넘버 → 크로스레퍼런스 → 동등/상위 대체 제안", input: "경쟁사 SANDVIK 2P160-1000 대체 가능한가요?" },
  S3: { title: "도면 업로드 자동 판정", subtitle: "도면 파일 → 형상 추출 → 표준품 가능 여부 → 특주 티켓", input: "이거 표준품으로 가능한가요?" },
  S4: { title: "납기 우선 긴급 대응", subtitle: "즉시 출고 가능 제품만 필터 → 대체품 자동 제안 → 영업 연결", input: "이번 주 출고 가능한 것만 보여주세요" },
  S5: { title: "영업/CS 협업 시연", subtitle: "동일 추천 → 역할별 가격/액션 차이 → 거버넌스 증명", input: "SUS304 엔드밀 10mm 추천해주세요" },
  S6: { title: "정밀모드 엔지니어 대응", subtitle: "상세 장비/소재/제약 입력 → 심층 분석 → 기술 리포트", input: "DMG MORI DMU 50, SUS316L, Ra0.8 이하, 단속절삭" },
}
