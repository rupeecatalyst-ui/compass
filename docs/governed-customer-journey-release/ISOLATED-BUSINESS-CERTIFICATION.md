# Isolated seven-product commercial and CHANAKYA recommendation certification

Date: 20 December 2026.  
Environment: isolated loopback only. Catalyst One `http://127.0.0.1:3000`. COMPASS `http://127.0.0.1:3001`. Database `127.0.0.1:51081` / `c1_journey_cert`.  
Production hosts were not contacted. No Hostinger deployment, production database migration, production configuration activation, or production programme publication was performed.

This is the consolidated Business & Functional Certification Report for the isolated commercial-completion mandate. COMPASS remains a presentation layer. Catalyst One engines remain the source of truth.

**Business Certification is not granted by this report.** Isolated CHANAKYA journeys for the seven products passed on the isolated application. Remaining genuine commercial exceptions are listed below. Production remains frozen until separate FINAL CUTOVER approval.

The remaining-exception report is `docs/governed-customer-journey-release/COMMERCIAL-EXCEPTION-REPORT.md`. The production cutover plan is `docs/governed-customer-journey-release/PRODUCTION-CUTOVER-PLAN.md`.

## 1. Product-wise published programme counts

| Product | Target | Published | Notes |
|---|---:|---:|---|
| Home Loan | 9 | 9 | CBI and HDFC completed and republished with the approved salaried FOIR 70 |
| Home Loan Balance Transfer | 9 | 9 | Institutional coverage matches Home Loan. Commercial terms remain legitimately different |
| Personal Loan | 7 | 7 | Previously certified; not reopened |
| Loan Against Property | 7 | 7 | HDFC, ICICI, Axis, and Bank of India completed |
| Unsecured Business Loan | 7 | 7 | Previously certified; not reopened |
| Education Loan | 5 | 6 | Five secured programmes plus Credila unsecured. Additional legitimate variant |
| Working Capital | 6 | 6 | Six secured programmes. Unsecured programmes remain unpublished |
| **Total** | **50** | **51** | Incomplete programmes were not published to hit 50 |

Working Capital unsecured remains 0 published. Axis, ICICI, IDFC FIRST, and HSBC unsecured facilities were investigated. Verified current unsecured pricing was not established, so no unsecured rate was invented.

## 2. Institution-wise indicative ROI and programme configuration

Founder-approved Education Loan and Working Capital rates are management-approved internal indicative starting rates. They are not a representation that every borrower qualifies at these rates. Official scheme restrictions and source references remain on the programme remarks.

### Home Loan

| Institution | Programme | Indicative ROI | Benchmark | FOIR |
|---|---|---:|---|---:|
| Bank of Maharashtra | `BASE_BOM_HOME_LOAN` | 7.00% | repo | 70 |
| Bank of India | `BASE_BOI_HOME_LOAN` | 7.25% | repo | 70 |
| HSBC | `BASE_HSBC_HOME_LOAN` | 7.25% | repo | 70 |
| Axis Bank | `BASE_AXIS_HOME_LOAN` | 7.45% | repo | 70 |
| ICICI Bank | `BASE_ICICI_HOME_LOAN` | 7.45% | repo | 70 |
| State Bank of India | `BASE_SBI_HOME_LOAN` | 7.45% | repo | 70 |
| Saraswat Co-operative Bank | `BASE_SARASWAT_HOME_LOAN` | 7.75% | repo | 70 |
| Central Bank of India | `CFG_HOME_LOAN_BF_CENTRAL` | 7.95% | rblr | 70 |
| HDFC Bank | `BASE_HDFC_HOME_LOAN` | 8.60% | repo | 70 |

CBI Home Loan uses the official Cent Home card last updated 05.12.2026, RBLR-linked 7.95% to 9.50%. HDFC Home Loan uses the official slab Policy Repo 6.00 + 2.60 = 8.60%. A banner still prints 8.10%; the slab is the stored starting rate. Home Loan Balance Transfer remains CBI 7.00% and HDFC 7.25%.

### Home Loan Balance Transfer

