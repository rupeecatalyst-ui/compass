# Enterprise Document Master — Product and Borrower Test Matrix

Isolated localhost. Type refs only. No customer channels.

## Catalyst One live Prisma master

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

### Live assertions

| Assertion | Result |
|---|---|
| PAN + bank statement on salaried Personal Loan | Pass |
| Salaried LAP has salary slips and property ownership | Pass |
| Salaried LAP has no ITR / business financials | Pass |
| Self-employed partnership LAP has partnership deed and ITR | Pass |
| Self-employed UBL has no property documents | Pass |
| Private Limited UBL has COI | Pass |
| Home Loan BT has sanction letter | Pass |
| LLP UBL has LLP Agreement | Pass |
| Proprietorship UBL has Shop Act and no property | Pass |
| Public Limited UBL has COI | Pass |
| Self-employed individual Personal Loan has no salary slips | Pass |
| Custom Contract Letter appears on Personal Loan | Pass |
| Unknown product blocked | Pass |
| Missing employment blocked | Pass |

## COMPASS first-cut LOD

Published COMPASS journeys. Same Catalyst One master.

| Case | Count | Notes |
|---|---|---|
| Personal Loan salaried | 9 | Includes Contract Letter, PAN, bank statement, salary slips |
| Home Loan salaried | 8 | PAN, bank statement, salary slips |
| Home Loan BT salaried | 12 | Includes BT sanction, statement, foreclosure, RTR |
| LAP salaried | 5 | Same salaried LAP set as Catalyst One; no business financials |
| LAP self-employed | 6 | Property, ITR, financials, PAN, bank, Aadhaar. Published LAP journey does not capture constitution, so Partnership Deed is not expected on this COMPASS path |
| UBL Private Limited | 7 | COI, MOA, Board Resolution, financial folder, GST; no property |
| UBL Partnership | 6 | Partnership Deed, Shop Act, GST; no property |
| UBL LLP | 7 | LLP Agreement, COI, Board Resolution; no property |
| UBL Proprietorship | 5 | Shop Act, GST; no property |
| UBL Public Limited | 7 | COI, MOA, Board Resolution; no property |

Submit / resubmit, isolated email, assigned-employee CC, and duplicate prevention passed on the isolated COMPASS certification run.

## Browser observations

| Surface | Result |
|---|---|
| `/admin/document-types` business table | Pass — Document Name, Category, applicability columns, Requirement Status, Active / Inactive, Edit |
| `/admin/document-types` PAN editor | Pass — Mandatory, Active, Select All on products, profiles, constitutions |
| Document Center LLP Opportunity | Pass — PAN Card and LLP Agreement visible |
| COMPASS apply pages for five launch products | Pass — pages render; no hardcoded application checklist |
| COMPASS Personal Loan LOD API | Pass — 9 items including PAN Card |
| COMPASS documents / upload UI | Pass — PAN Card, Upload file, no property documents; desktop and mobile |

## Negative checks

| Must not happen | Result |
|---|---|
| Salaried LAP generating self-employed ITR / financials | Did not occur |
| Property documents on Personal Loan or Unsecured Business Loan | Did not occur |
| Empty applicability treated as All | Administration copy and resolver reject this |
| localStorage as LOD authority | Durable request reload and re-login passed |
