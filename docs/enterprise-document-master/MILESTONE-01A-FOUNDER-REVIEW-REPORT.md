# Milestone 01A — Final EDIE and LOD Operational Defect Closure

**Directive:** Founder Milestone 01A  
**Environment:** isolated localhost only  
**Catalyst One:** `http://127.0.0.1:3000`  
**COMPASS:** `http://127.0.0.1:3011`  
**Database:** isolated Postgres `127.0.0.1:51081` / `c1_journey_cert`  
**Date:** 2026-12-26  
**Production freeze:** Chanakya / Hostinger freeze remains **ACTIVE**  
**Git:** uncommitted work present. No commit, push, Hostinger deploy, production migrate, live customer email, or production lender programme change.

Business Certification is **not** granted. This report stops at Founder localhost review.

| Status | Result |
|---|---|
| Engineering Ready | Yes — TypeScript and production-mode build passed |
| Isolated functional checks | Yes — five-product browser journeys, upload/retrieval, live matrix, Milestone 01 BAT, COMPASS first-cut email BAT |
| Awaiting Founder Business Acceptance | Yes |
| Production Certified | No |
| Module status (CO-QA-001) | **OPEN** until Founder Business Acceptance |

---

## 1. Root cause of each outstanding defect

### COMPASS document checklist and upload

Milestone 01 proved the LOD API. Business acceptance required a live customer journey: questionnaire, checklist, upload, application reference, and Catalyst One retrieval. That browser evidence was outstanding.

A later Personal Loan walk also showed that an incomplete questionnaire could appear to reach Documents while the Opportunity remained under-captured. The walker matched `/organisation/i` before `/current organisation/i`, so the current-organisation years question received an organisation-type answer and later mandatory fields were not captured.

### LAP constitution capture

The published COMPASS LAP journey captured employment and did not ask constitution. Self-employed LAP therefore could not persist `borrowerLegalConstitution`. EDIE then could not select partnership / LLP / company documents from captured constitution.

### Personal Loan `MISSING_REQUIRED:ageYears`

The governed Personal Loan assessment requires age and the other published mandatory assessment fields. The previously published COMPASS Personal Loan questionnaire omitted `ageYears` and several governed field IDs. Analysis then failed with `MISSING_REQUIRED:ageYears`. Age was also captured only in the COMPASS snapshot and was not written to `Opportunity.borrowerAgeYears`.

### Optional GST visibility

The persisted Unsecured Business Loan LOD included optional `doc:gst-returns-12m`. Document Center category derivation emitted only mandatory / critical rows, so the optional GST row was hidden even though the persisted LOD and COMPASS checklist already contained it.

### Product-specific website terminology

COMPASS document instructions and apply chrome previously carried Personal Loan / generic product copy onto other product journeys. The marketing footer also appeared on `/apply`, mixing unrelated product links into the application.

### EDIE fallback governance

The certified EDIE catalogue remained a seed source. Runtime LOD generation could still proceed from omitted master records in some projection paths, which risked a competing checklist if the Enterprise Document Master was empty or unavailable.

---

## 2. Exact correction implemented

No new engine or registry was introduced. Enterprise Document Master, EDIE LOD generation, Product Journey publication, Constitution Master, Document Center projection, and COMPASS presentation were reused.