| Institution | Programme | Indicative ROI |
|---|---|---:|
| Central Bank of India | `CBI_HLBT_SAL_001` | 7.00% |
| Bank of India | `BASE_BOI_HOME_LOAN_BT` | 7.10% |
| HSBC | `BASE_HSBC_HOME_LOAN_BT` | 7.10% |
| Bank of Maharashtra | `BASE_BOM_HOME_LOAN_BT` | 7.25% |
| HDFC Bank | `HDFC_HLBT_SAL_001` | 7.25% |
| Axis Bank | `BASE_AXIS_HOME_LOAN_BT` | 7.45% |
| ICICI Bank | `BASE_ICICI_HOME_LOAN_BT` | 7.45% |
| State Bank of India | `BASE_SBI_HOME_LOAN_BT` | 7.45% |
| Saraswat Co-operative Bank | `BASE_SARASWAT_HOME_LOAN_BT` | 7.75% |

### Loan Against Property

Approved LAP framework applied: residential maximum tenure 15 years stored as 180 months; standard LTV 75% except where the lender’s published LTV is lower; LTV up to 80% only where already permitted; minimum business vintage 24 months; no universal minimum annual turnover; no universal DBR; income assessment `itr` / `banking`. Turnover was not stored as a substitute for assessed income. Minimum income remains unset.

| Institution | Programme | Indicative ROI | Stored LTV |
|---|---|---:|---:|
| Axis Bank | `CFG_LAP_AXIS` | 9.15% | 60% |
| HDFC Bank | `CFG_LAP_HDFC` | 9.15% | 65% |
| Kotak Mahindra Bank | `CFG_LAP_KOTAK` | 9.15% | 80% |
| State Bank of India | `CFG_LAP_SBI` | 9.20% | 65% |
| Bank of India | `CFG_LAP_BOI` | 10.10% | 75% |
| Bank of Maharashtra | `CFG_LAP_BOM` | 10.45% | 60% |
| ICICI Bank | `CFG_LAP_ICICI` | 11.35% | 75% |

### Education Loan

Approved framework: ₹5 lakh to ₹3 crore; minimum tenure 12 months as an internal programme baseline; maximum tenure 180 months; earning-borrower age 21–70; minimum CIBIL 650; salaried and self-employed; vintage 24 months; secured LTV 75%; no universal minimum income; no COMPASS Advantage. Student age is not stored as earning-borrower age.

| Institution | Programme | Indicative ROI | Benchmark | Security |
|---|---|---:|---|---|
| Bank of Baroda | `CFG_EL_SECURED_BOB` | 8.90% | brllr | secured |
| HDFC Credila | `CFG_EL_SECURED_HDFC_CREDILA` | 9.95% | cblr | secured |
| Punjab National Bank | `CFG_EL_SECURED_PNB` | 10.00% | rllr | secured |
| State Bank of India | `CFG_EL_SECURED_SBI` | 10.15% | eblr | secured |
| Canara Bank | `CFG_EL_SECURED_CANARA` | 10.35% | rllr | secured |
| HDFC Credila | `CFG_EL_UNSECURED_HDFC_CREDILA` | 11.25% | cblr | unsecured |

The stale PNB rate 7.10% was replaced with 10.00%. Controlled benchmarks now include BRLLR, RLLR, CBLR, and RBLR. Education Loan uniqueness includes security posture, so Credila secured and unsecured coexist for the same lender and employment family.

Active ROI category bands, not hardcoded extras:

| Profile | Category A at most | Category B at most |
|---|---:|---:|
| Education Loan secured | 9.50% | 11.50% |
| Education Loan unsecured | 10.50% | 13.00% |

On those bands, Bank of Baroda 8.90% is Category A. The other published Education Loan starting rates are Category B.

### Working Capital secured

Approved framework: ₹25 lakh to ₹100 crore; vintage 36 months; no universal turnover, income, DBR, or individual CIBIL; CMR is not asked; tenure is facility-specific and is not stored as an EMI term-loan tenure; secured LTV follows lender collateral policy and is not stored as a universal percentage; no COMPASS Advantage.

