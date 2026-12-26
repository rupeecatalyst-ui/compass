# Complete customer and opportunity context — mapping certification

Isolated Catalyst One only. Hostinger production remains frozen.

## Constitutional Health Check

**GREEN.** The proposal reads existing Contact, Company, Opportunity, Saarathi/COMPASS assessment, Credit Workbench, and Document Center sources. No new registry, form, or intelligence engine was introduced. Uncaptured values are omitted. Customer mobile numbers and email addresses stay out of OpenAI inputs.

## Source map

| Journey capture | Authoritative source | Proposal consumption |
|---|---|---|
| Contact creation | ECM Contact Registry | City, state, address, employment type, customer role profile (employer, designation, business name, industry, nature, vintage, turnover). Mobile and email excluded. |
| Business profile | ECM Company Registry | Name, constitution, industry, nature, vintage, turnover, approximate net profit. |
| Opportunity creation / Lead Information | Opportunity Registry columns and `lendingExtension` | Product, amount, tenure, purpose, employment, income, obligations, age, residency, constitution, property, balance-transfer fields, CIBIL, remarks, participants. |
| Saarathi / COMPASS | Existing `EnterpriseOpportunityAssessment` and `CompassHomeLoanAssessment` rows, read only | Known assessment facts when a row already exists. No get-or-create. |
| Credit Workbench | `lendingExtension.creditWorkbenchStated` plus current desk overlay | Employee-entered stated income, obligations, turnover, vintage, constitution, property. |
| Document Center | Authorised uploaded documents and extracted facts | Document-verified salary, banking, GST, financials, EMI, property. |
| Governed calculations | Existing ratio engines | FOIR / DSCR / LTV remain unavailable and are not invented. |

## Source classes

- Customer declared — Contact, Company, Opportunity, Saarathi
- Employee entered — Credit Workbench and Opportunity remarks / participants captured by employees
- Document verified — extracted document facts
- Governed calculation — only when a configured engine produces the figure

## Conflict handling

When like-for-like sources disagree, the internal Chanakya Assessment records the discrepancy, omits the disputed figure from the lender-facing proposal, and blocks lender submission until reconciliation. Employee approval remains available.

## Re-analysis

Each Analyze reloads the latest authorised Opportunity, Contact, Company, assessment, Workbench, and Document Center data and writes a new proposal version. Prior drafts are superseded.

## Isolated acceptance

Script: `scripts/chanakya-complete-customer-context-cert.mjs`  
Result: **37/37 PASS** on `http://127.0.0.1:3000` with live OpenAI.

Covered:

- Contact employer, designation, address, co-applicant
- Opportunity income, obligations, tenure, age, residency, constitution, CIBIL
- Company business profile, turnover, profit, vintage
- Document-verified salary, banking, GST, financials
- Contact channels excluded from lender proposal and internal assessment
- Re-analysis picked up the updated tenure and created version 2
- Income conflict flagged internally, omitted from the lender proposal, and blocked lender send
