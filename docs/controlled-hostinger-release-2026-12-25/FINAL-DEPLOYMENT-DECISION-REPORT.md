# Final Hostinger Release Candidate — Deployment Decision Report

Date: 25 December 2026  
Decision: **NO-GO — DO NOT DEPLOY**  
Commit / push / migrate / Hostinger replacement: **not performed**  
Founder final clearance: **required**

Chanakya Hostinger production freeze `CO-CHANAKYA-RELEASE-FREEZE-015` remains **ACTIVE**. This report does not lift that freeze.

The inclusion-only candidate is assembled, rebuilt, and authenticated against the isolated certification database. Production identity, backup, migration compatibility, journeys, and lender programmes are now verified read-only. Live applications must not be replaced until the remaining blockers below are cleared.

## 1. Exact release candidate inventory

Candidate worktree: `C:\c1-rc-hostinger-2026-12-25`  
Base: `ad63d071727c1a2059f983b885525fd7b84fb209` on `develop/compass-saarathi-marketplace`  
Working tree `C:\c1-journey-foundation-2026-12-06` left undisturbed at HEAD `ad63d071` with 360 dirty paths.

Already committed locally, not on origin:

| Commit | Scope |
|---|---|
| `f92456aa` | Digital Lead Workbench Mandate 01 |
| `e8b13cfb` | Mandate 02 SARATHI closure |
| `8c7180af` | Saarathi unified conversation workspace |
| `682984d3` | Digital Lead Workbench operational UI |
| `ad63d071` | Interactive Lead Acquisition Dashboard |

Uncommitted inclusion copied into the candidate (45 paths):

**Authentication and onboarding**

- `server/services/auth.service.ts`
- `server/services/invitation-engine/invitation-engine.service.ts`
- `server/services/organization-onboarding.service.ts`
- `server/services/user-admin.service.ts`
- `src/app/(auth)/accept-invitation/page.tsx`
- `src/app/(auth)/create-organization/page.tsx`
- `src/app/api/activate/[token]/route.ts`
- `src/app/api/admin/users/[userId]/route.ts`
- `src/app/api/admin/users/provision/route.ts`
- `src/app/api/admin/users/route.ts`
- `src/app/api/auth/accept-invitation/route.ts`
- `src/app/api/auth/register-organization/route.ts`
- `src/app/api/enterprise-invitations/route.ts`
- `src/components/auth/accept-invitation-form.tsx`
- `src/components/auth/login-form.tsx`
- `src/components/catalyst-one/enterprise-user-management/prisma-user-admin-workspace.tsx`
- `src/middleware.ts`
- `src/services/auth.service.ts`
- `server/services/invitation-engine/internal-employee-adapter.ts`
- `server/services/invitation-engine/issue-employee-invitation.ts`
- `server/services/role-assignment-guard.ts`
- `src/constants/public-organization-registration.ts`

**Dashboard, quick actions, Digital Lead Workbench, activity / notes / assignment / follow-up, Assigned Team Member, Saarathi / customer colour segregation**

- `server/services/digital-lead-workbench/digital-lead-workbench.service.ts`
- `server/services/enterprise-activity/enterprise-activity.service.ts`
- `src/components/catalyst-one/digital-lead-workbench/digital-lead-workbench.tsx`
- `src/components/catalyst-one/directory/directory-workspace.tsx`
- `src/components/catalyst-one/lead-information/lead-information-workspace.tsx`
- `src/components/catalyst-one/my-deals/my-deals-workspace.tsx`
- `src/components/catalyst-one/tasks/enterprise-tasks-workspace.tsx`
- `src/components/catalyst-one/tasks/tasks-execution-desk.tsx`
- `src/components/catalyst-one/transaction-activity-timeline/transaction-activity-timeline.tsx`
- `src/components/catalyst-one/user-home-dashboard/lead-acquisition-kpi-section.tsx`
- `src/components/catalyst-one/user-home-dashboard/user-home-dashboard.tsx`
- `src/lib/digital-lead-workbench/lifecycle.ts`
- `src/lib/enterprise-activity-registry/api-client.ts`
- `src/lib/enterprise-activity-registry/detailed-timeline.ts`
- `src/lib/enterprise-activity-registry/session-registry.ts`
- `src/types/digital-lead-workbench.ts`
- `src/types/enterprise-activity-registry.ts`

**Product-specific published programme association, Document Center, Credit Workbench presentation**