| Institution | Programme | Indicative ROI | Benchmark |
|---|---|---:|---|
| State Bank of India | `CFG_WORKING_CAPITAL_SECURED_SBI` | 9.00% | eblr |
| HDFC Bank | `CFG_WORKING_CAPITAL_SECURED_HDFC` | 9.50% | repo |
| ICICI Bank | `CFG_WORKING_CAPITAL_SECURED_ICICI` | 9.50% | base_rate |
| Axis Bank | `CFG_WORKING_CAPITAL_SECURED_AXIS` | 9.50% | repo |
| Bank of Baroda | `CFG_WORKING_CAPITAL_SECURED_BOB` | 9.50% | brllr |
| Kotak Mahindra Bank | `CFG_WORKING_CAPITAL_SECURED_KOTAK` | 10.00% | repo |

Active Working Capital secured bands: Category A at most 9.00%, Category B at most 11.00%. SBI 9.00% is Category A. The other published secured starting rates are Category B.

### Personal Loan and Unsecured Business Loan

Previously certified published sets remain 7 and 7. They were not reopened in this pass.

Governance dates on programmes completed in this mandate: effective 20 December 2026, review 20 December 2027.

## 3. COMPASS screenshots showing CHANAKYA recommendations

Home Loan desktop now includes all nine published programmes. Central Bank of India appears at indicative ROI 7.95% and HDFC Bank at 8.6%.

![Home Loan recommendations](screenshots/hl-reco-desktop-recommendations.png)

![Home Loan remaining programmes](screenshots/hl-reco-desktop-recommendations-end.png)

![Home Loan mobile recommendations](screenshots/hl-reco-mobile-recommendations.png)

![Home Loan mobile remaining programmes](screenshots/hl-reco-mobile-recommendations-end.png)

![Home Loan Balance Transfer recommendations](screenshots/hlbt-reco-desktop-recommendations.png)

LAP desktop and mobile show the newly published Axis and HDFC cards, with collateral-supported funding ₹25,00,000 against the requested amount.

![LAP recommendations](screenshots/lap-desktop-recommendations.png)

![LAP mobile recommendations](screenshots/lap-mobile-recommendations.png)

Education Loan secured cards show Bank of Baroda 8.9%, Credila 9.95%, and Punjab National Bank 10%. Match Percentage is withheld. Assessment is preliminary.

![Education Loan secured recommendations](screenshots/el-secured-desktop-recommendations.png)

![Education Loan secured mobile recommendations](screenshots/el-secured-mobile-recommendations.png)

Education Loan unsecured shows Credila 11.25%.

![Education Loan unsecured recommendations](screenshots/el-desktop-recommendations.png)

Working Capital secured cards show Axis, Bank of Baroda, and the remaining published institutions. Without existing facilities the order is lender name, not lowest ROI. SBI 9% ranks last in that default order.

![Working Capital secured recommendations](screenshots/wc-secured-desktop-recommendations.png)

![Working Capital secured mobile recommendations](screenshots/wc-secured-mobile-recommendations.png)

Working Capital reduce-ROI ranking, existing HDFC facility at 9.40%: State Bank of India 9% ranks first because it reduces the existing rate. Remaining cards follow lender name.

![Working Capital reduce-ROI ranking](screenshots/wc-rank-desktop-recommendations.png)

![Working Capital reduce-ROI ranking remainder](screenshots/wc-rank-desktop-recommendations-end.png)

Working Capital unsecured has no published programme. COMPASS continues without invented cards.

![Working Capital unsecured recommendations](screenshots/wc-desktop-recommendations.png)

## 4. Fresh customer scenarios

