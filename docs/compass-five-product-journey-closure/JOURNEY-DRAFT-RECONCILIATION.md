# COMPASS five-product journey closure — approved draft reconciliation

Date: 25 December 2026  
Environment: isolated journey-closure database only. Overnight `127.0.0.1:51081` was not modified.  
Production hosts were not contacted.

This note records differences between Founder-approved Git journey drafts and the current overnight IDC v3 / verifier baseline **before** isolated publication.

## Approved journey sources

| Product | Approved source | OTP | Advantage |
|---|---|---|---|
| Home Loan | IDC bootstrap capture + `buildHomeLoanV2Draft` | On for launch. IDC builder defaults OTP off and omits the OTP stage | On |
| Home Loan Balance Transfer | IDC HLBT capture + `insertGovernedHlbtBorrowerProfile` | On for launch. Same IDC OTP default | On |
| Personal Loan | `personalLoanJourneyDraft()` | On, OTP stage present | Off |
| Loan Against Property | `lapJourneyDraft()` | On, OTP stage present | Off |
| Unsecured Business Loan | `unsecuredBusinessLoanJourneyDraft()` | On, OTP stage present | Off |

Education Loan and Working Capital stay excluded from this mandate.

## Differences against overnight IDC v3

The overnight certification database published IDC v3 journeys from Mandate 02:

- Source `enterprise-initial-data-collection`
- OTP off
- Personal Loan, LAP, and Unsecured Business Loan field sets do not match the governed drafts
- Home Loan currently includes age, residency, and property city, but the source is still IDC and OTP is off
- Home Loan Balance Transfer currently has 17 published fields. The release verifier requires age, residency, and property city, forbids `currentRoi`, and records the approved publication as the sixteen-field set

## Differences against current verifiers and publication rules

- `validateJourneyDraft` requires an OTP stage whenever OTP is on. Enabling OTP on an IDC draft without inserting that stage fails publication.
- Governed PL / LAP / UBL publication requires bound required questions (`PERSONAL_LOAN_BINDINGS`, `LAP_BINDINGS`, `UNSECURED_BUSINESS_LOAN_BINDINGS`).
- HLBT publication must include `assessment:borrower.ageYears`, `assessment:borrower.residency`, and `propertyCity`, and must not include `currentRoi`.
- COMPASS shows the OTP blocked screen when OTP is on and isolated challenge transport is unavailable. Isolated recertification uses `COMPASS_OTP_TEST_TRANSPORT=isolated`. Production SMS remains a separate launch dependency.
- Overnight ROI category and commercial scoring tables are empty. Approved PL / LAP / UBL ROI thresholds are not present as a dump on this laptop. This closure does not invent those thresholds.

## Lender programmes

The 39 previously certified programmes remain unrecovered. This closure publishes clearly labelled synthetic certification programmes only, through the completeness, maker, checker, approve, and publish path. Those programmes are journey-mechanics fixtures. They are not lender policy and not customer offers.

Later evidence (Milestone 07, 26 December 2026): those 39 identities were restored on isolated 51081. The paragraph above remains the journey-closure result at that time. Isolated restore is not commercial validation. Synthetic `JC-*` programmes remain journey-mechanics fixtures only.

## Isolated environment

Journey-closure publication writes `127.0.0.1:51082` / `c1_journey_cert` only. Review servers: Catalyst One `http://127.0.0.1:3010`, COMPASS `http://127.0.0.1:3011`. Overnight review remains on 3000 / 3001 / 51081.
