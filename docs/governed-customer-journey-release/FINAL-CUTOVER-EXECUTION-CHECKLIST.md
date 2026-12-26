# Final executable cutover checklist

Status: **GitHub synchronised. Cutover not executed**.  
Date: 21 December 2026.  
Release candidate: `d2fbb3d61d76a16d37facbedbec80bc68c51c9b9`.  
Parent checkpoint: `feb00c20e89304b9a4e12d4e0c35e8ef4f92dcb0`.  
Worktree: `C:\c1-journey-foundation-2026-12-06`.  
Branch: `release/governed-customer-journey-foundation`.

Production Gate 0 identity verification is accepted. GitHub synchronisation of this exact SHA to the non-watched release branch is complete. This checklist does not modify environment variables, migrate production, deploy, publish, or activate.

Hostinger production freeze `CO-CHANAKYA-RELEASE-FREEZE-015` remains active. `BUILD PASS ≠ PRODUCTION PASS`. `LOCAL PASS ≠ PRODUCTION PASS`. `COMMIT ≠ DEPLOY`. `PUSH ≠ DEPLOY`.

Do not copy isolated fixture data into production. Do not use Vercel. Do not substitute the local Git commit for the deployed release.

## 1. Accepted production identity

| Item | Catalyst One | COMPASS |
|---|---|---|
| Hostname | `catalyst-one.rupeecatalyst.com` | `www.rupeecatalyst.com` and `rupeecatalyst.com` |
| Hosting | Hostinger | Hostinger |
| Watched branch | `compass-hl03-conversation-first` | `compass-hostinger-production` |
| Serving SHA / rollback checkpoint | `8f9dc40ad73c966cb962bfdf5b4c43d424ca4ba8` | `286b77b23c851454bf7a33952efcc5c96b0656e1` |
| Automatic deployment | On | On |
| Node / root | 22.x / `./` | 24.x / `compass` |
| Database | Supabase `unpjfzvlokovobxgvazo` | Same project |

Both serving SHAs are ancestors of the release candidate. The candidate is 62 commits ahead of Catalyst One and 60 commits ahead of COMPASS.

Preserve the rollback checkpoints above. Do not delete Hostinger rollback history.

## 2. Local production builds against the exact SHA

The candidate differs from `feb00c20e89304b9a4e12d4e0c35e8ef4f92dcb0` only in `src/constants/compass-quick-compare.ts` and `src/lib/compass-quick-compare/openai.ts`. The `compass/` tree is identical, so the accepted COMPASS production build remains applicable. Catalyst One was rebuilt against that exact source before the candidate commit. `PRISMA_MIGRATE_DEPLOY_ON_BUILD` stayed false. No further rebuild is required.

| Application | Result | Evidence |
|---|---|---|
| Catalyst One | Pass at candidate source | Isolated DB `127.0.0.1:51081`. `[prisma-status-probe] UP_TO_DATE`. `[prisma-migrate-on-build] skipped`. Next.js 15.5.20 compiled. 225 static pages. Standalone assets copied. |
| COMPASS | Pass, unchanged tree | Accepted build at `feb00c20e89304b9a4e12d4e0c35e8ef4f92dcb0`. Next.js compiled. 63 static pages. Routes include `/quick-compare` and `/api/quick-compare/*`. `compass/public/sw.js` was restored and was not committed. |

Keep `PRISMA_MIGRATE_DEPLOY_ON_BUILD` false on both Hostinger applications unless a later approval names the Hostinger build as the dedicated migration step. The authorised path is a separate `prisma migrate deploy` against production after backup confirmation.

## 3. GitHub synchronisation — complete for the non-watched branch

Remote: `https://github.com/rupeecatalyst-ui/compass.git`.

Confirmed after the approved push on 21 December 2026:

