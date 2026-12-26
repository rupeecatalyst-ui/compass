# Controlled Hostinger Release Readiness Report

Date: 25 December 2026  
Branch: `develop/compass-saarathi-marketplace`  
Local HEAD: `ad63d071727c1a2059f983b885525fd7b84fb209`  
Remote watched / develop SHA: `fe12f288479f25ad604f151d179632a51f7700d9`  
Commit / push / deploy: **not performed**  
Founder clearance: **required before any Git or Hostinger change**

Chanakya Hostinger production freeze `CO-CHANAKYA-RELEASE-FREEZE-015` remains active.

This report prepares a controlled release. It does not authorise commit, push, migration, publication, or replacement of the live Hostinger applications.

## 1. Gate 0 — current production identity

Read-only probes used the shared Hostinger boundary. Production databases, Hostinger panel, and authenticated production sessions were not opened.

| Item | Catalyst One | COMPASS |
|---|---|---|
| Effective hostname | `catalyst-one.rupeecatalyst.com` | `www.rupeecatalyst.com` |
| Hosting platform | Hostinger (`server: hcdn`) | Hostinger (`server: hcdn`) |
| Environment | production | production |
| HTTPS | yes | yes |
| Deployment branch | unverified (Hostinger panel not opened) | unverified |
| Last documented watched branch (21 Dec) | `compass-hl03-conversation-first` | `compass-hostinger-production` |
| Serving Git SHA | **unverified** | **unverified** |
| Asset fingerprint | CSS `15730e9f7c5c55ef`; webpack `d7c5e4141bb23e15` | CSS `15730e9f7c5c55ef` / `327ed0394e8c1837`; webpack `26c6955da418aa7c` |
| Database target | Supabase (policy). Production DB not queried | Same project |
| Execution timestamp | 2026-12-25T10:02:03Z | 2026-12-25T10:02:04Z |

Observed live surfaces:

- Catalyst One `/login` returns 200 and still contains **Create Organization** and **Accept Invitation**.
- Catalyst One `/create-organization` returns 200.
- COMPASS published journeys: Home Loan **v2** and Home Loan Balance Transfer **v1**, both OTP off, Advantage on.
- Personal Loan, LAP, Unsecured Business Loan, Education Loan, and Working Capital published-journey config currently report unpublished.
- COMPASS `/quick-compare` returns 200, title **Loan Fitness Check | COMPASS**.

The local Git commit is not the deployed release.

## 2. Release inventory — 23 to 25 December

Working tree at preparation: local branch is **5 commits ahead** of origin; origin is not behind. Uncommitted work from 24–25 December remains dirty. Prisma schema and migrations have **no uncommitted diff**.

### 2.1 Already committed locally, not on origin

| Commit | Date | Scope | Isolated status |
|---|---|---|---|
| `f92456aa` | 23 Dec | Digital Lead Workbench Mandate 01 | Previously certified locally |
| `e8b13cfb` | 24 Dec | Mandate 02 SARATHI closure | Isolated conversation BAT pass; live OpenAI pending |
| `8c7180af` | 24 Dec | SARATHI unified conversation workspace | Founder-approved preservation commit |
| `682984d3` | 24 Dec | Digital Lead Workbench operational UI | Founder visual BAT approved 24 Dec |
| `ad63d071` | 24 Dec | Interactive Lead Acquisition Dashboard | Founder visual BAT approved 24 Dec; BAT 74/74 |

These five commits are **candidates for inclusion** after Founder clearance. They are not on the remote.

### 2.2 Completed isolated work, Founder review pending — proposed for this release

These items passed isolated BAT. They are not Business Certified.

| Capability | Evidence | Isolated result | Release posture |
|---|---|---|---|
| Authentication and onboarding security | `docs/refinement-03-auth-onboarding-security/` | 23/23 security BAT pass | **Propose include.** Production login still exposes public organisation and invitation entry. |
| User Home Dashboard and Lead Acquisition | `docs/lead-acquisition-dashboard/` | Founder visual approved; 74/74 | **Propose include** (already in `ad63d071`) |
| Dashboard quick-action navigation | `docs/refinement-01-dashboard-workbench/` | Closeout pass after recovered interruptions | **Propose include** |
| Digital Lead Workbench and Case Actions | `docs/digital-lead-workbench-case-actions/` · Refinement 01 | Isolated operational BAT pass | **Propose include** |
| Activity, notes, assignment, follow-up persistence | Refinement 01 closeout | Unique saved text survived reload and linked records | **Propose include** |
| Chanakya Radar refinements | `docs/refinement-02-radar-opportunity/` | Closeout BAT pass | **Propose include**, subject to Chanakya freeze clearance |
| Opportunity Workspace, Document Center, Credit Workbench programme cards | Refinement 02 | Unrelated latest-programme cards removed | **Propose include** |
| Product-programme association correction | Refinement 02 | Five launch products no longer cite an unrelated programme | **Propose include** |
| Saarathi unified conversation workspace | Commit `8c7180af` | Preservation commit present | **Propose include** the committed workspace. Keep live OpenAI inactive. |

