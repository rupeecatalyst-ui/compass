# Milestone 07 — Historical Lender Programme Recovery & Reconciliation

Date: 26 December 2026  
Environment: isolated `127.0.0.1:51081` / `c1_journey_cert`  
Production freeze: **ACTIVE**  
Status: **PARTIAL RECOVERY — BUSINESS ACCEPTANCE DEFERRED**

Full 20 December payload recovery is not declared. The old-laptop isolated dump remains unavailable. Current production Home Loan / HLBT values were restored where they conflict with 20 December isolated certification. Historical recovery is not current commercial policy approval.

## Constitutional Health Check

**GREEN.** Catalyst One remains the sole SSOT. Recovery reused Lender Master, `EnterpriseLenderProgram`, completeness, maker/checker publication, Document Master overlays, and `selectApplicablePublishedProgrammes`. No parallel registry, eligibility engine, or programme database was created. Production programmes and customer records were not written. Isolated M02 synthetic programmes and journey-closure `JC-*` programmes were preserved. Missing LTV was not invented.

## Historical recovery sources and evidence

Reused, not rediscovered:

- P0 reconciliation: `docs/p0-five-product-configuration-recovery/`
- 20 December certification: `docs/governed-customer-journey-release/ISOLATED-BUSINESS-CERTIFICATION.md`, `FIVE-PRODUCT-PHASE1-COMPLETION.md`
- Approved reconstruction scripts: `scripts/configure-isolated-lender-programmes.ts`, `scripts/activate-isolated-seven-product-launch.ts`, `scripts/activate-isolated-commercial-completion.ts`
- 25 December production dump: `%LOCALAPPDATA%\c1-journey-cert\backups\prod-unpjfzvlokovobxgvazo-2026-12-25-pre-migrate.dump`
- Isolated extract only: `c1_m07_prod_programme_inventory` on 51081 (lender/programme tables; no customer tables)

Not found: 20 December isolated `pg_dump`. Git snapshots contain source, not the old cluster.

## Totals

| Item | Count |
|---|---:|
| Reported 20 December launch inventory | 39 |
| 20 December seven-product published inventory | 51 (39 + EL 6 + WC secured 6) |
| Production published programmes in 25 December dump | 18 (HL/HLBT only) |
| Production PL / LAP / UBL published | 0 |
| Isolated 51081 before restore | 5 synthetic `M02-*` |
| Isolated 51081 after restore | 44 published: 5 `M02-*` + 39 recovered |
| Recovered identities successfully isolated-published | 39 |
| Historical CBI 7.95 / HDFC 8.60 Home Loan payloads restored | 0 |
| Education Loan / Working Capital restored this milestone | 0 |

The 39 figure is the 20 December five-product launch set. It is not the full 20 December published set and is not current production inventory.

## Product-wise and lender-wise inventory

Isolated recovered programmes:

| Product | Recovered | Lender codes |
|---|---:|---|
| HOME_LOAN | 9 | BOM, BOI, HSBC, AXIS, ICICI, SBI, SARASWAT, BF_CENTRAL, HDFC |
| HOME_LOAN_BT | 9 | same nine institutions |
| PERSONAL_LOAN | 7 | HDFC, ICICI, AXIS, SBI, KOTAK, BAJAJ_FINANCE, FEDERAL |
| LAP | 7 | AXIS, HDFC, KOTAK, SBI, BOI, BOM, ICICI |
| BUSINESS_LOAN_UNSECURED | 7 | HDFC, KOTAK, ICICI, AXIS, IDFC_FIRST, INDUSIND, BAJAJ_FINANCE |

Lender-wise recovered counts: AXIS 5 · ICICI 5 · HDFC 5 · SBI 4 · BOI 3 · BOM 3 · KOTAK 3 · HSBC 2 · SARASWAT 2 · BF_CENTRAL 2 · BAJAJ_FINANCE 2 · FEDERAL 1 · IDFC_FIRST 1 · INDUSIND 1.

Synthetic programmes remain separately coded `M02-*` on `M02LND001`. They were not replaced by recovered commercial programmes.

## Classification

| Programme | Class | Evidence |
|---|---|---|
| 16 production HL/HLBT identities whose codes and ROI match 20 December reports | Existing production programme, restored to isolated; still requires current policy validation | 25 December dump. LTV unset. 20 December dump unavailable, so byte-level historical payload equality is unproven |
| `CBI_HL_SAL_001` 7.00% | Existing production programme; conflicting / duplicate versus 20 December `CFG_HOME_LOAN_BF_CENTRAL` 7.95% | Uniqueness blocked creating the historical code beside the production identity. Production value was not overwritten |
| `HDFC_HL_SAL_001` 7.25% | Existing production programme; conflicting / duplicate versus 20 December `BASE_HDFC_HOME_LOAN` 8.60% | Same uniqueness rule. Production dump still holds unpublished incomplete `BASE_HDFC_HOME_LOAN` |
| 7 PL + 7 LAP + 7 UBL | Fully recoverable historical programme from approved scripts; requires current policy validation | ROI, limits, CIBIL, age, tenure, LAP LTV match 20 December / P0 tables. Document overlay now from current Enterprise Document Master |
| `CFG_HOME_LOAN_BF_CENTRAL`, `BASE_HDFC_HOME_LOAN` 8.60% | Historical programme requiring current policy validation; not restored | 20 December certification only. No live dump. Conflict with current production identities |
| 20 December isolated live rows | Unrecoverable as original database records | Old cluster dump absent |
| EL 6 / WC secured 6 | Out of the 39; not restored | 20 December completion evidence exists; production remains unpublished |

