# Milestone 03 — COMPASS & Sarathi Operational Defect Closure

Date: 26 December 2026  
Environment: isolated Catalyst One `http://127.0.0.1:3000` · COMPASS `http://127.0.0.1:3011` · database `127.0.0.1:51081` / `c1_journey_cert`  
Status: **DEVELOPMENT COMPLETE — BUSINESS ACCEPTANCE DEFERRED**  
Business Certification: **not declared**  
Production freeze: **ACTIVE**  
Git: uncommitted. No commit, push, Hostinger deploy, production migration, live customer communication, lender programme publication, or production AI activation.

Launch products only: Home Loan, Home Loan Balance Transfer, Personal Loan, Loan Against Property, Unsecured Business Loan.

## 1. Constitutional Health Check

**GREEN.** Catalyst One remains the sole SSOT. COMPASS continues to consume published Product Journey DTOs. Lender rules, document requirements, questionnaires, and Advantage calculations stay on existing Catalyst One engines. No Education Loan, Working Capital, Construction Funding, Mutual Fund, or Quick Compare work was started.

## 2. Existing functionality reused

- Published Product Journey definitions and COMPASS gateway DTOs
- Governed PL / LAP / UBL questionnaire drafts and answer validators
- Personal Loan assessment and `facts.residenceClassification`
- COMPASS OTP isolated transport
- Approved COMPASS Advantage schedules and calculator
- Opportunity LOD generation / persistence and COMPASS document APIs
- Existing Sarathi banner and apply-journey handover on governed product pages
- Milestone 01 / 01A / 02 isolated runtime and evidence

## 3. Development and refinements completed

- Personal Loan, LAP, and Unsecured Business Loan drafts now sequence Documents before Review.
- Isolated published journeys for all five launch products were republished with Documents before Review and OTP immediately after Mobile.
- COMPASS presentation now keeps Documents before Review for the five launch products while still consuming published stage ids.
- Journey Continue / auto-advance is locked until the current step changes, covering double-click and non-event `goNext()` calls.
- Isolated OTP verification was restored on the published journeys. Production SMS remains off.
- Approved Home Loan and Home Loan Balance Transfer Advantage schedules were seeded on the isolated database.

## 4. Verified defects corrected

- Personal Loan `consumed.residenceClassification` now reads captured residence accommodation, not residency.
- Personal Loan journey proof now expects `known` after `residenceAccommodation: rented`.
- Published five-product journeys no longer place Review before Documents.
- Home Loan / HLBT OTP no longer appears before Welcome.
- Isolated Advantage schedules are no longer absent.

## 5. Targeted technical test results

| Check | Result |
|---|---|
| `npx tsc --noEmit` Catalyst One | Pass |
| `npx tsc --noEmit` COMPASS | Pass |
| Targeted ESLint on changed files | Pass |
| PERSONAL_LOAN_JOURNEY / CALCULATOR | Pass |
| LAP_JOURNEY / UNSECURED_BUSINESS_LOAN_JOURNEY | Pass |
| COMPASS OTP isolated transport proof | Pass |
| COMPASS presentation verify | Pass |
| Approved Advantage calculation HL / HLBT | Pass |
| Live published configs, OTP, LOD continuity | Pass · `TARGETED-RESULTS.json` |
| Production build | Not re-run; Founder directed targeted tests only |

Identity-only LOD returned 0 items. After Personal Loan answers, persisted LOD returned 9 items before submit.

## 6. Outstanding gaps and genuine blockers

These are not waived.

- Founder Business Acceptance is deferred to the consolidated Hostinger review.
- Isolated inventory still has one synthetic lender and five published programmes. The 20 December 39-programme commercial set was not recovered and was not invented.

Later evidence (Milestone 07, 26 December 2026): those 39 commercial programme identities were restored on isolated 51081. The paragraph above remains the Milestone 03 result at that closure. Milestone 07 remains PARTIAL RECOVERY. Isolated restore is not commercial validation. Production remains 18 published HL/HLBT programmes.
- Loan limits, LTV, DBR, and minimum CIBIL remain unset on the current synthetic programmes.
- Production SMS OTP remains a launch dependency. Isolated transport is certification-only.
- Quick Compare remains deferred. Live Sarathi OpenAI conversation was not certified in this milestone.
- Milestone 01 / 01A Catalyst One Document Center observations remain: optional persisted LOD rows, stub-PDF preview, pending versus Complete status, and employee UI clipping. Those were not attributed to COMPASS.
- Customer-facing COMPASS double-click, mobile clipping, and full five-product browser walks were not re-run exhaustively on localhost.
- Production freeze remains ACTIVE.

## 7. Updated milestone tracker

See `docs/chanakya-openai-operational-intelligence/CONSOLIDATED-MILESTONE-TRACKER.md`.

Milestone 04 was not commenced.
