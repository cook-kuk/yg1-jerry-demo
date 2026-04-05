# YG-1 AI Catalog — AGENTS.md

This project is a **stateful industrial cutting-tool recommendation system**, not a generic chatbot.

## Dev environment

- `pnpm dev` (port 9001) — always use dev server, never `pnpm build` during agent sessions
- PostgreSQL: `DATABASE_URL` in `.env` → `20.119.98.136:5432/smart_catalog`
- LLM: Groq `openai/gpt-oss-120b` — single model for all agents (no tier system)
- MongoDB (optional): feedback event logging
- After dependency changes: restart dev server

| Command | Purpose |
|---------|---------|
| `pnpm dev` | Start Next.js dev server with HMR |
| `pnpm lint` | ESLint checks |
| `pnpm test` | Vitest unit tests |
| `npx playwright test` | E2E tests |

## Source of truth

The source of truth is **deterministic session state**, not raw chat history.

Persist and trust:
- `recommendationSessionState` — full exploration state
- `displayedProducts` / `displayedSeriesGroups` — what user sees
- `displayedOptions` — selectable UI actions (chips are presentation only)
- `lastRecommendationArtifact` / `lastComparisonArtifact`
- `uiNarrowingPath` / `checkpoint history`
- `appliedFilters` (committed) vs `tentativeReferences` (mentioned but not committed)

## Core principles

1. **Never invent product data** — all product info comes from DB or structured catalog
2. **Never let UI and session state diverge** — validate synchronization every turn
3. **Deterministic-first, LLM-fallback** — use pattern matching and state logic before calling LLM
4. **Prefer minimal-change repairs** over destructive reset
5. **Reset only on explicit command** — never from quoted text, pasted options, or meta-discussion
6. **Keep intake constraints separate** from later narrowing filters

## Agent architecture

All agents use `DEFAULT_MODEL` (`openai/gpt-oss-120b`). Agent-specific overrides via `AGENT_*_MODEL` env vars.

### Intent classifier (`lib/agents/intent-classifier.ts`)
- **Purpose**: Classify user intent each turn
- **Strategy**: Deterministic patterns first (25+ categories), chip-text matching safety net, LLM fallback only for unrecognized input
- **Priority**: Nonsense → Reset → Undo → Chip match → Explain → Compare → Recommend → Skip → Numbered options → Scope confirm → Meta-question → Side chat → Parameter extraction → LLM

### Parameter extractor (`lib/agents/parameter-extractor.ts`)
- **Purpose**: Extract structured parameters from natural language
- **Strategy**: Regex-based extraction first (diameter, flute count, coating, tool subtype, series/product codes, material, comparison targets), LLM only if no deterministic match and message looks parameter-rich
- **Validation**: Range checks (diameter 0.1–200mm, flutes 1–20), unit conversion (inch→mm)

### Ambiguity resolver (`lib/agents/ambiguity-resolver.ts`)
- **Purpose**: Resolve vague utterances requiring deep reasoning
- **Trigger**: Low intent confidence (<0.5), vague references, pronoun-heavy messages
- **Context**: Stage history, applied filters, displayed products (top 10), narrowing history
- **Output**: Resolved intent + confidence + explanation

### Orchestrator (`lib/agents/orchestrator.ts`)
- **Purpose**: Route user messages to appropriate action
- **Flow**: Intent classify → (optional) parameter extract → (optional) ambiguity resolve → action decision
- **Actions**: 19 types including continue_narrowing, replace_slot, skip_field, show_recommendation, go_back_one_step, compare_products, etc.

### Response composer (`lib/agents/response-composer.ts`)
- **Purpose**: Generate natural language responses
- **Modes**: Undo response (deterministic), narrowing question (LLM-polished), redirect (contextual)

### Domain specialists
- **machining-advisor.ts** — cutting strategy, speeds/feeds, risk analysis
- **troubleshooting.ts** — problem diagnosis, corrective actions
- **tool-life-predictor.ts** — tool life estimation (Taylor equation)
- **technical-report.ts** — escalation/evaluation/proposal reports
- **quote-assistant.ts** — sales quote drafting with pricing rules
- **comparison-agent.ts** — side-by-side product comparison
- **query-decomposer.ts** — multi-intent message splitting

## Smart suggestion / option rules

