# Milestone 08 — Commercial Lender Programme Validation Register

Milestone 07 remains **PARTIAL RECOVERY**. Isolated publication is not commercial policy approval. Missing values were not invented. Production programmes were not published, overwritten, or migrated.

Sources: isolated 51081 reconfirm 26 December; 25 December production dump inventory; Milestone 07 completion report.

## Inventory

| Set | Count | Status |
|---|---:|---|
| Isolated published programmes | 44 | 5 `M02-*` + 39 recovered |
| Recovered commercial identities | 39 | Engine-complete on isolated restore; not commercially validated |
| Production published programmes (25 Dec dump) | 18 | HL / HLBT only |
| Production PL / LAP / UBL published | 0 | Unpublished |
| Journey-closure 51082 | 5 | `JC-*` unchanged |
| Production dump `M02-*` / `JC-*` | 0 | Synthetic identities absent from dump inventory |

`inventedLtvOnHomeLoan: true` in targeted results means every recovered Home Loan / HLBT row still has null LTV. LTV was not invented.

## Recovered identities

| Recovered identity | Current production identity | Product | Lender | Missing / conflict | Publication readiness |
|---|---|---|---|---|---|
| `BASE_AXIS_HOME_LOAN` | `BASE_AXIS_HOME_LOAN` | HOME_LOAN | AXIS | LTV unset | Not ready |
| `BASE_BOI_HOME_LOAN` | `BASE_BOI_HOME_LOAN` | HOME_LOAN | BOI | LTV unset | Not ready |
| `BASE_BOM_HOME_LOAN` | `BASE_BOM_HOME_LOAN` | HOME_LOAN | BOM | LTV unset | Not ready |
| `BASE_HSBC_HOME_LOAN` | `BASE_HSBC_HOME_LOAN` | HOME_LOAN | HSBC | LTV unset | Not ready |
| `BASE_ICICI_HOME_LOAN` | `BASE_ICICI_HOME_LOAN` | HOME_LOAN | ICICI | LTV unset | Not ready |
| `BASE_SARASWAT_HOME_LOAN` | `BASE_SARASWAT_HOME_LOAN` | HOME_LOAN | SARASWAT | LTV unset | Not ready |
| `BASE_SBI_HOME_LOAN` | `BASE_SBI_HOME_LOAN` | HOME_LOAN | SBI | LTV unset | Not ready |
| `CBI_HL_SAL_001` 7.00% | `CBI_HL_SAL_001` 7.00% · product `HOME-LOAN` | HOME_LOAN | BF_CENTRAL | Conflicts with 20 Dec `CFG_HOME_LOAN_BF_CENTRAL` 7.95%. LTV unset | Not ready |
| `HDFC_HL_SAL_001` 7.25% | `HDFC_HL_SAL_001` 7.25% · product `HOME-LOAN` | HOME_LOAN | HDFC | Conflicts with 20 Dec `BASE_HDFC_HOME_LOAN` 8.60%. Production still holds unpublished incomplete `BASE_HDFC_HOME_LOAN`. LTV unset | Not ready |
| `BASE_AXIS_HOME_LOAN_BT` | `BASE_AXIS_HOME_LOAN_BT` | HOME_LOAN_BT | AXIS | LTV unset | Not ready |
| `BASE_BOI_HOME_LOAN_BT` | `BASE_BOI_HOME_LOAN_BT` | HOME_LOAN_BT | BOI | LTV unset | Not ready |
| `BASE_BOM_HOME_LOAN_BT` | `BASE_BOM_HOME_LOAN_BT` | HOME_LOAN_BT | BOM | LTV unset | Not ready |
| `BASE_HSBC_HOME_LOAN_BT` | `BASE_HSBC_HOME_LOAN_BT` | HOME_LOAN_BT | HSBC | LTV unset | Not ready |
| `BASE_ICICI_HOME_LOAN_BT` | `BASE_ICICI_HOME_LOAN_BT` | HOME_LOAN_BT | ICICI | LTV unset | Not ready |
| `BASE_SARASWAT_HOME_LOAN_BT` | `BASE_SARASWAT_HOME_LOAN_BT` | HOME_LOAN_BT | SARASWAT | LTV unset | Not ready |
| `BASE_SBI_HOME_LOAN_BT` | `BASE_SBI_HOME_LOAN_BT` | HOME_LOAN_BT | SBI | LTV unset | Not ready |
| `CBI_HLBT_SAL_001` | `CBI_HLBT_SAL_001` | HOME_LOAN_BT | BF_CENTRAL | LTV unset | Not ready |
| `HDFC_HLBT_SAL_001` | `HDFC_HLBT_SAL_001` | HOME_LOAN_BT | HDFC | LTV unset | Not ready |
| `CFG_PL_AXIS` | none published | PERSONAL_LOAN | AXIS | Current policy validation required | Not ready |
| `CFG_PL_BAJAJ_FINANCE` | none published | PERSONAL_LOAN | BAJAJ_FINANCE | Current policy validation required | Not ready |
| `CFG_PL_FEDERAL` | none published | PERSONAL_LOAN | FEDERAL | Current policy validation required | Not ready |
| `CFG_PL_HDFC` | none published | PERSONAL_LOAN | HDFC | Current policy validation required | Not ready |
| `CFG_PL_ICICI` | none published | PERSONAL_LOAN | ICICI | Current policy validation required | Not ready |
| `CFG_PL_KOTAK` | none published | PERSONAL_LOAN | KOTAK | Current policy validation required | Not ready |
| `CFG_PL_SBI` | none published | PERSONAL_LOAN | SBI | Current policy validation required | Not ready |
| `CFG_LAP_AXIS` | none published | LAP | AXIS | LTV 60 restored from approved overlay; Document Master overlay needs validation | Not ready |
| `CFG_LAP_BOI` | none published | LAP | BOI | LTV 75; overlay validation | Not ready |
| `CFG_LAP_BOM` | none published | LAP | BOM | LTV 60; overlay validation | Not ready |
| `CFG_LAP_HDFC` | none published | LAP | HDFC | LTV 65; overlay validation | Not ready |
| `CFG_LAP_ICICI` | none published | LAP | ICICI | LTV 75; overlay validation | Not ready |
| `CFG_LAP_KOTAK` | none published | LAP | KOTAK | LTV 80; overlay validation | Not ready |
| `CFG_LAP_SBI` | none published | LAP | SBI | LTV 65; overlay validation | Not ready |
| `CFG_UBL_AXIS` | none published | BUSINESS_LOAN_UNSECURED | AXIS | Current policy validation required | Not ready |
| `CFG_UBL_BAJAJ_FINANCE` | none published | BUSINESS_LOAN_UNSECURED | BAJAJ_FINANCE | Current policy validation required | Not ready |
| `CFG_UBL_HDFC` | none published | BUSINESS_LOAN_UNSECURED | HDFC | Current policy validation required | Not ready |
| `CFG_UBL_ICICI` | none published | BUSINESS_LOAN_UNSECURED | ICICI | Current policy validation required | Not ready |
| `CFG_UBL_IDFC_FIRST` | none published | BUSINESS_LOAN_UNSECURED | IDFC_FIRST | Current policy validation required | Not ready |
| `CFG_UBL_INDUSIND` | none published | BUSINESS_LOAN_UNSECURED | INDUSIND | Current policy validation required | Not ready |
| `CFG_UBL_KOTAK` | none published | BUSINESS_LOAN_UNSECURED | KOTAK | Current policy validation required | Not ready |

## Not restored

| Identity | Reason |
|---|---|
| `CFG_HOME_LOAN_BF_CENTRAL` 7.95% | Conflicts with production `CBI_HL_SAL_001` 7.00%. Not created beside the production identity. |
| `BASE_HDFC_HOME_LOAN` 8.60% | Conflicts with production `HDFC_HL_SAL_001` 7.25%. Production row remains unpublished / incomplete. |
| Education Loan 6 / Working Capital secured 6 | Outside the 39-programme pass. |
| 20 December isolated live rows | Original dump unavailable. |

## Synthetic exclusion

Isolated match results still include `M02-HOME_LOAN`, `M02-PERSONAL_LOAN`, `M02-LAP`, and `M02-BUSINESS_LOAN_UNSECURED` beside recovered programmes. Those codes, `M02LND001`, and `JC-*` must stay out of any production commercial release. Production dump inventory does not contain them. No automatic publication path from isolated 51081 / 51082 to production was executed.
