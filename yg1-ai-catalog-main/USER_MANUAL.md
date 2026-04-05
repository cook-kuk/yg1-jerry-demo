# YG-1 AI Assistant — 사용자 매뉴얼

> **버전:** 2.0 (2026-03-31)
> **시스템:** AI-powered Sales Support System for YG-1 Cutting Tools
> **LLM 엔진:** Groq `openai/gpt-oss-120b` (120B 파라미터)
> **기본 언어:** 한국어 (영어 전환 가능)

---

## 1. 시스템 개요

YG-1 AI Assistant는 절삭공구 영업/기술지원을 위한 AI 기반 B2B 세일즈 지원 플랫폼입니다.

### 핵심 기능
- AI 기반 제품 추천 (소재/직경/용도별 정밀 검색)
- RAG 파이프라인을 통한 의미론적 검색 (hallucination 방지)
- 26개 AI 에이전트를 활용한 다단계 추론
- 11개 도구(tool) 기반 데이터 접근 (DB 근거 응답)
- 경쟁사 제품 대체 매칭
- 가공 문제 진단 및 해결책 제시
- 공구 수명 예측 및 비용 분석
- 견적서 자동 생성
- 다국어 지원 (한국어/영어 실시간 전환)

---

## 2. 시작하기

### 2.1 앱 실행
```bash
npm run dev        # 개발 서버 (localhost:3000)
npm run build      # 프로덕션 빌드
npm start          # 프로덕션 서버
```

### 2.2 환경 설정 (.env)
| 변수 | 설명 | 현재 값 |
|------|------|---------|
| `GROK_API_KEY` | Groq API 키 | `gsk_...` |
| `GROK_BASE_URL` | Groq 엔드포인트 | `https://api.groq.com/openai/v1` |
| `GROK_MODEL` | 기본 LLM 모델 | `openai/gpt-oss-120b` |
| `OPENAI_API_KEY` | OpenAI 키 (임베딩/fallback) | `sk-proj-...` |
| `DATABASE_URL` | PostgreSQL 연결 | `postgresql://...localhost:5435/smart_catalog` |
| `OPENAI_EMBEDDING_MODEL` | 임베딩 모델 | `text-embedding-3-small` |
| `EMBEDDING_DIMENSIONS` | 벡터 차원 | `1024` |

### 2.3 기본 언어
앱을 처음 열면 **한국어**가 기본 설정됩니다. 사이드바 하단의 언어 토글로 한국어/영어를 즉시 전환할 수 있습니다.

---

## 3. 역할별 접근 권한

사이드바 하단의 사용자 드롭다운에서 역할을 변경할 수 있습니다.

| 메뉴 | Sales | R&D | Admin |
|------|:-----:|:---:|:-----:|
| 데모 시나리오 | O | O | O |
| AI 추천 채팅 | O | O | O |
| 대시보드 | O | O | O |
| Inbox | O | O | O |
| 제품 탐색 | O | O | O |
| 특주 티켓 | O | O | O |
| Quote Draft | O | - | O |
| 전문가 검토 | - | O | O |
| 정책 시뮬레이터 | - | - | O |
| Knowledge Base | - | - | O |
| Admin | - | - | O |
| 피드백 | - | - | O |

---

## 4. 주요 메뉴별 기능 안내

### 4.1 데모 시나리오 (`/executive-demo`)
6대 핵심 시나리오를 원클릭으로 시작할 수 있는 런처 페이지입니다.

**기능:**
- KPI 서머리 (전환율, 응답시간, 추천 정확도, 안전 분기율)
- 6개 데모 시나리오 카드 (클릭 시 AI 채팅으로 이동)
- 데모 모드 On/Off 토글

### 4.2 AI 추천 채팅 (`/assistant/new`)
GPT-oss-120b 기반 대화형 제품 추천 시스템입니다.

**기능:**
- 자연어 대화를 통한 제품 추천
- 11개 도구(tool) 자동 호출로 DB 기반 응답
- 출처 배지 자동 표시 (내부 DB / 공식 정보 / 웹 검색 / AI 지식)
- 대화 컨텍스트 추적 (현재 의도, 사용된 기능, 데이터 출처)
- 추천 칩 버튼 (원클릭 후속 질문)
- 새 대화 버전 / 빠른 시작 쿼리 제공

