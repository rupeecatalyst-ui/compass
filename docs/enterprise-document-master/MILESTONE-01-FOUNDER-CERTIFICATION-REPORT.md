# Milestone 01 — Enterprise Document Master, EDIE and LOD Operational Closure

**Mandate:** Founder Milestone 01  
**Environment:** isolated localhost only  
**Catalyst One:** `http://127.0.0.1:3000`  
**COMPASS:** `http://127.0.0.1:3011`  
**Database:** isolated Postgres `127.0.0.1:51081` / `c1_journey_cert`  
**Date:** 2026-12-26  
**Production freeze:** Chanakya / Hostinger freeze remains **ACTIVE**  
**Git:** uncommitted certified work present. No commit, push, deploy, production migrate, or live customer email.

This report distinguishes four statuses. Implementation completeness is not certification.

| Status | Result |
|---|---|
| Engineering Ready | Yes — TypeScript, targeted lint, and production-mode build passed |
| Isolated Functional BAT Passed | Yes — live matrix, employee BAT, COMPASS API/email BAT, upload/retrieval BAT, admin UI BAT, COMPASS documents UI BAT |
| Awaiting Founder Business Acceptance | Yes |
| Production Certified | No |

**Module status (CO-QA-001):** OPEN until Founder Business Acceptance on the reviewed localhost application. Hostinger was not tested.

---

## 1. Existing EDIE architecture and original deficiencies

Authoritative sources reused:

| Concern | Authority |
|---|---|
| Document Intelligence | Existing EDIE catalogue and `generateOpportunityLod` |
| Document Type Master | `EnterpriseDocumentType` |
| Checklist / category definitions | EDIE certified catalogue, migrated into loan-scoped master records |
| Product / employment / constitution mapping | Previously module- and product-list oriented; now document-centric applicability on the master |
| Lender programme requirements | Existing programme overlay merge on `generateOpportunityLod` |
| Catalyst One Document Center | Opportunity Document Center, hydrating persisted Opportunity LOD |
| COMPASS checklist / upload | Catalyst One COMPASS journey LOD and document APIs |
| LOD email | Existing Enterprise Communication Center operational dispatch |
| Custom document creation | Existing Document Type Master create/update APIs |
| Storage / ownership / retrieval | Enterprise Document Registry / `EnterpriseTransactionDocument` |

Original deficiencies closed in this milestone:

- Runtime LOD authority was not fully document-centric on one master.
- Administration exposed technical identifiers and JSON rather than business applicability.
- Empty applicability could be misread as universal applicability.
- Incomplete transaction context could still risk an arbitrary checklist.
- COMPASS and employee checklists needed one persisted Opportunity LOD.
- COMPASS apply pages previously carried hardcoded application checklist copy.
- First-cut operational email needed isolated capture, assigned-employee CC, duplicate prevention, and EAR recording.
- Document Center could omit persisted optional items such as GST returns.

No second document master, registry, or database was introduced.

---

## 2. Functionality reused

- Certified EDIE catalogue as migration seed and compatibility fallback when master records are omitted
- Product Master, ECM employment types, programme legal constitutions
- Existing Document Type Master administration route `/admin/document-types`
- Existing `ControlledMultiSelect` for Select All / multi-select / chip removal
- `generateOpportunityLod` and programme overlay merge
- Opportunity Document Center upload / retrieval
- COMPASS published journeys, journey LOD API, document upload API
- Enterprise Communication Center operational sender `connect@`
- Enterprise Activity Registry
- Existing lender programme architecture

---

## 3. Exact architecture or configuration changes

Isolated additive schema only:

`prisma/migrations/20261226090000_enterprise_document_master_applicability/`

Document-centric applicability on loan-scoped `EnterpriseDocumentType`:

- Applicable products, borrower profiles, constitutions
- Explicit Select All booleans
- Empty selection is rejected and never treated as All

Runtime:

- `generateOpportunityLod` reads Prisma master records when supplied
- Product AND borrower profile AND constitution, where applicable
- OR within a dimension
- Salaried borrowers with no captured constitution match as Individual
- Unknown product and missing employment are blocked
- Empty generated LOD throws a configuration error and is not persisted

Administration:

