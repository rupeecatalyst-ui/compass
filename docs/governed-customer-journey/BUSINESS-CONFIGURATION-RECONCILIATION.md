# Business configuration reconciliation

Certified baseline: `c21d8d93de34544b7d6477ccfdcd4d6515324c92`

This list is the remaining business configuration required to remove a pending status. It does not change approved discovery ranges, product scope, scoring weightages, Advantage applicability, funding calculations, objective-based ranking, dynamic ROI configuration, or first-time borrower treatment.

## Education Loan

The unpublished draft in `education-loan-draft.ts` uses the Founder-approved sequence, course options, and field-of-study options. Recommendations stay closed while score conversion remains pending.

| Pending code | Current implementation | Configuration required to remove it |
|---|---|---|
| Course options | Founder-approved on 7 December 2026. Seven options, including Other Course. | Implemented. |
| Field of study | Founder-approved on 7 December 2026. Ten options. Other — Specify asks for the text. | Implemented. |
| Question sequence | Founder-approved on 7 December 2026. Salaried reuses Personal Loan questions. Self-employed reuses LAP business questions. Secured collateral reuses LAP property questions. | Implemented. |
| `SCORE_CONVERSION_PENDING` | Approved weights are recorded. No conversion curve is implemented and no Match Percentage is produced. | The mathematical conversion for each weighted component, including missing-data treatment. |

Approved and unchanged: public discovery INR 1,00,000 to 3,00,00,000, one Education Loan product, Advantage disabled, secured weights 20/20/20/15/25 and unsecured weights 20/40/15/25.

## Working Capital

The unpublished draft asks the approved financial, collateral, and banking-conduct questions in addition to the earlier facility, objective, and purpose questions. Recommendations stay closed except for the approved executive follow-up message when vintage is one year or less. An unanswered turnover question stays incomplete.

| Pending code | Current implementation | Configuration required to remove it |
|---|---|---|
| Financial questions | Founder-approved on 7 December 2026. Vintage stays the existing question. Two historical turnover years and the projected year use labels derived from the applicable financial year. Net profit is Amount or Not Known. An unanswered turnover is incomplete, not the executive gate. | Implemented. |
| Collateral | Founder-approved on 7 December 2026. Yes assesses secured, No assesses unsecured, and Open to both assesses both profiles. Properties reuse the LAP property structure as a repeatable group and are not counted twice. | Implemented. |
| Banking conduct | Founder-approved on 7 December 2026. Multi-select. All accounts have been regular and Not Sure are each exclusive. Facility-specific options appear only for the facilities the customer has. | Implemented. |
| `BUREAU_SCORING_PENDING` | No bureau question is on the draft. A universal individual CIBIL gate is not implemented. | The approved bureau fact, its source, and its missing-data treatment. |
| `SCORE_CONVERSION_PENDING` | Approved weights are recorded. No conversion curve is implemented. | The mathematical conversion for each weighted component. |

Approved and unchanged: public discovery INR 25,00,000 to 1,00,00,00,000, one public journey over `WORKING_CAPITAL_SECURED` and `WORKING_CAPITAL_UNSECURED`, Advantage disabled, secured weights 20/20/20/15/25, unsecured weights 20/40/15/25, objective-based ranking, and the executive follow-up message.

## ROI category values

The administration lifecycle can store thresholds for Working Capital Secured, Working Capital Unsecured, Education Loan Secured, and Education Loan Unsecured. No numeric threshold is approved. Category A at or below 9 percent and Category B at or below 12 percent are not defaults. Until an authorised user publishes a configuration, categorisation remains missing.

The table `roi_category_configurations` is prepared in `prisma/migrations/20261207153000_roi_category_configuration` and has not been applied.

## Decisions still required

1. Education Loan score-conversion contract for each weighted component.
2. Working Capital bureau fact and missing-data treatment.
3. Working Capital score-conversion contract for each weighted component.
4. The approved ROI threshold pair for each of the four configurable profiles, to be entered after the configuration table is approved for migration.