**사용 예시:**
```
"SUS304 엔드밀 추천해줘"
→ 소재(M) 기반 즉시 search_products 호출 → DB 결과 표시

"채터가 발생하는데 어떻게 해야 해?"
→ troubleshoot_machining 에이전트 호출 → 진단 + 해결책

"이 공구 수명이 얼마나 될까?"
→ predict_tool_life 에이전트 호출 → 예측 수명 + 비용 분석
```

### 4.3 대시보드 (`/`)
전체 시스템 현황을 한눈에 보여주는 랜딩 페이지입니다.

**기능:**
- 문의 상태별 카드 (신규, 검토중, 정보필요, 견적작성, 발송완료, 전문가이관)
- 요청 트렌드 (인기 제품, 누락 필드)
- 성과 요약 (평균 견적 소요시간, 수주율)
- 바로가기 링크

### 4.4 Inbox (`/inbox`)
수신된 고객 문의를 관리하는 테이블 뷰입니다.

**기능:**
- 지역/산업/상태/긴급도 필터
- 고객/회사 검색
- AI 빠른 액션 (요약, 추천 생성, 추가 질문 보내기, 견적 초안, 전문가 이관)
- 문의 상세 페이지로 이동

### 4.5 제품 탐색 (`/products`)
조건 기반 제품 검색 및 비교 도구입니다.

**기능:**
- 소재/직경/가공방식/코팅별 필터 검색
- 제품 상세 스펙 보기
- 제품 비교 (CompareDrawer)
- AI 피드백 위젯 ("피드백 남기기" 버튼)

### 4.6 특주 티켓 (`/tickets/special`)
표준 규격 외 요청을 관리하는 스페셜 티켓 시스템입니다.

**기능:**
- 티켓 목록 (Urgent/Normal 우선순위)
- 상태 관리 (Pending → Reviewing → Complete)
- 위험 사유 표시 (왜 표준 추천이 위험한지)
- 전문가 배정, 고객 연락, 기술 리포트 생성

### 4.7 Quote Draft (`/quotes`)
견적서 작성 도구입니다. (Sales, Admin 역할)

**기능:**
- 문의 선택 → 자동 제품 포함
- 톤 선택 (Formal / Concise / Friendly)
- 실시간 견적 미리보기
- 내부 검토 요청 / 고객 발송 시뮬레이션

### 4.8 전문가 검토 (`/escalation`)
AI 추천 신뢰도가 낮은 케이스를 전문가가 검토하는 큐입니다. (R&D, Admin 역할)

**기능:**
- 대기/검토중 상태 표시
- 고객 정보, AI 요약, 추천 제품 확인
- 승인/반려 워크플로
- 추천 이유 수정 기능
- 지식 노트 추가 (향후 참고용)

### 4.9 정책 시뮬레이터 (`/admin/policy-simulator`)
역할별 정보 공개 수준을 시연합니다. (Admin 역할)

**기능:**
- Customer / Dealer / Sales / CS 역할별 가격/재고 표시 차이
- 정보 공개 매트릭스 (가격, 마진, 내부원가, 딜러할인 등)
- 재고/납기 폴백 로직 시뮬레이터

### 4.10 Knowledge Base (`/admin/knowledge`)
추천 규칙, 크로스레퍼런스, 승인 로그를 관리합니다. (Admin 역할)

**기능:**
- 추천 규칙 관리 (SUS 코팅 매칭, 단속절삭 감점, L/D 비율 경고 등)
- 경쟁사 크로스레퍼런스 테이블 (Sandvik, Mitsubishi, ISCAR 등)
- 승인 로그 (규칙 추가/변경 이력)

### 4.11 Admin (`/admin`)
시스템 관리 페이지입니다. (Admin 역할)

**기능:**
- 필드 스키마 관리 (카테고리별 필수/선택 필드)
- 가드레일 규칙 (수출 제한국, 대량 주문 알림 등)
- 품질 모니터링 (추천 정확도, 신뢰도, 승인율 트렌드)
- 피드백 루프 (수주/실주 분석, 견적 결과 입력)

### 4.12 피드백 (`/feedback`)
피드백 관리 페이지입니다. (Admin 역할)

**기능:**
- 의견 남기기 (일반 피드백)
- 피드백 내역 (턴 피드백, 실패 사례)
- 좋은 사례 공유 (성공 케이스)
- 피드백 분석 (통계 대시보드)
- Cornerstone 피드백 관리 (개발팀 의견, 완료 상태)

---

## 5. AI 에이전트 상세 (26개)

