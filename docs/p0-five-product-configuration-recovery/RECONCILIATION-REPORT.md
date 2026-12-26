# P0 — Five-product configuration recovery and reconciliation

Date: 25 December 2026  
Environment: isolated localhost only  
Catalyst One / COMPASS production hosts were not contacted.  
Current certification database: `127.0.0.1:51081` / `c1_journey_cert`  
HEAD: `ad63d071727c1a2059f983b885525fd7b84fb209`  
Branch: `develop/compass-saarathi-marketplace`  
Hostinger production freeze remains in force. No production migration, customer-data copy, commit, push, or deploy was performed. No lender policy was invented.

Overnight Workstreams 1–5 remain on the current isolated database. This reconciliation did not republish programmes, journeys, or Advantage schedules onto that database.

The matrix is `RECONCILIATION-MATRIX.md`. Live inventory is `LIVE-INVENTORY.json`.

## 1. Root cause

The 20 December discrepancy is a database-identity break, not a silent field-level regression inside the certified multi-lender database.

The 20 December isolated commercial certification ran on the **previous laptop** against `c1_journey_cert` on `127.0.0.1:51081` and recorded 39 published launch programmes.

This laptop later received a Git recovery, then a **new** isolated PostgreSQL cluster:

- Data directory: `%LOCALAPPDATA%\c1-journey-cert\pgdata-51081`
- Cluster directory created: 24 December 2026 03:18
- Same database name and port as the old certification database
- No dump of the old cluster was copied with the Git snapshot

On 23 December, Mandate 02 seeded that new cluster with one synthetic lender and five `M02-*` programmes, then published IDC journeys. Live rows, re-queried on 25 December 2026:

| Evidence | Value |
|---|---|
| Lender | `M02LND001` · Cert Synthetic Bank · created by `mandate-02-isolated-seed` at 23 December 2026 17:45 |
| Programmes | 5, all created by `mandate-02-isolated-seed` |
| Historical codes `BASE_*` / `CFG_*` / `CBI_*` / `HDFC_*` | 0 |
| Journeys | version 3, source `enterprise-initial-data-collection`, OTP off |
| Advantage | 0 schedules / 0 ranges |
| Overnight rows preserved | 28 Opportunities total / 19 not deleted; 208 Quick Compare sessions; 36 desk states |

Workstream 4 correctly reported the current inventory. The 39 certified programmes were never present in this laptop’s isolated cluster.

The programmes were not unpublished in place. They are absent because this database never contained them.

## 2. Authoritative 20 December evidence located

| Artifact | Role |
|---|---|
| `docs/governed-customer-journey-release/FIVE-PRODUCT-PHASE1-COMPLETION.md` | 39 published launch programmes |
| `docs/governed-customer-journey-release/ISOLATED-BUSINESS-CERTIFICATION.md` | Institution ROI, LAP LTV, remaining exceptions |
| `docs/governed-customer-journey-release/LAUNCH-ACTIVATION-RESULT.json` | PL 7 published; LAP SBI/BOM/Kotak published; remaining LAP later completed; UBL 7 published |
| `docs/governed-customer-journey-release/COMMERCIAL-COMPLETION-RESULT.json` | Remaining HL CBI/HDFC, LAP HDFC/ICICI/AXIS/BOI, Education Loan, Working Capital publication |
| `docs/governed-customer-journey-release/COMMERCIAL-CONFIGURATION-RESULT.json` | 19 December draft configuration of 610 PL/LAP/UBL/EL/WC programmes. Home Loan and Home Loan Balance Transfer are not in this file. At that snapshot all 610 drafts were incomplete and unpublished |
| `docs/governed-customer-journey-release/INSTITUTION-PROGRAMME-INVENTORY.txt` | Earlier institution inventory. LAP published count in that snapshot is stale versus 20 December completion |
| `docs/governed-customer-journey-release/PRODUCTION-RELEASE-PREPARATION.md` | Isolated published inventory after commercial completion; Home Loan v2; HLBT sixteen fields; approved Advantage schedule |
| `scripts/configure-isolated-lender-programmes.ts` | Approved common PL/LAP/UBL draft baselines. Does not publish. Refuses non-51081 |
| `scripts/activate-isolated-seven-product-launch.ts` | Approved PL/LAP/UBL publication overlays. Refuses non-51081 |
| `scripts/activate-isolated-commercial-completion.ts` | Remaining HL CBI/HDFC, LAP, Education Loan, Working Capital completion. Refuses non-51081 |
| `scripts/publish-isolated-product-journeys.ts` | Approved PL/LAP/UBL journey publication. Does not publish Home Loan or HLBT. Refuses non-51081 |
| `src/lib/governed-customer-questionnaire/*-draft.ts` | Approved PL, LAP, UBL journey drafts, OTP on |
| `src/lib/product-journey/home-loan-v2-draft.ts` | Approved Home Loan v2 recommendation order |
| `src/constants/compass-advantage/approved-initial.ts` | Approved Home Loan and HLBT Advantage schedules |
| `docs/governed-customer-journey-release/screenshots/*otp-blocked.png` | 20 December journeys required OTP; delivery was unavailable |
| `docs/saarathi-quick-compare/ISOLATED-CERTIFICATION.md` | 21 December still referred to the old isolated database |
| `src/constants/enterprise-lender-registry/master-seed-catalog.ts` | Lender identities. `baseline-commercial-program-seed.ts` intentionally leaves commercial numbers unset and is not the 20 December approved policy |

