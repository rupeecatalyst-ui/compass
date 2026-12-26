# Milestone 05 Addendum — Digital Business Intelligence within Mission Control

Date: 26 December 2026  
Environment: isolated `127.0.0.1:51081` / `c1_journey_cert` · live page `http://127.0.0.1:3000/mission-control/digital-intelligence`  
Production freeze: **ACTIVE**  
Status: **DEVELOPMENT COMPLETE — BUSINESS ACCEPTANCE DEFERRED**

Milestone 07 remains **PARTIAL RECOVERY**. Milestone 06 was not started. No campaign, tracking, or production integration was activated.

## Constitutional Health Check

**GREEN.** Catalyst One remains the sole SSOT. Mission Control consumes Digital Lead Workbench, COMPASS journey / Quick Compare sessions, Opportunity Registry, Deal Registry, Document Registry, and the existing Mission Control snapshot. No parallel marketing engine, customer registry, or analytics database was created. Opportunity source governance was not rewritten. Material schema changes for PIN / locality, campaign spend, and page-visit tracking were escalated by remaining unimplemented.

## Evidence gates

### Captured and persisted

- Digital Lead Workbench compose over identified Quick Compare sessions and `website_compass` / `digital_marketing` Opportunities
- Quick Compare `attributionJson` UTM fields
- COMPASS Opportunity snapshot UTM fields and campaign labels
- Opportunity requested amount, product, city / state, employment type, monthly income where captured
- COMPASS Home Loan assessments and recommendation outcomes
- Digital Lead desk assignment, first response, drop reason
- Document Registry uploads linked to Opportunity
- Deal linkage by `opportunityId`

### Isolated 51081 observations

- 251 identified digital enquiries
- 124 unidentified Quick Compare journey starts, counted separately
- 173 `website_compass` Opportunities
- 13 COMPASS assessments, all `assisted_offer`; 0 lender-match cards
- 0 `marketingCampaignId` values; campaign labels mostly `COMPASS Website`
- 0 linked digital Deals; 0 recorded digital Deal receipts
- 0 Marketing Engine campaigns in the isolated organisation
- City captured more often than state; PIN / locality columns absent

### Missing dependencies

- Page-visit store
- Locality, area, and PIN columns
- Campaign spend / advertisement creative / landing-page ledger
- Governed income-band master
- Marketing ROI inputs

These remain **Unavailable**. They were not invented.

## Newly completed instrumentation

- Captured `chatgpt.com` UTM sources now classify as ChatGPT Ads through the existing Digital Lead attribution helper.
- COMPASS snapshot `utmCampaign` / `utmSource` / `utmMedium` are read when present.
- Mission Control Digital Intelligence page and live register API.
- Snapshot Enterprise Intelligence section for digital acquisition summaries. The snapshot omits the customer-level register.

## Available analytics

Actual, from captured records:

- Enquiry receipt timestamps; hourly / daily / weekly / monthly trends; peak hour
- City / state where captured
- Product and requested amount
- Digital source classification, including ChatGPT Ads when UTM is present
- Campaign labels / UTM campaign where captured
- Employment classification; new versus returning by Contact + earlier Opportunity
- Journey funnel: unidentified starts, identified enquiries, identity, Opportunity, recommendation / assessment, documents, Deal conversion
- Eligibility: not assessed, recommendation recorded, assisted review, governed drop reasons
- Assignment, last activity, lost / dropped
- Live latest-first register with filters and drill-down

Unavailable:

- Page visits
- Locality / PIN
- Eligible amount (no lender-match cards on isolated assessments)
- Income bands
- Advertisement / creative / landing page
- Spend, CPL, CPA, marketing ROI

## Architecture notes

- Aggregated snapshot summaries refresh with Enterprise Metrics Engine. The live register is an operational read of existing governed records, not a second KPI engine.
- Unidentified sessions are not counted as enquiries.
- Opportunity creation is not treated as Deal conversion.
- Isolated certification records are labelled and are not commercial performance.
- Milestone 06 remains the surface for historical reconciliation and exports.

## Verified results

- TypeScript: Pass
- Lint on changed files: Pass
- Digital addendum targeted script: Pass
- Prior Milestone 05 snapshot checks: Pass
- Isolated programmes preserved: 44 (5 `M02-*` + 39 recovered)
- Live page: 251 enquiries, 124 unidentified starts, spend / ROI / PIN / visits Unavailable
- Lost filter: 3 rows
- Workbench drill-down opened the governed Digital Lead Workbench

Evidence:

- `docs/mission-control-operational-closure/DIGITAL-ADDENDUM-TARGETED-RESULTS.json`
- `scripts/milestone-05-digital-intelligence-targeted.ts`

## Genuine blockers / deferred

- Hostinger Business Acceptance remains deferred.
- Production tracking, advertising, and new integrations remain unauthorised.
- PIN / locality, visit, and spend instrumentation require Founder schema / tracking authorisation before implementation.
- Isolated digital Deals and recorded receipts are currently zero, so attributed revenue and ROI cannot be demonstrated from isolated records.

Git: no commit, no push. Hostinger: not deployed.