## Missing or conflicting commercial parameters

Verified, not invented:

- Production HL/HLBT payloads include ROI, FOIR 70, DBR 65, CIBIL, age, tenure, limits, minimum income, and six document types.
- LTV is unset on all 18 production published HL/HLBT rows and on the isolated restored copies. Current completeness treats Home Loan security posture as unspecified, so LTV is not a current publication blocker. LTV was not invented.
- LAP LTV restored from approved overlays: Axis 60, HDFC 65, Kotak 80, SBI 65, BOI 75, BOM 60, ICICI 75.
- PL DBR 70 and UBL/PL CIBIL/age/tenure restored from approved scripts.
- Isolated Home Loan and HLBT Advantage schedules are published v1. Milestone 07 did not rewrite Advantage. Approved constants remain `src/constants/compass-advantage/approved-initial.ts`.
- CBI programmes remain on lender code `BF_CENTRAL`.

Conflicts requiring Founder or lender validation:

- Central Bank Home Loan: production `CBI_HL_SAL_001` 7.00% versus 20 December isolated `CFG_HOME_LOAN_BF_CENTRAL` 7.95% RBLR.
- HDFC Home Loan: production `HDFC_HL_SAL_001` 7.25% versus 20 December isolated `BASE_HDFC_HOME_LOAN` 8.60%.
- Production Home Loan product code `HOME-LOAN` on CBI and HDFC was remapped to `HOME_LOAN` on isolated restore; original product code is retained in remarks.
- LAP programme document overlay uses current Document Master. 20 December recorded certified LAP COMPASS checklist unavailability.
- Production has no published PL, LAP, or UBL programmes. Isolated publication of reconstructed sets is development restore only.

## Production preservation

Milestone 07 performed no production write, publication, migration, or Hostinger action. The isolated dump inventory still reports 18 published programmes. Last authenticated live production inventory, 25 December 2026, was 18 active published programmes. Live production was not re-queried on 26 December. Customer tables were not restored into the inventory extract.

## Targeted technical tests

`scripts/m07-targeted-recovery-verify.ts` on isolated 51081:

- M02 five synthetic programmes preserved and published.
- Journey-closure 51082 unchanged: 5 `JC-*` programmes.
- 39 recovered programmes engine-complete and isolated-published.
- Existing match engine consumed published programmes: Home Loan 10, Personal Loan 8, LAP 8, UBL 8, including the retained synthetic programme on each product.
- Dump published count remains 18.
- Home Loan / HLBT LTV remains null.

No exhaustive localhost customer-journey recertification was run.

## Programmes requiring Founder or lender validation

All 39 restored programmes require current commercial policy validation before any production publication. Immediate validation items:

1. CBI Home Loan code, benchmark, and 7.00% versus 7.95%.
2. HDFC Home Loan code and 7.25% versus 8.60%.
3. Home Loan / HLBT LTV, currently unverified.
4. Reconstructed PL / LAP / UBL sets, because production currently publishes none of them.
5. LAP document overlay against current Document Master.
6. Education Loan and Working Capital, deferred from this 39-programme pass.

## Genuine blockers

- 20 December isolated PostgreSQL dump remains unavailable.
- Historical CBI 7.95% and HDFC 8.60% Home Loan payloads were not created beside current production identities.
- Home Loan / HLBT LTV remains missing in both production dump evidence and isolated restored rows.
- Production freeze remains ACTIVE. Isolated restore is not production publication.

## Consolidated milestone tracker

Revised remaining sequence: **07 → 05 → 06 → 08**. Mission Control remains deferred. Reports & Analytics were not started.

| Milestone | Status |
|---|---|
| 01 / 01A / 02 / 03 / 04 | DEVELOPMENT COMPLETE — BUSINESS ACCEPTANCE DEFERRED |
| 07 | PARTIAL RECOVERY — BUSINESS ACCEPTANCE DEFERRED |
| 05 | Next authorised after this report; not started |
| 06 | Queued |
| 08 | Queued |

Tracker: `docs/chanakya-openai-operational-intelligence/CONSOLIDATED-MILESTONE-TRACKER.md`

## Gate 0 / deployment

- Hostname: `127.0.0.1`
- Environment: isolated local
- Hosting: local certification cluster, not Hostinger
- Production Hostinger: not deployed
- Database: isolated `c1_journey_cert` on 51081
- Git: no commit, no push
- Authentication: unchanged

## Final status

**PARTIAL RECOVERY.** Isolated development restore of 39 evidence-supported programme identities is complete and engine-consumable. Full historical recovery is not declared. Business Acceptance remains deferred to consolidated Hostinger review.
