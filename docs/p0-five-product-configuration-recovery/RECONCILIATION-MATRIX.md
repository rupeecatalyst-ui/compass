# Five-product configuration reconciliation matrix

Date: 25 December 2026  
Environment: isolated localhost only  
Current certification database: `127.0.0.1:51081` / `c1_journey_cert` — preserved, not overwritten  
Classification: **Recoverable** · **Already Available** · **Genuine Development Required** · **Founder Decision Required**

No lender policy, rate, eligibility rule, or programme configuration was invented for this matrix.

## Inventory

| Item | 20 December isolated certification | Current isolated database | Classification |
|---|---|---|---|
| Database identity | Old-laptop `c1_journey_cert` on `51081` | New-laptop cluster created 24 December 2026 03:18; same name and port, different data directory | Founder Decision Required — old-laptop dump, if it still exists, is the live certified baseline |
| Lenders | Multi-lender registry used by the 39 published launch programmes | 1 lender: `M02LND001` · Cert Synthetic Bank | Recoverable from lender master seed plus the certified lender set, after a dump is unavailable |
| Published launch programmes | 39: HL 9, HLBT 9, LAP 7, PL 7, UBL 7 | 5: one `M02-*` programme per launch product | Recoverable only from a verified dump, or by controlled re-application of approved scripts where those scripts contain the certified payloads |
| Historical programme codes `BASE_*` / `CFG_*` / `CBI_*` / `HDFC_*` | Present | 0 | Recoverable from dump; not present in current DB |
| Mandate 02 synthetic programmes | Not the 20 December launch inventory | Present and published; seed stamped `completeness_state=complete` | Already Available on the current certification database; these are not official lender policy |
| Overnight Opportunities / Quick Compare sessions / desk states | Not the subject of this P0 | 28 total Opportunities / 19 not deleted; 208 QC sessions; 36 desk states | Already Available — preserved |
| Postgres dump of the 20 December isolated database | Lived on the old laptop cluster | Not found in this repository, `%LOCALAPPDATA%\c1-journey-cert`, or `C:\RC-*` snapshots | Founder Decision Required |
| Production Supabase restore points dated 13–20 December | Production backups | Not contacted | Founder Decision Required if anyone later proposes production as a source; this P0 refuses that path |

## Five launch products versus 20 December approved lender policy

Current `M02-*` values are isolated certification baselines from `scripts/seed-isolated-mandate-02-sarathi.ts`. They are not represented as official lender policy. 20 December rates below are taken only from the isolated certification reports and approved activation scripts.

### Home Loan

| Field | 20 December approved | Current `M02-HOME_LOAN` | Classification |
|---|---|---|---|
| Published coverage | 9 programmes, 9 institutions | 1 synthetic programme | Recoverable |
| Indicative ROI | BOM 7.00, BOI 7.25, HSBC 7.25, Axis 7.45, ICICI 7.45, SBI 7.45, Saraswat 7.75, CBI 7.95, HDFC 8.60 | 8.45 in `roi_percent`; `min_roi_exact` unset | Recoverable from dump. Remaining reports record ROI and FOIR. Full live payloads for the seven earlier Home Loan programmes are not encoded in a remaining recovery script. Match-proof fixtures are not the certified live payloads and must not be copied as policy. |
| FOIR | Salaried FOIR 70 on the completed Home Loan set | 55 | Recoverable; current value is the Mandate 02 synthetic baseline |
| Loan limits | Completeness required. CBI create payload and HDFC overlay stored ₹25,00,000 to ₹100 crore | Missing | Genuine defect on the current synthetic programme. Seven earlier Home Loan limits remain dump-recoverable, not reconstructable from ROI tables alone. |
| LTV | Publication completeness requires LTV on secured programmes. The 20 December report records Home Loan ROI and FOIR, not per-lender LTV. | Missing | Genuine defect on the current programme. Certified LTV values require the dump; they must not be invented from match-proof fixtures. |
| Minimum CIBIL | Required for publication. CBI and HDFC overlays used 700 | Unset | Genuine defect on the current programme |
| Minimum / maximum age | Required for publication. CBI overlay used 21–75; HDFC overlay used 21–65 | Unset | Genuine defect on the current programme |
| Minimum tenure | CBI and HDFC overlays used 36 months | Unset | Genuine defect on the current programme |
| Maximum tenure | CBI overlay 360; HDFC overlay 300 | 240 synthetic | Current synthetic tenure is not the certified Home Loan tenure set |
| Rate type / benchmark | Required for publication. CBI rblr floating; HDFC repo floating | Unset | Genuine defect on the current programme |
| DBR | Optional for Home Loan unless a lender overlay stored it. CBI and HDFC stored 65% | Unset | Intentionally unset unless a certified lender overlay stored a value |
| Minimum income | CBI and HDFC overlays used ₹30,000 | 25000 synthetic | Recoverable from certified overlays; current value is not official Home Loan policy |
| Document overlay | Completeness required. Commercial completion stored PAN, Aadhaar, salary slip, Form 16, optional ITR, bank statement | Null programme overlay. EDIE still supplies Document Center checklists | Genuine programme-overlay gap. Runtime EDIE checklists remain Already Available |