- Business table: Document Name, Category, Applicable Products, Applicable Borrower Profiles, Applicable Constitutions, Requirement Status, Active / Inactive, Edit
- Search and category / status filters
- Create without a typed document code; server generates `doc:{slug}` from the label
- Collection hint stored in existing metadata; JSON editor removed from the business workspace
- Product options load from live Product Master with canonical seed fallback
- Borrower profiles sourced from ECM employment types plus Company
- Constitutions sourced from `PROGRAMME_LEGAL_CONSTITUTIONS`, including Individual

COMPASS / Document Center / email:

- COMPASS retrieves Catalyst One LOD
- Incomplete COMPASS context returns an empty checklist plus warning
- Document Center hydrates persisted LOD and shows a warning if generation fails
- Optional persisted items remain visible
- Opportunity runtime projects captured constitution
- First-cut email uses isolated transport, `connect@`, assigned-employee CC, duplicate prevention, and EAR

Lender programmes were not overwritten. No production migrate.

---

## 4. Before-and-after administrative interface

**Before:** Document Type administration was identifier-heavy. Applicability was not a complete business table of products, borrower profiles, and constitutions. Technical metadata JSON was visible.

**After:** `/admin/document-types` is the Enterprise Document Master workspace.

Observed isolated browser evidence:

- Search documents, All categories, All statuses
- Table columns listed above
- PAN Card editor: Select All on products, borrower profiles, and constitutions
- Document code `doc:pan` is not shown in the business table
- JSON metadata editor is not shown
- Desktop and mobile admin viewports usable

Screenshots:

- `docs/enterprise-document-master/screenshots/admin-document-master.png`
- `docs/enterprise-document-master/screenshots/admin-document-master-desktop.png`
- `docs/enterprise-document-master/screenshots/admin-document-master-mobile.png`
- `docs/enterprise-document-master/screenshots/admin-pan-mapping.png`

---

## 5. Complete document applicability test matrix

Live isolated Prisma master + `generateOpportunityLod`. Type refs only.

| Case | Product | Profile | Constitution | Count | Observed refs |
|---|---|---|---|---|---|
| SALARIED_PL | PERSONAL_LOAN | salaried | Individual match | 9 | contract-letter, address-electricity, pan, bank-statement, salary-slip, form-16, other-bank-statement, photograph, signature |
| SALARIED_HL | HOME_LOAN | salaried | Individual match | 8 | address-electricity, pan, bank-statement, salary-slip, form-16, other-bank-statement, photograph, signature |
| SALARIED_LAP | LAP | salaried | Individual match | 5 | aadhaar, property-ownership, pan, bank-statement-12m, salary-slip |
| SE_LAP_PARTNERSHIP | LAP | self-employed-business | partnership | 8 | aadhaar, property-ownership, financials-2y, itr-computation-2y, pan, partnership-deed, bank-statement-12m, shop-act |
| SE_UBL_PVT | BUSINESS_LOAN_UNSECURED | self-employed-business | private_limited | 7 | board-resolution, coi, financial-folder, moa, pan, bank-statement, gst-returns-12m |
| HL_BT | HOME_LOAN_BT | salaried | Individual match | 12 | address-electricity, bt-foreclosure, bt-loan-statement, pan, bank-statement, bt-rtr, salary-slip, bt-sanction-letter, form-16, other-bank-statement, photograph, signature |
| SE_UBL_LLP | BUSINESS_LOAN_UNSECURED | self-employed-business | llp | 7 | board-resolution, coi, financial-folder, llp-agreement, pan, bank-statement, gst-returns-12m |
| SE_UBL_PROP | BUSINESS_LOAN_UNSECURED | self-employed-business | proprietorship | 5 | financial-folder, pan, bank-statement, shop-act, gst-returns-12m |
| SE_UBL_PUBLIC | BUSINESS_LOAN_UNSECURED | self-employed-business | public_limited | 7 | board-resolution, coi, financial-folder, moa, pan, bank-statement, gst-returns-12m |
| SE_INDIVIDUAL_PL | PERSONAL_LOAN | self-employed-professional | individual | 7 | address-electricity, financial-folder, pan, bank-statement, other-bank-statement, photograph, signature |

Live assertions, all Pass:

- PAN + bank statement on salaried Personal Loan
- Salaried LAP has salary slips and property ownership
- Salaried LAP has no ITR / business financials
- Self-employed partnership LAP has partnership deed and ITR
- Self-employed UBL has no property documents
- Private Limited UBL has COI
- Home Loan BT has sanction letter
- LLP UBL has LLP Agreement
- Proprietorship UBL has Shop Act and no property ownership
- Public Limited UBL has COI and no salary slips
- Self-employed individual Personal Loan has PAN and no salary slips
- Custom Contract Letter appears on Personal Loan
- Unknown product blocked
- Missing employment blocked

Full matrix file: `docs/enterprise-document-master/PRODUCT-BORROWER-TEST-MATRIX.md`

---

## 6. Sample LODs across supported launch products

Same Catalyst One master, COMPASS first-cut LOD:

| Launch product | Count | Sample items |
|---|---|---|
| Home Loan salaried | 8 | Electricity Bill, PAN, bank statement, salary slips, Form 16 |
| Home Loan Balance Transfer salaried | 12 | BT sanction, loan statement, foreclosure, RTR |
| Loan Against Property salaried | 5 | Aadhaar, property ownership, PAN, 12-month bank statement, salary slips |
| Personal Loan salaried | 9 | Contract Letter, Electricity Bill, PAN, bank statement, salary slips |
| Unsecured Business Loan Private Limited | 7 | Board Resolution, COI, MOA, financial folder, GST; no property |
| Unsecured Business Loan Partnership | 6 | Partnership Deed, Shop Act, GST; no property |
| Unsecured Business Loan LLP | 7 | LLP Agreement, COI, Board Resolution; no property |
| Unsecured Business Loan Proprietorship | 5 | Shop Act, GST, PAN, bank statement; no property |
| Unsecured Business Loan Public Limited | 7 | COI, MOA, Board Resolution; no property |

Catalyst One Personal Loan LOD and COMPASS Personal Loan LOD: identical item counts, `c1=9 compass=9`.

---

## 7. Sample COMPASS customer document checklist

Isolated Personal Loan browser walk reached the Documents step after application information.

Observed:

- Documents heading
- PAN Card — Pending · Required — Upload file
- Salary Slips (last 3 months) — Pending · Required
- Contract Letter — Pending · Required
- Form 16 / Photograph / Signature / Other Bank Statement as pending optional items
- No Property Ownership or Sale Deed on Personal Loan
- Upload folder and Upload file controls
- Desktop and mobile viewports

Screenshots:

- `docs/enterprise-document-master/screenshots/compass-personal-loan-documents.png`
- `docs/enterprise-document-master/screenshots/compass-personal-loan-documents-mobile.png`

COMPASS apply pages for all five launch products rendered with no hardcoded application checklist.

---

## 8. Sample customer LOD email

Isolated transport only. Redacted sample:

`docs/enterprise-document-master/SAMPLE-FIRST-CUT-LOD-EMAIL.redacted.txt`

Observed content:

- From: `connect@`
- Subject: Documents Required for Your Personal Loan Application
- Itemised LOD including PAN Card, Primary Bank Statement, Salary Slips, Contract Letter
- Upload link on isolated COMPASS
- CC line present
- Assigned employee present
- Resubmit did not send a second email (`first=1 second=0`)
- EAR communication events recorded

No live customer email was sent.

---

## 9. Custom document creation evidence

Isolated Milestone 01 BAT:

- Create without a typed document code: `status=201 codeGenerated=true`
- Applicability edit without a code change: `status=200`
- Custom document listed on retrieve
- Empty applicability rejected: `status=400`
- Isolated custom test document deactivated after BAT

Contract Letter remains the administrator-mapped custom document on Personal Loan LOD and the isolated first-cut email. Adding or remapping a document does not require a code change.

---

## 10. Document upload and retrieval evidence

Isolated Milestone 01 BAT:

- COMPASS PAN upload: `status=201 uploadStatus=pending_verification`
- Document linked to Opportunity and Contact
- Retrieval: `status=200 bytes=45`
- Historical durable document still present after later isolated activity

COMPASS documents UI showed Upload file against PAN Card.

---

## 11. TypeScript, lint and build results

| Gate | Result |
|---|---|
| `npx tsc --noEmit` | Pass |
| Targeted lint of mandate files | 0 errors; pre-existing unused-variable / hook warnings only |
| Production-mode `npm run build` | Pass |
| Prisma migrate on build | Skipped (`PRISMA_MIGRATE_DEPLOY_ON_BUILD` not true) |
| Prisma status probe during build | Isolated database `UP_TO_DATE` |

