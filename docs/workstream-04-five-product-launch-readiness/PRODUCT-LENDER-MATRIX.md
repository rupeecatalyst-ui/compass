# Five-product launch readiness matrix

Date: 25 December 2026  
Environment: isolated localhost only  
Classification vocabulary: **Ready** · **Partially Ready** · **Not Ready**

Current isolated inventory has one lender. Historical 20 December multi-lender inventory is not present in this database.

## Product-wise matrix

| Product | Catalyst One programmes | COMPASS journey | Saarathi | Overall |
|---|---|---|---|---|
| Home Loan | Partially Ready | Partially Ready | Partially Ready | **Partially Ready** |
| Home Loan Balance Transfer | Partially Ready | Partially Ready | Partially Ready | **Partially Ready** |
| Loan Against Property | Partially Ready | Partially Ready | Partially Ready | **Partially Ready** |
| Personal Loan | Partially Ready | Partially Ready | Partially Ready | **Partially Ready** |
| Unsecured Business Loan | Partially Ready | Partially Ready | Partially Ready | **Partially Ready** |

No launch product is **Ready** for multi-lender customer launch.

## Current live lender matrix

| Lender | Home Loan | Home Loan BT | LAP | Personal Loan | Unsecured Business Loan |
|---|---|---|---|---|---|
| Cert Synthetic Bank (`M02LND001`) | Partially Ready | Partially Ready | Partially Ready | Partially Ready | Partially Ready |

## Current published programme terms

These values are isolated certification baselines stored on `M02LND001`. They are not represented as official lender policy.

| Product | Programme | ROI | Max tenure | FOIR | DBR | Min income | Min CIBIL | Loan limits | LTV | Salaried | Self-employed |
|---|---|---:|---:|---:|---|---:|---|---|---|---|---|
| Home Loan | `M02-HOME_LOAN v1` | 8.45% | 240 | 55% | unset | 25000 | unset | missing | missing | yes | yes |
| Home Loan Balance Transfer | `M02-HOME_LOAN_BT v1` | 8.35% | 240 | 55% | unset | 25000 | unset | missing | missing | yes | yes |
| Loan Against Property | `M02-LAP v1` | 9.15% | 180 | 55% | unset | 25000 | unset | missing | missing | yes | yes |
| Personal Loan | `M02-PERSONAL_LOAN v1` | 11.25% | 60 | 55% | unset | 25000 | unset | missing | n/a | yes | yes |
| Unsecured Business Loan | `M02-BUSINESS_LOAN_UNSECURED v1` | 14.50% | 48 | 55% | unset | 25000 | unset | missing | n/a | yes | yes |

Unpublished launch programmes: none.

## Historical 20 December lenders — current isolated status

These lenders were certified on 20 December 2026. They are **Not Ready** on the current isolated database because they are not configured there now. Earlier certified rates are not restated as current live policy.

| Historical lender | Home Loan | Home Loan BT | LAP | Personal Loan | Unsecured Business Loan |
|---|---|---|---|---|---|
| Bank of Maharashtra | Not Ready | Not Ready | Not Ready | Not Ready | Not Ready |
| Bank of India | Not Ready | Not Ready | Not Ready | Not Ready | Not Ready |
| HSBC | Not Ready | Not Ready | Not Ready | Not Ready | Not Ready |
| Axis Bank | Not Ready | Not Ready | Not Ready | Not Ready | Not Ready |
| ICICI Bank | Not Ready | Not Ready | Not Ready | Not Ready | Not Ready |
| State Bank of India | Not Ready | Not Ready | Not Ready | Not Ready | Not Ready |
| Saraswat Co-operative Bank | Not Ready | Not Ready | Not Ready | Not Ready | Not Ready |
| Central Bank of India | Not Ready | Not Ready | Not Ready | Not Ready | Not Ready |
| HDFC Bank | Not Ready | Not Ready | Not Ready | Not Ready | Not Ready |

Personal Loan, LAP, and Unsecured Business Loan historical coverage on 20 December was seven lenders per product. Those seven-lender sets are likewise absent from the current isolated database.

## Dimension matrix

| Dimension | Home Loan | Home Loan BT | LAP | Personal Loan | Unsecured Business Loan |
|---|---|---|---|---|---|
| Configured lenders | Not Ready | Not Ready | Not Ready | Not Ready | Not Ready |
| Published programmes | Partially Ready | Partially Ready | Partially Ready | Partially Ready | Partially Ready |
| Unpublished programmes | Ready | Ready | Ready | Ready | Ready |
| Salaried / self-employed flags | Partially Ready | Partially Ready | Partially Ready | Partially Ready | Partially Ready |
| Eligibility FOIR | Partially Ready | Partially Ready | Partially Ready | Partially Ready | Partially Ready |
| ROI / max tenure | Partially Ready | Partially Ready | Partially Ready | Partially Ready | Partially Ready |
| Loan limits | Not Ready | Not Ready | Not Ready | Not Ready | Not Ready |
| LTV | Not Ready | Not Ready | Not Ready | n/a | n/a |
| EDIE Document Center | Partially Ready | Partially Ready | Partially Ready | Partially Ready | Partially Ready |
| Governed recommendations | Partially Ready | Partially Ready | Partially Ready | Partially Ready | Partially Ready |
| Published COMPASS journey | Ready | Ready | Ready | Ready | Ready |
| Let's Begin on apply | Ready | Partially Ready | Ready | Ready | Ready |
| OTP | Not Ready | Not Ready | Not Ready | Not Ready | Not Ready |
| Identity / questionnaire schema | Partially Ready | Partially Ready | Partially Ready | Partially Ready | Partially Ready |
| Advantage calculation | Not Ready | Not Ready | n/a | n/a | n/a |
| Application submission / upload / reference | Partially Ready | Partially Ready | Partially Ready | Partially Ready | Partially Ready |
| Saarathi test-double | Partially Ready | Partially Ready | Partially Ready | Partially Ready | Partially Ready |
| Saarathi live AI | Not Ready | Not Ready | Not Ready | Not Ready | Not Ready |
| Digital Lead Workbench visibility | Partially Ready | Partially Ready | Partially Ready | Partially Ready | Partially Ready |

`Let's Begin` on Home Loan Balance Transfer apply is **Partially Ready** because the captured apply screenshot still showed **Preparing your journey…**. The Let's begin heading was visible.

Application submission, document upload, and application references were not re-executed in this read-only audit. Historical isolated evidence exists. Current live evidence stops at published journey entry.
