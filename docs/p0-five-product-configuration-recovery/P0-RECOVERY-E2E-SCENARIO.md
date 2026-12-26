# E2E Business Scenario Pack — P0 five-product configuration recovery

### Scenario ID

`P0-CONFIG-RECOVERY-E2E-001`

### Business path

20 December isolated certification evidence → current isolated inventory → recoverability decision. No customer journey was executed in this reconciliation.

### Preconditions

- Isolated Catalyst One / COMPASS only
- Current certification database `127.0.0.1:51081` / `c1_journey_cert`
- No Hostinger, no production Supabase, no commit, push, or deploy
- Do not overwrite the current certification database

### Steps

1. Locate 20 December certification reports, inventories, activation scripts, and result JSON.
2. Inventory the current isolated database read-only.
3. Search this laptop for dumps or programme exports of the 20 December database.
4. Compare current `M02-*` fields with approved 20 December lender policy and publication completeness rules.
5. Compare published journey definitions with approved journey drafts.
6. Record OTP publication state and runtime OTP flags without printing secrets.
7. Recover into a separate database only if a verified baseline dump or fully approved payload set is available.

### Expected business outcomes

- Root cause of 39 versus 5 is identified.
- Missing fields are classified as genuine, intentionally unset, or recoverable.
- Current overnight certification database remains intact.

### Related domains (re-run triggers)

- Isolated database reprovision
- Programme publication
- Journey publication
- Advantage schedules
- OTP configuration

### Last run

Date: 25 December 2026  
Environment: isolated `127.0.0.1:51081` / `c1_journey_cert`  
Result: Reconciliation complete. Recovery not executed — verified dump not present on this laptop.  
Evidence: `LIVE-INVENTORY.json`, `RECONCILIATION-MATRIX.md`, `RECONCILIATION-REPORT.md`
