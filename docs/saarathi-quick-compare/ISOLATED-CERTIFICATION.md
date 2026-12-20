# Saarathi COMPASS Quick Compare — isolated certification

Environment: isolated Catalyst One `http://127.0.0.1:3000`, COMPASS `http://127.0.0.1:3001`, database `127.0.0.1:51081` / `c1_journey_cert`.

Production was not used. Live OpenAI credentials were absent. Analysis used labelled test doubles.

## Scenario results

| # | Scenario | Result | Evidence |
|---|---|---|---|
| 1 | Anonymous visitor | Pass | Session starts with `contactId` null |
| 2 | Salaried customer | Pass | Assessed salaried balance-transfer report |
| 3 | Self-employed customer | Pass | Natural/structured employment captured as self-employed |
| 4 | Immediate soft lead | Pass | Contact created after name and mobile |
| 5 | Abandoned after identity | Pass | Soft lead retained with active conversation |
| 6 | Duplicate contact reconciliation | Pass | One `EcmContact` per test mobile |
| 7 | Natural language extraction | Pass | Salaried, income 120000, EMI 42000 extracted |
| 8 | Calculation and preliminary treatment | Pass | Missing ROI/outstanding/tenure yields preliminary report and no invented saving |
| 9 | Final personalised report | Pass | Indicative report: obligations 50,000, debt burden 33.3, surplus 60,000, monthly difference 14,047 |
| 10 | Product journey continuation | Pass | HLBT Let's begin; mobile 9000020666 prefilled |
| 11 | AI-to-human handover | Pass | Claim, banker message, customer saw banker, release |
| 12 | Unavailable employee and callback | Pass | Unavailable message, callback saved, ETE assist task open |
| 13 | AI timeout or outage | Pass | Isolated C1 outage mode kept structured report; fallback messages recorded |
| 14 | Token and cost measurement | Pass, labelled | Test double tokens 0, cost ₹0, `liveOpenAi` false |
| 15 | Access separation | Pass | Anonymous employee API 401; customer token 401; VIEWER 403; ANALYST cost hidden; second claim 409 |
| 16 | Desktop and mobile | Pass | Screenshots in `docs/saarathi-quick-compare/screenshots/` |

## Financial comparison used in the assessed example

Keep current loan: EMI ₹50,000, total repayment ₹90,00,000.  
Illustrative published-rate comparison: EMI ₹35,953, total repayment ₹64,71,540, published minimum ROI 7%.  
The report states that a lower EMI is not automatically a lower total cost.

## Soft-lead evidence

| Mobile | Contact | Opportunity |
|---|---|---|
| 9000020111 | Quick Compare Salaried | OPP-2026-000246 only after governed HLBT start |
| 9000020555 | Quick Compare Screenshot | None |
| 9000020666 | Quick Compare Handoff | None |
| 9000020777 | Quick Compare Outage | None |

No duplicate contacts were found for the Quick Compare test mobiles.

## Engineering gates

- Quick Compare proof: PASS
- Catalyst One TypeScript: PASS
- COMPASS TypeScript: PASS
- Changed-file lint: PASS
- Catalyst One production build: PASS
- COMPASS production build: PASS
- COMPASS `sw.js` restored to `compass-pwa-musfcg1a`

## Not claimed

- Live OpenAI certification
- Production deploy, production migration, or production customer creation
- Full OTP re-run of the five certified journeys in this checkpoint
