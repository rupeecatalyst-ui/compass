# Mandate 02 — Engineering checkpoint manifest

**Status:** Dedicated local Git engineering checkpoint  
**Parent / Mandate 01 preserved:** `f92456aa95c5a7f43a30375b6bb52fb67101f47a`  
**Branch:** `develop/compass-saarathi-marketplace`  
**Do not include:** unrelated dirty files, production deploy, migrations, or Git push.  
**Live AI certification:** Pending isolated OpenAI credential.

## Include

### Customer-facing governance

- `src/constants/sarathi-customer-facing.ts`
- `src/lib/compass-quick-compare/domain-gate.ts`
- `src/lib/compass-quick-compare/response-validation.ts`
- `src/lib/enterprise-ai-platform/conversation-experience/customer-greeting.ts`
- `src/lib/enterprise-ai-platform/conversation-experience/turn-orchestrator.ts`
- `src/lib/enterprise-ai-platform/conversation-experience/consultation-reasoning.ts`
- `src/lib/enterprise-ai-platform/read-connectors/connectors.ts`
- `src/lib/enterprise-ai-platform/read-connectors/durable-registry-reads.ts`

### COMPASS Loan Fitness Check

- `server/services/compass-quick-compare/quick-compare.service.ts`
- `server/services/compass-quick-compare/governed-recommendations.ts`
- `src/constants/compass-quick-compare.ts`
- `src/lib/compass-quick-compare/conversation.ts`
- `src/lib/compass-quick-compare/finance.ts`
- `src/lib/compass-quick-compare/proof.ts`
- `src/types/compass-quick-compare.ts`
- `compass/src/components/quick-compare/quick-compare-experience.tsx`
- `compass/src/components/layout/conversation-site-chrome.tsx`
- `compass/src/components/layout/site-layout.tsx`
- `compass/src/components/layout/site-header.tsx`
- `compass/src/app/layout.tsx`
- `compass/src/app/globals.css`

### Isolated certification

- `scripts/seed-isolated-mandate-02-sarathi.ts`
- `scripts/mandate-02-qc-bat.mjs`
- `scripts/mandate-02-refinements-ui-bat.mjs`
- `scripts/mandate-02-c1-employee-probe.ts`
- `scripts/mandate-02-isolated-db-identity.mjs`
- `docs/co-mandate-02/MANDATE-02-CUSTOMER-FACING-GOVERNANCE-ADDENDUM.md`
- `docs/co-mandate-02/MANDATE-02-E2E-SCENARIO.md`
- `docs/co-mandate-02/MANDATE-02-CERTIFICATION-REPORT.md`
- `docs/co-mandate-02/MANDATE-02-CLOSURE-EVIDENCE.md`
- `docs/co-mandate-02/MANDATE-02-MILESTONE-MANIFEST.md`
- `docs/co-mandate-02/screenshots/`

## Preserve, do not revert

Journey-publication work already present in Quick Compare finance/service files remains in those files. Mandate 02 extended those files; it did not replace the publication gate.

## Exclude

- Mandate 01 commit `f92456aa`
- Unrelated dirty COMPASS discovery / home-loan / journey files
- Digital Lead Workbench UI refinement (Workstream B; not this checkpoint)
- `docs/governed-customer-journey-release/`
- `scripts/t1030u-*`, `scripts/t1041u-*`
- Production env, Hostinger, Supabase, Vercel
