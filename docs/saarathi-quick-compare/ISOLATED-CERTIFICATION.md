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
| 10 | Product journey continuation | Pass | Customer-selected handoff opens existing HLBT `/apply` route; product journey keeps its own session and does not receive a Quick Compare token |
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

## Engineering gates

Independence re-run on 21 December 2026:

- Quick Compare proof: PASS
- Catalyst One TypeScript: PASS
- COMPASS TypeScript: PASS
- Changed-file lint: PASS
- Full production rebuilds were not repeated; accepted `78924e73` build evidence remains applicable to the unchanged remainder of the slice

## Not claimed

- Live OpenAI certification
- Production deploy, production migration, or production customer creation
- Full OTP re-run of the five certified journeys in this checkpoint