Git recovery snapshots under `C:\RC-*` contain source trees, not PostgreSQL dumps. `%LOCALAPPDATA%\c1-journey-cert\recovery-baseline` contains Git status metadata only.

## 3. Are the 39 programmes available elsewhere on this laptop?

No live copy was found.

Searched:

- Current `c1_journey_cert`: 0 historical programme codes
- `%LOCALAPPDATA%\c1-journey-cert`: identities, seeds, cluster files, Git recovery metadata; no `pg_dump`
- `C:\RC-*` recovery folders: source snapshots only
- User profile dump search: no business `pg_dump`
- `D:` backup volume: not mounted

Production Supabase restore points dated 13–20 December are production backups. They were not contacted and must not be used as an isolated recovery source.

The certified 39-programme database may still exist on the old laptop. That is a Founder recovery decision. This P0 did not reconstruct missing Home Loan payloads from ROI tables or from match-proof fixtures.

## 4. Missing-field classification

Workstream 4 listed missing fields on the current `M02-*` programmes. Those gaps are real for the synthetic programmes. They are not evidence that the 20 December certified programmes lacked the same fields.

The Mandate 02 seed writes `completeness_state: complete` and `is_live_published: true` without running the publication completeness engine. Live rows still lack the completeness fields below.

| Reported gap | Classification |
|---|---|
| Loan limits missing on all five current programmes | Genuine defect on the current synthetic programmes. Approved publication completeness requires minimum and maximum loan amounts. |
| LTV missing on Home Loan, HLBT, LAP | Genuine defect on the current secured synthetic programmes. Unsecured Personal Loan and Unsecured Business Loan must not publish LTV. Certified Home Loan LTV values are not in the remaining 20 December ROI table and must come from a dump. |
| Minimum CIBIL unset | Genuine defect on the current launch programmes. |
| Minimum age / maximum age unset | Genuine defect. Completeness requires age on non-Working-Capital products. Workstream 4 did not list age; the live re-query found both unset. |
| Minimum tenure unset | Genuine defect on the current launch programmes. |
| Rate type / benchmark / `min_roi_exact` unset | Genuine defect. Current programmes store `roi_percent` only. Completeness requires minimum ROI, rate type, and benchmark. |
| DBR unset | Personal Loan: genuine defect, because Personal Loan publication requires DBR. Home Loan / HLBT: DBR is optional unless a certified lender overlay stored it. LAP: approved rule is no universal DBR. UBL: approved draft baseline leaves DBR unset. |
| LAP minimum income 25000 on the synthetic programme | Not the approved LAP rule. Approved LAP has no universal rupee minimum income. Lender-published floors were stored only where published. |
| FOIR 55% on current programmes | Present, but it is the Mandate 02 synthetic baseline. Approved Home Loan salaried FOIR on the completed 20 December set was 70. LAP and UBL are not governed by that FOIR. |
| Programme document overlay empty | Genuine programme-completeness gap. Document Center checklists still come from EDIE. LAP certified COMPASS LOD unavailability was a recorded 20 December exception. |
| Advantage schedules 0 | Recoverable from the approved initial schedule constants. Not a reason to invent a new commercial formula. |

Current `M02-*` ROI, tenure, FOIR, and income values must not be treated as recovered 20 December lender policy.

## 5. COMPASS journeys

Five launch journeys are published, publicly enabled, version 3. That publication is already available.

They are not the 20 December approved journeys:

- Source is `enterprise-initial-data-collection`, published by the Mandate 02 seed.
- OTP verification is off on every version, including superseded v1 and v2.
- Personal Loan, LAP, and Unsecured Business Loan field sets do not match the approved governed drafts in `src/lib/governed-customer-questionnaire/`.
- Home Loan currently includes age, residency, and property city, which the 20 December preparation required. Source and OTP still differ from Home Loan v2.
- Home Loan Balance Transfer currently includes age, residency, and property city, which the release verifier required. The current published definition has 17 fields. The approved publication was the sixteen-field set. Source and OTP still differ.

Approved journey drafts remain in Git and are recoverable. They were not republished onto the current certification database.

## 6. OTP

OTP was **on** for the 20 December certified journeys. Screenshots named `*-otp-blocked.png` show “Mobile verification is required, but it is not available right now.” That is OTP required, with delivery unavailable. It is not evidence that OTP was approved as off for launch.

Approved Personal Loan, LAP, and Unsecured Business Loan drafts store `otpVerification: "on"` and include an OTP stage. IDC bootstrap journeys default OTP off.

Later Mandate 02 work on 24 December certified Quick Compare OTP resume on the isolated development runtime. That is not a Founder decision to disable product-journey OTP for launch.