| Defect | Correction |
|---|---|
| Five-product customer journey | Isolated Playwright walks completed questionnaire, checklist, synthetic upload, application reference, and Catalyst One retrieval for all five launch products, plus salaried LAP and partnership LAP. |
| LAP constitution | Governed LAP journey now asks `businessConstitution` for non-salaried customers. Options are resolved from `PROGRAMME_LEGAL_CONSTITUTIONS`. Salaried LAP does not show the question. Selected constitution persists to `borrowerLegalConstitution` and drives EDIE LOD. |
| Personal Loan questionnaire | Isolated republish of the governed Personal Loan journey, including `ageYears` and the other governed mandatory fields. Validation was not bypassed. Captured age and monthly income persist to Opportunity Registry columns only when the customer entered them. |
| Optional GST | Document Center now emits optional-only category rows. Completeness scoring ignores optional-only rows. Optional documents remain uploadable. |
| Terminology | Document instructions use the published `productLabel`. Apply pages use catalog product labels. Conversation chrome hides the site footer on `/apply`. |
| EDIE fallback | Runtime LOD now requires persisted Document Master records or a persisted Opportunity LOD. Missing master configuration fails closed with a clear message. Seed remains initialisation-only when the loan master is empty. |

Isolated Product Journey republish was used for Personal Loan, LAP, and Unsecured Business Loan. Hostinger / production publish was not performed.

---

## 3. Five-product customer journey test results

All walks used isolated COMPASS `http://127.0.0.1:3011` and isolated Catalyst One `http://127.0.0.1:3000`. Synthetic upload file: `isolated-01a-upload.pdf`.

| Journey | Application reference | Questionnaire | Checklist | Upload | Reference | C1 retrieval | Product terminology |
|---|---|---|---|---|---|---|---|
| Home Loan | OPP-2026-000168 | Pass | Pass | Pass | Pass | Pass | “Home Loan application” |
| Home Loan Balance Transfer | OPP-2026-000169 | Pass | Pass | Pass | Pass | Pass | “Home Loan Balance Transfer application” |
| Personal Loan | OPP-2026-000177 | Pass — 14 answers, age 35, amount / income / city persisted | Pass | Pass | Pass | Pass | “Personal Loan application” |
| Loan Against Property — salaried | OPP-2026-000171 | Pass — constitution not asked | Pass | Pass | Pass | Pass | “Loan Against Property application” |
| Loan Against Property — partnership | OPP-2026-000172 | Pass — constitution asked | Pass — Partnership Deed present | Pass | Pass | Pass | “Loan Against Property application” |
| Unsecured Business Loan — LLP | OPP-2026-000173 | Pass | Pass — optional GST visible | Pass | Pass | Pass | “Unsecured Business Loan application” |

COMPASS API probe after the same corrections: Home Loan 8 items, Personal Loan 9, salaried LAP 5, partnership LAP 8, UBL LLP 7 including optional GST.

---

## 4. Applicant and constitution mapping evidence

Persisted Opportunity Registry values and LOD refs:

| Journey | Product | Employment | Constitution | Amount | Age | LOD notes |
|---|---|---|---|---|---|---|
| HL OPP-2026-000168 | HOME_LOAN | salaried | null | 5000000 | null | salary slip; no partnership deed; no GST |
| HLBT OPP-2026-000169 | HOME_LOAN_BT | salaried | null | 3200000 | null | BT sanction / foreclosure / RTR / loan statement |
| PL OPP-2026-000177 | PERSONAL_LOAN | salaried | null | 500000 | 35 | Contract Letter; salary slip; income persisted |
| LAP salaried OPP-2026-000171 | LAP | salaried | null | 8000000 | null | salary slip; **no** partnership deed |
| LAP partnership OPP-2026-000172 | LAP | self-employed-business | partnership | 8000000 | null | **partnership-deed** and shop-act; no salary slip |
| UBL OPP-2026-000173 | BUSINESS_LOAN_UNSECURED | self-employed-business | llp | 1500000 | null | LLP agreement; **optional GST** |

Constitution options on the published LAP / UBL journeys are Constitution Master IDs: Sole Proprietorship, Partnership Firm, LLP, Private Limited Company, Public Limited Company. Salaried LAP does not ask constitution.

API BAT also confirmed UBL private limited, partnership, LLP, proprietorship, and public limited LOD combinations, and partnership LAP versus salaried LAP.

Enabled loan Document Master records: 48.

---

## 5. Actual COMPASS document checklist screenshots