### 5.1 모델 티어 구조

에이전트는 작업 복잡도에 따라 3개 티어로 분류되며, 각 티어는 독립적인 LLM 모델을 사용합니다.
기본 모델은 `openai/gpt-oss-120b` (Groq)이지만, 환경변수로 티어별/에이전트별 모델을 개별 오버라이드할 수 있습니다.

| 티어 | 기본 모델 | 환경변수 | 용도 | 특성 |
|------|----------|---------|------|------|
| **Haiku** (빠른) | `openai/gpt-oss-120b` | `GROK_FAST_MODEL` | 의도 분류, 파라미터 추출, 칩 선택 | 낮은 레이턴시, 간단한 판단 |
| **Sonnet** (균형) | `openai/gpt-oss-120b` | `GROK_MODEL` | 응답 생성, 비교, 가공 조언, 견적 보조 | 중간 레이턴시, 자연어 품질 |
| **Opus** (고급) | `openai/gpt-oss-120b` | `GROK_ADVANCED_MODEL` | 모호성 해결, 통합 판단, 기술 리포트 | 높은 레이턴시, 깊은 추론 |

**모델 해석 우선순위:** 에이전트별 환경변수 (`AGENT_*_MODEL`) > 티어 환경변수 (`GROK_FAST/MODEL/ADVANCED_MODEL`) > 기본값

예를 들어 Haiku 티어에 더 빠른 모델을, Opus 티어에 더 강력한 모델을 지정할 수 있습니다:
```bash
# .env 예시 — 티어별 다른 모델 사용
GROK_FAST_MODEL=openai/gpt-oss-120b        # Haiku: 빠른 작업
GROK_MODEL=openai/gpt-oss-120b             # Sonnet: 균형
GROK_ADVANCED_MODEL=openai/gpt-oss-120b    # Opus: 고급 추론

# 특정 에이전트만 다른 모델 사용 (선택)
AGENT_INTENT_CLASSIFIER_MODEL=             # 비워두면 티어 기본값 사용
AGENT_MACHINING_ADVISOR_MODEL=             # 비워두면 티어 기본값 사용
```

**지원 가능한 모델 (Groq 호스팅):**
- `openai/gpt-oss-120b` — 120B 파라미터, 현재 기본 모델
- 기타 Groq 지원 모델로 교체 가능 (API 키와 base URL만 변경)

**에이전트별 모델 오버라이드 환경변수 (16개):**

| 환경변수 | 대상 에이전트 |
|---------|-------------|
| `AGENT_INTENT_CLASSIFIER_MODEL` | Intent Classifier |
| `AGENT_PARAMETER_EXTRACTOR_MODEL` | Parameter Extractor |
| `AGENT_COMPARISON_MODEL` | Comparison Agent |
| `AGENT_RESPONSE_COMPOSER_MODEL` | Response Composer |
| `AGENT_AMBIGUITY_RESOLVER_MODEL` | Ambiguity Resolver |
| `AGENT_LLM_FILTER_EXTRACTOR_MODEL` | LLM Filter Extractor |
| `AGENT_SEMANTIC_TURN_EXTRACTOR_MODEL` | Semantic Turn Extractor |
| `AGENT_UNIFIED_JUDGMENT_MODEL` | Unified Judgment |
| `AGENT_QUERY_DECOMPOSER_MODEL` | Query Decomposer |
| `AGENT_TURN_ORCHESTRATOR_MODEL` | Turn Orchestrator |
| `AGENT_TOOL_USE_ROUTER_MODEL` | Tool Use Router |
| `AGENT_MACHINING_ADVISOR_MODEL` | Machining Advisor |
| `AGENT_TROUBLESHOOTING_MODEL` | Troubleshooting |
| `AGENT_TOOL_LIFE_PREDICTOR_MODEL` | Tool Life Predictor |
| `AGENT_TECHNICAL_REPORT_MODEL` | Technical Report |
| `AGENT_QUOTE_ASSISTANT_MODEL` | Quote Assistant |

### 5.2 핵심 추천 에이전트 (5개)

#### 1. Intent Classifier (의도 분류기)
- **파일:** `lib/recommendation/infrastructure/agents/intent-classifier.ts`
- **티어:** Haiku → Opus (에스컬레이션)
- **기능:** 사용자 메시지를 11가지 의도로 분류
  - SET_PARAMETER, SELECT_OPTION, ASK_RECOMMENDATION, ASK_COMPARISON
  - ASK_REASON, GO_BACK_ONE_STEP, GO_BACK_TO_SPECIFIC_STAGE
  - RESET_SESSION, START_NEW_TOPIC, ASK_EXPLANATION, OUT_OF_SCOPE
