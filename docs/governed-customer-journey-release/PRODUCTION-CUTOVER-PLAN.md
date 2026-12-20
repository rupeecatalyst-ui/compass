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

Do not use Vercel for Catalyst One or COMPASS production. Do not substitute the local Git commit for the deployed release. The running production commit remains **unverified** until Gate 0 is executed after authorised deploy.

Isolated release-candidate SHA: `5038cbac4ba06ffb5f0bd3efc67f8fa6bcf75b9e`. Record the SHA actually authorised for cutover. Do not push until separate Founder authorisation.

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

1. Confirm Gate 0 on the approved Hostinger hostnames.
2. Confirm the candidate SHA and tree state named in the approval.
3. Deploy Catalyst One and COMPASS to Hostinger. Do not use Vercel.
4. Apply the five additive migrations in filename order, only if they are not already present:
   - `20261207153000_roi_category_configuration`
   - `20261207170000_roi_category_configuration_integrity`
   - `20261216003000_roi_category_profile_coverage`
   - `20261216120000_commercial_scoring_configuration`
   - `20261216233000_enterprise_engine_tasks`
5. Create and activate the seven ROI profiles and seven scoring profiles through maker-checker. Match content, not isolated row ids.
6. Publish Home Loan journey version content and Home Loan Balance Transfer journey content through draft, preview, and publish.
7. Publish Personal Loan, LAP, Unsecured Business Loan, Education Loan, and Working Capital journeys only when separately accepted. Do not turn on local unpublished fixtures.
8. Grant employee product authorisation on production employees. Do not import isolated employees.
9. Publish lender programmes only after each programme is complete, approved, and verified against its source. Do not copy isolated technical fixtures. Do not publish incomplete programmes. Do not invent unsecured Working Capital rates.
10. Run production smoke tests on the approved Hostinger hostnames. Do not create a production customer as part of preparation.
11. Validate in production after deploy. On failure: stop, diagnose, report. No speculative production fixes and no unapproved rollback.

## Production smoke tests after authorised deploy

- Administrator sign-in, sign-out, and sign-in again.
- Home Loan and Home Loan Balance Transfer published journeys resolve, including CBI and HDFC Home Loan if those programmes are accepted for production.
- Personal Loan, LAP, Unsecured Business Loan, Education Loan, and Working Capital published journeys resolve if those programmes were accepted for production.
- Unauthorised document action returns 403. Authorised metadata read returns 200.
- Tasks workspace lists an Enterprise Task Engine row.
- Contact Strategy loads without a redaction failure.
- A second-organisation record is not visible to the pilot organisation.

## Rollback

Do not start migration unless the previous deploy is the named candidate SHA. If a migration fails, stop. Do not drop or rewrite enterprise tables. Additive unused tables can remain until a separately authorised corrective migration. Do not roll back by copying isolated row ids.

If the authorised deploy fails after Hostinger cutover, restore the previously serving Hostinger release. Do not use Vercel as a rollback target.

## Out of scope until later approval

Quick Compare, Internal Employee Chat, formal team membership, organisation-membership architecture, and Deal-task convergence remain deferred.

## Current recommendation

**Do not cut over.** Isolated engineering gates passed. Isolated CHANAKYA journeys passed. Production remains frozen until separate FINAL CUTOVER approval. Remaining genuine commercial exceptions are listed in `COMMERCIAL-EXCEPTION-REPORT.md`.