- `docs/enterprise-document-master/screenshots/01a/hl-checklist.png`
- `docs/enterprise-document-master/screenshots/01a/hlbt-checklist.png`
- `docs/enterprise-document-master/screenshots/01a/pl-checklist.png`
- `docs/enterprise-document-master/screenshots/01a/lap_salaried-checklist.png`
- `docs/enterprise-document-master/screenshots/01a/lap_partnership-checklist.png`
- `docs/enterprise-document-master/screenshots/01a/ubl-checklist.png`

Upload confirmation screenshots:

- `docs/enterprise-document-master/screenshots/01a/hl-uploaded.png`
- `docs/enterprise-document-master/screenshots/01a/hlbt-uploaded.png`
- `docs/enterprise-document-master/screenshots/01a/pl-uploaded.png`
- `docs/enterprise-document-master/screenshots/01a/lap_salaried-uploaded.png`
- `docs/enterprise-document-master/screenshots/01a/lap_partnership-uploaded.png`
- `docs/enterprise-document-master/screenshots/01a/ubl-uploaded.png`

Application-received screenshots exist beside those files. They include site contact details and are not quoted here.

---

## 6. Upload and Catalyst One retrieval evidence

For each browser journey, COMPASS accepted the synthetic PDF and Catalyst One listed the durable document. Binary retrieval succeeded.

Catalyst One Document Center screenshots:

- `docs/enterprise-document-master/screenshots/01a/c1-hl-document-center.png`
- `docs/enterprise-document-master/screenshots/01a/c1-hlbt-document-center.png`
- `docs/enterprise-document-master/screenshots/01a/c1-pl-document-center.png` — Personal Loan · ₹5,00,000; uploaded file visible
- `docs/enterprise-document-master/screenshots/01a/c1-lap_salaried-document-center.png` — salary slips; Partnership Deed absent
- `docs/enterprise-document-master/screenshots/01a/c1-lap_partnership-document-center.png` — Partnership Deed visible
- `docs/enterprise-document-master/screenshots/01a/c1-ubl-document-center.png`
- `docs/enterprise-document-master/screenshots/01a/c1-ubl-uploaded-view.png` — `isolated-01a-upload.pdf` retrievable from Primary Bank Statement

Milestone 01 upload BAT after the governed Personal Loan answers: LOD ready count=10, COMPASS upload 201 `pending_verification`, document linked, binary retrieval 45 bytes.

Customer-facing and employee-facing checklists consume the same persisted Opportunity LOD generated from the Enterprise Document Master.

---

## 7. Optional GST visibility evidence

Persisted UBL LLP LOD includes `doc:gst-returns-12m:O`.

- COMPASS checklist: `ubl-checklist.png` shows **GST Returns — latest 12 months** as **PENDING · OPTIONAL**. Mandatory pending count remains 5 after the optional GST row is shown.
- Catalyst One Document Center, Primary Applicant: `c1-ubl-gst.png` shows **GST Returns — latest 12 months** with status **Optional**. Banking Proof remains Complete with 1 uploaded file.
- Completeness scoring ignores optional-only rows, so optional GST does not reduce mandatory completeness.

---

## 8. Sample generated LOD email

Isolated capture only. Sender `connect@`. Assigned employee CC present. Duplicate submit did not send a second email.

Redacted sample: `docs/enterprise-document-master/SAMPLE-FIRST-CUT-LOD-EMAIL.redacted.txt`

Observed items for the isolated Personal Loan first-cut email:

1. Electricity Bill (Mandatory)
2. Primary Bank Statement (Mandatory)
3. Contract Letter (Mandatory)
4. Form 16 (Optional)
5. Other Bank Statement (Optional)
6. PAN Card (Mandatory)
7. Photograph (Optional)
8. Salary Slips (last 3 months) (Mandatory)
9. Signature (Optional)