### Home Loan Balance Transfer

| Field | 20 December approved | Current `M02-HOME_LOAN_BT` | Classification |
|---|---|---|---|
| Published coverage | 9 programmes | 1 synthetic programme | Recoverable |
| Indicative ROI | CBI 7.00, BOI 7.10, HSBC 7.10, BOM 7.25, HDFC 7.25, Axis 7.45, ICICI 7.45, SBI 7.45, Saraswat 7.75 | 8.35 | Recoverable from dump. Do not invent missing HLBT payloads. 19 December configuration noted BOI, BOM, and HSBC HLBT ROI already differed from Home Loan and were left unchanged. |
| Loan limits / LTV / CIBIL / age / min tenure / rate type | Required for secured publication | Missing / unset | Genuine defect on the current synthetic programme |
| DBR | Optional unless a certified overlay stored it | Unset | Intentionally unset unless a certified overlay stored a value |
| Foreclosure / BT documents | EDIE Home Loan Balance Transfer checklist includes foreclosure evidence | Programme overlay empty | Already Available at EDIE runtime. Programme overlay remains a completeness gap |

### Loan Against Property

| Field | 20 December approved | Current `M02-LAP` | Classification |
|---|---|---|---|
| Published coverage | 7: Axis, HDFC, Kotak, SBI, BOI, BOM, ICICI | 1 synthetic programme | Recoverable from dump plus `activate-isolated-seven-product-launch.ts` and commercial-completion overlays |
| Indicative ROI | Axis 9.15, HDFC 9.15, Kotak 9.15, SBI 9.20, BOI 10.10, BOM 10.45, ICICI 11.35 | 9.15 | Recoverable |
| LTV | Axis 60, HDFC 65, Kotak 80, SBI 65, BOI 75, BOM 60, ICICI 75 | Missing | Genuine defect on the current programme. Recoverable from approved LAP overlays |
| Maximum tenure | Residential maximum 180 months. Commercial 10-year tenure is not a separate stored field | 180 | Already Available as a number on a synthetic programme. Commercial-property tenure remains a recorded remaining exception |
| Minimum income | Approved absence of a universal rupee floor. Lender-published floors were stored where the lender published one: SBI ₹25,000 monthly, BOM ₹5,00,000 annual, Kotak ₹1,80,000 annual. HDFC, ICICI, Axis, and BOI remained unset after commercial completion | 25000 stored on the synthetic programme | Current synthetic value is not the approved LAP rule. Universal LAP minimum income remains intentionally unset except where a certified lender overlay stored a published floor |
| DBR | Approved: no universal DBR | Unset | Intentionally unset / not applicable as a universal LAP rule |
| FOIR | LAP is not a salaried FOIR product in the approved framework | 55 stored | Current synthetic FOIR is not approved LAP policy |
| Minimum CIBIL | Draft baseline 650. ICICI overlay stored 700 | Unset | Genuine defect unless a certified LAP programme recorded an approved absence |
| Loan limits | Completeness required. Draft baseline ₹25,00,000 to ₹100 crore | Missing | Genuine defect / recoverable from approved draft baseline |
| Age | Draft baseline 21–70 | Unset | Genuine defect / recoverable from approved draft baseline |
| Documents | Completeness required a programme overlay. 20 December certification recorded that a certified LAP COMPASS checklist was not yet available | Programme overlay empty | Programme overlay is a completeness gap. Certified LAP LOD unavailability was a recorded 20 December document-architecture exception, not a reason to invent a checklist |

### Personal Loan

