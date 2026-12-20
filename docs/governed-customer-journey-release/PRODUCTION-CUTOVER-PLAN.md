# Production cutover plan — governed seven-product journey

Status: **prepared, not executed**.  
Production remains frozen until separate Founder / Product Owner clearance.  
This plan does not deploy, migrate production, change Hostinger environment, publish production programmes, or create production customers.

Hostinger production freeze `CO-CHANAKYA-RELEASE-FREEZE-015` remains active. `BUILD PASS ≠ PRODUCTION PASS`. `LOCAL PASS ≠ PRODUCTION PASS`. `COMMIT ≠ DEPLOY`. `PUSH ≠ DEPLOY`.

## Current isolated identity

| Item | Value |
|---|---|
| Worktree | `C:\c1-journey-foundation-2026-12-06` |
| Branch | `release/governed-customer-journey-foundation` |
| Isolated Catalyst One | `http://127.0.0.1:3000` |
| Isolated COMPASS | `http://127.0.0.1:3001` |
| Isolated database | `127.0.0.1:51081` / `c1_journey_cert` |
| Production Catalyst One | `https://catalyst-one.rupeecatalyst.com` |
| Production COMPASS | `https://www.rupeecatalyst.com` |
| Production host | Hostinger |
| Production database | Supabase `unpjfzvlokovobxgvazo` |

Do not use Vercel for Catalyst One or COMPASS production. Do not substitute the local Git commit for the deployed release. The running production Git commit remains **unverified** until Hostinger identity is established. Live Hostinger fingerprints recorded on 21 December 2026: Catalyst One Next.js build `D2OZ1Jz7HzeZfFPGmevib`; COMPASS Next.js build `buzNl_guXwTJKD3v__r8z`.

Record the SHA actually authorised for cutover. Do not push until separate Founder authorisation.

## Isolated launch coverage

Published isolated programmes: **51**. Target **50**. Additional legitimate Education Loan unsecured variant.

| Product | Target | Published | Gap |
|---|---:|---:|---:|
| Home Loan | 9 | 9 | 0 |
| Home Loan Balance Transfer | 9 | 9 | 0 |
| Personal Loan | 7 | 7 | 0 |
| LAP | 7 | 7 | 0 |
| Unsecured Business Loan | 7 | 7 | 0 |
| Education Loan | 5 | 6 | 0 |
| Working Capital | 6 | 6 | 0 |
| **Total** | **50** | **51** | **0** |

Working Capital unsecured remains unpublished. That is a verified-availability exception, not an incomplete secured programme.

## Cutover preconditions

All of the following must be true before any production action:

1. Founder / Product Owner issues separate FINAL CUTOVER approval.
2. Working tree is clean, or the authorised candidate SHA is explicitly named.
3. Gate 0 records hostname, Hostinger, environment, deployment branch, applicable release, and Supabase target. Stop if any item is unverified.
4. Remaining genuine commercial exceptions in `COMMERCIAL-EXCEPTION-REPORT.md` are either resolved or explicitly accepted for the first production launch.
5. Completeness remains unbypassed. Incomplete programmes are not published to hit 50.
6. Isolated fixtures stay off in production. `GOVERNED_LOCAL_JOURNEY_FIXTURES` remains off unless separately authorised.
7. `PRISMA_MIGRATE_DEPLOY_ON_BUILD` stays false until the authorised migration step.

## Authorised sequence after separate clearance

Execute only after explicit FINAL CUTOVER approval, and only the certified clean Git SHA.

Do not deploy application code that depends on unavailable database tables. Apply approved additive migrations before deploying dependent candidate code.

Compatibility recorded on 21 December 2026:

- Currently serving production does not expose Quick Compare, and production schema does not contain the six pending additive tables. Adding those unused tables is compatible with the currently serving release.
- Candidate Personal Loan, LAP, and Unsecured Business Loan analysis reads ROI-category and commercial-scoring tables. Those loaders return an empty list if the tables are absent, but published category and scoring authority would then be missing.
- Candidate Quick Compare and Enterprise Task Engine paths query `quick_compare_sessions`, `quick_compare_messages`, and `enterprise_engine_tasks`. Those paths fail if the tables are absent.
- Keep `PRISMA_MIGRATE_DEPLOY_ON_BUILD` false unless the authorised Hostinger build is the dedicated migration step.

