# Saarathi COMPASS Quick Compare — GitHub sync, cutover, and rollback

Status: prepared, not executed. Production remains frozen.

Do not deploy, migrate production Supabase, publish production configuration, or push without separate FINAL CUTOVER approval.

## Required migration and configuration

1. Apply additive migration `20261220143000_compass_quick_compare` to the authorised production database only after cutover approval.
2. Configure server-side OpenAI credentials and optional model / budget variables on Catalyst One.
3. Keep COMPASS gateway key and session secret aligned between COMPASS and Catalyst One.
4. Do not send OpenAI credentials to the browser.

## GitHub synchronisation plan

1. Keep work on `release/governed-customer-journey-foundation`.
2. Do not push until Founder / Product Owner authorises GitHub synchronisation.
3. After authorisation, push the certified SHA only.
4. Do not push to an auto-deployment branch as a substitute for Hostinger cutover approval.

## Coordinated Hostinger cutover

1. Execute Gate 0 and record hostname, Hostinger, environment, branch, deployed release, and Supabase target.
2. Deploy Catalyst One and COMPASS from the same certified SHA.
3. Apply the additive Quick Compare migration.
4. Confirm `/quick-compare`, gateway start/turn, employee desk `/contacts/quick-compare`, and the five certified apply routes.
5. Confirm Education Loan and Working Capital remain deferred in Quick Compare.
6. Record the commit Hostinger is actually serving. Do not substitute the local Git commit.

## Rollback

1. Stop further Quick Compare traffic by removing the homepage entry and `/quick-compare` route in a rollback release, or restore the previous certified SHA.
2. Leave additive tables in place unless Product Owner authorises a destructive rollback. Soft-lead contacts remain Customer 360 records.
3. Do not delete production contacts created by Quick Compare without explicit data-protection authorisation.
4. Re-verify the five certified journeys after rollback.

## Remaining blockers

- Authorised OpenAI credentials and billing for live Saarathi certification
- FINAL CUTOVER approval
- Production migration approval
- GitHub push approval
