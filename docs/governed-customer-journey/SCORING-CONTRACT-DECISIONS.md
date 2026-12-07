# Scoring contract decisions

Certified baseline: `c21d8d93de34544b7d6477ccfdcd4d6515324c92`

Approved weightages are unchanged. No Match Percentage is fabricated. No production rule set is activated. Where the mathematical conversion is absent, the result remains `SCORING_CONTRACT_PENDING`.

Home Loan and Home Loan Balance Transfer keep their existing governed scoring and are not restated here.

## Personal Loan

Weights: ROI 20, income/DBR 40, CIBIL 15, repayment history 25. A first-time borrower, defined as no existing loans and zero existing EMI, moves the repayment-history weight onto CIBIL, making CIBIL 40 and repayment history 0. A missing CIBIL score does not move weight to another component.

| Component | Input fact | Lender policy | Required conversion | Missing data | Contribution | First-time treatment |
|---|---|---|---|---|---|---|
| ROI | Published programme minimum ROI | Programme minimum ROI when published | No Personal Loan curve is governed. The Home Loan basis-point curve is not used. | Pending | 20 | Unchanged |
| Income / DBR | Monthly income and existing obligations | Published DBR or income restriction when the programme publishes one | No Personal Loan DBR curve is governed. The Home Loan FOIR curve is not used. | Pending | 40 | Unchanged |
| CIBIL | CIBIL band | Programme minimum CIBIL when published | Exact-score evaluator is inputs-wired and scoring-contract pending. | Weight stays on CIBIL | 15, or 40 when first-time | Receives the 25 repayment-history points |
| Repayment history | Repayment-history answer and delayed EMI count | Published delayed-EMI predicate when the programme publishes one | No band or threshold is governed. | Pending | 25, or 0 when first-time | Marked not applicable and the weight moves to CIBIL |

## Loan Against Property

Weights: ROI 20, LTV 20, financial assessment 20, CIBIL 15, repayment history 25. A first-time borrower, defined as no existing mortgage and no existing loans, uses the same weight move as Personal Loan.

| Component | Input fact | Lender policy | Required conversion | Missing data | Contribution | First-time treatment |
|---|---|---|---|---|---|---|
| ROI | Published programme minimum ROI | Programme minimum ROI when published | No LAP curve is governed. | Pending | 20 | Unchanged |
| LTV | Requested amount and property value | Published LTV restriction when the programme publishes one | No LTV-to-score curve is governed. The calculator still produces the collateral-supported amount. | Pending | 20 | Unchanged |
| Financial assessment | Profile facts required by the approved assessment | Published financial restriction when present | Methodology remains pending. | Pending | 20 | Unchanged |
| CIBIL | CIBIL band | Programme minimum CIBIL when published | Exact-score conversion is pending. | Weight stays on CIBIL | 15, or 40 when first-time | Receives the repayment-history points |
| Repayment history | Repayment history and delayed EMI count | Published delayed-EMI predicate when published | No conversion is governed. | Pending | 25, or 0 when first-time | Not applicable, weight moves to CIBIL |

## Unsecured Business Loan

Weights: ROI 20, financial assessment 40, CIBIL 15, repayment history 25. Turnover is not income. A first-time borrower, defined as no existing business loans and no existing repayment history, moves the repayment-history weight onto CIBIL.

| Component | Input fact | Lender policy | Required conversion | Missing data | Contribution | First-time treatment |
|---|---|---|---|---|---|---|
| ROI | Published programme minimum ROI | Programme minimum ROI when published | No Unsecured Business Loan curve is governed. | Pending | 20 | Unchanged |
| Financial assessment | Business facts. Turnover is not treated as income. | Published financial restriction when present | Methodology remains pending. | Pending | 40 | Unchanged |
| CIBIL | CIBIL band | Programme minimum CIBIL when published | Exact-score conversion is pending. | Weight stays on CIBIL | 15, or 40 when first-time | Receives the repayment-history points |
| Repayment history | Existing-loan answer | Published restriction when present | No conversion is governed. | Pending | 25, or 0 when first-time | Not applicable, weight moves to CIBIL |

## Education Loan

Weights are recorded and are not a conversion curve. Secured: ROI 20, LTV 20, financial assessment 20, CIBIL 15, repayment history 25. Unsecured: ROI 20, financial assessment 40, CIBIL 15, repayment history 25. The education module does not define a separate first-time reallocation. Recommendations remain closed.

| Component | Input fact | Lender policy | Required conversion | Missing data | Contribution |
|---|---|---|---|---|---|
| ROI | Published programme minimum ROI, categorised only from an approved ROI configuration | Programme minimum ROI when published | Not governed | Pending, and a missing ROI configuration does not categorise | 20 |
| LTV | Property value when collateral is offered | Published LTV restriction when present | Not governed | Pending | 20 secured only |
| Financial assessment | Salaried income or self-employed business facts | Published restriction when present | Not governed. Self-employed income is not invented from turnover. | Pending | 20 secured, 40 unsecured |
| CIBIL | CIBIL band | Programme minimum CIBIL when published | Not governed | Pending | 15 |
| Repayment history | Repayment history and delayed EMI count | Published delayed-EMI predicate when present | Not governed | Pending | 25 |

## Working Capital

Weights are recorded and are not a conversion curve. Secured: ROI 20, collateral 20, financial assessment 20, bureau 15, conduct 25. Unsecured: ROI 20, financial assessment 40, bureau 15, conduct 25. Commission on a letter of credit or bank guarantee is not categorised as ROI. Recommendations remain closed. Objective-based ranking is unchanged and is not a score.

| Component | Input fact | Lender policy | Required conversion | Missing data | Contribution |
|---|---|---|---|---|---|
| ROI | Funded-facility interest rate | Published programme rate when present | Not governed. Categorisation uses only an approved configuration. | Pending, and a missing configuration does not categorise | 20 |
| Collateral | Founder-approved property choice and repeatable LAP property structure. | Published collateral restriction when present | Not governed | Pending | 20 secured only |
| Financial assessment | Business vintage is captured. Historical turnover years are not a journey question. | Published financial restriction when present | Not governed | Pending | 20 secured, 40 unsecured |
| Bureau | Not captured. No universal individual CIBIL gate is applied. | Published bureau rule when present | Not governed | Pending | 15 |
| Conduct | Not captured | Published conduct rule when present | Not governed | Pending | 25 |

## Decision required

For every row whose required conversion is not governed, the Founder must approve the mathematical conversion and the missing-data result. Until that contract exists, the score remains pending and Match Percentage stays absent.
