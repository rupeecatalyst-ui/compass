# Milestone 08A / 08B — Final Readiness Closure

Date: 26 December 2026  
Production freeze: **ACTIVE**  
CHANAKYA final cutover: **unapproved**  
08C / 08D: **not started**  
Commit / push / deploy / production migrate / provisioning: **not performed**

This closure does not repeat the integrated certification exercise. Historical 08A results remain in `MILESTONE-08-COMPLETION-REPORT.md`. Later verified evidence is recorded here.

## A. Development preservation and recoverability

- Local HEAD: `ad63d071727c1a2059f983b885525fd7b84fb209` on `develop/compass-saarathi-marketplace`
- Recoverable copy: `C:\Users\Rahul Kapoor\AppData\Local\c1-journey-cert\preservation\m08-working-tree-2026-12-26\`
- Recorded files: `HEAD.txt`, `HEAD-CLOSURE.txt`, `INVENTORY.txt`, `INVENTORY-2026-12-26-CLOSURE.txt`, `CLASSIFICATION-REFINED.tsv`
- Porcelain without untracked expansion: 569 paths. Missing from the preservation copy after refresh: 0
- Exception-fix files hash-match the preservation copy
- `.env.local` files are gitignored and were excluded from the release inventory
- No pull, merge, rebase, reset, checkout, stash, clean, commit, or push was performed

## B. Local versus remote reconciliation

Remote watched branches, `develop/compass-saarathi-marketplace`, and `release/hostinger-2026-12-25` are `d139e76503dbb0202682619eeeb0aa9b44e053ae`. Local HEAD is the merge-base and has no unique commits. Unique local work is uncommitted.

Remote-only commits already serving production:

- `4cfdd04d` close public organisation registration
- `78969e9e` dashboard / Digital Lead Workbench / Saarathi presentation
- `d139e765` bind published lender programmes to the selected product

51 remote-changed files overlap the dirty tree. Git-filtered hashes: 48 match remote; 3 carry later local milestone work:

- `server/services/digital-lead-workbench/digital-lead-workbench.service.ts` — 05A attribution
- `src/components/catalyst-one/document-center/document-center-workspace.tsx` — Document Master LOD
- `src/components/catalyst-one/enterprise-credit-workspace/enterprise-credit-workspace.tsx` — proposal auto-open

Inclusion-only plan: assemble from remote `d139e765` plus approved local Milestone 01–06 overlay. Keep the 48 matching remote-certified files. Keep the 3 later local files. Do not discard remote production commits. Do not blind-pull onto the dirty tree.

## C. Engineering exception closure

Three evidence gates:

1. **SSOT.** Persistence and marketing freeze behaviour stay on existing repositories / engines.
2. **Root cause.** Prisma Json write rejected `ChanakyaDurableSessionRecord.metadata` because `ChanakyaCreditProposalDraft` has no string index signature. `scan` at freeze-audience line 112 is never reassigned.
3. **Change.** Cast only at the Prisma write boundary. First `scan` is `const`. Second `let scan` remains because it is assigned in `try`.

| Gate | Result |
|---|---|
| `tsc -p tsconfig.server.json --noEmit` | Pass |
| `tsc --noEmit` | Pass |
| `next lint` | Pass · warnings only · no `prefer-const` error |
| `next lint --file src/lib/enterprise-marketing-engine/freeze-audience.ts` | Pass |
| `node --import tsx scripts/co-marketing-audience-snapshot-uat-verify.mjs` | Pass |

Full safe rebuild was not repeated. `next.config.ts` skips type and lint during build; the closed defects do not change runtime behaviour. Isolated 08 production builds remain the last full builds.

CHANAKYA conversational-intelligence 009 pack still has pre-existing isolated FAIL lines unrelated to these two TypeScript / lint defects. CHANAKYA was not redesigned.

## D. Verified production SHAs and automatic deployment

Gate 0, authenticated Hostinger hPanel, 26 December 2026. SHA was taken from Deployments, not from public pages or webpack hashes.

| Application | Hostname | Branch | Serving SHA | Auto-deploy |
|---|---|---|---|---|
| Catalyst One | `catalyst-one.rupeecatalyst.com` | `compass-hl03-conversation-first` | `d139e76503dbb0202682619eeeb0aa9b44e053ae` | **OFF** |
| COMPASS | `www.rupeecatalyst.com` | `compass-hostinger-production` | `d139e76503dbb0202682619eeeb0aa9b44e053ae` | **OFF** |

This supersedes the 25 December recorded serving SHA `fe12f288` and the 08 report statement that serving SHA was unverified. The 26 December Catalyst One surface change is explained by the 25 December evening redeploy to `d139e765`.

Proposed configuration, already the current state: keep auto-deployment **OFF** on both applications. Reconfirm OFF immediately before any later watched-branch operation. Do not turn auto-deployment on.

`PRISMA_MIGRATE_DEPLOY_ON_BUILD` is present on the Catalyst One Hostinger environment. The 26 December value remained masked. Last verified value, 25 December: **false**. Reconfirm false before any later Hostinger build. Do not set it true.

## E. Backup and restoration readiness

Authenticated Supabase dashboard, project `unpjfzvlokovobxgvazo`, org RCLIP Production PRO:

- Latest scheduled physical backup: `26 Dec 2026 16:43:39 (+0000)`
- Prior visible restore point: `25 Dec 2026 16:43:41 (+0000)`
- PITR add-on: **not enabled**
- Restore was not tested
- Local dump `prod-unpjfzvlokovobxgvazo-2026-12-25-pre-migrate.dump` remains present, 680479580 bytes, 2026-12-25T15:32:57Z, older than the 26 December scheduled backup

A fresh verified backup remains mandatory immediately before any authorised production migration or release replacement. Daily physical backup is the current recovery path.

## F. Proposed Hostinger staging

See `HOSTINGER-STAGING-PLAN.md`. Plan only. Two Node apps on the existing Business plan plus one isolated non-production Supabase project. Hostinger extra website purchase is not indicated at 9/100. Isolated Supabase Micro project is about USD 10/month on the existing Pro org. Staging must not restore production customer data.

## G. Proposed commit inclusion inventory

Exact expanded inventory: `PROPOSED-COMMIT-INCLUSION-INVENTORY.tsv`

Working-tree expansion (`git status --porcelain -uall`) at inventory time: 951 files, including this closure set.

| Decision | Count |
|---|---:|
| INCLUDE-application | 276 |
| INCLUDE-docs | 137 |
| INCLUDE-schema | 3 |
| EXCLUDE-isolated-cert-script | 194 |
| EXCLUDE-screenshot | 337 |
| EXCLUDE-generated | 2 |
| EXCLUDE-isolated-fixture | 1 |
| EXCLUDE-commercial-dump | 1 |
| INCLUDE total | 416 |

Include application, schema / Document Master migration, and milestone documentation. Exclude generated `sw.js` and `supabase/.temp`, `tmp-jc-sample.pdf`, isolated / BAT / probe scripts, screenshots, and the commercial configuration dump. Keep synthetic `M02-*` / `JC-*` data and isolated fixtures out of the commercial release. No secrets are in the inventory.

Commit and push remain unauthorised.

## H. Outstanding migration inventory

See `MIGRATION-INVENTORY.md`.

Only outstanding production migration required by the release candidate: additive `20261226090000_enterprise_document_master_applicability`. Desk migration is already applied. Two historical unfinished `_prisma_migrations` rows have finished siblings and are not outstanding schema work. Production migrations were not executed.

## I. Remaining blockers and Founder approvals

Remaining blockers:

- Named inclusion inventory not yet approved for commit / push
- Staging not provisioned
- Document Master applicability migration outstanding on production
- `PRISMA_MIGRATE_DEPLOY_ON_BUILD` 26 December boolean unread
- Fresh backup still required immediately before any later migrate or replacement
- PITR disabled; restore untested
- `CATALYST_BAT_*` absent
- Milestone 07 remains PARTIAL RECOVERY
- Production freeze ACTIVE
- CHANAKYA final cutover unapproved

Exact Founder approvals required:

1. Approve the proposed inclusion inventory for a later commit / push to a **non-watched** branch.
2. Approve the Hostinger staging plan, including the isolated Supabase project cost, before any provisioning.
3. Keep production auto-deployment OFF; reconfirm immediately before any watched-branch operation.
4. Reconfirm Catalyst One `PRISMA_MIGRATE_DEPLOY_ON_BUILD=false` before any later Hostinger build.
5. Authorise a fresh verified backup immediately before any production migration or release replacement.
6. Authorise the Document Master applicability migration separately from application deploy.
7. Later commercial validation of the 39 recovered programmes, including CBI / HDFC conflicts and HL/HLBT LTV.
8. Later 08C / 08D, production integrations, OTP / SMS, tracking, campaigns, and production AI — each separately.

## Gate 0

- Tested hostnames: `catalyst-one.rupeecatalyst.com`, `www.rupeecatalyst.com`
- Environment: production
- Hosting platform: Hostinger
- Deployment branches: `compass-hl03-conversation-first`, `compass-hostinger-production`
- Applicable release: `d139e76503dbb0202682619eeeb0aa9b44e053ae`
- Deployed-release evidence: authenticated Hostinger Deployments panel, 26 December 2026
- Database target: Supabase `unpjfzvlokovobxgvazo`

## Final status

08A / 08B final readiness closure is complete for decision. Hosted Business Acceptance is **not ready** until staging exists. Production replacement is **not authorised**.
