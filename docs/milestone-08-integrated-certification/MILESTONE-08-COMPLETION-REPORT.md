# Milestone 08A / 08B — Integrated Technical Certification & Hostinger Deployment Readiness

Date: 26 December 2026  
Production freeze: **ACTIVE** (`CO-CHANAKYA-RELEASE-FREEZE-015`)  
08C / 08D: **not executed**  
Commit / push / deploy / production migrate / programme publication / live communication / campaign / tracking / production AI: **not performed**

Status: **LOCAL TECHNICAL CERTIFICATION COMPLETE WITH RECORDED EXCEPTIONS — HOSTED BUSINESS ACCEPTANCE NOT READY**

## 1. Constitutional Health Check

**GREEN** for preservation. Catalyst One remains the sole SSOT. COMPASS consumes governed server DTOs. Opportunity / Deal, Customer 360, Lender Master, EDIE / Document Master, LIFE / Credit / Risk / CHANAKYA / Advantage, EAR / ETE / Dialogue / Document Registry, Marketing attribution, Accounting, Mission Control, and Reports continue on existing engines. Milestone 06 reports compose Opportunity, Deal, Digital Intelligence, Accounting Cases, invoices, payments, and commercial metrics. No parallel reporting database was added.

Three evidence gates:

1. **SSOT.** Existing registries and compose services remain authoritative.
2. **Root cause.** Outstanding items are missing staging, production identity drift, uncommitted dirty work, commercial validation gaps, and deferred integrations — not a second engine.
3. **Change.** Milestone 08 added certification probes and reports only. No product feature work.

Cross-milestone notes:

- Milestone 03 completion text still says the 39 commercial programmes were unrecovered. Milestone 07 later restored those 39 identities on isolated 51081. Production remains 18 published HL/HLBT programmes from the 25 December dump.
- Local HEAD `ad63d071` is three commits behind origin watched branches `d139e765`. Uncommitted dirty work is 564 paths, including Milestone 01–06.
- Isolated synthetic `M02-*` and journey-closure `JC-*` remain on isolated databases only. The 25 December production dump inventory contains neither.

## 2. Integrated build results

Build path inspected before execution. Catalyst One `npm run build` runs `prisma generate`, a read-only migrate-status probe, gated `prisma migrate deploy`, then `next build`. Migrate deploy runs only when `PRISMA_MIGRATE_DEPLOY_ON_BUILD=true|1`. COMPASS build is `next build` after local Next / PWA prebuild. No production migrate was run. Production safeguards were not disabled.

| Gate | Result |
|---|---|
| Catalyst One `tsc --noEmit` | Pass |
| COMPASS `tsc --noEmit` | Pass |
| Catalyst One `tsc -p tsconfig.server.json --noEmit` | Fail — 2 pre-existing errors in `chanakya-conversation.repository.ts` |
| Catalyst One `next lint` | Fail — 1 error: `prefer-const` on `scan` in `src/lib/enterprise-marketing-engine/freeze-audience.ts` |
| COMPASS lint | Pass |
| Catalyst One production build | Pass on isolated `127.0.0.1:51081` / `c1_journey_cert`. Probe `UP_TO_DATE`. Migrate-on-build skipped. 232 static pages. |
| COMPASS production build | Pass. 64 static pages. |

`next.config.ts` skips type and lint validation during Catalyst One `next build`. Independent `tsc --noEmit` and lint were therefore required. The server TypeScript and lint failures were not waived.

## 3. Integrated regression results

Isolated targeted re-runs on 26 December, plus reused Milestone 01 / 01A / 02 evidence. Exhaustive localhost visual BAT was not repeated.

| Area | Result |
|---|---|
| Five COMPASS product configs, OTP isolated transport, LOD | Pass · `docs/compass-sarathi-operational-defect-closure/TARGETED-RESULTS.json` |
| Eligibility / matching / Advantage | Reused Milestone 03 unit proofs; isolated match engine still consumes 44 published programmes |
| EDIE / LOD / upload / retrieval | Pass · Milestone 04 15/15 |
| Opportunity / multi-Deal / Case Workbench / assignment / EAR activity | Pass · Milestone 04 and Milestone 06 |
| CHANAKYA / employee approval | Reused Milestone 02 17/17. Live isolated OpenAI was not re-called. |
| Mission Control / Digital Intelligence | Pass |
| Digital attribution persistence | Pass · first-touch rollback restored |
| Reports reconciliation | Pass · 209 Opportunities, 9 Deals, 2 multi-Deal, conversion 7/209 = 3.3%, digital 251 / 173 / 0 linked Deals |
| Accounting / commercial | Reports keep projected / earned / invoiced / received distinct. Isolated invoiced and received remain Unavailable. |
| Auth / permissions | Unauthenticated production Mission Control redirects to login. Isolated non-admin financials remain restricted. `CATALYST_BAT_*` absent. |

## 4. Critical defects or genuine blockers

- No Hostinger staging application exists.
- Current production serving SHA is **unverified**. Hostinger and Supabase panels required login and were not opened.
- Catalyst One live surface changed since 25 December: webpack `d7c5e4141bb23e15` → `3ee24a711f3cc165`; Create Organization absent; `/create-organization` 307; Digital Lead Workbench API 401 instead of 404. COMPASS webpack `26c6955da418aa7c` and published HL v2 / HLBT v1 remain.
- Origin watched branches now `d139e765`. Last recorded automatic deployment was **ON**.
- Production database was not re-queried on 26 December. Last known outstanding additive migrations: `20261223023000_digital_lead_desk_state` and uncommitted `20261226090000_enterprise_document_master_applicability`.
- Catalyst One lint error and two server TypeScript errors remain.
- Milestone 07 remains **PARTIAL RECOVERY**. Engine-consumable is not commercially validated.
- Production freeze remains ACTIVE.