- **동작:** 정규식 패턴 매칭 (빠른 경로) → LLM 판단 (모호한 경우)

#### 2. Parameter Extractor (파라미터 추출기)
- **파일:** `lib/recommendation/infrastructure/agents/parameter-extractor.ts`
- **티어:** Haiku
- **기능:** 사용자 메시지에서 구조화된 파라미터 추출
  - 날 수(flute count), 코팅, 직경, 소재, 가공방식, 공구 타입
- **동작:** 결정론적 추출 + Haiku LLM 보완

#### 3. Ambiguity Resolver (모호성 해결기)
- **파일:** `lib/recommendation/infrastructure/agents/ambiguity-resolver.ts`
- **티어:** Opus (에스컬레이션 전용)
- **기능:** 모호한 발화의 정확한 의미 해석
- **트리거:** 신뢰도 < 0.5 또는 모호 패턴 감지 시만 호출

#### 4. Comparison Agent (비교 에이전트)
- **파일:** `lib/recommendation/infrastructure/agents/comparison-agent.ts`
- **티어:** Sonnet
- **기능:** 제품 간 상세 비교 수행
  - "1번이랑 2번 차이?" → 실제 DB 필드 기반 비교
  - 제품 참조 해석 ("상위 3개", "마지막 것")

#### 5. Orchestrator (오케스트레이터)
- **파일:** `lib/recommendation/infrastructure/agents/orchestrator.ts`
- **티어:** Opus
- **기능:** 전체 턴 흐름 제어
  - 순서: Intent → Ambiguity Check → Parameter Extraction → Route → Execute → Compose

### 5.3 RAG 파이프라인 에이전트 (3개)

#### 6. Self-Query (자기 질의)
- **파일:** `lib/rag/retrieval/self-query.ts`
- **티어:** Haiku
- **기능:** 자연어에서 메타데이터 필터 자동 추출
- **입력:** "10mm endmill for SUS304 roughing"
- **출력:** `{material: "SUS304", materialTags: ["M"], diameterMm: 10, operation: "roughing"}`

#### 7. Query Expander (쿼리 확장기)
- **파일:** `lib/rag/retrieval/query-expander.ts`
- **티어:** Haiku
- **기능:** 1개 질문 → 2~4개 서브쿼리 생성
- **입력:** "알루미늄 고속가공 공구"
- **출력:** `["aluminum high speed milling endmill", "N material DLC coated", "aluminum alloy finishing 2-3 flute"]`

#### 8. Reranker (재정렬기)
- **파일:** `lib/rag/retrieval/reranker.ts`
- **티어:** Haiku
- **기능:** 검색 결과 관련성 1~10점 재정렬
- **가중치:** 리랭크 점수 60% + 원래 RRF 점수 40%

### 5.4 도메인 LLM 에이전트 (8개)

#### 9. Unified Judgment (통합 판단)
- **파일:** `lib/recommendation/domain/context/unified-haiku-judgment.ts`
- **티어:** Opus
- **기능:** 300+ 정규식 패턴을 단일 LLM 호출로 대체
- **판단 항목:** userState, messageKind, frameRelation, intentShift, domainRelevance, intentAction, questionShape, extractedAnswer, signalStrength, isQuotedText

#### 10. LLM Chip Selector (칩 선택기)
- **파일:** `lib/recommendation/domain/options/llm-chip-selector.ts`
- **티어:** Haiku
- **기능:** 대화 맥락에 최적인 4~6개 칩 버튼 선택

#### 11. LLM Chip Reranker (칩 재정렬기)
- **파일:** `lib/recommendation/domain/options/llm-chip-reranker.ts`
- **티어:** Haiku
- **기능:** 칩 후보 재정렬 (새로운 칩 생성 없이 기존 후보만 재배치)

#### 12. Contextual Chip Generator (컨텍스트 칩 생성기)
- **파일:** `lib/recommendation/domain/options/contextual-chip-generator.ts`
- **티어:** Haiku
- **기능:** 대화 전체 맥락에서 적절한 칩 버튼 생성

