# Saarathi COMPASS Quick Compare — isolated certification

Environment: isolated Catalyst One `http://127.0.0.1:3000`, COMPASS `http://127.0.0.1:3001`, database `127.0.0.1:51081` / `c1_journey_cert`.

Production was not used. Earlier isolated runs used labelled test doubles. Live OpenAI certification was later accepted on 21 December 2026 using synthetic customers and a restricted development key held only in the isolated Catalyst One process environment.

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
| 10 | Product journey continuation | Pass | Customer-selected handoff opens existing HLBT `/apply` route; product journey keeps its own session and does not receive a Quick Compare token |
| 11 | AI-to-human handover | Pass | Claim, banker message, customer saw banker, release |
| 12 | Unavailable employee and callback | Pass | Unavailable message, callback saved, ETE assist task open |
| 13 | AI timeout or outage | Pass | Isolated C1 outage mode kept structured report; fallback messages recorded |
| 14 | Token and cost measurement | Pass | Live usage recorded below. Test-double evidence remains historical. |
| 15 | Access separation | Pass | Anonymous employee API 401; customer token 401; VIEWER 403; ANALYST cost hidden; second claim 409 |
| 16 | Desktop and mobile | Pass | Screenshots in `docs/saarathi-quick-compare/screenshots/` |

## Financial comparison used in the assessed example

Keep current loan: EMI ₹50,000, total repayment ₹90,00,000.  
Illustrative published-rate comparison: EMI ₹35,953, total repayment ₹64,71,540, published minimum ROI 7%.  
The report states that a lower EMI is not automatically a lower total cost.

## Soft-lead evidence

| Mobile | Contact | Opportunity |
|---|---|---|
| 9000020111 | Quick Compare Salaried | OPP-2026-000246 was created earlier by the governed HLBT start, before journey files were restored to the five-product checkpoint |
| 9000020555 | Quick Compare Screenshot | None |
| 9000020666 | Quick Compare Handoff | None |
| 9000020777 | Quick Compare Outage | None |

No duplicate contacts were found for the Quick Compare test mobiles.

## Independent journey certification

Product journey files restored to `566187f7deee2cfb60defad1d1e38300c27fc17d`:

- `compass/src/app/apply/[productCode]/page.tsx`
- `compass/src/components/home-loan-experience/discovery/discovery-context.tsx`
- `compass/src/services/catalyst-one/client.ts`
- `compass/src/app/api/journey/start/route.ts`
- `src/app/api/compass/journey/start/route.ts`
- `src/types/compass-customer-gateway.ts`

Live isolated checks, re-run on 21 December 2026 against the independence correction:

- Journey config `requirePublished=1` returned 200 for all seven products
- Apply routes returned 200 for all seven products
- Quick Compare assessment created its own soft lead
- Customer-selected handoff recorded `/apply/home-loan-balance-transfer`
- Education Loan handoff was rejected
- Existing HLBT apply URL contained no Quick Compare token
- Fresh HLBT session left mobile empty; Quick Compare did not prefill the product journey
- Isolated contact `9000020888` remained `soft_lead` / `assessed`, `linked_opportunity_id` null, opportunity count 0
- Product journey files remain identical to `566187f7deee2cfb60defad1d1e38300c27fc17d`

Independence was re-confirmed on 21 December 2026 after live Saarathi certification:

- Journey config `requirePublished=1` returned 200 for all seven products
- Apply routes returned 200 for all seven products
- Quick Compare assessment created its own soft lead
- Customer-selected handoff recorded `/apply/home-loan-balance-transfer`
- Education Loan handoff was rejected
- Existing HLBT apply URL contained no Quick Compare token
- Fresh HLBT session left mobile empty
- Isolated contact `9000020888` remained provisional, `linked_opportunity_id` count 0, opportunity count 0

## Live OpenAI certification

Accepted on 21 December 2026. Synthetic customers only. Live tests were not repeated during release closure.

| Check | Result | Evidence |
|---|---|---|
| Natural language | Pass | Salaried / income 150000 extracted. Live reply asked for current loan amount, rate, and remaining tenure. |
| Relevant follow-up | Pass | After the customer restated salaried status, Saarathi asked for the loan objective and did not re-ask employment. |
| Personalised analysis | Pass | Indicative report: obligations 50,000, debt burden 33.3, surplus 60,000, monthly saving 14,047. |
| Tokens | Pass | Customer A input 814 / output 320 / reasoning 0. Customer B input 186 / output 13 / reasoning 0. |
| Official USD cost | Pass | Customer A `$0.003185`. Customer B `$0.000095`. Probe `$0.000118`. Combined `$0.003398`, under the `$1` cap. |
| Session isolation | Pass | Resume kept `9000020991` and `9000020992` separate. Opportunity count 0. |
| Controlled fallback | Pass | Outage mode kept the structured indicative report and recorded fallback messages. |
| Human handover | Pass | Unavailable banker path recorded. Available banker path: requested, claim, message, release. |

Spend controls remained: 40 turns, 8,000 session tokens, 400 output tokens, 12s timeout, 1 retry, ₹300 daily budget, 8 OpenAI calls per session.

## Cost reconciliation

Official OpenAI prices confirmed on 21 December 2026:

- `gpt-4.1-mini` dialogue: `$0.40` input / `$1.60` output per 1M tokens
- `gpt-4.1` analysis: `$2.00` input / `$8.00` output per 1M tokens

Recorded USD figures match those prices and the split dialogue / analysis token counts. Reasoning tokens were 0.

Configured INR figures are spend-control estimates, not USD conversions:

- Dialogue: ₹0.15 per 1,000 combined prompt and completion tokens
- Analysis: ₹0.60 per 1,000 combined prompt and completion tokens
- Daily budget: ₹300

No USD-INR exchange rate is configured in Quick Compare constants, environment, or documentation. The recorded INR totals therefore cannot be converted back to the official USD totals through a configured rate. Implied INR per USD on the live sessions ranged from about 148 to 315 because the INR formula blends input and output and rounds per call. The INR spend-control estimates remain conservative relative to official USD prices at ordinary market rates. Daily budget enforcement continues to use the configured INR estimates.

## Engineering gates

Independence and measurement re-run on 21 December 2026:

- Quick Compare proof: PASS
- Catalyst One TypeScript: PASS
- Changed-file lint: PASS
- Full production rebuilds were not repeated; accepted `78924e73` build evidence remains applicable to the unchanged remainder of the slice

## Not claimed

- Production deploy, production migration, production OpenAI credential installation, or production customer creation
- Full OTP re-run of the five certified journeys in this checkpoint
- Hostinger watched-branch identity or serving Git SHA
- Supabase dashboard backup / PITR restore-point listing