- `src/components/catalyst-one/compass/opportunity-compass-panel.tsx`
- `src/components/catalyst-one/deal-workspace/deal-executive-header.tsx`
- `src/components/catalyst-one/document-center/document-center-workspace.tsx` — Analyze Proposal removed in the candidate only
- `src/components/catalyst-one/enterprise-credit-workspace/enterprise-credit-workspace.tsx` — `proposal=1` auto-open removed in the candidate only
- `src/components/catalyst-one/execution/deal-control-panel.tsx`
- `src/components/catalyst-one/product-programme-operations/published-programme-evidence.tsx`

**COMPASS**

Candidate COMPASS is the `ad63d071` `compass/` tree. Dirty five-product journey / landing / discovery files were not copied.

## 2. Held and excluded

**Held for Chanakya freeze clearance** — copies preserved at `C:\c1-rc-radar-freeze-hold-2026-12-25`:

- `src/components/catalyst-one/chanakya-radar/chanakya-radar-snapshot-chrome.tsx`
- `src/components/catalyst-one/chanakya-radar/chanakya-radar-visual.tsx`
- `src/components/catalyst-one/chanakya-radar/chanakya-radar-workspace.tsx`

Candidate Radar remains at HEAD. HEAD Radar still mounts `RadarPublishedProgrammeEvidence` and calls `useLivePublishedProgrammes()` with no product code. After the included hook correction, that unscoped call returns no programme, so Radar will not cite an unrelated latest programme. Radar chrome refinements themselves stay out until freeze clearance.

**Excluded and preserved in the dirty working tree**

- OpenAI Credit Intelligence / Analyze Proposal UI, WS5 proposal panel, credit-proposal analyze routes, `retrieve-authorized.ts`
- Lender mailbox / isolated inbound intelligence
- Uncertified five-product journey closure, including dirty COMPASS journey files and C1 publication / assessment files
- Synthetic records, programmes, OTP transports, email transports
- Temporary `_jc-*` scripts, `tmp-jc-sample.pdf`, BAT probe scripts
- Unrelated dirty work: ROI category admin, occupation master, `redact-pii.ts`, screenshot refreshes

HEAD already contains `/api/chanakya/credit-proposal/stream`. That committed Chanakya surface is unchanged. The excluded dirty Analyze Proposal path is absent from the candidate (`404` on local candidate smoke).

## 3. Engineering certification results

Executed against the exact candidate, not the mixed dirty tree.

| Gate | Result |
|---|---|
| Catalyst One `tsc --noEmit` | Pass |
| COMPASS `tsc --noEmit` | Pass |
| Catalyst One `tsc -p tsconfig.server.json --noEmit` | Fail — 2 errors in `chanakya-conversation.repository.ts`. Unchanged pre-existing baseline. File is not in the candidate diff. |
| Targeted ESLint on 45 candidate TS/TSX files | 0 errors, 10 warnings |
| Catalyst One production build | Pass. `NODE_ENV=production`. Isolated `51082` migrate probe `UP_TO_DATE`. `PRISMA_MIGRATE_DEPLOY_ON_BUILD` skipped. Next.js 15.5.20. 227 static pages. |
| COMPASS production build | Pass. 64 static pages. Service-worker cache version restored after build. |
| Candidate login smoke | `/login` 200; Create Organization and Accept Invitation absent; `/create-organization` 307 to `/login`; public registration GET/POST 403 `PUBLIC_ORGANIZATION_REGISTRATION_DISABLED`; Analyze Proposal and isolated inbound 404 |
| Candidate COMPASS page smoke | `/`, `/home-loan`, HLBT query URL, `/quick-compare` 200 |

Windows standalone packaging warned `EPERM` on the `.next/standalone/node_modules` symlink because the candidate used a junctioned `node_modules`. Hostinger Linux builds are the production packaging path. Local `next start` served the compiled candidate for smoke.

Reused, not re-executed:

- Refinement 03 security BAT 23/23
- Lead Acquisition Founder visual approval and 74/74
- Refinement 01 closeout: Assigned Team Member, five dashboard quick actions, activity / note / assignment / follow-up persistence
- Digital Lead Workbench UI Founder visual BAT 24 Dec
- Mandate 02 / `8c7180af` Saarathi conversation workspace
- Refinement 02 programme-association closeout, excluding the held Radar chrome pack

Authenticated candidate checks on `http://127.0.0.1:3020` against isolated `127.0.0.1:51081`:

| Check | Result |
|---|---|
| Login / me / login-again / persistence | Pass |
| Logout + refresh invalidation | Pass |
| Dashboard and Digital Lead Workbench pages with session cookie | Pass |
| Workbench counts, reload, activity | Pass |
| Published lender programmes | Pass |
| Public registration denied | Pass |
| Superadmin login | Pass |

Authenticated production checks on `https://catalyst-one.rupeecatalyst.com` used the designated BAT secrets from existing authorised local storage. Credentials were not printed.

| Check | Result |
|---|---|
| Login / me / login-again / persistence | Pass |
| Logout + refresh invalidation | Pass |
| Activity | Pass |
| Published lender programmes | Pass · 18 active programmes preserved |
| Digital Lead Workbench API | 404 on the currently serving SHA, which does not contain that route |

Candidate COMPASS on isolated data is not production inventory. Isolated COMPASS showed Home Loan v3, HLBT v3, and Personal Loan published. Production remains Home Loan v2 and HLBT v1.

## 4. Production identity — Gate 0

Probes: 25 December 2026, 10:54 UTC. Shared Hostinger boundary. Read-only. Hostinger panel reconfirmed at 16:30 IST.

| Item | Catalyst One | COMPASS |
|---|---|---|
| Effective hostname | `catalyst-one.rupeecatalyst.com` | `www.rupeecatalyst.com` |
| Apex alias | — | `rupeecatalyst.com` 200, Hostinger |
| Hosting platform | Hostinger (`server: hcdn`, `platform: hostinger`) | Hostinger (`server: hcdn`, `platform: hostinger`) |
| Environment | production HTTPS | production HTTPS |
| Serving Git SHA | `fe12f288479f25ad604f151d179632a51f7700d9` | `fe12f288479f25ad604f151d179632a51f7700d9` |
| Serving-SHA evidence | Hostinger Deployments panel, GitHub commit, 22 Dec 2026 Completed/Current | Same commit on Hostinger COMPASS deployments |
| Asset fingerprint | CSS `15730e9f7c5c55ef`; webpack `d7c5e4141bb23e15` | CSS `15730e9f7c5c55ef` / `327ed0394e8c1837`; webpack `26c6955da418aa7c` |
| Hostinger watched branch | `compass-hl03-conversation-first` | `compass-hostinger-production` |
| GitHub repository | `rupeecatalyst-ui/compass` | `rupeecatalyst-ui/compass` |
| Automatic deployment | **ON** | **ON** |
| Node / root | 22.x · `./` | 24.x · `compass` |
| Database target | Supabase project `unpjfzvlokovobxgvazo` · RCLIP Production · main PRODUCTION · Healthy | Same project |
| Partner health | 200, `persistence: prisma` | — |

Live surfaces still show the pre-release auth state: Catalyst One `/login` contains Create Organization and Accept Invitation; `/create-organization` returns 200.

Local Git `ad63d071` is not the deployed release. Public HTML/JS still contain no 40-char SHA; Hostinger panel plus GitHub established the serving SHA.

`PRISMA_MIGRATE_DEPLOY_ON_BUILD` is present on the Catalyst One Hostinger environment and is **false**. It must stay false.

## 5. Production programme and journey inventory

Read-only COMPASS APIs on `https://www.rupeecatalyst.com`:

| Product | Published config |
|---|---|
| Home Loan (`home_loan` / `home-loan`) | 200 · journeyVersion **2** · OTP off · Advantage on |
| Home Loan Balance Transfer (`home-loan-balance-transfer`) | 200 · journeyVersion **1** · OTP off · Advantage on |
| Personal Loan, LAP, Business Loan, Education Loan, Working Capital | unpublished (`503`) |
| `/home-loan` and `/home-loan?product=home-loan-balance-transfer` | 200 |
| `/quick-compare` | 200 · Loan Fitness Check |
| `/api/journey/lenders?q=HDFC` | HDFC Bank, HDFC Credila |

Production `enterprise_product_journey_versions` read-only inventory:

| Product | Version | Lifecycle |
|---|---|---|
| `home_loan` | 1 | superseded |
| `home_loan` | 2 | published |
| `home_loan_bt` | 1 | published |

This matches the live COMPASS APIs. This release candidate does not publish, replace, or retarget those journeys.

Authenticated production programme inventory, not mutated:

| Product code | Active published programmes |
|---|---|
| `HOME_LOAN` | 7 |
| `HOME-LOAN` | 2 |
| `HOME_LOAN_BT` | 9 |
| Total | 18 |