#### 13. Value Normalizer (값 정규화기)
- **파일:** `lib/recommendation/domain/value-normalizer.ts`
- **티어:** Haiku (fallback)
- **기능:** 사용자 입력과 실제 데이터 매칭
- **3단계 전략:** 정확 매칭 → 부분/퍼지 매칭 → LLM 번역 (한↔영)

#### 14. Constraint Text Parser (제약 텍스트 파서)
- **파일:** `lib/recommendation/shared/constraint-text-parser.ts`
- **티어:** Haiku
- **기능:** 제약 조건 텍스트에서 필터 필드/값 후보 추출

#### 15. LLM Filter Extractor (LLM 필터 추출기)
- **파일:** `lib/recommendation/core/llm-filter-extractor.ts`
- **티어:** Haiku
- **기능:** 사용자 메시지에서 구조화된 필터 추출 (질문과 필터 의도 구분)

#### 16. Semantic Turn Extractor (시맨틱 턴 추출기)
- **파일:** `lib/recommendation/core/semantic-turn-extractor.ts`
- **티어:** Opus
- **기능:** 사용자 턴에서 시맨틱 의사결정 컨텍스트 추출 + 신뢰도 점수

### 5.5 챗 인터페이스 에이전트 (3개)

#### 17. Competitor Mapping (경쟁사 매핑)
- **위치:** `lib/chat/infrastructure/tools/chat-tools.ts`
- **기능:** 경쟁사 스펙 추출 → YG-1 대체품 매칭
- **과정:** LLM 스펙 추출 → JSON 파싱 → 내부 DB 검색

#### 18. Web Search (웹 검색)
- **위치:** `lib/chat/infrastructure/tools/chat-tools.ts`
- **기능:** 내부 DB에 없을 때 웹 검색 + LLM 요약

#### 19. Semantic Search (시맨틱 검색)
- **위치:** `lib/chat/infrastructure/tools/chat-tools.ts`
- **기능:** RAG 파이프라인 통합 의미론적 제품 검색

### 5.6 전문가 에이전트 (5개) — 신규

#### 20. Response Composer (응답 작성기)
- **파일:** `lib/agents/response-composer.ts`
- **티어:** Sonnet
- **기능:** 추천 결과를 자연어 응답으로 변환

#### 21. Query Decomposer (쿼리 분해기)
- **파일:** `lib/agents/query-decomposer.ts`
- **티어:** Haiku
- **기능:** 복잡한 질문을 단순 서브쿼리로 분해

#### 22. Machining Advisor (가공 전문가)
- **파일:** `lib/agents/machining-advisor.ts`
- **티어:** Sonnet
- **기능:** 가공 전략 및 최적 조건 조언
- **출력:** 전략, 파라미터 (Vc/fz/ap/ae), 최적화 팁, 리스크 경고, 쿨란트 전략
- **트리거:** "SUS304 황삭 조건 알려줘", "알루미늄 고속가공 전략"

#### 23. Troubleshooting (문제 진단)
- **파일:** `lib/agents/troubleshooting.ts`
- **티어:** Sonnet
- **기능:** 가공 문제 진단 + 해결책 제시
- **진단 영역:** 채터/진동, 표면조도 불량, 공구 수명 단축, 칩 문제, 파손, BUE, 가공경화
- **출력:** 원인 분석, 심각도, 파라미터 조정 방향, 공구 교체 추천, 예방 팁
- **트리거:** "채터가 발생해", "표면조도가 나빠", "공구가 자꾸 부러져"

#### 24. Tool Life Predictor (수명 예측기)
- **파일:** `lib/agents/tool-life-predictor.ts`
- **티어:** Sonnet
- **기능:** 공구 수명 예측 + 파트당 비용 분석
- **기반:** Taylor 공구수명 방정식 + ISO 소재별 벤치마크
- **출력:** 예상 수명(분), 예상 파트 수, 비용/파트, 마모 패턴, 리그라인드 가능 여부
- **트리거:** "공구 수명 얼마나 될까?", "파트당 비용 분석해줘"

#### 25. Technical Report Generator (기술 리포트 생성기)
- **파일:** `lib/agents/technical-report.ts`
- **티어:** Opus
- **기능:** 전문 기술 리포트 생성
- **리포트 유형:** 에스컬레이션 리포트, 제품 평가, 고객 제안서
- **출력:** 제목, 요약, 섹션별 내용, 결론, 액션 아이템

