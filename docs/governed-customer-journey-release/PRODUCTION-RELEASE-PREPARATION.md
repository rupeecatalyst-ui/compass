# Governed customer journey — production release preparation

Status: **prepared, not executed**.  
Frozen engineering checkpoint: `097b0e97d50ac76de9a5745d0ffc0f1224d9cc0e`.  
Branch: `release/governed-customer-journey-foundation`.

This package describes the authorised production sequence. It does not apply migrations, publish configuration, or deploy. Isolated customer, employee, task, document, and technical-programme fixtures are excluded. Production version numbers and row ids do not have to match the isolated database.

## Candidate

The frozen engineering candidate is `097b0e97d50ac76de9a5745d0ffc0f1224d9cc0e`. A later documentation commit does not change that code. Record the SHA actually deployed. Do not push until a separate founder authorisation.

## Preserved scope

Customer journeys, commercial intelligence, ROI and scoring governance, Home Loan and Home Loan Balance Transfer calculations, Advantage, automatic assignment, the durable Enterprise Task Engine, operational handover recovery, document authorisation, Deal-task compatibility, and the existing notification infrastructure stay as accepted.

These remain deferred: Quick Compare, Internal Employee Chat, formal team membership, organisation-membership architecture, and Deal-task convergence.

## Second-organisation limitation

Employee identity is not organisation-scoped. A user record does not place a person in a second organisation. Cross-organisation denial is proven by other-organisation records staying invisible and a forged organisation claim returning 403. A second-organisation employee login is not part of this release.

## Five additive migrations

Apply only after separate production authorisation, in filename order. Do not edit the files. Keep `PRISMA_MIGRATE_DEPLOY_ON_BUILD` false until that authorised step.

1. `20261207153000_roi_category_configuration`
2. `20261207170000_roi_category_configuration_integrity`
3. `20261216003000_roi_category_profile_coverage`
4. `20261216120000_commercial_scoring_configuration`
5. `20261216233000_enterprise_engine_tasks`

## Configuration to reproduce

Use the existing maker, checker, approve, and activate transitions. Match content, not isolated row ids.

- Seven ROI profiles: Personal Loan unsecured, LAP secured, Business Loan Unsecured, Working Capital Secured, Working Capital Unsecured, Education Loan Secured, Education Loan Unsecured. Thresholds are validated by `validateRoiCategoryThresholds`.
- Seven commercial scoring profiles for the same product and security pairs. The approved contract is `approvedCommercialScoringContract`. Home Loan and Home Loan Balance Transfer stay outside this table.
- Home Loan journey: publish the approved version-2 field set through draft, preview, and publish. The isolated observation is published version 2.
- Home Loan Balance Transfer journey: publish the sixteen approved fields, including age, residency, and property city. The isolated observation is published version 3. Production may receive a different version number.
- Personal Loan, Loan Against Property, Unsecured Business Loan, Education Loan, and Working Capital journeys are published on the isolated database only. Production publication still requires a separate authorisation and the same draft, preview, and publish path. Do not turn on local unpublished fixtures in production.
- Employee product authorisation is `ecm_contacts.role_profiles.employee.authorisedProductCodes`. Grant it on production employees. Do not import isolated employees.

Verifier, loopback only: `scripts/verify-governed-journey-release.ts`.

## Lender programmes

Do not publish or activate programmes from this package. The accepted production inventory is 1,087 programmes: 16 published, 19 completeness-complete, 1,068 incomplete. The saved field extract covers 311 Home Loan and Home Loan Balance Transfer rows only. It does not name the other products' records. No extracted row has a source document, so none is verified lender policy.

The named launch shortlist is the 16 published programmes: 7 Home Loan and 9 Home Loan Balance Transfer. Three additional completeness-complete rows are superseded and are not a second live programme. Personal Loan (197), Loan Against Property (160), Unsecured Business Loan (236), Education Loan (2), Working Capital Secured (179), and Working Capital Unsecured (2) are existing production records and are all policy-incomplete. Do not create replacements. Commercial policy certification stays open until management confirms the existing rows and supplies the missing source, maximum ROI, and lender-specific LTV.

## Five remaining journeys

Personal Loan, Loan Against Property, Unsecured Business Loan, Education Loan, and Working Capital journeys were published on the isolated database through draft, preview, and publish. Documents stay on the Opportunity list of documents. Those journeys require mobile verification. Production publication still requires a separate authorisation, OTP delivery readiness, and local journey fixtures left off. Do not publish them from this package.

Isolated programme drafts for those five products remain incomplete and unpublished. Do not publish incomplete programmes.

## Deployment dependency order

1. Confirm Gate 0: hostname, Hostinger, branch, release SHA, and Supabase target. Stop if any item is unverified.
2. Confirm the candidate SHA and a clean tree.
3. Deploy only after founder authorisation. Do not use Vercel for Catalyst One or COMPASS production.
4. Apply the five migrations in the order above.
5. Create and activate the seven ROI profiles and seven scoring profiles through maker-checker.
6. Publish the Home Loan and Home Loan Balance Transfer journeys through the governed path.
7. Publish the other five product journeys only when their governed drafts are accepted for publication.
8. Grant employee product authorisation.
9. Publish lender programmes only after each programme is marked verified against its source. Do not publish technical fixtures.
10. Run the smoke tests below. Do not create a production customer as part of preparation.

Hostinger access remains a separate dependency. This preparation does not repeat the earlier Hostinger investigation.

## Environment

Production persistence is Prisma against the authorised Supabase database. The pilot organisation is resolved from `ENTERPRISE_PERSISTENCE_ORG_SLUG`. Journey fixtures stay off unless a separate authorisation sets `GOVERNED_LOCAL_JOURNEY_FIXTURES`. Migration-on-build stays off until step 4 is authorised.

## Rollback

Do not start the migration step unless the previous deploy is the candidate SHA. If a migration fails, stop. Do not drop or rewrite enterprise tables. Additive tables that were created and not yet used can remain in place until a separately authorised corrective migration. Configuration that was not activated has no production effect. Do not roll back by copying isolated row ids.

## Production smoke tests

Run only after the authorised deploy, on the approved Hostinger hostname.

- Administrator sign-in, then sign-out, then sign-in again.
- Home Loan and Home Loan Balance Transfer published journeys resolve, including age, residency, and property city on the Balance Transfer journey.
- An unauthorised document action returns 403, and an authorised metadata read returns 200.
- The Tasks workspace lists an Enterprise Task Engine row from `enterprise_engine_tasks`.
- Contact Strategy loads without a redaction failure.
- A second-organisation record is not visible to the pilot organisation.

## Business acceptance scenarios

These scenarios are the acceptance plan. They have not been executed on Hostinger.

- Fresh desktop and mobile applications create one Opportunity, one owner, one intake task, and one notification, with the customer source preserved.
- An interrupted handover retries into the same Opportunity without a duplicate task or notification.
- Document access follows the accepted viewer, analyst, manager, and administrator matrix.
- Home Loan Balance Transfer recommendations use the published programme order and the approved Advantage schedule.
- Deal tasks remain on `enterprise_deal_tasks` and are not copied into the Enterprise Task Engine.