These are engineering gates only.

---

## 12. Functional BAT results with actual evidence

Mandatory checks:

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | One document definition reused across products | Pass | PAN Card on PL, HL, HL-BT, LAP, UBL |
| 2 | Select All applicability | Pass | PAN editor All selected on all three dimensions |
| 3 | Multiple product selection | Pass | Admin table shows multi-product labels |
| 4 | Multiple borrower-profile selection | Pass | Admin table and PAN editor |
| 5 | Multiple constitution selection | Pass | Admin table and PAN editor |
| 6 | Exclusion of irrelevant documents | Pass | Salaried LAP omits ITR; SE PL omits salary slips |
| 7 | Correct secured-product documentation | Pass | LAP property ownership; HL-BT sanction / foreclosure |
| 8 | No property requirements on unsecured products | Pass | PL and UBL matrices and COMPASS UI |
| 9 | Constitution-specific document requirements | Pass | Partnership Deed, LLP Agreement, COI, Shop Act |
| 10 | Creation and retrieval of a custom document | Pass | Milestone 01 BAT |
| 11 | Applicability edits without code changes | Pass | Custom applicability edit |
| 12 | Incomplete configuration | Pass | Empty applicability rejected; empty LOD not persisted |
| 13 | Unsupported combinations | Pass | Unknown product and missing employment blocked |
| 14 | No duplicated requirements | Pass | COMPASS cert missing=none unexpected=none |
| 15 | Consistent Catalyst One checklist | Pass | Persist / reload / re-auth items=9 |
| 16 | Consistent COMPASS checklist | Pass | IDENTICAL_PL_LOD c1=9 compass=9 |
| 17 | Correct customer LOD email content | Pass | Itemised PAN LOD from connect@ |
| 18 | Assigned employee CC | Pass | Assignment resolved; CC line present |
| 19 | No duplicate email on retry | Pass | first=1 second=0 |
| 20 | Document upload and subsequent retrieval | Pass | 201 then 200 bytes=45 |
| 21 | Preservation of historical uploaded documents | Pass | Existing durable document still present |
| 22 | Organisation isolation and authorised roles | Pass | Unauthenticated master access 401 |
| 23 | Preservation of lender programme requirements | Pass | Overlay merge retained; programmes not overwritten |
| 24 | Mobile and desktop usability | Pass | Admin mobile; COMPASS documents desktop and mobile |

Result files:

- `docs/enterprise-document-master/BAT-RESULTS.json`
- `docs/enterprise-document-master/MILESTONE01-BAT-RESULTS.json`
- `docs/enterprise-document-master/COMPASS-BAT-RESULTS.json`
- `docs/enterprise-document-master/COMPASS-UI-DOCUMENTS-RESULTS.json`
- `docs/enterprise-document-master/UI-BAT-RESULTS.json`
- `docs/enterprise-document-master/COMPASS-LOD-MATRIX.json`

Employee BAT also passed login, save/persist, reload, logout, login again, and persistence.

---

## 13. Remaining genuine blockers

These do not reopen the isolated first-cut LOD engine. They remain for Founder review and later production certification.

1. **Hostinger / production E2E not run.** Production freeze remains active. This milestone stops at isolated localhost review.
2. **Published COMPASS LAP journey does not capture constitution.** Catalyst One live matrix covers self-employed partnership LAP, including Partnership Deed. COMPASS LAP first-cut therefore follows captured employment and does not add a new constitution question in this milestone.
3. **Published COMPASS Personal Loan analysis can fail `MISSING_REQUIRED:ageYears`.** Age is not invented. The documents checklist still loaded from Catalyst One after application information.
4. **COMPASS Personal Loan / LAP / Unsecured Business Loan published stage order places Documents after Review.** The isolated browser walk continued from Review to Documents and captured the checklist. Home Loan presentation already shows Documents before Review. No new journey was introduced.
5. **COMPASS apply-page footer still labels Personal Loan on other product start pages.** Pre-existing presentation, outside first-cut LOD scope.
6. **Production Certified is not claimed.** Founder Business Acceptance is outstanding.

