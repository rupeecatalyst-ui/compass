# Isolated business certification

Environment: isolated loopback only. Catalyst One `http://127.0.0.1:3000`. COMPASS `http://127.0.0.1:3001`. Database `127.0.0.1:51081`. Production was not contacted.

Business Certification is not granted. The seven-product live scenario did not pass.

## Published programmes

| Product | Published |
|---|---:|
| Home Loan | 7 |
| Home Loan Balance Transfer | 9 |
| Personal Loan | 0 |
| LAP | 0 |
| Unsecured Business Loan | 0 |
| Education Loan | 0 |
| Working Capital Secured | 0 |
| Working Capital Unsecured | 0 |

Institution inventory: `INSTITUTION-PROGRAMME-INVENTORY.txt`.

## Customer journeys

| Journey | Desktop | Mobile |
|---|---|---|
| Home Loan | Submitted `OPP-2026-000111` | Submitted `OPP-2026-000112` |
| Home Loan Balance Transfer | Submitted `OPP-2026-000113` | Submitted `OPP-2026-000114` |
| Personal Loan | Stopped at mobile verification | Stopped at mobile verification |
| LAP | Stopped at mobile verification | Stopped at mobile verification |
| Unsecured Business Loan | Stopped at mobile verification | Stopped at mobile verification |
| Education Loan | Stopped at mobile verification | Stopped at mobile verification |
| Working Capital | Stopped at mobile verification | Stopped at mobile verification |

Home Loan recommendations showed eligible published programmes in indicative ROI order. Rank 1 was Bank of Maharashtra at 7%. Home Loan Balance Transfer rank 1 was Central Bank of India at 7%. COMPASS Advantage displayed ₹7,500 on the Home Loan desktop case and ₹22,500 on the earlier Home Loan Balance Transfer desktop case.

Each submitted opportunity has one owner, one relationship manager, and one Enterprise Task Engine row. Document collection remained pending: Home Loan confirmation showed 4 mandatory documents still pending, and Home Loan Balance Transfer showed 8.

The five newer journeys require OTP. Isolated OTP delivery is not enabled, so those journeys stop with “Mobile verification is required, but it is not available right now.” Eligible recommendations, Match Percentage, first-time borrower scoring, tentative funding, funding shortfall, preliminary recommendations, and Assisted Offer were not observed on those five live journeys.

## Explicit commercial checks

- Personal Loan public minimum is ₹3,00,000. The assessment proof rejects ₹2,50,000 and accepts ₹3,00,000.
- Education Loan public minimum is ₹5,00,000.
- LAP assessment applies residential maximum tenure 180 months and commercial maximum tenure 120 months.
- Working Capital vintage below 3 completed years returns executive follow-up.
- These four checks passed as engineering proofs. They were not completed as live customer journeys for the five OTP-blocked products.

## Screenshots

`docs/governed-customer-journey-release/screenshots/`
