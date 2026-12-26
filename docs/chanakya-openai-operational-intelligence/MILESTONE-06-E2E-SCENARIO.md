# E2E Business Scenario Pack — Reports & Analytics

## Scenario ID

`MILESTONE-06-E2E-001`

## Business objective

Historical Reports & Analytics reconcile Opportunity, Deal, digital attribution, and commercial recognition without treating loan amounts as company revenue.

## Canonical business path

```text
Mission Control → Reports & Analytics → date/product/lender/source filters → drill-down to Opportunity or Deal → CSV export
```

## Preconditions

| Item | Value |
|------|--------|
| Environment URL | Isolated `http://127.0.0.1:3000` or Hostinger production after authorised review |
| Auth | Frozen Business Certification Admin; BAT env vars required for authenticated UI |
| Persistence mode | Isolated 51081 `c1_journey_cert` for development evidence |
| Seed / fixture identities | Isolated certification records, not commercial performance |

## Steps (live application)

1. Open `/mission-control/reports` (or `/reports`, which redirects there).
2. Confirm Opportunity and Deal totals match the governed registries for the selected period.
3. Apply product, lender, source, campaign, geography, employee, team, and conversion filters.
4. Confirm one Opportunity with multiple lender Deals is counted once at Opportunity level and separately at Deal level.
5. Confirm projected, committed, earned, invoiced, received, outstanding, and payable remain distinct.
6. Confirm requested, sanctioned, and disbursed loan amounts are not labelled as company revenue.
7. Confirm visits, campaign spend, locality, PIN, and marketing ROI remain Unavailable.
8. Open a register row and confirm Opportunity or Deal identity is preserved.
9. Export CSV.

## Expected business outcomes

- Aggregate totals reconcile to underlying governed records.
- Isolated records are labelled as certification records, not commercial performance.
- Missing values remain Unavailable and are not shown as genuine zero unless the governed calculator returns zero.
- Non-admin financial categories remain Restricted.

## Related domains (re-run triggers)

- Opportunity Registry, Deal Registry, Accounting invoices/payments, commercial metrics
- Digital Intelligence attribution, Mission Control reports route, permission visibility

## Last run

Date: 2026-12-26  
Environment URL: Isolated compose against `127.0.0.1:51081` / `c1_journey_cert`  
Result: Targeted Pass. Authenticated UI BAT blocked because `CATALYST_BAT_*` is not configured.  
Evidence: `docs/chanakya-openai-operational-intelligence/milestone-06-targeted-evidence.json`