### 2.3 Partially completed

| Capability | Status | Why partial |
|---|---|---|
| COMPASS five-product customer journeys | Isolated walks exist; C1 retrieval BAT incomplete | Founder visual acceptance pending. Production currently publishes only HL v2 and HLBT v1. Isolated configs used synthetic programmes and journey v3. |
| COMPASS HLBT assessment display in Opportunity Workspace | API overlay corrected; UI recertification incomplete after localhost cache/restart | Do not treat as production-certified |
| Credit Workbench proposal workspace UI | Isolated WS5 BAT pass | Live OpenAI and live mailbox uncertified |
| Deal header programme cards | Code corrected | Isolated DB had no Deals, so live Deal exercise did not occur |
| Saarathi live model | Isolated deterministic BAT pass | Isolated OpenAI credential absent; production key not installed by this preparation |

### 2.4 Uncertified — exclude from this release

| Capability | Reason |
|---|---|
| OpenAI Credit Intelligence | Founder directive: remain disabled until live certification and Founder authorisation. Analyze is **not** isolated-gated. If a production OpenAI key is present, Analyze can call OpenAI. |
| Lender mailbox intelligence | Isolated synthetic inbound only. Live mailbox not authorised. |
| Five-product journey publication or replacement | Incomplete / synthetic isolated configs must not replace approved production HL v2 and HLBT v1 journeys. PL / LAP / UBL remain unpublished on production. |
| Isolated OTP transport, AI test doubles, synthetic email | Must stay off in production. Isolated OTP is ignored when `NODE_ENV=production`. |
| Isolated seed scripts, `JC-*` programmes, synthetic customers | Never copy isolated fixture data into production. |
| Education Loan and Working Capital launch | Out of mandate. Production journeys unpublished. Landing pages currently return 200 as marketing surfaces only. |
| Temporary `_jc-*` scripts, `tmp-jc-sample.pdf`, BAT probe scripts | Local certification tools. Not a production release payload. |

## 3. Production protection

This preparation did **not**:

- replace the production database
- upload synthetic lender programmes or customers
- overwrite published lender policies, interest rates, Advantage schedules, or approved journeys
- reset production authentication, credentials, or organisation configuration
- enable isolated OTP, AI doubles, or synthetic email in production
- run destructive database operations
- commit, push, migrate production, or deploy

Isolated databases `127.0.0.1:51081` and `127.0.0.1:51082` were left intact. Production remains authoritative.

## 4. Integrated engineering certification

Review servers on 3010/3011 were stopped only for the duration of TypeScript and production builds, because free RAM had fallen to 0.6 GB. Isolated Postgres listeners stayed up.

| Gate | Result | Baseline comparison |
|---|---|---|
| Catalyst One `tsc --noEmit` | Pass | Same as Mandate 02 / Lead Acquisition baseline |
| COMPASS `tsc --noEmit` | Pass | Same as Mandate 02 baseline |
| Catalyst One `tsc -p tsconfig.server.json --noEmit` | Fail — 2 errors in `server/repositories/chanakya-conversation/chanakya-conversation.repository.ts` | **Unchanged pre-existing** Json typing failure recorded on 24 Dec Mandate 02. File is not part of the 24–25 Dec dirty set. |
| Targeted ESLint on 117 changed TS/TSX files | 0 errors, 13 warnings | No new errors versus prior targeted lint passes |
| Catalyst One production build | Pass after `NODE_ENV=production`. First attempt failed because `.env.local` sets `NODE_ENV=development`. Prisma probe `UP_TO_DATE` on isolated `51082`. Migrate-on-build skipped. Next.js 15.5.20. 228 static pages. | Overnight isolated build had been deferred |
| COMPASS production build | Pass. 64 static pages. | Prior isolated COMPASS builds had passed |

These engineering gates were executed against the **mixed dirty tree**, including excluded Credit Intelligence routes. They prove the current tree compiles. They do **not** certify a cleaned release candidate. After Founder clearance, assemble the inclusion-only candidate and rebuild before Hostinger replacement.