| Field | 20 December approved | Current `M02-PERSONAL_LOAN` | Classification |
|---|---|---|---|
| Published coverage | 7: HDFC, ICICI, Axis, SBI, Kotak, Bajaj Finance, Federal | 1 synthetic programme | Recoverable from dump plus launch-activation script |
| Indicative ROI | HDFC 10.50, ICICI 10.25, Axis 9.99, SBI 10.00, Kotak 9.99, Bajaj 10.00, Federal 11.75 | 11.25 | Recoverable |
| Loan limits | Draft baseline ₹3,00,000 to ₹1,00,00,000 | Missing | Genuine defect / recoverable from approved draft baseline |
| DBR | Personal Loan publication requires a DBR policy. Draft baseline stored 70% | Unset | Genuine defect |
| Minimum CIBIL | Draft baseline 650 | Unset | Genuine defect |
| Minimum tenure | Draft baseline 12 months | Unset | Genuine defect |
| Maximum tenure | Draft baseline 84. Current synthetic 60 | 60 | Current synthetic tenure is not the approved draft baseline |
| Age | Draft baseline 21–60 | Unset | Genuine defect / recoverable from approved draft baseline |
| LTV | Unsecured: LTV must not be published | Unset | Already correct / not applicable |
| Minimum income | Draft baseline ₹25,000 | 25000 | Already Available as a number on the synthetic programme. Certified lender programmes remain recoverable |
| Rate type | Activation overlays stored `fixed` / `not_applicable` | Unset | Genuine defect / recoverable from approved overlays |

### Unsecured Business Loan

| Field | 20 December approved | Current `M02-BUSINESS_LOAN_UNSECURED` | Classification |
|---|---|---|---|
| Published coverage | 7: HDFC, Kotak, ICICI, Axis, IDFC FIRST, IndusInd, Bajaj Finance | 1 synthetic programme | Recoverable from dump plus launch-activation script |
| Indicative ROI | HDFC 13.00, Kotak 13.50, ICICI 14.00, Axis 14.00, IDFC FIRST 15.00, IndusInd 15.00, Bajaj Finance 16.00 | 14.50 | Recoverable |
| Loan limits | Draft baseline ₹5,00,000 to ₹5,00,00,000 | Missing | Genuine defect / recoverable from approved draft baseline |
| Minimum CIBIL / min tenure | Draft baseline CIBIL 650, tenure 12–60 | Unset / max 48 | Genuine defect versus approved draft baseline |
| Age | Draft baseline 21–65 | Unset | Genuine defect / recoverable from approved draft baseline |
| LTV | Unsecured: not applicable | Unset | Already correct / not applicable |
| DBR | No universal DBR in the approved draft baseline | Unset | Intentionally unset |
| Minimum income / turnover | Draft baseline ₹25,00,000 turnover assessment | 25000 stored | Current synthetic income is not the approved UBL baseline |
| Rate type | Activation stored `fixed` / `not_applicable` on the published seven. Federal and other unpublished UBL drafts remained incomplete because rate type and benchmark were blank | Unset | Recoverable for the published seven. Do not invent rate type for unpublished UBL drafts |

## Journeys, Advantage, OTP