| Product | Desktop | Mobile | Observed recommendation outcome |
|---|---|---|---|
| Home Loan | Recommendation regression after CBI/HDFC FOIR completion | Same nine programmes | BOM 7%, BOI 7.25%, HSBC 7.25%, then the remaining published set including CBI 7.95% and HDFC 8.6%. Requested ₹25,00,000. Eligible offer ₹25,00,000 |
| Home Loan Balance Transfer | Recommendation regression | Previously submitted | All 9 published programmes. CBI rank 1 at 7% |
| LAP | Submitted `OPP-2026-000200` | Submitted `OPP-2026-000201` | Seven programmes including HDFC, ICICI, Axis, BOI. Collateral-supported ₹25,00,000 |
| Education Loan unsecured | Submitted `OPP-2026-000202` | Submitted `OPP-2026-000203` | Credila 11.25%. Preliminary. Match Percentage withheld |
| Education Loan secured | Submitted `OPP-2026-000206` | Submitted `OPP-2026-000207` | BOB 8.9%, Credila 9.95%, PNB 10%, SBI, Canara. Preliminary. Match Percentage withheld |
| Working Capital unsecured | Submitted `OPP-2026-000204` | Submitted `OPP-2026-000205` | No cards. No verified unsecured programme |
| Working Capital secured | Submitted `OPP-2026-000208` | Submitted `OPP-2026-000209` | Six cards. Requested ₹50,00,000. Preliminary. Match Percentage withheld. Tenure not available |
| Working Capital reduce-ROI | Recommendation only | Not separately re-run | Rank 1 SBI 9% after existing 9.40% facility |

Personal Loan and Unsecured Business Loan were not retested. Shared publication-date handling changed; Home Loan and Home Loan Balance Transfer were re-run because remaining Home Loan programmes were completed and because date-only activation dates now take effect at 00:00 Asia/Kolkata.

Education Loan financial conversion uses the approved absence of a universal minimum income. The financial ratio is not applicable, and Match Percentage is withheld rather than published from incomplete weights. Working Capital bureau conversion remains pending because no universal individual CIBIL is captured and CMR is not asked. Match Percentage stays absent. No Match Percentage was invented.

## 5. Application submission, assignment, documents, and Enterprise Task Engine

Submitted LAP, Education Loan, and Working Capital opportunities `OPP-2026-000200` through `OPP-2026-000209` have `compassOperationalHandoffAt` set, lifecycle `requirement_captured`, and a primary owner / relationship manager of Alpha Fixture or Beta Fixture.

Each of those opportunities has one open Enterprise Task Engine row: `auto_rule_id` `collect-documents`, business event `opportunity_created`, title Collect Documents, assignee matching the relationship manager.

Education Loan documents showed 4 mandatory documents pending.

![Education Loan documents](screenshots/el-desktop-documents.png)

![Education Loan submission](screenshots/el-desktop-submitted.png)

LAP and Working Capital documents showed “A certified document checklist is not available for this product yet.” EDIE Phase 1 excludes Working Capital. LAP certified LOD remains unavailable.

![LAP documents](screenshots/lap-desktop-documents.png)

![LAP submission](screenshots/lap-desktop-submitted.png)

![Working Capital secured documents](screenshots/wc-secured-desktop-documents.png)

![Working Capital secured submission](screenshots/wc-secured-desktop-submitted.png)

## 6. Remaining genuine commercial exceptions

1. Working Capital unsecured programmes remain unpublished. Verified current unsecured pricing was not established for Axis, ICICI, IDFC FIRST, or HSBC.
2. Working Capital and LAP COMPASS journeys still have no certified document checklist.
3. LAP commercial-property maximum tenure of 10 years is not a separate stored field. Residential maximum tenure is stored as 180 months.
4. Duplicate Central Bank of India lender identity remains. Live Home Loan and Home Loan Balance Transfer programmes use `BF_CENTRAL`. The unused `CBI` identity still holds unpublished `BASE_CBI_HOME_LOAN`.
5. Education Loan and Working Capital Match Percentage remain withheld under the approved scoring contract.
6. Working Capital bureau assessment remains pending. CMR is not asked.
7. COMPASS recommendation cards do not print Category A/B/C. Classification is computed from the active ROI category configuration.
8. COMPASS mobile recommendation layout still lets the site footer overlap later cards. Desktop recommendation cards remain readable.

No Founder decision is required to invent unsecured Working Capital rates, a universal Working Capital LTV, or a Working Capital document checklist.

## 7. Technical Certification status

Technical Certification for the isolated commercial-completion candidate is **PASS** on the engineering gates below. This is not production certification.