Authentication / RBAC and critical workflow regression reused prior isolated BAT:

- Refinement 03 security BAT 23/23
- Lead Acquisition 74/74
- Refinement 01 closeout unique activity / note / reload / linked records
- Refinement 02 programme-association closeout
- Digital Lead Workbench UI / RBAC / mobile packs from 24 Dec

Unchanged packs were not re-executed. Production authenticated BAT was not started.

## 5. Database compatibility and migrations

| Item | Assessment |
|---|---|
| Uncommitted Prisma diff | None |
| Latest repo migration | `20261223023000_digital_lead_desk_state` (additive workbench overlay) |
| Isolated `51082` migrate status during C1 build | `UP_TO_DATE` |
| Production latest applied migration | **Unverified** in this preparation. Last recorded production value on 21 Dec was `20261203160000_r06_commercial_accounting`. |
| Candidate additive migrations after that checkpoint | ROI category (2), ROI profile coverage, commercial scoring, enterprise engine tasks, COMPASS Quick Compare, Digital Lead desk state |
| Destructive operations | None proposed |
| `PRISMA_MIGRATE_DEPLOY_ON_BUILD` | Must remain false on Hostinger. Authorised path is a separate migrate after backup. |

Digital Lead Workbench persistence depends on `digital_lead_desk_states`. If that table is absent in production, the workbench release cannot go live until the additive migration is separately approved and applied.

Invitation engine tables already exist in committed history (`20260731180000_co_inv_001_enterprise_invitation_engine`). Auth closure reuses them.

No production `prisma migrate deploy` was attempted.

## 6. Environment variables and feature switches

Hostinger values were not read. Local isolated names only:

| Switch | Isolated local state | Production requirement |
|---|---|---|
| `COMPASS_OTP_ENABLED` | false | Keep current production OTP policy. Do not enable isolated OTP. Published HL / HLBT currently report OTP off. |
| `COMPASS_OTP_TEST_TRANSPORT` | used only on isolated review processes | Must be unset. Ignored when `NODE_ENV=production`. |
| `INBOUND_EMAIL_ENABLED` | false locally | Keep production inbound policy unchanged unless separately authorised. Synthetic inbound is isolated-DB gated. |
| `OPENAI_API_KEY` / Quick Compare keys | absent on isolated review | Do not install or activate live Credit Intelligence. Do not copy isolated keys. |
| `DEMO_AUTH_ENABLED` / `CATALYST_DEMO_SEEDS_ENABLED` | false | Remain false |
| `PRISMA_MIGRATE_DEPLOY_ON_BUILD` | false | Remain false |
| `PUBLIC_ORGANIZATION_REGISTRATION_ENABLED` | code constant false | Remains closed |

COMPASS production OTP and SMTP were not changed.

## 7. Exact release file inventory

### 7.1 Propose include — authentication and onboarding

Modified:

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

Untracked:

- `server/services/invitation-engine/internal-employee-adapter.ts`
- `server/services/invitation-engine/issue-employee-invitation.ts`
- `server/services/role-assignment-guard.ts`
- `src/constants/public-organization-registration.ts`

### 7.2 Propose include — dashboard, workbench, activity, assignment, follow-up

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

Plus the five local commits listed in §2.1.

### 7.3 Propose include — Radar, Opportunity, Document Center, Credit Workbench, programme association

- `src/components/catalyst-one/chanakya-radar/chanakya-radar-snapshot-chrome.tsx`
- `src/components/catalyst-one/chanakya-radar/chanakya-radar-visual.tsx`
- `src/components/catalyst-one/chanakya-radar/chanakya-radar-workspace.tsx`
- `src/components/catalyst-one/compass/opportunity-compass-panel.tsx`
- `src/components/catalyst-one/deal-workspace/deal-executive-header.tsx`
- `src/components/catalyst-one/document-center/document-center-workspace.tsx` — **only if** Analyze Proposal hunks are removed or the Credit Intelligence UI is excluded
- `src/components/catalyst-one/enterprise-credit-workspace/enterprise-credit-workspace.tsx` — same exclusion condition
- `src/components/catalyst-one/execution/deal-control-panel.tsx`
- `src/components/catalyst-one/product-programme-operations/published-programme-evidence.tsx`

`document-center-workspace.tsx` currently also contains Analyze Proposal. That hunk belongs to excluded Credit Intelligence.

### 7.4 Preserve, do not fold silently into this release