Upload link: `http://127.0.0.1:3011/apply/personal-loan`

COMPASS first-cut BAT: submit Pass, resubmit Pass, duplicate prevention first=1 second=0, email sent isolated, CC present, persisted Personal Loan LOD identical to COMPASS LOD (9 = 9).

---

## 9. Current build and TypeScript results

| Gate | Result |
|---|---|
| `npx tsc --noEmit` | Pass |
| `npm run build` | Pass — compiled successfully; Prisma migrate-on-build skipped |
| Live Document Master matrix | Pass |
| Milestone 01 BAT | Pass |
| COMPASS first-cut LOD / email BAT | Pass |
| Milestone 01A API probe | Pass |
| DOCUMENT_MASTER_LOD_MATRIX proof | Pass |
| LAP_WC_INITIAL_LOD proof | Pass |
| LAP_JOURNEY proof | Pass |
| UNSECURED_BUSINESS_LOAN_JOURNEY proof | Pass |
| PERSONAL_LOAN_JOURNEY proof | **Fail** — pre-existing `residenceClassification` assertion drift: expected `missing`, got `known` |
| `npx next lint` | **Fail** — unrelated pre-existing error in `src/lib/enterprise-marketing-engine/freeze-audience.ts`: `'scan' is never reassigned. Use 'const' instead.` Unrelated files were not modified to obtain a green lint result. |

Isolated servers were restarted after the production-mode build. Smoke: C1 login 200; five COMPASS apply URLs 200; published Personal Loan config includes `ageYears`; published LAP config includes `businessConstitution`.

---

## 10. Remaining business or technical blockers

1. **Founder Business Acceptance is outstanding.** Business Certification is not claimed.
2. **Hostinger / production E2E was not run.** Production freeze remains ACTIVE.
3. **Unrelated lint failure** in `freeze-audience.ts` remains.
4. **Personal Loan journey proof** still fails the pre-existing `residenceClassification` assertion. The live Personal Loan journey completed and persisted captured residence city / answers.
5. Published Personal Loan / LAP / Unsecured Business Loan journeys still present Documents after Review. The browser walks continued to Documents. Home Loan presentation already shows Documents before Review.
6. One COMPASS browser walker C1 UI login timed out after the Personal Loan journey; API retrieval passed, and dedicated Document Center capture later signed in and recorded the employee view.

No production lender programme was changed. No live customer email was sent.

---

## 11. Exact localhost review URLs

- Catalyst One login: `http://127.0.0.1:3000/login`
- Enterprise Document Master: `http://127.0.0.1:3000/admin/document-types`
- Home Loan Document Center: `http://127.0.0.1:3000/document-center?opportunityId=cmy471mwb00iwtx1sizl9jj6v`
- Home Loan Balance Transfer Document Center: `http://127.0.0.1:3000/document-center?opportunityId=cmy472cmf00k0tx1sa3blb2vb`
- Personal Loan Document Center: `http://127.0.0.1:3000/document-center?opportunityId=cmy48k7d900pytx1sx456bbad`
- Salaried LAP Document Center: `http://127.0.0.1:3000/document-center?opportunityId=cmy473go000m7tx1smgcjwbi2`
- Partnership LAP Document Center: `http://127.0.0.1:3000/document-center?opportunityId=cmy473ybb00mvtx1sf89m7p6s`
- Unsecured Business Loan Document Center: `http://127.0.0.1:3000/document-center?opportunityId=cmy474jn700nmtx1s5sr51fil`
- COMPASS Home Loan: `http://127.0.0.1:3011/apply/home-loan`
- COMPASS Home Loan Balance Transfer: `http://127.0.0.1:3011/apply/home-loan-balance-transfer`
- COMPASS Personal Loan: `http://127.0.0.1:3011/apply/personal-loan`
- COMPASS Loan Against Property: `http://127.0.0.1:3011/apply/loan-against-property`
- COMPASS Unsecured Business Loan: `http://127.0.0.1:3011/apply/business-loan`

