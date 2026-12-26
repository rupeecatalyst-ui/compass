# REFINEMENT 02 — CHANAKYA Radar & Opportunity Workspace Optimisation

Date: 25 December 2026  
Environment: isolated localhost only  
Catalyst One review URLs: http://localhost:3000/chanakya-radar · http://localhost:3000/document-center · http://localhost:3000/credit-workbench  
Database: isolated loopback certification database  
HEAD: `ad63d071727c1a2059f983b885525fd7b84fb209`  
Branch: `develop/compass-saarathi-marketplace`  
Hostinger production freeze remains in force. Production hosts, production databases, and production migrations were not contacted. No commit, push, or deploy was performed.

Workstream 2 / Refinement 01 was already complete before this workstream started. Those passed checks were not re-run.

## 1. Three-gate investigation

### Gate 1 — Data and SSOT

| Capability | Authoritative path |
|---|---|
| Radar snapshot, score, filters, refresh | `/api/enterprise-metrics/radar` · `ChanakyaRadarWorkspace` |
| Published programme match | `matchPublishedProgramme` · `productCodesEquivalent` · Lender Registry programmes |
| Deal / Opportunity programme stamp | `publishedProgrammeStamp` · `readDealProgrammeStamp` |
| EDIE LOD | `generateOpportunityLod` · Opportunity product |
| Recommendations / LIFE | `recommend-from-registry` · `matchPublishedProgramme` |
| Proposal citation | stamp only · `gather-context.ts` |

### Gate 2 — Root cause

The Founder observation that an Unsecured Business Loan Opportunity displayed `BASE_BOI_HOME_LOAN v6` is the same defect reproduced on this isolated database.

`useLivePublishedProgrammes()` queried published programmes with no product filter, sorted by `updatedAt` then `versionNumber`, and returned `programs[0]`. Radar, Document Center, Credit Workbench, and Opportunity Compass then displayed that globally latest programme.

On the isolated certification database, `BASE_BOI_HOME_LOAN` is not present. The live latest programme was `M02-BUSINESS_LOAN_UNSECURED v1`. Before the correction:

- Radar CHANAKYA Programme Evidence displayed `M02-BUSINESS_LOAN_UNSECURED v1`
- Home Loan Opportunity `OPP-LAD-UNKNOWN-TODAY` Document Center Programme LOD Overlay displayed `M02-BUSINESS_LOAN_UNSECURED v1`
- The same Home Loan Credit Workbench Proposal Programme / Version card displayed `M02-BUSINESS_LOAN_UNSECURED v1`
- Opportunity Compass cited `M02-BUSINESS_LOAN_UNSECURED v1` as the operative policy source

If `BASE_BOI_HOME_LOAN v6` were the latest published programme, an Unsecured Business Loan Opportunity would display that Home Loan programme through the same unscoped selection.

This was not only a concealment issue. The standalone cards were wrong, and Opportunity Compass used the same unscoped programme as a recommendation source. The following authoritative paths were already product-bound and were not rewritten:

- EDIE LOD generation uses the Opportunity product. Home Loan Document Center still showed PAN / salary / bank statement. Unsecured Business Loan Document Center showed Business Proof and Shop & Establishment.
- Credit Workbench Home Loan remained Financial Verification. Unsecured Business Loan opened Business Verification.
- Canonical CHANAKYA Recommendation / LIFE ranking uses `matchPublishedProgramme`.
- Credit proposal citation uses the Opportunity stamp only. Isolated Home Loan and Unsecured Business Loan opportunities had no stamp, so proposal citation stayed empty rather than inventing a programme.

Deal create still stamps only when a published programme is supplied. Isolated certification currently has no Deals. Deal header and Deal control now request a programme only when lender and product both match.

### Gate 3 — Architecture

Constitutional Health Check: **GREEN**. Radar layout is presentation-only. Programme selection now uses the existing product-alias / registry architecture. No new programme engine was added. CAD-2026-001 is preserved: missing product context no longer invents a programme identity.

## 2. Implementation summary

- Removed the Radar CHANAKYA Programme Evidence card.
- Removed the dedicated intelligence refresh card. Last refresh, snapshot version, next scheduled refresh, and snapshot status remain on a compact information icon tooltip.
- Kept the signature quote with reduced spacing.
- Moved the Radar upward and centred it so the dial, intelligence score, and four operational quadrants are visible together.
- Preserved Operational Vector, Concern, Trend, scope filter, Refresh Intelligence, and Radar/Kanban switching.
- Removed the Document Center Programme LOD Overlay card and the Credit Workbench Proposal Programme / Version card.
- Bound live published-programme selection to product, and to lender when a lender is known. An unscoped latest programme is no longer treated as the Opportunity programme.

## 3. Programme association — five launch products

Isolated live published programmes:

| Product | Opportunity used | Live published programme |
|---|---|---|
| Home Loan | `OPP-LAD-UNKNOWN-TODAY` | `M02-HOME_LOAN v1` |
| Home Loan Balance Transfer | `OPP-2026-000014` | `M02-HOME_LOAN_BT v1` |
| Personal Loan | `OPP-2026-000015` | `M02-PERSONAL_LOAN v1` |
| Loan Against Property | `OPP-2026-000016` | `M02-LAP v1` |
| Unsecured Business Loan | `OPP-2026-000017` | `M02-BUSINESS_LOAN_UNSECURED v1` |

