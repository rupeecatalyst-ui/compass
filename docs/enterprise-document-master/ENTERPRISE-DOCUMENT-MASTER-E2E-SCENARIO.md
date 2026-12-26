# E2E Business Scenario Pack — Enterprise Document Master & LOD Simplification

## Scenario ID

`ENTERPRISE-DOCUMENT-MASTER-E2E-001`

## Business objective

An administrator maintains one loan Document Master, and Catalyst One, COMPASS, and the first-cut customer email all use the same durable Opportunity LOD.

## Canonical business path

```text
Admin Document Master
  → Opportunity first-cut LOD persisted
  → Document Center displays the same requirements
  → COMPASS retrieves the same checklist
  → Isolated first-cut email carries the same items and upload link
```

## Preconditions

| Item | Value |
|---|---|
| Environment URL | `http://127.0.0.1:3000` and `http://127.0.0.1:3011` |
| Auth | Isolated certification identities; credentials are not recorded here |
| Migrations applied | Isolated additive Document Master applicability migration only |
| Persistence mode | Isolated Prisma |
| Seed / fixture identities | Isolated certification identities and isolated assignee fixture |

## Steps (isolated application)

1. Open `/admin/document-types` and confirm PAN Card is mandatory, active, and Select All on products, borrower profiles, and constitutions.
2. Confirm Contract Letter exists as an administrator-created mapped document.
3. Generate / open a salaried Personal Loan Opportunity LOD and confirm PAN, bank statement, salary slips, and Contract Letter.
4. Open Document Center for an LLP Unsecured Business Loan Opportunity and confirm PAN Card and LLP Agreement.
5. Start COMPASS applications for Home Loan, Home Loan BT, Personal Loan, LAP, and Unsecured Business Loan and retrieve the Catalyst One checklist.
6. Submit a COMPASS Personal Loan application and confirm isolated email capture, assigned employee CC, and duplicate prevention on resubmit.
7. Reload and re-authenticate, then confirm the persisted LOD is unchanged.

## Expected business outcomes

| # | Observable result | Pass? |
|---|-------------------|-------|
| 1 | One Document Master workspace can create and map a custom document | Yes |
| 2 | PAN is universally mandatory | Yes |
| 3 | Salaried LAP omits self-employed financial documents | Yes |
| 4 | Property documents stay off Personal Loan and Unsecured Business Loan | Yes |
| 5 | Partnership / LLP / corporate constitution documents appear when constitution is captured | Yes on Catalyst One and COMPASS UBL |
| 6 | Durable LOD survives reload and re-login | Yes |
| 7 | COMPASS API checklist matches Catalyst One Personal Loan LOD | Yes |
| 8 | Isolated first-cut email lists the same Personal Loan items and upload link | Yes |
| 9 | Assigned employee CC is present | Yes |
| 10 | Application retry does not send a second email | Yes |
| 11 | COMPASS documents upload UI shows the same items | Yes — PAN Card and Upload file on desktop and mobile |

## Negative / regression checks

| # | Must not happen | Pass? |
|---|-----------------|-------|
| 1 | Empty applicability silently means All | Yes |
| 2 | Unknown product falls back to Home Loan | Yes |
| 3 | Live external email transmission | Yes — isolated transport only |
| 4 | Production migrate or Hostinger deploy | Yes — not performed |

## Related domains (re-run triggers)

- Document Type Master schema or applicability
- EDIE / LOD generation
- Opportunity persistence and constitution capture
- Document Center hydration
- COMPASS journey config, LOD projection, submit, and operational email
- Chanakya persisted LOD context

## Last run log

| Date | URL | Result | Evidence notes | Runner |
|---|---|---|---|---|
| 2026-12-26 | `http://127.0.0.1:3000` / `http://127.0.0.1:3011` | Isolated Pass | Live matrix, employee BAT, COMPASS API/email BAT, C1 browser BAT, COMPASS documents UI, upload/retrieval, and isolated email passed. Hostinger was not tested. | Isolated certification |
| 2026-12-26 | `http://127.0.0.1:3000` / `http://127.0.0.1:3011` | Isolated Pass — Founder review | Milestone 01A closed the outstanding COMPASS browser journeys, LAP constitution capture, Personal Loan `ageYears` questionnaire, optional GST visibility, product terminology, and EDIE fail-closed master authority. Hostinger was not tested. Business Certification is not claimed. | Isolated certification |

## Certification gate

- [x] Scenario Pack executed on isolated app
- [x] All expected isolated outcomes observed
- [ ] Product Owner acceptance (only then: Business Certified)

**Engineering verify scripts:** informational only — not a substitute for this pack.

**Module status:** OPEN. Isolated implementation is ready for Founder review. Business Certification is not claimed.
