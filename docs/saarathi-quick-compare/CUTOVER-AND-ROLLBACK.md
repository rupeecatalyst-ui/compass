# Saarathi COMPASS Quick Compare — GitHub sync, cutover, and rollback

Status: prepared, not executed. Production remains frozen.

Do not deploy, migrate production Supabase, publish production configuration, install production OpenAI credentials, or push without separate FINAL CUTOVER approval.

## Required migration and configuration

1. Apply additive migration `20261220143000_compass_quick_compare` only after cutover approval, and only before deploying Quick Compare code that queries those tables.
2. Keep Education Loan and Working Capital deferred. Do not publish or activate them.
3. Install a separate restricted production OpenAI service-account key on Catalyst One only after privacy and production approval. See `PRODUCTION-OPENAI-CREDENTIAL-ARRANGEMENT.md`.
4. Keep COMPASS gateway key and session secret aligned between COMPASS and Catalyst One.
5. Do not send OpenAI credentials to the browser.

## GitHub synchronisation plan

1. Keep work on `release/governed-customer-journey-foundation`.
2. The certified SHA remains local until Founder / Product Owner authorises GitHub synchronisation.
3. After authorisation, push the certified SHA only to `release/governed-customer-journey-foundation`.
4. Do not push `main` or `compass-hostinger-production`. Those remote branches exist. Remote `main` is `687b7f1054dee51b8ddff72c6043b25590ae03b2`. Remote `compass-hostinger-production` is `286b77b23c851454bf7a33952efcc5c96b0656e1`. Hostinger watched-branch identity remains unverified.
5. Do not push credentials, isolated customer data, leftover isolated screenshots, or deferred Education Loan / Working Capital activation scripts.
6. Do not treat GitHub synchronisation as Hostinger cutover approval.
7. The local release branch currently has no remote counterpart. Create that remote branch only after push approval.

## Coordinated Hostinger cutover

1. Execute Gate 0 and record hostname, Hostinger, environment, watched branches, deployed Git SHAs, Next.js build fingerprints, and Supabase target.
2. Confirm a current Supabase backup or PITR restore point. WAL archiving is active; dashboard backup / PITR listing remains unverified until dashboard access is available.
3. Apply approved additive migrations first, including `20261220143000_compass_quick_compare` if Quick Compare is accepted. Do not deploy Quick Compare code while those tables are absent.
4. Confirm the currently serving release still operates after the additive migrations.
5. Deploy Catalyst One and COMPASS from the same certified SHA.
6. Confirm `/quick-compare`, gateway start/turn, employee desk `/contacts/quick-compare`, and the five certified apply routes only after that deploy.
7. Confirm Education Loan and Working Capital remain deferred.
8. Keep live production OpenAI inactive until the production credential arrangement is approved and installed.
9. Record the commit Hostinger is actually serving. Do not substitute the local Git commit.

## Rollback

1. Stop further Quick Compare traffic by removing the homepage entry and `/quick-compare` route in a rollback release, or restore the previous certified SHA.
2. Leave additive tables in place unless Product Owner authorises a destructive rollback. Soft-lead contacts remain Customer 360 records.
3. Do not delete production contacts created by Quick Compare without explicit data-protection authorisation.
4. Re-verify the five certified journeys after rollback.
5. The currently serving Git SHA remains unverified. Use the Hostinger rollback checkpoint once that SHA is established. Current production Next.js fingerprints: Catalyst One `D2OZ1Jz7HzeZfFPGmevib`; COMPASS `buzNl_guXwTJKD3v__r8z`.

## Remaining blockers

- Hostinger watched branches and serving Git SHAs
- Supabase dashboard backup / PITR restore-point confirmation
- Privacy and production approval for the production OpenAI service-account credential
- FINAL CUTOVER approval
- Production migration approval
- GitHub push approval