Unrelated or adjacent dirty work, retained in the working tree:

- `src/components/catalyst-one/admin/roi-category-configuration-workspace.tsx`
- `src/constants/administration-console.ts`
- `src/constants/enterprise-contact-master/masters.ts`
- `src/lib/chanakya-enterprise-read-context/redact-pii.ts`
- Screenshot refreshes under `docs/digital-lead-workbench-ui-refinement/` and `docs/t1048u-digital-lead-workbench/`
- BAT / probe scripts

### 7.5 Exclude — Credit Intelligence and mailbox

- `src/types/credit-proposal-workspace.ts`
- `src/lib/credit-proposal-workspace/*`
- `src/lib/chanakya-document-intelligence/retrieve-authorized.ts` (WS5 binary retrieval)
- `server/services/credit-proposal-workspace/credit-proposal-workspace.service.ts`
- `server/services/enterprise-inbound-email/inbound-email-ingestion.service.ts` synthetic ingest
- `src/app/api/enterprise-opportunities/[opportunityId]/credit-proposal/**`
- `src/app/api/credit-intelligence/isolated-inbound/route.ts`
- `src/components/catalyst-one/enterprise-credit-workspace/ecw-proposal-generation-panel.tsx`
- Analyze Proposal UI in Document Center
- `scripts/workstream-05-credit-intelligence-*.mjs`

### 7.6 Exclude — five-product journey closure and synthetic launch

All dirty COMPASS journey / landing / discovery files, including:

- `compass/src/app/api/journey/config/route.ts`
- `compass/src/app/api/journey/start/route.ts`
- `compass/src/app/home-loan/page.tsx`
- `compass/src/components/home-loan-experience/**`
- `compass/src/components/product-experience/**`
- `compass/src/config/*landing.ts` and Home Loan discovery configs
- `compass/src/lib/journey-config.ts`
- `compass/src/lib/catalyst-one-gateway/server.ts`
- `compass/src/services/catalyst-one/client.ts`
- `src/lib/product-journey/publication.ts`
- `src/lib/product-journey/home-loan-v2-draft.ts`
- `src/lib/governed-customer-questionnaire/*execute.ts`
- `src/lib/governed-customer-questionnaire/published-card-commercials.ts`
- `src/lib/home-loan-recommendation/bt-assessment-display.ts`
- `src/lib/home-loan-recommendation/hlbt-journey-proof.ts`
- `src/lib/unsecured-business-loan-assessment/calculate.ts`
- `src/lib/compass-customer-gateway/recommendation-history.ts`
- `server/services/compass-customer-gateway/**`
- `src/app/api/compass/journey/config/route.ts`
- `src/app/api/opportunities/[opportunityId]/compass-assessment/route.ts`
- `src/components/catalyst-one/opportunity-workspace/workspace-compass-assessment-panel.tsx`
- `scripts/seed-journey-closure-isolated.ts`
- `scripts/_jc-*`
- `tmp-jc-sample.pdf`

Committed Saarathi conversation (`8c7180af`) is separate from this uncertified journey-closure set.

## 8. Git milestone plan

Execute only after Founder clearance. Do not push watched Hostinger branches while automatic deployment may be on.

1. **M0 — Preserve current dirty exclusions.** Leave Credit Intelligence, five-product journey closure, temp scripts, and unrelated dirty files uncommitted.
2. **M1 — Auth and onboarding security.** Invitation, public registration closure, privilege guard.
3. **M2 — Dashboard, quick actions, Digital Lead Workbench, activity / notes / assignment / follow-up.**
4. **M3 — Radar chrome and product-bound programme association**, with Credit Intelligence UI removed from Document Center / Credit Workbench.
5. **M4 — Push the five existing local commits plus M1–M3 to a non-watched release branch only.** Do not push `main`, `compass-hl03-conversation-first`, or `compass-hostinger-production` until automatic deployment is confirmed off.
6. **Hold.** Five-product journeys, Credit Intelligence, live OpenAI, and mailbox intelligence remain uncommitted for this release.

## 9. Backup and rollback plan

Before any production change:

1. Reconfirm Gate 0, including Hostinger serving SHA and watched branches.
2. Take a fresh Supabase backup of the production project and record the restore-point timestamp. PITR was recorded disabled on 21 Dec; daily physical backup was the recovery path. Current backup inventory is **unverified**.
3. Record current Hostinger deployment IDs and asset fingerprints in §1 as rollback markers.
4. If deploy fails: restore the previously serving Hostinger release for the failed application. Do not use Vercel. Do not apply speculative production fixes.
5. If an additive migration fails: stop. Restore from the fresh backup. Do not continue application cutover.
6. Do not delete Hostinger rollback history.