- Remote `release/governed-customer-journey-foundation` is `d2fbb3d61d76a16d37facbedbec80bc68c51c9b9`.
- Remote `main` remains `687b7f1054dee51b8ddff72c6043b25590ae03b2`.
- Remote `compass-hl03-conversation-first` remains `8f9dc40ad73c966cb962bfdf5b4c43d424ca4ba8`.
- Remote `compass-hostinger-production` remains `286b77b23c851454bf7a33952efcc5c96b0656e1`.
- No `.github` workflows exist.
- `vercel.json` remains in the repository and is not a production target.
- Tracked secrets were not added. `.env.example` contains placeholders only. The `sk-abcdefghijklmnopqrst` string in a Chanakya verification fixture is synthetic redaction input.
- Untracked screenshots, `COMMERCIAL-CONFIGURATION-RESULT.json`, and isolated Education Loan / Working Capital scripts were excluded.

Hostinger still serves the rollback checkpoints. Catalyst One fingerprint `D2OZ1Jz7HzeZfFPGmevib`. COMPASS fingerprint `buzNl_guXwTJKD3v__r8z`. COMPASS `/quick-compare` remains 404.

Do not push `main`, `compass-hl03-conversation-first`, or `compass-hostinger-production`. GitHub synchronisation is not cutover, migration, publication, or activation approval.

## 4. Controlled deployment mechanism

Both Hostinger applications have automatic deployment enabled. Pushing either watched branch would deploy that application immediately and independently. That path is forbidden until automatic deployment is disabled on both applications.

Execute only after separate FINAL CUTOVER approval, and only the certified SHA:

1. Reconfirm Gate 0 on both approved hostnames.
2. Take a fresh Supabase backup of `unpjfzvlokovobxgvazo` and record the restore-point timestamp.
3. Disable automatic deployment on Catalyst One and on COMPASS. Do not change watched branches yet.
4. Confirm both applications still serve the rollback checkpoints.
5. Apply the six additive migrations in filename order. Keep `PRISMA_MIGRATE_DEPLOY_ON_BUILD` false.
6. Confirm the currently serving releases still operate after the additive migrations.
7. Fast-forward both watched branches to `d2fbb3d61d76a16d37facbedbec80bc68c51c9b9` while automatic deployment remains off:
   - `compass-hl03-conversation-first`
   - `compass-hostinger-production`
8. Manually Redeploy Catalyst One. Wait for completion. Record the serving SHA.
9. Manually Redeploy COMPASS. Wait for completion. Record the serving SHA.
10. Confirm both applications serve `d2fbb3d61d76a16d37facbedbec80bc68c51c9b9`. If either SHA differs, stop. Do not continue publication or activation.
11. Keep automatic deployment off until both serving SHAs match. Re-enable only after Founder confirmation.
12. On failure: stop, diagnose, report. Restore the preserved rollback checkpoint for the failed application. Do not use Vercel. Do not apply speculative production fixes.

Both applications must ultimately serve the same certified SHA. Catalyst One builds from repository root `./`. COMPASS builds from `compass`.

## 5. Additive migrations, recovery, and Storage preservation

Production latest applied migration: `20261203160000_r06_commercial_accounting`. The six candidate migrations are absent. Candidate tables are absent. No unfinished migration is recorded.

Apply only after separate migration approval, in this order:

1. `20261207153000_roi_category_configuration` — additive table.
2. `20261207170000_roi_category_configuration_integrity` — additive constraint and unique index on the new table.
3. `20261216003000_roi_category_profile_coverage` — drop and re-add `roi_cat_profile_check` on the new table so Personal Loan, LAP, and Unsecured Business Loan profiles are allowed. No existing business rows are updated.
4. `20261216120000_commercial_scoring_configuration` — additive table.
5. `20261216233000_enterprise_engine_tasks` — additive table. Existing Deal tasks are not altered.
6. `20261220143000_compass_quick_compare` — additive Quick Compare session and message tables. Soft leads reuse `ecm_contacts`. Opportunities and Deals are not created by this migration.

Compatibility: currently serving production does not query these tables. Adding the unused tables is compatible with the rollback releases. Candidate Quick Compare and Enterprise Task Engine paths fail if the tables are absent, so migrations must precede candidate deploy. Document tables are not altered.

Recovery recorded on 21 December 2026:

- Eight daily PHYSICAL restore points, 13–20 December 2026.
- Latest restore point: `20 Dec 2026 16:43:56 (+0000)`.
- PITR add-on is not enabled. Recovery granularity is the daily physical backup.
- WAL `archive_mode=on`, failed_count `0`, last archived WAL `000000010000003000000007` at `2026-12-20T20:21:00.936Z`.
- Take a fresh backup immediately before the authorised migration.

Storage preservation, read-only inventory on 21 December 2026:

| Store | Count |
|---|---:|
| Production documents | 1047 |
| Inline Postgres bytes | 976 |
| `postgres_blob` documents | 39 |
| Postgres blob rows | 42 |
| Postgres blob bytes | 278474536 |
| Documents with no stored binary, status `active` | 32 |
| `supabase_storage` documents | 0 |
| Storage buckets | 0 |
| Storage objects | 0 |

Current production document binaries live in Postgres. Daily database backups therefore include those binaries. Database backups do not include Storage API objects; production currently has no Storage buckets or objects. The 32 active documents without a stored binary are already in that state and are not changed by the candidate migrations.

Cutover must not change document-storage environment variables. The candidate resolver prefers Supabase Storage when `SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set. After cutover, confirm new uploads still resolve and that existing `inline_bytes` and `postgres_blob` documents remain readable.

## 6. Production OpenAI arrangement — prepared, not installed

See `docs/saarathi-quick-compare/PRODUCTION-OPENAI-CREDENTIAL-ARRANGEMENT.md`.

Prepared placement after privacy and production approval:

1. Create a dedicated production OpenAI project and a restricted service-account key.
2. Install the key only as Catalyst One server-side `OPENAI_API_KEY`, by masked Hostinger entry.
3. Keep `QUICK_COMPARE_OPENAI_API_KEY` unused in production unless a later approval names it as the sole production variable.
4. Keep COMPASS free of OpenAI credentials. COMPASS continues to call Catalyst One through the existing gateway.
5. Do not copy the isolated development key into production.
6. Do not paste the secret into chat, source, GitHub, screenshots, or logs.
7. Keep live production OpenAI inactive until the key is installed after approval.

Privacy and human-review safeguards confirmed in the candidate:

- Disclosure: indicative guidance only. Credit decisions remain with lenders and a Rupee Catalyst investment banker.
- Dialogue prompt sends only objective, employment type, monthly income, next step, and sanitised customer text.
- System prompt forbids PAN and Aadhaar and forbids invented rates, eligibility, balances, charges, or savings.
- Analysis prompt sends the structured indicative report JSON and instructs the model not to invent numbers.
- Human handover: customer can request an investment banker; claim and release lock; unavailable path offers callback; Enterprise Task Engine assist task is created.
- Handoff is limited to the five launch products. Education Loan and Working Capital handoff is rejected as out of scope.
- Spend controls: 40 turns, 8,000 session tokens, 400 output tokens, 12 second timeout, 1 retry, 8 OpenAI calls per session, ₹300 daily budget.
- Default models are `gpt-6-luna` dialogue and `gpt-6.1-terra` analysis. `gpt-4.1` and `gpt-4.1-mini` are not launch dependencies. `gpt-6.2-sol` remains available only through `QUICK_COMPARE_MODEL_ANALYSIS` if a later approval replaces Terra.
- Outage path keeps the structured indicative report.

## 7. Five-product publication after deploy

Production currently publishes only Home Loan v2 and Home Loan Balance Transfer v1. COMPASS `/quick-compare` currently returns 404.

After both applications serve the certified SHA, and only with separate publication approval:

1. Create and activate accepted ROI and scoring profiles through maker-checker. Match content, not isolated row ids.
2. Republish Home Loan and Home Loan Balance Transfer journey content through draft, preview, and publish if production content must match the certified candidate.
3. Publish Personal Loan, LAP, and Unsecured Business Loan journeys and complete programmes. Do not copy isolated technical fixtures. Do not invent rates.
4. Keep Education Loan and Working Capital deferred and unpublished.
5. Keep `GOVERNED_LOCAL_JOURNEY_FIXTURES` off.
6. Grant employee product authorisation on production employees. Do not import isolated employees.
7. Keep production Quick Compare and live OpenAI inactive until separately authorised.

## 8. Remaining commercial exceptions for Founder acceptance

These are the remaining exceptions applicable to the five-product launch and Saarathi. Education Loan and Working Capital remain deferred and are not launch blockers.

1. **LAP certified document checklist.** COMPASS LAP documents still show that a certified checklist is not available. Isolated LAP journeys used the Founder initial checklist. Production publication must keep that same Founder initial checklist and must not invent a separate certified EDIE pack.
2. **LAP commercial-property tenure.** The approved LAP framework sets commercial-property maximum tenure at 10 years. The programme record stores one maximum tenure. Published LAP rows store 180 months for the residential maximum. Isolated calculator proofs applied 180 months residential and 120 months commercial. Production LAP publication must keep that same treatment.
3. **Duplicate Central Bank of India identity.** Live Home Loan and Home Loan Balance Transfer programmes use `BF_CENTRAL`. Unused identity `CBI` remains, with unpublished drafts only. No duplicate live programme is published.
4. **ROI classification display.** Active ROI category configuration determines Category A, B, and C. COMPASS recommendation cards show indicative ROI and do not print the category letter.
5. **COMPASS mobile recommendation footer.** Verified on the Home Loan recommendation step at 390×844. The site footer sits behind the journey overlay. The expert bar is below the scroll area. Later lender cards and Continue to Documents become reachable by scrolling. No layout correction was required.
6. **Production five-product publication gap.** Personal Loan, LAP, and Unsecured Business Loan journeys and programmes are certified in isolation and are not yet published on production.
7. **Saarathi production activation.** Isolated live Saarathi certification is accepted. Production Quick Compare, live OpenAI, and the production service-account key remain inactive until separately approved.
8. **Saarathi model selection.** Isolated live certification accepted `gpt-6-luna` for dialogue and `gpt-6.1-terra` for analysis. Production OpenAI remains inactive until the restricted service-account key and Saarathi activation are separately approved.

No Founder decision is requested to invent unsecured Working Capital rates, a Working Capital checklist, or Education Loan / Working Capital production publication.

## 9. Post-deploy smoke tests

Run only after both applications serve the certified SHA:

- Administrator sign-in, sign-out, and sign-in again.
- Home Loan and Home Loan Balance Transfer published journeys resolve.
- Personal Loan, LAP, and Unsecured Business Loan published journeys resolve if those programmes were accepted for production.
- Education Loan and Working Capital remain unpublished.
- Existing production documents remain readable.
- Unauthorised document action returns 403. Authorised metadata read returns 200.
- Tasks workspace lists an Enterprise Task Engine row.
- `/quick-compare` remains inactive until Saarathi activation approval.
- After Saarathi activation approval: `/quick-compare`, gateway start/turn, employee desk `/contacts/quick-compare`, human handover, and five-product handoff. Confirm Education Loan and Working Capital handoff remain rejected.
- Record the commit each Hostinger application is actually serving. Do not substitute the local Git commit.

Do not create a production customer as part of preparation.

## 10. Current execution state

FINAL CUTOVER was authorised on 21 December 2026 and stopped at the backup gate. No production change was made.

Gate 1 reconfirmed in Hostinger while both applications still had automatic deployment enabled:

- Catalyst One `catalyst-one.rupeecatalyst.com`: last deployment Completed, source `8f9dc40a`, branch `compass-hl03-conversation-first`, Node 22.x, root `./`.
- COMPASS `rupeecatalyst.com`: last deployment Completed, source `286b77b2`, branch `compass-hostinger-production`, Node 24.x, root `compass`.

Gate 2 stopped: the Supabase dashboard for `unpjfzvlokovobxgvazo` requires sign-in, and no management token is available. The latest recorded physical restore point remains `20 Dec 2026 16:43:56 (+0000)`. A fresh pre-migration backup was not created. PITR remains disabled.

Do not disable automatic deployment, migrate, push watched branches, deploy, publish, or activate until a fresh recoverable backup exists.