Current state:

- Published journeys store `otpVerification: off`
- Isolated `COMPASS_OTP_ENABLED` is not true on Catalyst One or COMPASS
- Isolated OTP test transport is absent
- SMS provider credentials are absent
- Catalyst One `NODE_ENV` is development

No Founder-approved launch configuration was found that disables OTP. Later isolated Mandate 02 seeding published IDC journeys with OTP off, and the isolated OTP transport is not currently enabled.

Launch OTP policy remains a Founder decision. Isolated recertification can use the existing isolated OTP transport without production SMS. Production SMS remains a separate launch dependency.

## 7. Recovery

Recovery onto the current certification database was not performed.

A separate recovery database was not populated, because:

1. No verified dump of the 20 December isolated database is on this laptop.
2. Approved scripts can reconstruct Personal Loan, LAP, and Unsecured Business Loan publication **if** the lender registry is present, but they refuse any database except the current `51081` certification database.
3. Seven earlier Home Loan and Home Loan Balance Transfer programmes were already published before the 20 December completion scripts. Those full payloads are not present as a dump, not present in `COMMERCIAL-CONFIGURATION-RESULT.json`, and not present as a complete recovery script. Reconstructing them from the ROI table or from match-proof fixtures would invent unpublished fields.

The current overnight database was left unchanged.

Instruction 7 is therefore blocked: a verified previously approved **live** configuration baseline is not available on this laptop. Approved artifacts exist for parts of the inventory, but they are not a complete certified baseline for all 39 programmes.

## 8. What this P0 did not do

- Did not overwrite `c1_journey_cert`
- Did not seed lenders or programmes
- Did not republish journeys
- Did not publish Advantage schedules
- Did not enable OTP
- Did not access Hostinger or production Supabase
- Did not commit, push, or deploy
- Did not invent lender policies, rates, eligibility criteria, or programme configurations

## 9. Revised effort

See `RECONCILIATION-MATRIX.md`.

Preferred path: restore a verified old-laptop dump into a separate isolated database, then recertify. Estimated **4–7 engineering days** including recertification.

Fallback path: Founder-authorised reconstruction from approved scripts and drafts, without inventing missing Home Loan payloads. Estimated **6–9 engineering days**.

The earlier Workstream 4 estimate of 6–9 days remains the fallback reconstruction range. It is no longer the estimate for restoring a dump of already certified work.

## Final status

**OPEN — configuration recovery blocked pending a verified 20 December isolated dump, or a Founder decision to reconstruct from approved artifacts on a separate database.**

The current isolated database remains the overnight certification environment. It is not the 20 December multi-lender launch inventory.

---

## Business & Functional Certification Report

### Development

- Build Status: ⚠️ Not run — reconciliation only
- TypeScript Status: ⚠️ Not run — reconciliation only
- Lint Status: ⚠️ Not run — reconciliation only
- Smoke Test Status: ✅ Isolated database identity confirmed; live SQL inventory completed
- Verify Script Status: ✅ Read-only inventory completed (engineering evidence only)

### E2E Business Scenario

- Scenario ID: P0-CONFIG-RECOVERY-E2E-001
- Scenario Pack path: `docs/p0-five-product-configuration-recovery/P0-RECOVERY-E2E-SCENARIO.md`
- Live run Status: ✅ Reconciliation complete · Recovery not executed
- Environment URL: isolated `127.0.0.1:51081`
- Related domains covered: programme inventory, journey publication, Advantage, OTP flags
- Evidence: live SQL inventory, 20 December certification reports, Mandate 02 seed provenance

### Git

- Branch: `develop/compass-saarathi-marketplace`
- Commit Status: ⏸️ Not requested
- Working tree: uncommitted overnight and reconciliation work present

### Production identity (Gate 0)

- Tested hostname: `127.0.0.1`
- Environment: isolated local certification
- Hosting platform: local isolated, not Hostinger
- Deployment branch: `develop/compass-saarathi-marketplace`
- Applicable release: unverified for production; local HEAD `ad63d071727c1a2059f983b885525fd7b84fb209`
- Deployed-release evidence: production was not contacted
- Database target: isolated `c1_journey_cert` on `127.0.0.1:51081`
- Execution timestamp: 2026-12-25
- Test results: root cause established; 39-programme dump not present on this laptop
- Unresolved blockers: verified dump or Founder reconstruction decision; OTP launch policy; overnight database preservation

### Deployment

- Deployment Status: not authorised
- Tested URL: isolated database only

### Authentication

Authentication: ✅ Unchanged

### Implementation Summary

- Changed: reconciliation documents only
- Files modified: `docs/p0-five-product-configuration-recovery/*`
- Architectural decisions: current database is a new-laptop Mandate 02 seed, not a degraded 20 December cluster; recovery must use a separate database; no invented lender policy
- Completed: root-cause reconciliation and revised effort estimate
- Partially Completed: recovery not executed
- Pending: Founder decision on old-laptop dump versus authorised reconstruction; OTP launch policy

### Final Status

🔴 OPEN — recovery blocked; current overnight database preserved
