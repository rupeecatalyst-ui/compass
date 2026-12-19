# Commercial exception report

Status: isolated configuration only. Production was not written.

No configured programme for Personal Loan, LAP, Unsecured Business Loan, Education Loan, or Working Capital is complete enough to publish. Publication validation was not relaxed.

## Drafts written

| Product | Drafts | Complete | Published |
|---|---:|---:|---:|
| Personal Loan | 159 | 0 | 0 |
| LAP | 134 | 0 | 0 |
| Unsecured Business Loan | 160 | 0 | 0 |
| Education Loan | 2 | 0 | 0 |
| Working Capital Secured | 154 | 0 | 0 |
| Working Capital Unsecured | 1 | 0 | 0 |

Home Loan remains 7 published. Home Loan Balance Transfer remains 9 published.

## Exceptions requiring management approval

- Aditya Birla Capital, U GRO Capital, FlexiLoans, Godrej Capital, Lendingkart, Indifi, and NeoGrowth are absent from the isolated lender registry. Aditya Birla Finance and Godrej Housing Finance were not substituted.
- Kinara Capital remains held.
- Minimum ROI is approved only for the matched Unsecured Business Loan lenders. The other four products have no approved minimum ROI.
- Legal constitution, residency, geography, rate type, benchmark, policy version, document overlay, effective date, and review date were not approved and were left blank.
- LAP 80% LTV was not stored. No lender permission was supplied. 75% was stored.
- Commercial property is not an accepted LAP programme category in the existing controlled master.
- LAP construction status was not approved.
- Education Loan minimum tenure is lender-specific and was left blank.
- A second Education Loan programme for the unsecured profile was rejected by the existing lender, product, and employment uniqueness rule.
- Working Capital age, tenure, CIBIL, turnover, DBR, LTV, and ROI are lender-specific and were left blank.
- Experience and vintage filters could not be stored because those fields are not available on the current product module.
- Home Loan Balance Transfer minimum ROI differs from the corresponding Home Loan programme for Bank of India, Bank of Maharashtra, and HSBC. Those published rates were left unchanged.
- Central Bank of India identity `BF_CENTRAL` is mapped as `LAP_STD`, not the canonical `LAP` product. A programme was not created from that non-canonical mapping. The canonical identity `CBI` is LAP-mapped and already has a draft.
- Aditya Birla Finance is not Aditya Birla Capital. The approved 15% indicative rate was not applied to Aditya Birla Finance.
- The five published journeys require mobile verification. Isolated OTP delivery is not enabled, so those customer journeys stop with “Mobile verification is required, but it is not available right now.”
- Education Loan secured lender and outstanding-amount questions use a combined visibility condition. The public journey projection currently keeps only a single-field condition, so those questions can appear when they should stay hidden.
- Working Capital “other purpose” uses a contains condition. The same public projection does not carry that condition, so the follow-up question can appear for every purpose.
- Product Master requested-amount ceilings remain Home Loan ₹10 crore, LAP ₹25 crore, and Working Capital ₹50 crore. Public discovery maxima for LAP and Working Capital are ₹100 crore. Those two ceilings were not changed in this configuration pass.