- `displayedOptions` is the source of truth for selectable UI actions
- Never emit actionable menus as freeform text when structured options can be produced
- Every selectable option must have a stable `id`, `family`, and executable `plan`
- Option families: `narrowing`, `repair`, `action`, `explore`, `compare`, `revise`, `reset`
- In conflict: generate repair options before suggesting reset

## TurnContext

Build **one unified TurnContext** per turn for both answer and chip generation:

```
latestAssistantQuestion, latestUserMessage, relationToLatestQuestion,
currentMode, resolvedFacts, activeFilters, tentativeReferences,
pendingQuestions, revisionHistory, referencedProducts,
currentDisplayedProducts, recentTurns, episodicSummaries,
uiArtifacts, likelyReferencedUIBlock, userState
```

Answer generation and chip generation must consume the **same context snapshot**.

### Chip priority order
1. Latest assistant question
2. Latest user reply and relation to that question
3. Current visible UI artifacts
4. Structured working memory / session state
5. Broader recent conversation
6. Generic fallback (suppress if higher signals are strong)

## Question-first chip behavior

If there is an unresolved pending question:
- Generate question-aligned chips first (yes/no, 2날/4날, etc.)
- Suppress generic follow-up chips
- If user is confused → switch to explain / delegate / skip / simplified-choice mode

## Confusion-aware behavior

When user signals confusion:
- Prioritize: 쉽게 설명해줘, 추천으로 골라줘, 상관없음, 하나씩 설명해줘
- Allow skip / don't-care / delegate-to-system chips
- Suppress stale generic action chips

## Revision-aware behavior

Revision and undo are first-class option families:
- `undo_step` — 직전 선택 되돌리기
- `restore_previous_group` — 이전 그룹 복원
- `resume_previous_task` — 이전 작업 재개
- `revise_prior_input` — 코팅/날수/소재 다시 고르기
- `replace_constraint` — 소재만 바꾸기
- `branch_exploration` — 현재 추천 유지하고 다른 조건 보기

## Memory model

Layered memory:
- **Layer A**: Recent raw turns (keep latest 6–8 turns raw)
- **Layer B**: Structured working memory (resolvedFacts, activeFilters, tentativeReferences, etc.)
- **Layer C**: Episodic summaries for older turns

Compression rules:
- Never compress away latest assistant question or user message
- Always preserve: unresolved threads, resolved facts, active filters, product references, correction/frustration signals

**Tentative vs active**: A mention used for clarification/counting/comparison stays tentative until user explicitly selects it.

## Meta / quote safety

- Never execute reset from quoted/pasted assistant text
- When user references prior text → regenerate from current state, don't parse as commands
- Memory/debug inspection → show sanitized read-only summary only

## LLM reranker rules

If LLM is used for chip/option reranking:
- Deterministic candidate generation remains primary
- LLM may only select, reorder, suppress, or lightly relabel existing options
- LLM must NOT invent new actions or product facts
- LLM must preserve stable option ids/plans
- LLM must consume same TurnContext as deterministic planner

## Required validation

Before every response:
- [ ] Slot replacement correctness
- [ ] Candidate count consistency
- [ ] displayedProducts / displayedSeriesGroups persistence
- [ ] displayedOptions / chips synchronization
- [ ] Answer/chip consistency for actionable options
- [ ] UI/state synchronization
- [ ] Restore target correctness
- [ ] Reset only from explicit command
- [ ] Tentative references not silently promoted to active filters
- [ ] Unresolved question threads have matching chips/options

## Testing

- Every bug fix must add or update a regression test
- Prefer Playwright for E2E session/UI bugs
- `pnpm test` for unit tests, `npx playwright test` for E2E

### High-priority regression areas
- Question-first chip behavior
- Confusion-aware helper chips
- Revision/undo option generation
- Quote-safe reset handling
- Answer/chip consistency
- Tentative vs active filter handling
- Memory compression preserving unresolved threads

## Code conventions

- TypeScript strict mode (`.ts`/`.tsx`)
- Single model: `DEFAULT_MODEL` from `@/lib/llm/provider` — no tier system
- DB-first with in-memory fallback: `ProductRepo` checks `shouldUseDatabaseSource()`
- Korean-first UI with English support via `getLLMResponseLanguage()`
- Deterministic-first agent design: pattern match → chip match → LLM fallback
