# E2E Business Scenario Pack — Milestone 08 Hosted Business Acceptance

## Scenario ID

`MILESTONE-08-E2E-001`

## Business path

Isolated staging login → COMPASS five-product journeys → Catalyst One Opportunity / Deal / Document Center / CHANAKYA / Mission Control / Reports → logout.

## Preconditions

- Isolated Hostinger staging applications and a non-production database
- Production freeze respected; production database not used
- Live SMS, mailbox, SMTP, campaigns, tracking, and production AI disabled
- Synthetic `M02-*` / `JC-*` programmes excluded from any commercial publication
- Designated BAT credentials configured outside chat

## Steps

1. Confirm Gate 0 staging hostnames, SHA, and database target.
2. Walk Home Loan, HLBT, Personal Loan, LAP, and Unsecured Business Loan.
3. Confirm Opportunity creation and multiple lender Deals.
4. Confirm Document Center upload / retrieval and persisted LOD.
5. Confirm CHANAKYA employee approval path without production AI activation.
6. Confirm Mission Control, Digital Intelligence, and Reports reconciliation.
7. Confirm production programmes, journeys, and customer records remain unchanged.

## Expected business outcomes

- Founder can complete consolidated Business Acceptance on staging.
- Production remains preserved.
- Unavailable facts stay Unavailable.

## Related domains

Auth, COMPASS journeys, EDIE / LOD, Opportunity / Deal, CHANAKYA, Mission Control, Reports, lender programmes, digital attribution.

## Last run

Date: 2026-12-26  
Environment URL: production probed read-only; staging absent  
Result: **Blocked (ops)** — no Hostinger staging environment; production freeze ACTIVE; `CATALYST_BAT_*` not configured in this session.  
Evidence: `docs/milestone-08-integrated-certification/MILESTONE-08-COMPLETION-REPORT.md`
