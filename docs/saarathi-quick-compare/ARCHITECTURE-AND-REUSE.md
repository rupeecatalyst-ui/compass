# Saarathi COMPASS Quick Compare — architecture and reuse

Status: isolated implementation complete. Production remains frozen.

Accepted five-product checkpoint preserved: `566187f7deee2cfb60defad1d1e38300c27fc17d`.

## Purpose

COMPASS Quick Compare is an independent customer journey. It has its own entry point, session lifecycle, conversational state, and soft-lead workflow. It is not a loan application form. Saarathi collects only supplied facts and creates a Customer 360 soft lead immediately after identity capture.

## Authority

| Concern | Owner |
|---|---|
| Customer experience | COMPASS |
| Conversational assistant | Saarathi |
| Natural language and personalised analysis | OpenAI, server-side, when credentials exist |
| Calculations and published programme rates | Existing EMI calculator and published lender programmes |
| Contacts, conversations, operations | Catalyst One |
| Durable persistence | Existing isolated / production Supabase schema, additive tables only |

## Reused capabilities

- Customer 360 `EcmContact`, unique on organisation + mobile
- COMPASS gateway authentication and rate limit
- Existing COMPASS OTP resume
- Existing certified apply routes, used only after the customer explicitly selects a product handoff
- `calculateReducingBalanceEmi`
- Published `enterprise_lender_programs`
- Enterprise Task Engine for pending human assistance
- Marketing attribution query parameters

No parallel CRM, task engine, document store, or chat engine was introduced. Internal Employee Chat was not found; live assistance uses Quick Compare session messages with a claim lock.

## Soft lead rule

Quick Compare creates or reconciles an `EcmContact` and a `QuickCompareSession`. It does not create an Opportunity or Deal. The seven product journey definitions, questionnaires, navigation, and submission lifecycle remain unchanged. After an explicit customer selection, COMPASS opens the existing `/apply/{product}` route. That product journey then runs on its own governed start, OTP, questionnaire, and submission path. Quick Compare does not prefill, token-pass, or write into that journey.

## Hybrid conversation

Deterministic controls own welcome, objective, employment, identity, numeric inputs, loan facts, consent, and journey navigation. OpenAI is used only for natural language, follow-up, and final analysis. If OpenAI is unavailable, structured questions and the structured report continue.

PII is not sent in the dialogue prompt. The dialogue prompt contains objective, employment, income, and next step only.

## Products in scope

Home Loan, Home Loan Balance Transfer, Personal Loan, LAP, Unsecured Business Loan.

Education Loan and Working Capital remain published and deferred. Quick Compare does not activate them.

## Persistence

Additive migration: `prisma/migrations/20261220143000_compass_quick_compare`.

Tables: `quick_compare_sessions`, `quick_compare_messages`.

## Configuration

| Variable | Role |
|---|---|
| `OPENAI_API_KEY` or `QUICK_COMPARE_OPENAI_API_KEY` | Live OpenAI. Isolated live certification used `OPENAI_API_KEY` in the Catalyst One process environment only. |
| `QUICK_COMPARE_OPENAI_MODE` | `test` forces labelled test doubles. `outage` forces fallback. |
| `QUICK_COMPARE_MODEL_DIALOGUE` | Dialogue model |
| `QUICK_COMPARE_MODEL_ANALYSIS` | Analysis model |
| `QUICK_COMPARE_DAILY_BUDGET_INR` | Organisation daily spend cap, default 300 |

Isolated live OpenAI certification was accepted on 21 December 2026. Production OpenAI credentials remain uninstalled pending privacy and production approval.