1. Confirm Gate 0 on the approved Hostinger hostnames, including watched branches, serving Git SHAs, and a current backup or PITR restore point.
2. Confirm the candidate SHA and tree state named in the approval.
3. Confirm a current Supabase backup or PITR restore point for `unpjfzvlokovobxgvazo`.
4. Apply the additive migrations in filename order, only if they are not already present:
   - `20261207153000_roi_category_configuration`
   - `20261207170000_roi_category_configuration_integrity`
   - `20261216003000_roi_category_profile_coverage`
   - `20261216120000_commercial_scoring_configuration`
   - `20261216233000_enterprise_engine_tasks`
   - `20261220143000_compass_quick_compare` only if Quick Compare is separately accepted for that cutover
5. Confirm the currently serving release still operates after the additive migrations.
6. Deploy Catalyst One and COMPASS to Hostinger from the same certified SHA. Do not use Vercel.
7. Create and activate the accepted ROI profiles and scoring profiles through maker-checker. Match content, not isolated row ids.
8. Publish Home Loan journey version content and Home Loan Balance Transfer journey content through draft, preview, and publish.
9. Publish Personal Loan, LAP, and Unsecured Business Loan journeys only when separately accepted. Keep Education Loan and Working Capital deferred. Do not turn on local unpublished fixtures.
10. Grant employee product authorisation on production employees. Do not import isolated employees.
11. Publish lender programmes only after each programme is complete, approved, and verified against its source. Do not copy isolated technical fixtures. Do not publish incomplete programmes. Do not invent unsecured Working Capital rates.
12. Isolated Quick Compare and live Saarathi certification are accepted. Keep production Quick Compare and live OpenAI inactive until cutover approval and the production credential arrangement are separately authorised.
13. Run production smoke tests on the approved Hostinger hostnames. Do not create a production customer as part of preparation.
14. Validate in production after deploy. On failure: stop, diagnose, report. No speculative production fixes and no unapproved rollback.

## Production smoke tests after authorised deploy

- Administrator sign-in, sign-out, and sign-in again.
- Home Loan and Home Loan Balance Transfer published journeys resolve, including CBI and HDFC Home Loan if those programmes are accepted for production.
- Personal Loan, LAP, and Unsecured Business Loan published journeys resolve if those programmes were accepted for production.
- Education Loan and Working Capital remain unpublished and deferred.
- Unauthorised document action returns 403. Authorised metadata read returns 200.
- Tasks workspace lists an Enterprise Task Engine row.
- Contact Strategy loads without a redaction failure.
- A second-organisation record is not visible to the pilot organisation.

## Rollback

Apply additive migrations only after backup confirmation and only while the currently serving release remains the rollback baseline. If a migration fails, stop. Do not drop or rewrite enterprise tables. Additive unused tables can remain until a separately authorised corrective migration. Do not roll back by copying isolated row ids.

If the authorised deploy fails after Hostinger cutover, restore the previously serving Hostinger release. The currently serving Git SHA is unverified. Use the recorded Hostinger rollback checkpoint once that SHA is established. Do not use Vercel as a rollback target.

## Out of scope until later approval

Internal Employee Chat, formal team membership, organisation-membership architecture, and Deal-task convergence remain deferred. Education Loan and Working Capital remain deferred. Production Quick Compare activation remains subject to FINAL CUTOVER approval.

## Current recommendation

**Do not cut over.** Isolated engineering gates passed. Isolated CHANAKYA journeys passed. Isolated live Saarathi certification passed. Production remains frozen until separate FINAL CUTOVER approval. Hostinger watched branches and serving Git SHAs remain unverified. Supabase dashboard backup / PITR listing remains unverified. Remaining genuine commercial exceptions are listed in `COMMERCIAL-EXCEPTION-REPORT.md`.