| Item | 20 December approved | Current isolated state | Classification |
|---|---|---|---|
| Five launch journeys published | Yes | Yes, version 3, publicly enabled | Already Available as publication. Not the approved 20 December journey definitions |
| Journey source | Governed Home Loan v2 / sixteen-field HLBT / approved PL, LAP, UBL drafts with OTP on | `enterprise-initial-data-collection`, OTP off, published 23 December 2026 | Recoverable from approved journey drafts. `publish-isolated-product-journeys.ts` republishes PL, LAP, UBL, Education Loan, and Working Capital. Home Loan v2 is built by `buildHomeLoanV2Draft`. HLBT sixteen-field publication remains a recorded approved journey. Current IDC v3 journeys are a later Mandate 02 publication |
| Personal Loan fields | Approved draft: mobile, name, age, organisation, experience, salary, city, accommodation, funding, EMI, CIBIL, repayment, delayed EMI, plus OTP stage | IDC 11 fields; no OTP stage | Recoverable |
| LAP fields | Approved draft includes constitution, nature, vintage, turnover, property occupancy, mortgage, funding intent, CIBIL, repayment | IDC 13 fields including employment and income | Recoverable |
| Unsecured Business Loan fields | Approved draft includes constitution, nature, vintage, turnover, city, existing business loans, CIBIL, repayment | IDC 13 fields including constitution, vintage, GSTIN, industry, turnover | Recoverable. Current IDC already captures some business facts, but it is not the approved questionnaire |
| Home Loan fields | Approved v2 recommendation set including age, residency, property city | IDC 14 fields including those facts | Partially Already Available. OTP and source still differ. Requested tenure remains a C1 Assessment fact in the Home Loan bootstrap and is not a current COMPASS question |
| Home Loan Balance Transfer fields | Sixteen approved fields including age, residency, and property city. Local 20 December observation was version 3 | IDC 17 fields including age, residency, property city, and the four BT fields | Partially Already Available. Verifier-required age, residency, and property city are present. OTP, source, and field count still differ from the approved sixteen-field publication |
| Advantage schedules | Approved Home Loan and HLBT schedules in `src/constants/compass-advantage/approved-initial.ts`. Production release preparation required the approved Advantage schedule | 0 schedules / 0 ranges. Journeys still flag Advantage enabled for Home Loan and HLBT | Recoverable from the approved constants and local seed script. Do not seed the current certification database during this P0 |
| OTP on published journeys | 20 December screenshots: “Mobile verification is required, but it is not available right now.” Approved PL/LAP/UBL drafts store `otpVerification: on`. IDC bootstrap defaults OTP off | All versions 1–3 store `otpVerification: off` | Founder Decision Required for launch OTP. Current off state is a later isolated IDC publication default, not a recorded Founder launch disablement |
| Isolated OTP transport | 20 December journeys required verification. 24 December Mandate 02 certified Quick Compare OTP resume on isolated development runtime | `COMPASS_OTP_ENABLED` is not true. Isolated transport absent. SMS provider absent | Recoverable for isolated recertification. Production SMS remains a launch dependency |
| Mandate 02 OTP resume | Isolated QC OTP resume certified 24 December. Production `NODE_ENV` fail-closed the isolated transport | Product-journey OTP remains off | Already Available as QC OTP evidence. Not evidence that product-journey OTP was Founder-disabled for launch |

## Recovery execution

| Path | Status | Classification |
|---|---|---|
| Dump of the 20 December isolated database on this laptop | Not found | Founder Decision Required — old laptop / backup volume |
| Production Supabase restore points of 13–20 December | Not used. Production was not contacted. Those backups include live customer data | Refused by this P0 |
| Re-apply approved scripts onto the current certification database | Not executed. That would overwrite overnight work. The scripts also refuse any database except `51081` | Forbidden for this P0 |
| Re-apply approved scripts onto a separate recovery database | Not executed. A verified live baseline dump is not on this laptop. Personal Loan, LAP, and Unsecured Business Loan publication can be reconstructed from approved scripts after a lender registry exists. Seven earlier Home Loan and Home Loan Balance Transfer full payloads are not present as a dump or as a complete recovery script. Reconstructing those payloads from ROI tables would invent unpublished fields. `COMMERCIAL-CONFIGURATION-RESULT.json` covers 610 drafts for PL, LAP, UBL, Education Loan, and Working Capital only; it does not contain Home Loan or Home Loan Balance Transfer payloads | Founder Decision Required. Genuine Development Required only after Founder authorises reconstruction and remaining Home Loan payloads can be recovered without invention |
| Current `M02-*` inventory | Remains the live isolated certification database | Already Available |
| New lender-policy development for 39 programmes | Not required if the certified baseline can be restored | Do not rebuild certified work |

## Revised effort after reconciliation

Workstream 4 estimated 6–9 engineering days on the assumption that the current database had simply lost completeness fields.

Revised estimate, after root cause:

| Path | Effort | Notes |
|---|---|---|
| Preferred: restore a verified 20 December isolated dump into a **separate** database, inventory, republish approved journeys and Advantage, then recertify | **1.5–2.5 days** | Depends on the old laptop or backup still holding `c1_journey_cert` |
| Fallback: reconstruct from approved scripts and drafts on a separate database, without inventing missing Home Loan / HLBT payloads | **3–5 days** | Requires Founder authorisation. Remaining Home Loan payloads must come from a dump or an already approved artifact |
| Do not rebuild 39 programmes as new lender-policy development | — | That would discard certified work |
| After inventory restore: recertify COMPASS submit / upload / handover, Advantage, and OTP | **1–2 days** | Isolated BAT |
| Live Saarathi OpenAI | **0.5–1 day** after credential supply | Founder Decision Required |
| Overnight WS1–WS5 recertification on the restored inventory | **1 day** | Preserve current overnight database until Founder accepts the recovery target |

Total revised isolated recovery-and-recertification effort: **4–7 engineering days** if a dump is available; **6–9 engineering days** if reconstruction is authorised and Home Loan payloads can be recovered without invention. This replaces the earlier “rebuild missing configuration” reading of the Workstream 4 estimate.