No production lender programme was overwritten. No synthetic policy data was introduced into production.

---

## 14. Exact localhost review URLs

- Catalyst One login: `http://127.0.0.1:3000/login`
- Enterprise Document Master: `http://127.0.0.1:3000/admin/document-types`
- Document Center: `http://127.0.0.1:3000/document-center`
- COMPASS Home Loan: `http://127.0.0.1:3011/apply/home-loan`
- COMPASS Home Loan Balance Transfer: `http://127.0.0.1:3011/apply/home-loan-balance-transfer`
- COMPASS Loan Against Property: `http://127.0.0.1:3011/apply/loan-against-property`
- COMPASS Personal Loan: `http://127.0.0.1:3011/apply/personal-loan`
- COMPASS Unsecured Business Loan: `http://127.0.0.1:3011/apply/business-loan`

Isolated servers were restarted after the production-mode build. Smoke after restart: C1 login 200, C1 admin document-types 200, COMPASS Personal Loan apply 200.

---

## 15. Production freeze and Git status

- Chanakya / Hostinger production freeze: **ACTIVE**
- Hostinger deploy: not performed
- Production migrate: not performed
- Hostinger environment variables: unchanged
- Live customer email: not sent
- Isolated operational transport only
- Branch: `develop/compass-saarathi-marketplace`
- HEAD: `ad63d071` Preserve the Founder-approved interactive Lead Acquisition Dashboard.
- Working tree: uncommitted Milestone 01 work plus earlier unrelated dirty / untracked work
- Commit / push: not performed

Authentication: unchanged. Isolated certification identities were used. Credentials are not recorded here.

---

## Business & Functional Certification Report

### Development

- Build Status: Pass
- TypeScript Status: Pass
- Lint Status: Pass (0 errors on mandate files)
- Smoke Test Status: Pass — isolated C1 login, admin Document Master, COMPASS Personal Loan apply
- Verify Script Status: Pass — isolated BAT scripts; engineering gate only

### E2E Business Scenario

- Scenario ID: `ENTERPRISE-DOCUMENT-MASTER-E2E-001`
- Scenario Pack path: `docs/enterprise-document-master/ENTERPRISE-DOCUMENT-MASTER-E2E-SCENARIO.md`
- Live run Status: Isolated Pass; Hostinger not run
- Environment URL: `http://127.0.0.1:3000` and `http://127.0.0.1:3011`
- Related domains covered: Document Master, EDIE/LOD, Document Center, COMPASS checklist/upload, first-cut email, EAR
- Evidence: persisted checklists, COMPASS documents UI with PAN Card and Upload file, isolated email sample, upload/retrieval BAT

### Git

- Branch: `develop/compass-saarathi-marketplace`
- Commit Status: Pending Founder clearance
- Working tree: uncommitted certified work present

### Production identity (Gate 0)

- Tested hostname: `127.0.0.1`
- Environment: isolated local
- Hosting platform: local Next.js, not Hostinger
- Deployment branch: not applicable to this isolated review
- Applicable release: unverified for production
- Deployed-release evidence: production was not the review target
- Database target: isolated Postgres `c1_journey_cert`, not production Supabase
- Execution timestamp: 2026-12-26T07:31:00Z isolated review window
- Test results: Isolated Functional BAT Pass
- Unresolved blockers: Hostinger E2E; Founder Business Acceptance

### Deployment

- Deployment Status: not authorised
- Tested URL: `http://127.0.0.1:3000` / `http://127.0.0.1:3011`

### Authentication

Authentication: unchanged

### Implementation Summary

- Changed: Document Master administration, applicability enforcement, one persisted LOD for Catalyst One / COMPASS / email / Chanakya guidance, incomplete-context warnings, isolated first-cut email recording
- Files modified: Document Master workspace and constants; `generate-lod`; Document Center hydration; COMPASS LOD projection; first-cut email EAR; isolated BAT scripts and reports
- Architectural decisions: reuse EDIE and Document Type Master; no second engine
- Completed: isolated first-cut LOD operational closure
- Partially Completed: Founder localhost review
- Pending: Founder Business Acceptance; any later authorised production cutover

### Final Status

Engineering Ready. Isolated Functional BAT Passed. Awaiting Founder Business Acceptance. Not Production Certified.

STOP at Founder localhost review.