Each launch product has exactly one matching live published programme. Unsecured Business Loan Document Center, Credit Workbench, and LIFE displayed Unsecured Business Loan and did not display a Home Loan programme.

## 4. Targeted browser BAT

HTTP 200 alone was not treated as success. Closeout BAT re-ran the live isolated surfaces after implementation.

| Check | Result | Evidence |
|---|---|---|
| Radar evidence card removed | Pass | `after-radar-1440.png` |
| Refresh card removed; tooltip retains last refresh, version, next scheduled refresh | Pass | `after-radar-tooltip.png` |
| Quote retained; Radar, score, four quadrants visible | Pass | `after-radar-1440.png` |
| Radar / Kanban switch and Refresh Intelligence retained | Pass | `after-radar-kanban.png` · `AFTER-CLOSEOUT-BAT.json` |
| Home Loan Document Center overlay removed; Home Loan checklist retained | Pass | `after-document-center-home-loan.png` |
| Home Loan Credit Workbench proposal card removed | Pass | `after-credit-workbench-home-loan.png` |
| Unsecured Business Loan Document Center / Credit Workbench product-correct; no Home Loan programme | Pass | `after-document-center-ubl.png` · `after-credit-workbench-ubl.png` |
| Compass no longer cites the latest unrelated programme | Pass | `after-opportunity-compass.png` |
| CHANAKYA Recommendation did not cite an unrelated programme | Pass | `after-chanakya-recommendation-home-loan.png` |
| LIFE opened for Home Loan and Unsecured Business Loan without a wrong programme citation | Pass | `after-life-home-loan.png` · `after-life-ubl.png` · `AFTER-CLOSEOUT-BAT.json` |
| Home Loan Balance Transfer, Personal Loan, and Loan Against Property Document Center cards removed | Pass | `AFTER-CLOSEOUT-BAT.json` |

## 5. Localhost review

Open http://localhost:3000/chanakya-radar  
Open http://localhost:3000/document-center  
Open http://localhost:3000/credit-workbench  
Open http://localhost:3000/opportunity-compass  
Open http://localhost:3000/opportunities

---

## Business & Functional Certification Report

### Development
- Build Status: ⚠️ Isolated production build not re-run; Prisma engine file was locked by the live review server
- TypeScript Status: ✅
- Lint Status: ✅ changed files; pre-existing warnings only
- Smoke Test Status: ✅ login, Radar, Document Center, Credit Workbench, Compass, and LIFE rendered
- Verify Script Status: ✅ browser BAT engineering gate only

### E2E Business Scenario
- Scenario ID: REFINEMENT-02-E2E-001
- Scenario Pack path: `docs/refinement-02-radar-opportunity/REFINEMENT-02-E2E-SCENARIO.md`
- Live run Status: ✅ Pass
- Environment URL: http://localhost:3000/chanakya-radar
- Related domains covered: Radar snapshot chrome, published programme selection, Document Center EDIE checklist, Credit Workbench, CHANAKYA Recommendation, LIFE, five launch-product associations
- Evidence: Closeout BAT `AFTER-CLOSEOUT-BAT.json` passed every check. Radar cards removed. Home Loan and Unsecured Business Loan workspaces no longer display an unrelated programme. EDIE checklists remained product-correct.

### Git
- Branch: `develop/compass-saarathi-marketplace`
- Commit Status: ⏸️ Not requested
- Working tree: uncommitted certified work present, including earlier preserved milestones

### Production identity (Gate 0)
- Tested hostname: localhost
- Environment: local isolated
- Hosting platform: local Next.js review server
- Deployment branch: not applicable
- Applicable release: unverified
- Deployed-release evidence: local working tree only
- Database target: isolated certification database
- Execution timestamp: 2026-12-24T20:46:02.437Z
- Test results: pass
- Unresolved blockers: Hostinger production freeze; production not tested

Do not substitute the local Git commit for the deployed release. If the running commit cannot be established, write **unverified**.

### Deployment
- Deployment Status: not authorised
- Tested URL: http://localhost:3000/chanakya-radar

### Authentication
Authentication: ✅ Unchanged

### Implementation Summary
- Changed: Radar chrome, Document Center / Credit Workbench programme cards, published-programme selection
- Files modified: `src/components/catalyst-one/chanakya-radar/chanakya-radar-snapshot-chrome.tsx`, `src/components/catalyst-one/chanakya-radar/chanakya-radar-workspace.tsx`, `src/components/catalyst-one/chanakya-radar/chanakya-radar-visual.tsx`, `src/components/catalyst-one/product-programme-operations/published-programme-evidence.tsx`, `src/components/catalyst-one/document-center/document-center-workspace.tsx`, `src/components/catalyst-one/enterprise-credit-workspace/enterprise-credit-workspace.tsx`, `src/components/catalyst-one/deal-workspace/deal-executive-header.tsx`, `src/components/catalyst-one/execution/deal-control-panel.tsx`, `src/components/catalyst-one/compass/opportunity-compass-panel.tsx`
- Architectural decisions: reuse `productCodesEquivalent` and registry query filters; do not invent a second programme matcher
- Completed: Radar optimisation; standalone programme cards removed; unscoped latest-programme association corrected; five launch products verified
- Partially Completed: isolated production build not re-run while the review server held the Prisma engine
- Pending: Product Owner review. Isolated certification currently has no Deals, so Deal header programme cards were corrected in code and not live-exercised. No commit, push, or deploy.

### Final Status
✅ Ready for Business Certification