## 6. Migrations

| Item | Status |
|---|---|
| Candidate Prisma schema / migrations | Unchanged from HEAD. Latest folder `20261223023000_digital_lead_desk_state`. |
| Isolated candidate migrate probe | `UP_TO_DATE` on isolated `127.0.0.1:51081` · 97 applied · latest `20261223023000_digital_lead_desk_state` |
| Production applied migrations | **96** finished · reconfirmed 25 Dec 2026 16:29 IST |
| Production latest applied | `20261220143000_compass_quick_compare` · finished `2026-12-22 04:01:01 UTC` |
| Production SHA migration folders | 96, matching applied production count |
| Candidate migration folders | 97 |
| Outstanding additive migration | `20261223023000_digital_lead_desk_state` |
| Production `digital_lead_desk_states` | **Absent** |
| Production `_prisma_migrations` row for desk migration | **Absent** |
| Destructive operations | None proposed |
| `PRISMA_MIGRATE_DEPLOY_ON_BUILD` | **false** on Catalyst One Hostinger; must remain false |

Digital Lead Workbench persistence requires `digital_lead_desk_states`, with foreign key to `organizations`. The table is absent on production. Workbench go-live needs a separately authorised additive migrate after a fresh backup. No production migrate was executed.

The currently serving SHA does not contain the Digital Lead Workbench API, so the missing table does not break the live application today. Replacing the live Catalyst One application before that additive migrate would leave workbench persistence unable to write desk state.

## 7. Backup and rollback readiness

| Item | Status |
|---|---|
| Production project | `unpjfzvlokovobxgvazo` · Catalyst One Platform · Healthy |
| Latest physical restore point | `24 Dec 2026 16:43:40 (+0000)` · reconfirmed 25 Dec 2026 16:26 IST |
| Backup schedule | Daily physical backups around midnight of the project region |
| PITR | Disabled · add-on not enabled · reconfirmed |
| Hostinger rollback markers | Serving SHA `fe12f288479f25ad604f151d179632a51f7700d9` on both applications |
| Rollback plan | Restore the previously serving Hostinger release for the failed application. Do not use Vercel. If an additive migrate fails, stop and restore from the fresh backup. Do not delete Hostinger rollback history. |

A recoverable backup exists. A fresh backup must still be taken immediately before any authorised migrate or live replacement.

## 8. Proposed Git commits — after clearance only

Do not commit from the dirty working tree. Commit from the candidate inventory only.

1. **M1** — Authentication and onboarding security closure.  
2. **M2** — Dashboard, quick actions, Digital Lead Workbench, activity / notes / assignment / follow-up.  
3. **M3** — Product-bound programme association and Document Center / Credit Workbench presentation, with Analyze Proposal excluded.  
4. **M4** — Push `f92456aa` … `ad63d071` plus M1–M3 to a **non-watched** release branch only.

Do not include Radar freeze-hold files unless Founder clearance of `CO-CHANAKYA-RELEASE-FREEZE-015` names those files.

Do not push `main`, `compass-hl03-conversation-first`, or `compass-hostinger-production` until automatic deployment is confirmed off.

## 9. Deployment sequence — after clearance only

1. Founder names included milestones and confirms Credit Intelligence, mailbox intelligence, five-product journeys, and Radar remain out unless separately cleared.  
2. Reconfirm Gate 0, including Hostinger serving SHA and watched branches.  
3. Take a fresh Supabase backup and record the restore-point timestamp.  
4. Read production migrate status and `digital_lead_desk_states` without modifying records.  
5. Confirm or disable automatic deployment on both Hostinger applications.  
6. If required additive migrations are outstanding, apply only those files, in filename order, with migrate-on-build false.  
7. Confirm currently serving releases still operate after any additive migration.  
8. Fast-forward watched branches only while automatic deployment is off.  
9. Manually redeploy Catalyst One, then COMPASS, from the same certified SHA.  
10. Record serving SHAs. If either differs, stop.  
11. Run post-deployment BAT. Keep automatic deployment off until Founder confirmation.

Do not publish journeys, upload programmes, enable OTP, install OpenAI keys, or activate mailbox ingestion.

## 10. Outstanding blockers

Genuine remaining blockers:

