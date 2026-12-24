# Interactive Lead Acquisition Dashboard — Final Certification Report

Separate dashboard refinement after Mandate 02 and Digital Lead Workbench UI work. Founder visual BAT approved on 2026-12-24. Isolated recertification retained BAT 74/74.

## Scope

- Compact Digital Leads and Offline Leads KPI cards on User Home
- Shared Date / Week / Month / Custom filter, default today
- Right-side drilldown drawer
- Digital Leads live-feed removed from dashboard presentation only
- Positive Digital / Offline source classification; unknown and unattributed sources excluded from both cards

## Classification SSOT

- Digital: `digitalLeadWorkbenchService.compose` using `website_compass` and `digital_marketing`
- Offline: Opportunity Registry records whose `sourceCode` is an authoritative offline business source (`direct`, `wealth_partner`, referrals, `walk_in`, `marketing`, `existing_customer`, and attributed legacy codes including `other`)
- Unknown, empty, or unrecognised sources are unclassified and appear on neither card
- Converted digital opportunities remain Digital only and are excluded from Offline
- Offline acquisition date is Opportunity Registry `createdAt` (original create timestamp)
- Totals and drawer rows come from the same `/api/lead-acquisition-dashboard` payload

## Isolated evidence

Environment: independent recertification `http://127.0.0.1:3010` · isolated DB `c1_journey_cert` on `127.0.0.1:51081`. Earlier isolated evidence used `http://127.0.0.1:3000`.

| Check | Result |
|---|---|
| Date default today | Digital 63 · Offline 3 |
| Selected Date 22 Dec 2026 | Offline 1 · employee referral fixture |
| Week | Digital 86 · Offline 4 |
| Month | Digital 86 · Offline 5 |
| Custom 15 Nov 2026 | Offline 1 · previous-month referral |
| Digital drawer rows | 63 = card 63 |
| Offline drawer rows | 3 = card 3 |
| Referral offline | Present |
| Unknown / unattributed | Excluded from both cards |
| Converted digital | Digital only; not double-counted |
| Foreign organisation fixture | Excluded |
| Original acquisition dates | Fixture `createdAt` preserved |
| Viewer digital hidden | Pass |
| Viewer workbench 403 | Pass |
| Manager digital visible | Pass |
| ANALYST digital visible; assignment isolation | Pass |
| Dialogue navigation | `/lead-information` |
| Requirement-captured navigation | `/credit-bench` with opportunity context |
| Unconverted digital navigation | `/digital-workbench` |
| Workbench preserved | Pass |
| Mobile drawer | Pass, width 390 |
| BAT | 74/74 |
| TypeScript | Pass |
| Targeted lint | Pass |
| Production-mode build | Pass · isolated DB · migrate skipped · Next.js 15.5.20 · standalone assets copied. Recertification used the existing Prisma client because the live isolated review server held the query engine. |

## Screenshots

Before: `docs/lead-acquisition-dashboard/screenshots/before-*.png`  
After: `docs/lead-acquisition-dashboard/screenshots/after-*.png`

## Out of scope / unchanged

Digital Lead Workbench APIs and desk logic, Mandate 02, production database, Hostinger deploy, and Git push. Local milestone commit follows Founder approval. Isolated Digital counts increased after later SARATHI certification sessions; card and drawer totals still reconcile.

Chanakya Hostinger production freeze remains in force. This refinement is local isolated certification only.