| Gate | Result |
|---|---|
| Targeted proofs | PASS: completeness, Working Capital order, Education Loan scoring, Education Loan journey, Working Capital journey, governed customer journey date gate, programme versioning, lender-policy foundation |
| TypeScript | PASS: Catalyst One `tsc --noEmit`; COMPASS `tsc --noEmit` |
| Changed-file lint | PASS with 0 errors. Two pre-existing unused-symbol warnings remain on files that were already unused at HEAD |
| Catalyst One production build | PASS. `PRISMA_MIGRATE_DEPLOY_ON_BUILD` remained false. Isolated migrate status probe reported UP_TO_DATE |
| COMPASS production build | PASS |

## 8. Business Certification status

Isolated Business Certification is **Partially Ready**.

Passed on the isolated application:

- Seven-product published coverage 51, including the additional Credila unsecured Education Loan programme
- Fresh desktop and mobile journeys for LAP, Education Loan secured and unsecured, and Working Capital secured and unsecured
- Home Loan recommendations now include CBI and HDFC
- Working Capital objective ranking demonstrated live for reduce-ROI
- Submission, assignment, handover, and Collect Documents tasks for the new opportunities

Not granted:

- Product Owner Business Certification
- Unsecured Working Capital lender cards
- Certified LAP and Working Capital document checklists
- Education Loan and Working Capital Match Percentage

## 9. Production release readiness

**Not ready to deploy.** Production remains frozen. Hostinger production freeze `CO-CHANAKYA-RELEASE-FREEZE-015` remains active. `BUILD PASS ≠ PRODUCTION PASS`. `COMMIT ≠ DEPLOY`.

Gate 0 production identity was not executed because production was not contacted. Deployed production release remains **unverified**.

Do not deploy, migrate, activate, or publish anything on Hostinger or production Supabase until separate FINAL CUTOVER approval.

## 10. Final commit SHA

The release-candidate commit SHA is recorded after the commit that contains this report. Until that commit exists, HEAD remains `ad9ae7e118a768edd4244f3cdc37f41ddb7b5756` with uncommitted certified work.

---

## Business & Functional Certification Report

### Development

- Build Status: ✅ Catalyst One and COMPASS local production builds
- TypeScript Status: ✅
- Lint Status: ✅ 0 errors on changed files; 2 pre-existing unused-symbol warnings
- Smoke Test Status: ✅ isolated COMPASS journeys
- Verify Script Status: ✅ targeted proofs (engineering gate only)

### E2E Business Scenario

- Scenario ID: SEVEN-PRODUCT-E2E-001
- Scenario Pack path: this report
- Live run Status: ✅ Pass on isolated COMPASS; production Hostinger not run
- Environment URL: `http://127.0.0.1:3001`
- Related domains covered: programme publication, CHANAKYA recommendation, COMPASS journeys, operational handover, Enterprise Task Engine
- Evidence: screenshots and opportunity references in sections 3 to 5

### Git

- Branch: `release/governed-customer-journey-foundation`
- Commit Status: recorded after the release-candidate commit
- Working tree: uncommitted certified work present until that commit

### Production identity (Gate 0)

- Tested hostname: `127.0.0.1` isolated only
- Environment: isolated certification, not production
- Hosting platform: local isolated processes; production remains Hostinger and was not contacted
- Deployment branch: unverified for production
- Applicable release: unverified for production
- Deployed-release evidence: production was not contacted
- Database target: isolated `c1_journey_cert`; production remains Supabase and was not written
- Execution timestamp: 2026-12-20
- Test results: isolated journeys passed; production not tested
- Unresolved blockers: FINAL CUTOVER approval; remaining genuine commercial exceptions in section 6

### Deployment

- Deployment Status: not authorised
- Tested URL: isolated `http://127.0.0.1:3001`

### Authentication

Authentication: ✅ Unchanged

### Implementation Summary

- Changed: completeness applicability, Education Loan uniqueness, benchmark master, Working Capital ranking, Education Loan financial conversion, publication date gate, remaining Home Loan / LAP / Education Loan / Working Capital isolated programmes
- Architectural decisions: no invented unsecured Working Capital rates; Match Percentage withheld where the scoring contract is incomplete; COMPASS remains presentation only
- Completed: isolated publication and CHANAKYA demonstration across the seven products, with 51 published programmes
- Partially Completed: Business Certification awaiting Product Owner; unsecured Working Capital unpublished
- Pending: FINAL CUTOVER approval; production deploy

### Final Status

🟡 Partially Ready
