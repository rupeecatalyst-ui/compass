# Business configuration reconciliation

Certified baseline: `c21d8d93de34544b7d6477ccfdcd4d6515324c92`

This list is the remaining business configuration required to remove a pending status. It does not change approved discovery ranges, product scope, scoring weightages, Advantage applicability, funding calculations, objective-based ranking, dynamic ROI configuration, or first-time borrower treatment.

## Education Loan

The unpublished draft in `education-loan-draft.ts` already asks mobile, name, age, residence city, accommodation, employment type, then either salaried income fields or self-employed business fields, then study location, empty course and field-of-study selects, funding amount, collateral choice, and secured property fields copied from LAP. Recommendations stay closed while any pending code below remains.

| Pending code | Current implementation | Configuration required to remove it |
|---|---|---|
| `COURSE_OPTIONS_PENDING` | `courseType` is an optional single select with an empty option list. Any captured answer is rejected. | The exact approved course-type values and labels. |
| Field of study | `fieldOfStudy` is an optional single select with an empty option list. Help text states that the options are pending. | The exact approved field-of-study values and labels. |
| `QUESTION_SEQUENCE_PENDING` | A local draft sequence exists and is not published. The execute path keeps this code on every successful validation. | Founder approval of the exact question order, including which questions are conditional for salaried, self-employed, secured, and unsecured profiles. |
| `SCORE_CONVERSION_PENDING` | Approved weights are recorded. No conversion curve is implemented and no Match Percentage is produced. | The mathematical conversion for each weighted component, including missing-data treatment. |

Approved and unchanged: public discovery INR 1,00,000 to 3,00,00,000, one Education Loan product, Advantage disabled, secured weights 20/20/20/15/25 and unsecured weights 20/40/15/25.

## Working Capital

The unpublished draft asks identity, business constitution, nature, vintage, business city, existing-facility yes/no, a repeatable facility group, funding objective, funding amount, and funding purpose. Recommendations stay closed except for the approved executive follow-up message when vintage is one year or less, or only one historical turnover year is available.

| Pending code | Current implementation | Configuration required to remove it |
|---|---|---|
| `FINANCIAL_QUESTIONS_PENDING` | Business vintage is asked. Historical turnover year count is an execute input and is not a journey question. The gate returns missing when either value is absent. | The exact financial questions and the fact that supplies historical turnover years. |
| `COLLATERAL_OPTIONS_PENDING` | No collateral-choice question is on the Working Capital draft. Facility types are captured only for existing facilities. | The exact collateral choices for a new Working Capital request, separately for secured and unsecured profiles. |
| `CONDUCT_OPTIONS_PENDING` | No banking-conduct question is on the draft. | The exact conduct options and how each option is stored. |
| `BUREAU_SCORING_PENDING` | No bureau question is on the draft. A universal individual CIBIL gate is not implemented. | The approved bureau fact, its source, and its missing-data treatment. |
| `SCORE_CONVERSION_PENDING` | Approved weights are recorded. No conversion curve is implemented. | The mathematical conversion for each weighted component. |

Approved and unchanged: public discovery INR 25,00,000 to 1,00,00,00,000, one public journey over `WORKING_CAPITAL_SECURED` and `WORKING_CAPITAL_UNSECURED`, Advantage disabled, secured weights 20/20/20/15/25, unsecured weights 20/40/15/25, objective-based ranking, and the executive follow-up message.

## ROI category values

The administration lifecycle can store thresholds for Working Capital Secured, Working Capital Unsecured, Education Loan Secured, and Education Loan Unsecured. No numeric threshold is approved. Category A at or below 9 percent and Category B at or below 12 percent are not defaults. Until an authorised user publishes a configuration, categorisation remains missing.

The table `roi_category_configurations` is prepared in `prisma/migrations/20261207153000_roi_category_configuration` and has not been applied.

## Decisions still required

1. Exact Education Loan course options.
2. Exact Education Loan field-of-study options.
3. Exact Education Loan question sequence.
4. Education Loan score-conversion contract for each weighted component.
5. Exact Working Capital financial questions, including historical turnover years.
6. Exact Working Capital collateral choices.
7. Exact Working Capital banking-conduct options.
8. Working Capital bureau fact and missing-data treatment.
9. Working Capital score-conversion contract for each weighted component.
10. The approved ROI threshold pair for each of the four configurable profiles, to be entered after the configuration table is approved for migration.