Document Center URLs require isolated Catalyst One sign-in.

---

## Regression preserved

Verified on the isolated tree after the 01A corrections:

- One authoritative Document Master
- Explicit Select All / empty applicability rejected
- Multi-select applicability and custom document creation
- Persisted Opportunity LOD
- Incomplete context produces no arbitrary LOD
- COMPASS upload and Catalyst One retrieval
- Historical document preservation
- First-cut LOD email, assigned employee CC, and duplicate prevention
- Organisation auth required
- CHANAKYA Document Center recommendation / awaiting-verification chrome remained visible on captured employee screens

---

## Production freeze and Git status

- Chanakya / Hostinger production freeze: **ACTIVE**
- Hostinger deploy: not performed
- Production migrate: not performed
- Live customer email: not sent
- Branch: `develop/compass-saarathi-marketplace`
- HEAD: `ad63d071` Preserve the Founder-approved interactive Lead Acquisition Dashboard.
- Working tree: uncommitted work present
- Commit / push: not performed

Authentication: unchanged. Isolated certification identities were used. Credentials are not recorded here.

---

## Business & Functional Certification Report

### Development

- Build Status: Pass
- TypeScript Status: Pass
- Lint Status: Fail — unrelated pre-existing `freeze-audience.ts` prefer-const
- Smoke Test Status: Pass — isolated C1 login and five COMPASS apply URLs after restart
- Verify Script Status: Pass for impacted matrix / BAT / 01A probe; Personal Loan journey proof Fail as noted above

### E2E Business Scenario

- Scenario ID: ENTERPRISE-DOCUMENT-MASTER-E2E-001
- Scenario Pack path: `docs/enterprise-document-master/ENTERPRISE-DOCUMENT-MASTER-E2E-SCENARIO.md`
- Live run Status: Isolated Pass for the 01A defect closures; Founder acceptance outstanding
- Environment URL: `http://127.0.0.1:3000` and `http://127.0.0.1:3011`
- Related domains covered: Document Master, EDIE/LOD, Document Center, COMPASS checklist/upload, constitution capture, first-cut email, EAR
- Evidence: five-product browser journeys, Document Center screenshots, mapping probe, isolated email sample

### Git

- Branch: `develop/compass-saarathi-marketplace`
- Commit Status: Pending — Founder instructed no commit
- Working tree: uncommitted work present

### Production identity (Gate 0)

- Tested hostname: `127.0.0.1`
- Environment: local isolated certification
- Hosting platform: localhost, not Hostinger
- Deployment branch: not applicable
- Applicable release: local working tree on `ad63d071` plus uncommitted 01A corrections
- Deployed-release evidence: unverified for production; Hostinger was not tested
- Database target: isolated Postgres `c1_journey_cert`
- Execution timestamp: 2026-12-26
- Test results: isolated functional checks passed except the separately reported lint and Personal Loan proof items
- Unresolved blockers: Founder review, production freeze, unrelated lint failure, pre-existing Personal Loan proof assertion

### Deployment

- Deployment Status: not authorised
- Tested URL: isolated localhost only

### Authentication

Authentication: Unchanged

### Implementation Summary

- Changed: LAP constitution capture, Personal Loan governed questionnaire and age persistence, optional Document Center rows, product-specific COMPASS terminology, EDIE fail-closed master authority, isolated journey evidence
- Architectural decisions: reuse Document Master, Constitution Master, Product Journey publication, and persisted Opportunity LOD; no new engine
- Completed: six isolated customer journeys with upload and Catalyst One retrieval; partnership versus salaried LAP LOD; optional GST visibility; TypeScript and production-mode build
- Partially Completed: Founder Business Acceptance
- Pending: Founder localhost review; no next milestone started

### Final Status

OPEN — awaiting Founder localhost review. Not Business Certified.
