# Digital Lead Workbench — UI refinement manifest

**Status:** Founder visual BAT approved · Milestone preservation  
**Workstream:** B only · separate from Mandate 02 checkpoint `e8b13cfb76ee68583214dba533587cb3b4705e09`  
**Scope:** Presentation only. Business rules, APIs, authentication, schema, persistence and lifecycle engines unchanged.

## Include if approved

- `src/components/catalyst-one/digital-lead-workbench/digital-lead-workbench.tsx`
- `scripts/digital-lead-ui-refinement-capture.mjs`
- `scripts/digital-lead-ui-refinement-bat.mjs`
- `docs/digital-lead-workbench-ui-refinement/`

## Exclude

- Mandate 02 files and commit `e8b13cfb`
- Mandate 01 commit `f92456aa`
- Unrelated dirty COMPASS / journey / ROI / publication files
- Production deploy, migration, Git push

## Refinement 1 — Operational space

- Compact title and counters
- Frequent search and assignment controls stay visible
- Secondary filters move into **Show filters**, collapsed by default
- Active-filter count, chips and **Clear filters**
- Independent desktop panel scrolling preserved

## Refinement 2 — Conversation segregation

- Saarathi left, green sender, green-tinted bubble
- Customer right, blue sender, blue-tinted bubble
- Actual customer name when present; otherwise **Customer**
- Compact neutral timestamps
- Complete transcript, chronological order, independent conversation scroll

## Viewport utilisation

| Viewport | Before | After | Change |
|----------|--------|-------|--------|
| 1440×900 | 62.7% | 77.9% | +15.2 pts |
| 1280×800 | 56.5% | 71.9% | +15.4 pts |
| 1366×768 | 54.7% | 70.7% | +16.0 pts |

All three after measurements meet the 65% minimum and the 70% target.

## Evidence

- Before / after screenshots: `docs/digital-lead-workbench-ui-refinement/screenshots/`
- Filter, conversation, light-theme and mobile evidence in the same folder

## Certification

- UI refinement BAT: 9/9 Pass
- RBAC BAT: 14/14 Pass
- Mobile BAT: 36/36 Pass
- TypeScript: Pass
- Lint: Pass

Founder visual BAT approved on 2026-12-24. This manifest is the Milestone 2 preservation inventory.