#### 26. Quote Assistant (견적 보조)
- **파일:** `lib/agents/quote-assistant.ts`
- **티어:** Sonnet
- **기능:** 견적서 초안 자동 생성
- **고려 사항:** 고객 유형 (신규/기존/전략), 수량 할인, 긴급 납기, 승인 필요 여부
- **출력:** 견적 본문, 라인 아이템, 총액, 할인, 납기 조건, 유효기간

---

## 6. RAG 파이프라인

### 6.1 아키텍처

```
사용자 질문
    ↓
[1] Self-Query → 메타데이터 필터 추출 (소재, 직경, 가공방식...)
    ↓
[2] Query Expansion → 1개 → 2~4개 서브쿼리
    ↓
[3] Hybrid Search
    ├── Vector Search: OpenAI 임베딩 → pgvector 코사인 유사도
    ├── Keyword Search: PostgreSQL ts_rank 전문검색
    └── RRF (Reciprocal Rank Fusion) 점수 결합
    ↓
[4] Reranker → LLM 관련성 재정렬 (top-20 → top-10)
    ↓
[5] 결과 반환 (제품 코드, 시리즈명, 관련 점수, 메타데이터)
```

### 6.2 벡터 DB
- **엔진:** pgvector (PostgreSQL 확장)
- **임베딩:** OpenAI `text-embedding-3-small` (1024차원)
- **인덱스:** HNSW (m=16, ef_construction=200)
- **테이블:** `product_embeddings` (product_code, chunk_text, embedding, metadata)

### 6.3 임베딩 인제스트
```bash
npx tsx scripts/ingest-embeddings.ts          # 신규만 추가
npx tsx scripts/ingest-embeddings.ts --clear   # 전체 재생성
```

### 6.4 Hallucination 방지 설계
1. **도구 기반 응답:** LLM이 직접 제품 데이터를 생성하지 않음 → 반드시 도구 호출 후 DB 결과 인용
2. **출처 배지 (결정론적):** LLM이 아닌 시스템이 사용된 도구 기반으로 출처를 결정
   - `📋 출처: YG-1 내부 DB` — search_products 등 내부 도구 사용 시
   - `📋 출처: YG-1 공식 정보` — query_yg1_knowledge 사용 시
   - `📋 출처: 웹 검색 (외부 — 카탈로그로 검증 필요)` — web_search 사용 시
   - `📋 출처: AI 일반 지식 (카탈로그로 검증 필요)` — 도구 미사용 시
3. **Progressive Narrowing:** 이전 파라미터를 누적하여 검색 범위를 점진적으로 축소
4. **브랜드명 도구 강제:** 브랜드명/제품코드를 추측하지 않고 도구 결과의 값만 사용

---

## 7. Chat 도구 (11개)

AI 추천 채팅에서 LLM이 자동으로 호출하는 도구 목록입니다.

| # | 도구 | 설명 | 데이터 출처 |
|---|------|------|-----------|
| 1 | `search_products` | 소재/직경/가공방식/코팅으로 제품 검색 | PostgreSQL DB |
| 2 | `search_product_by_edp` | EDP 코드로 특정 제품 조회 | PostgreSQL DB |
| 3 | `get_product_detail` | 시리즈/제품 상세 스펙 조회 | PostgreSQL DB |
| 4 | `get_cutting_conditions` | 절삭조건 (Vc, fz, ap, ae) 조회 | 카탈로그 데이터 |
| 5 | `get_competitor_mapping` | 경쟁사 제품 → YG-1 대체품 매칭 | LLM + DB |
| 6 | `query_yg1_knowledge` | YG-1 회사 정보 조회 | 내부 지식베이스 |
| 7 | `web_search` | 웹 검색 (내부 DB에 없을 때) | 외부 웹 |
| 8 | `semantic_search` | RAG 의미론적 제품 검색 | pgvector |
| 9 | `get_machining_advice` | 가공 전략/조건 전문가 조언 | AI 에이전트 |
| 10 | `troubleshoot_machining` | 가공 문제 진단 + 해결책 | AI 에이전트 |
| 11 | `predict_tool_life` | 공구 수명 예측 + 비용 분석 | AI 에이전트 |

---

## 8. 다국어 지원

### 8.1 언어 전환
- 사이드바 하단 **언어 토글** (한국어/English)
- 전환 시 모든 UI 텍스트가 즉시 변경
- AI 채팅 응답도 사용자 언어에 맞춰 자동 전환