## 5. Database and production preservation assessment

Isolated certification stayed on `127.0.0.1:51081` / `c1_journey_cert`. Isolated migrate status is up to date, including the Document Master applicability migration. Journey-closure 51082 still holds 5 `JC-*` programmes. Production dump inventory still reports 18 published programmes. No production write, migrate, programme publication, or Hostinger configuration change was made.

Last known production backup: physical restore point `24 Dec 2026 16:43:40 (+0000)`, reconfirmed 25 December. PITR disabled. 26 December backup inventory is **unverified**.

## 6. Commercial lender programme validation register

See `docs/milestone-08-integrated-certification/COMMERCIAL-VALIDATION-REGISTER.md`.

## 7. Consolidated launch readiness register

See `docs/milestone-08-integrated-certification/LAUNCH-READINESS-REGISTER.md`.

## 8. Hostinger staging readiness

Gate 0, 26 December 2026 ~16:12 UTC:

| Item | Catalyst One | COMPASS |
|---|---|---|
| Hostname | `catalyst-one.rupeecatalyst.com` | `www.rupeecatalyst.com` |
| HTTPS / platform | HTTPS · `hcdn` · `hostinger` | HTTPS · `hcdn` · `hostinger` |
| Serving SHA | **unverified** | **unverified** |
| Watched branch (GitHub, not panel) | `compass-hl03-conversation-first` @ `d139e765` | `compass-hostinger-production` @ `d139e765` |
| Database | Supabase `unpjfzvlokovobxgvazo` last confirmed 25 December; not re-queried | Same |

No isolated Hostinger staging hostname is documented or reachable from this worktree. Production cannot be used for consolidated Founder BAT: it would expose production data and cannot safely host uncommitted Milestone 01–06 work, synthetic programmes, or unpublished journeys.

Minimum Founder-approved action: authorise creation of isolated Hostinger staging applications and a separate non-production database, with live communications, programme publication, campaigns, tracking, and production AI disabled.

## 9. Proposed deployment and rollback sequence

Do not execute until Founder approval of 08C / 08D.

1. Reconfirm Gate 0 from Hostinger panel: serving SHA, watched branch, auto-deploy, env, migrate-on-build false.
2. Disable automatic deployment on both production applications.
3. Take a fresh Supabase backup and record the restore point.
4. Assemble an inclusion-only release from named milestones. Exclude `M02-*`, `JC-*`, isolated OTP / email transports, and unvalidated recovered programmes.
5. Commit and push only to a **non-watched** branch.
6. Apply only authorised additive migrations, filename order, after backup.
7. Deploy staging first if created; otherwise stop.
8. Production replacement, if later authorised, Catalyst One then COMPASS from the same certified SHA.
9. Record serving SHAs. If either differs, stop.
10. Rollback: restore the previously serving Hostinger release. If an additive migrate fails, stop and restore from the fresh backup. Do not use Vercel.

## 10. Exact Founder approvals required

1. Hostinger panel access, or acceptance that serving SHA / auto-deploy / backup remain unverified.
2. Creation of isolated staging applications and a non-production database.
3. Disable production automatic deployment before any watched-branch push.
4. Named inclusion inventory for commit / push.
5. Fresh production backup before any migrate or replacement.
6. Authorised additive migrations, separately from application deploy.
7. Commercial validation of the 39 recovered programmes, including CBI / HDFC conflicts and HL/HLBT LTV.
8. Whether lint and server TypeScript exceptions must be closed before staging.
9. Later 08C / 08D, production integrations, OTP / SMS, mailbox / SMTP, tracking, campaigns, and production AI — each separately.
10. Chanakya FINAL CUTOVER remains unapproved while the freeze is ACTIVE.

## Gate 0

- Tested hostnames: `catalyst-one.rupeecatalyst.com`, `www.rupeecatalyst.com`
- Environment: production HTTPS, read-only unauthenticated probes
- Hosting: Hostinger
- Deployment branch: GitHub watched branches `d139e765`; Hostinger panel unverified
- Applicable release: **unverified**
- Database: Supabase, last confirmed 25 December
- Isolated engineering target: `127.0.0.1:3000` / `3011` / `51081`

## Final status

Local 08A technical evidence is complete with recorded exceptions. Hosted Business Acceptance and production deployment are **not ready**. Milestone 08C and 08D were not started.

## Later evidence — 08A / 08B final readiness closure, 26 December 2026

The historical results above are unchanged. Later verification supersedes selected operational facts only:

- Server TypeScript and `prefer-const` exceptions were closed. See `MILESTONE-08A-08B-FINAL-READINESS-CLOSURE.md`.
- Authenticated Hostinger panel: both production applications serve `d139e76503dbb0202682619eeeb0aa9b44e053ae`. Auto-deployment is OFF.
- Authenticated Supabase dashboard: latest physical backup `26 Dec 2026 16:43:39 (+0000)`. PITR remains disabled.
- Desk migration `20261223023000_digital_lead_desk_state` is applied on production. Document Master applicability migration remains outstanding.
- Staging is still absent. 08C / 08D remain unstarted.
