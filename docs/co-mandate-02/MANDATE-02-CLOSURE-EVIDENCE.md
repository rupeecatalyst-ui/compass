# Mandate 02 — Final closure evidence

**Date:** 2026-12-24  
**HEAD before checkpoint:** `f92456aa95c5a7f43a30375b6bb52fb67101f47a`  
**Scope:** Customer COMPASS Saarathi / Loan Fitness Check. Employee Bible unchanged.  
**Live AI:** Pending. Isolated OpenAI credential absent. Test-double Pass is not live-model Pass.

## 1. Governed Catalyst One Recommendation Engine

Customer recommendations do not use a parallel Saarathi ranker. The Loan Fitness Check report calls the same published-programme ranker used by CHANAKYA and Partner Gateway.

```text
COMPASS /api/quick-compare/turn
  → catalystOneGateway.quickCompareTurn
  → C1 Quick Compare service
  → loadGovernedQuickCompareRecommendations
  → listCompassGatewayPublishedLenderOptions
  → lenderRegistryService.queryPrograms
  → isPublishedCommercialProgram + recommendationProgrammeIds
  → projectRegistryProgrammeRecommendations
  → recommendPublishedLendersFromOptions
```

| Step | File | Evidence |
|------|------|----------|
| COMPASS proxy | `compass/src/app/api/quick-compare/turn/route.ts` | Forwards the customer turn to Catalyst One |
| Report gate | `server/services/compass-quick-compare/quick-compare.service.ts` | `loadGovernedQuickCompareRecommendations` when `nextStep === "report"` |
| Published filter | `server/services/compass-quick-compare/governed-recommendations.ts` | Published complete programmes only; launch products only |
| Public projection | `server/services/compass-customer-gateway/compass-recommendations.service.ts` | `projectRegistryProgrammeRecommendations` calls `recommendPublishedLendersFromOptions` |
| Canonical ranker | `src/lib/enterprise-lender-registry/recommend-from-registry.ts` | `recommendPublishedLendersFromOptions` |
| CHANAKYA reuse | `src/lib/chanakya-opportunity-recommendations/derive.ts` | Same ranker |
| Partner Gateway reuse | `src/lib/enterprise-partner-recommendations/project.ts` | Same ranker |

Isolated QC API BAT returned one published recommendation for each of the five launch products. `QUICK_COMPARE_PROOF` asserts the source path above.

## 2. First-turn domain enrichment bypass

The bypass occurred because `memory?.product !== "general"` was true when memory was absent. A first-turn follow-up such as `what?` could be enriched as a financing consultation.

Closure:

- `src/lib/enterprise-ai-platform/conversation-experience/consultation-reasoning.ts` requires actual memory before treating `product !== "general"` as established.
- `src/lib/enterprise-ai-platform/conversation-experience/turn-orchestrator.ts` sends the raw canonical utterance to the Domain Gate until a consultation is established.
- Enrichment remains available after prior user turns, a recorded loan type, or established non-general product memory.

Employee Bible SB-03 remains `I'm not trained for this subject.` Customer COMPASS refusal remains `I specialise in loans and financing solutions. This query falls outside my area of expertise.`

Proof:

- `enrichUtteranceForDomainGate("what?", [], undefined)` returns `what?`
- After prior loan text, the same follow-up is enriched
- Employee probe: cooking, cricket, jailbreak, and first-turn `what?` all return the Bible refusal; greeting and Balance Transfer remain unblocked
- Customer first-turn QC: cricket, cooking, and `what?` return the exact customer refusal

## 3. Interrupt structured qualification, then resume

Isolated COMPASS QC:

1. Start assessment and choose additional funding.
2. Pending question becomes employment.
3. Customer asks `What is a home loan?`
4. The financing question stays in domain and is answered.
5. `nextStep` remains `employment`.
6. Saarathi re-asks `Are you salaried or self-employed?`
7. Customer answers salaried and the assessment continues to the name question.

The resume path is `quick-compare.service.ts`: after an allowed free-text financing turn, the service appends `promptForStep(profile)` while `nextStep !== "report"`.

## 4. Isolated OpenAI credential configuration

Live conversation requires Catalyst One process configuration. COMPASS does not call OpenAI.

| Name | Role |
|------|------|
| `OPENAI_API_KEY` | Primary live key |
| `QUICK_COMPARE_OPENAI_API_KEY` | Alternate live key if the primary name is unset |
| `QUICK_COMPARE_OPENAI_MODE` | Must not be `test` for live; `outage` forces unavailability |
| `QUICK_COMPARE_MODEL_DIALOGUE` | Optional dialogue model override |
| `QUICK_COMPARE_MODEL_ANALYSIS` | Optional analysis model override |

Place an **isolated certification** key only in the isolated Catalyst One environment. Do not copy production Hostinger or other unauthorised credentials. Do not print key values.

Current isolated C1 and COMPASS env files and process environment: all five names absent. `quickCompareOpenAiConfigured()` is false. Live AI certification remains pending.