Last recorded 21 Dec serving SHAs (`8f9dc40a` / `286b77b2`) are historical only. Current serving SHA is unverified and must be re-read from Hostinger after clearance.

## 10. Hostinger staging

No separate Hostinger staging application for Catalyst One or COMPASS is documented or available in this worktree. Creating one would be a Hostinger change and was not authorised.

Founder review remains on isolated localhost. Isolated review servers were stopped for builds and can be restored on `127.0.0.1:3010` / `3011` against `51082` without touching production.

## 11. Hostinger deployment sequence — after clearance only

1. Founder names the included milestones and confirms Credit Intelligence and five-product journeys stay out.
2. Assemble an inclusion-only candidate. Rebuild C1 and COMPASS. Reconfirm engineering gates.
3. Gate 0 on both approved hostnames, including serving SHA.
4. Fresh production backup.
5. Confirm or disable automatic deployment on both Hostinger applications.
6. If workbench / dashboard require `digital_lead_desk_states` and the table is absent, apply only the approved additive migrations, in filename order, with `PRISMA_MIGRATE_DEPLOY_ON_BUILD` false.
7. Confirm currently serving releases still operate after any additive migration.
8. Fast-forward watched branches only while automatic deployment is off.
9. Manually redeploy Catalyst One, then COMPASS, from the same certified SHA.
10. Record serving SHAs. If either differs, stop.
11. Run post-deployment BAT below. Keep automatic deployment off until Founder confirmation.

Do not publish journeys, upload programmes, enable OTP, install OpenAI keys, or activate mailbox ingestion as part of this sequence.

## 12. Post-deployment business acceptance test plan

HTTP 200 is not acceptance. After both applications serve the certified SHA:

1. Administrator sign-in, sign-out, and sign-in again.
2. Login no longer offers Create Organization or Accept Invitation.
3. Direct `/create-organization` returns to login. Public registration API remains denied.
4. Invitation acceptance requires a token and cannot be replayed.
5. User Home Digital / Offline cards and date filters match drawer rows.
6. Quick actions open New Contact, New Deal, pending Tasks, scoped My Deals, and Documents.
7. Digital Lead Workbench opens a lead, saves activity / note / assignment / follow-up, and restores the same lead after reload.
8. Radar loads, refresh works, Operational Vector / Concern / Trend remain, and no unrelated programme card appears.
9. Document Center and Credit Workbench show product-correct checklists and **do not** show Analyze Proposal.
10. Existing Home Loan v2 and Home Loan Balance Transfer v1 published journeys still resolve. Personal Loan, LAP, and Unsecured Business Loan remain unpublished unless a later Founder publication approval exists.
11. Existing production documents remain readable. No synthetic customer is created.
12. Credit Intelligence routes are absent or return denied. Isolated inbound remains unavailable.
13. Record the Git SHA each Hostinger application is actually serving.

## 13. What is ready, excluded, and blocked

**Ready for Founder review, not for silent deploy**

- Isolated engineering gates on the current tree, with the server `tsc` baseline exception
- Auth / onboarding security closure
- Dashboard, Lead Acquisition, quick actions, Digital Lead Workbench, activity persistence
- Radar and product-programme association corrections
- Committed Saarathi unified conversation workspace, with live OpenAI remaining inactive

**Excluded from this release**

- OpenAI Credit Intelligence and lender mailbox intelligence
- Five-product journey publication or replacement of production HL v2 / HLBT v1
- Synthetic programmes, customers, isolated OTP, AI doubles, synthetic email
- Education Loan and Working Capital launch
- Temporary certification scripts and screenshots-only noise

**Genuine blockers requiring Founder intervention**

1. Explicit Founder clearance to commit, push, and replace the live Hostinger applications.
2. Chanakya Hostinger freeze remains active; Radar inclusion needs that clearance.
3. Current production serving Git SHA, watched branches, automatic-deployment state, and Hostinger environment values are unverified.
4. Fresh production backup / restore point is unverified. Deploy must not start without it.
5. Production migration status is unverified. Workbench desk-state table presence is unverified.
6. No Hostinger staging environment is available.
7. Inclusion-only candidate has not yet been assembled; current builds used the mixed dirty tree.
8. Credit Intelligence Analyze is not production-disabled in code. Those files must stay out of the candidate.

Awaiting Founder clearance. No commit, push, or Hostinger replacement has been performed.