1. Explicit final Founder clearance to commit, push, migrate, or replace either live application.  
2. Automatic deployment is **ON** on both Hostinger applications. Do not push `compass-hl03-conversation-first` or `compass-hostinger-production` until automatic deployment is off.  
3. Production is missing additive migration `20261223023000_digital_lead_desk_state`. `digital_lead_desk_states` is absent. Candidate Digital Lead Workbench persistence cannot go live until that migrate is separately authorised after a fresh backup.  
4. Chanakya freeze remains active. Radar refinements stay held.

Resolved this resume: Hostinger serving SHA / branches / auto-deploy identity; `PRISMA_MIGRATE_DEPLOY_ON_BUILD=false`; Supabase project, backup, migrations, journeys; designated BAT secrets from authorised local storage; inclusion-only candidate authenticated workflow checks.

No additional feature development was undertaken.

## 11. Chanakya freeze clearance requirements

`CO-CHANAKYA-RELEASE-FREEZE-015` remains ACTIVE.

To include the held Radar refinements, Founder / Product Owner must explicitly:

1. Clear those three Radar files for this Hostinger release, or  
2. Approve FINAL CUTOVER for Chanakya-related production replacement.

Until that named clearance, the candidate stays without Radar chrome changes. Programme-association inclusion is limited to non-Radar callers plus the shared hook. HEAD Radar remains in the candidate and will not cite an unscoped latest programme.

---

## Business & Functional Certification Report

### Development

- Build Status: ✅ candidate Catalyst One and COMPASS production builds
- TypeScript Status: ✅ app `tsc`; ⚠️ server `tsc` unchanged baseline fail
- Lint Status: ✅ 0 errors on candidate files
- Smoke Test Status: ✅ candidate login / registration closure / COMPASS public pages
- Verify Script Status: ⚠️ reused prior isolated BAT; not a Business Certification

### E2E Business Scenario

- Scenario ID: HOSTINGER-RC-2026-12-25
- Scenario Pack path: `docs/controlled-hostinger-release-2026-12-25/FINAL-DEPLOYMENT-DECISION-REPORT.md`
- Live run Status: ⏸️ Blocked (ops) — Founder clearance, automatic deployment ON, outstanding additive desk migration
- Environment URL: `https://catalyst-one.rupeecatalyst.com` · `https://www.rupeecatalyst.com` · candidate `http://127.0.0.1:3020` / `http://127.0.0.1:3021`
- Related domains covered: auth closure, dashboard / workbench inclusion, programme association, journey preservation, exclusion of Analyze Proposal
- Evidence: Hostinger panel SHA/branch/auto-deploy; Supabase SQL migrate/journey inventory; authenticated candidate checks on isolated 51081; authenticated production login/logout/programme checks

### Git

- Branch: `develop/compass-saarathi-marketplace`
- Commit Status: ⏸️ Not authorised
- Working tree: dirty source preserved; candidate assembled separately

### Production identity (Gate 0)

- Tested hostname: `catalyst-one.rupeecatalyst.com` · `www.rupeecatalyst.com`
- Environment: production
- Hosting platform: Hostinger
- Deployment branch: `compass-hl03-conversation-first` · `compass-hostinger-production`
- Applicable release: `fe12f288479f25ad604f151d179632a51f7700d9`
- Deployed-release evidence: Hostinger Deployments panel and GitHub commit; public HTML/JS contained no Git SHA
- Database target: Supabase `unpjfzvlokovobxgvazo`
- Execution timestamp: 2026-12-25T11:01:00Z
- Test results: production identity, backup, migrations, journeys, programmes, and authenticated candidate checks verified; deploy remains unauthorised
- Unresolved blockers: listed in §10

### Deployment

- Deployment Status: not authorised
- Tested URL: `https://catalyst-one.rupeecatalyst.com` · `https://www.rupeecatalyst.com`

### Authentication

Authentication: ✅ Unchanged

### Implementation Summary

- Changed: inclusion-only candidate assembled and rebuilt; production verified read-only; no production mutation
- Files modified: candidate worktree only, plus this report
- Architectural decisions: Radar held for freeze; Analyze Proposal stripped from candidate Document Center / Credit Workbench; COMPASS stays at committed tree
- Completed: candidate inventory, rebuild, authenticated candidate checks, production identity, backup, migrations, journeys, programmes, migrate-on-build false
- Partially Completed: None
- Pending: Founder clearance; disable automatic deployment; authorised additive desk migrate after fresh backup

### Final Status

🔴 NO-GO — Do not deploy. Remaining blockers are listed in §10.