### 8.2 언어 감지 로직
1. 사용자 메시지의 한국어 문자 유무 감지 (`[\uAC00-\uD7AF]`)
2. 시스템 프롬프트에 `[CRITICAL LANGUAGE OVERRIDE]` 주입
3. 출처 배지도 사용자 언어로 표시

### 8.3 다국어 지원 페이지
| 페이지 | 다국어 지원 |
|--------|:---------:|
| AI 추천 채팅 | O |
| 대시보드 | O |
| Inbox | O |
| 제품 탐색 | O |
| 특주 티켓 | O |
| Quote Draft | O |
| 전문가 검토 | O |
| 피드백 | O |
| 정책 시뮬레이터 | O |
| Knowledge Base | O |
| Admin | O |
| 데모 시나리오 | O |

---

## 9. 기술 스택

| 항목 | 기술 |
|------|------|
| **프레임워크** | Next.js 16 + React 19 |
| **언어** | TypeScript |
| **UI** | Tailwind CSS + shadcn/ui + Radix UI |
| **LLM** | Groq `openai/gpt-oss-120b` (OpenAI 호환 API) |
| **임베딩** | OpenAI `text-embedding-3-small` (1024차원) |
| **벡터 DB** | pgvector (PostgreSQL 확장) |
| **데이터베이스** | PostgreSQL 15 |
| **문서 DB** | MongoDB (피드백 로그) |
| **스키마 검증** | Zod |
| **차트** | Recharts |
| **테스트** | Vitest + Playwright |

---

## 10. 변경 이력

### v2.0 (2026-03-31) — 현재 버전

**사이드바 메뉴 전면 활성화**
- 10개 비활성(잠금) 메뉴 모두 활성화
- 각 메뉴에 이미 구현된 기능이 연결됨

**AI Assistant 전면 재작성**
- GPT-oss-120b LLM 연결 (Groq API)
- 도구 기반 응답 (hallucination 방지)
- 대화 컨텍스트 추적 UI (의도, 출처, 참조 제품)
- 언어 변경 시 Welcome 메시지 실시간 반영

**RAG 파이프라인 구현**
- pgvector 기반 벡터 DB
- Self-Query + Query Expansion + Hybrid Search + Reranker
- `semantic_search` 도구로 Chat 파이프라인에 통합
- 임베딩 인제스트 스크립트 (`scripts/ingest-embeddings.ts`)

**에이전트 5개 신규 추가 (21 → 26개)**
- Machining Advisor (가공 전략 조언)
- Troubleshooting (문제 진단)
- Tool Life Predictor (수명 예측)
- Technical Report Generator (기술 리포트)
- Quote Assistant (견적 보조)

**다국어 지원 강화**
- 기본 언어 한국어로 변경
- 시스템 프롬프트 영어 기반 + 언어 오버라이드 주입
- 출처 배지 다국어 (📋 출처 / 📋 Reference)
- 피드백 페이지 전면 다국어화 (30+ 텍스트)
- 전문가 검토 페이지 전면 다국어화 (25+ 텍스트)
- 제품 탐색 피드백 위젯 다국어화

**LLM 설정 정리**
- Groq `openai/gpt-oss-120b` 기본 모델 확정
- OpenAI fallback 키 유지
- 에이전트별 모델 오버라이드 환경변수 지원

---

## 11. 문제 해결

### LLM 응답이 오지 않는 경우
1. `.env`의 `GROK_API_KEY` 확인
2. `GROK_BASE_URL=https://api.groq.com/openai/v1` 확인
3. 서버 콘솔에서 에러 로그 확인

### 제품 검색 결과가 없는 경우
1. PostgreSQL DB 연결 확인 (`DATABASE_URL`)
2. `catalog_app.product_recommendation_mv` 뷰에 데이터 존재 확인
3. 소재명이 정확한지 확인 (SUS304, aluminum, S45C 등)

### RAG 시맨틱 검색이 작동하지 않는 경우
1. `npx tsx scripts/ingest-embeddings.ts` 실행하여 임베딩 생성
2. `OPENAI_API_KEY` 확인 (임베딩은 OpenAI API 사용)
3. pgvector 확장 설치 확인 (`CREATE EXTENSION vector`)

### 언어가 올바르게 전환되지 않는 경우
1. 사이드바 하단의 언어 토글 확인
2. 채팅 시 입력 언어에 따라 응답 언어가 결정됨
3. 새 대화 시작 시 언어가 반영됨
