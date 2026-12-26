# Digital Lead Workbench — Final UI & Operational Certification

Date: 24 December 2026  
Environment: isolated loopback only  
Catalyst One: `http://127.0.0.1:3000`  
COMPASS: `http://127.0.0.1:3001`  
Database: `127.0.0.1:51081` / `c1_journey_cert`  
HEAD: `ad63d071727c1a2059f983b885525fd7b84fb209`  
Branch: `develop/compass-saarathi-marketplace`  
Hostinger production freeze remains in force. Production hosts, production databases, and production migrations were not contacted. No commit, push, or deploy was performed.

A separate Founder mockup image file was not present in the repository, Screenshots folder, or Downloads. The written Founder layout contract was used as the visual acceptance reference: Incoming Leads 25% · Customer Intelligence 55% · Case Actions 20%.

## 1. Three-gate investigation

### Gate 1 — Data & SSOT

| Capability | Authoritative engine |
|---|---|
| Lead list / detail / assignment overlay | Digital Lead Workbench + `digitalLeadDeskState` |
| Employee assignment | User Registry via `/api/users/assignable?authorised=1`; overlay `assignedUserId`; session `claimedByUserId`; Opportunity `primaryOwnerUserId` when converted |
| Activity / notes | Enterprise Activity Registry (`enterpriseActivityService.emit` / `list`) |
| Follow-ups | Enterprise Task Engine (`registerEteTask` + durable persist / `saveEnterpriseTaskState`) |
| Conversation history | Existing Saarathi / COMPASS conversation persistence; not modified |

### Gate 2 — Implementation root cause

Founder BAT observed that activity recording did not appear operational. Live isolated evidence before the correction:

- Activity, note, and follow-up POST returned HTTP 200 and EAR rows were persisted.
- UI `act()` did not reload the Activity tab. Immediate Activity count was `0`; after reload it was `1`.
- Activity rows did not display employee name.
- `emitBestEffort` could swallow persistence failure.
- EAR list ANDed `contactId` and `opportunityId`, which hid pre-conversion history after Opportunity conversion.
- Follow-up reschedule was a no-op because ETE persist returned the existing task for the same `autoRuleId`.
- Incoming Leads showed duplicate **Unassigned** because `priorityLabel()` reused the assignment label.
- Mandate 01 BAT treated HTTP 200 as Pass and did not verify UI retrieval.

### Gate 3 — Architecture

Constitutional Health Check: **GREEN**.

The correction reuses EAR, ETE, User Registry, and the existing workbench overlay. It does not add a second activity engine, assignment store, follow-up registry, customer record, Opportunity record, hardcoded employee list, or schema change. Lead Acquisition Dashboard cards and drawers were not modified.

## 2. Corrective implementation

- Reloaded lead detail after every Case Action and rendered Activity from the detail payload.
- Persisted `actorName` and displayed employee name with timestamp.
- Used durable EAR `emit` with the Compass gateway `organizationId`; failed the action if EAR did not persist.
- Listed activity by contact and by Opportunity separately, then retained events that belong to the selected lead, including pre-conversion `qc:` history.
- Rescheduled follow-ups through `saveEnterpriseTaskState`.
- Removed Unassigned from `priorityLabel()`; pending and overdue follow-ups now surface on unassigned leads.
- Renamed Banker Workspace to Case Actions and replaced banker assignment terminology with Team Member wording.
- Applied the 25 / 55 / 20 desktop layout, collapse rail, and mobile Case Actions drawer.
- Added success / failure notices, duplicate-submit guard, and mandatory-field validation.

## 3. Engines reused

- Digital Lead Workbench overlay and `/api/digital-lead-workbench`
- Enterprise Activity Registry
- Enterprise Task Engine
- User Registry assignable users
- Existing conversation history and Customer 360 EAR projection
- Existing RBAC, authentication, and organisation isolation

## 4. Files modified

Production:

- `src/components/catalyst-one/digital-lead-workbench/digital-lead-workbench.tsx`
- `server/services/digital-lead-workbench/digital-lead-workbench.service.ts`
- `src/lib/digital-lead-workbench/lifecycle.ts`
- `src/types/digital-lead-workbench.ts`
- `src/types/enterprise-activity-registry.ts`
- `server/services/enterprise-activity/enterprise-activity.service.ts`

Certification / BAT selectors:

- `scripts/t1048u-isolated-digital-lead-rbac-bat.mjs`
- `scripts/t1048u-isolated-digital-lead-mobile-bat.mjs`
- `scripts/digital-lead-ui-refinement-capture.mjs`
- `scripts/digital-lead-case-actions-*.mjs`
- `docs/digital-lead-workbench-case-actions/`

Lead Acquisition Dashboard cards and drawers were not changed. Unrelated dirty COMPASS / journey files were left untouched.

## 5. Before-and-after screenshots

Evidence folder: `docs/digital-lead-workbench-case-actions/screenshots/`

Before:

- `before-desktop-1280-dark.png`
- `before-laptop-1366-dark.png`
- `before-desktop-1440-dark.png`
- `before-desktop-1440-light.png`
- `before-desktop-1440-conversation-dark.png`
- `before-desktop-1920-dark.png`
- `before-mobile-320-dark.png`
- `before-activity-immediate.png`
- `before-activity-reload.png`

After:

- `after-desktop-1280-dark.png`
- `after-laptop-1366-dark.png`
- `after-desktop-1440-dark.png`
- `after-desktop-1440-light.png`
- `after-desktop-1440-conversation-dark.png`
- `after-desktop-1920-dark.png`
- `after-case-actions-collapsed.png`
- `after-mobile-320-dark.png`
- `after-mobile-360-dark.png`
- `after-mobile-390-dark.png`
- `after-mobile-430-dark.png`
- `after-tablet-768-dark.png`
- `after-mobile-390-case-actions.png`
- `after-activity-immediate.png`
- `after-activity-reload.png`
- `after-notes-success.png`
- `after-follow-up-success.png`

True-before captures for mobile 360 / 390 / 430 / 768 were interrupted by isolated C1 memory restarts before the layout change. After captures exist for those widths.

## 6. Operational viewport measurements

Desktop three-panel measurements after the layout change:

| Viewport | Operational share | Height | Row shares | Aligned |
|---|---:|---|---|---|
| 1280 × 800 | 73.1% | 585/800 | 25.4 / 54.2 / 20.3 | Yes |
| 1366 × 768 | 72.0% | 553/768 | 25.4 / 54.3 / 20.3 | Yes |
| 1440 × 900 dark | 79.1% | 712/900 | 25.4 / 54.3 / 20.3 | Yes |
| 1440 × 900 light | 79.1% | 712/900 | 25.4 / 54.3 / 20.3 | Yes |
| 1920 × 1080 | 82.5% | 892/1080 | 25.3 / 54.4 / 20.3 | Yes |

All measured desktop viewports exceeded the 70% operational-height target. Full record: `docs/digital-lead-workbench-case-actions/VIEWPORT-MEASUREMENTS.json`.

## 7. Functional BAT — Case Actions

Isolated synthetic identities were used. Persistence was verified by subsequent retrieval, including UI reload. Button visibility alone was not treated as Pass.

| Control / check | Result | Evidence |
|---|---|---|
| Assign Team Member | Pass | Assignment persisted and retrieved on detail |
| Reassign Team Member | Pass | Second assignee retrieved on detail |
| Record Activity | Pass | Marker retrieved from detail and Activity tab immediately and after reload |
| Record Notes | Pass | Note persisted; UI notice `Notes recorded.` |
| Schedule Follow-up | Pass | Status `follow_up`; pending due retrieved |
| Follow-up reschedule | Pass | One ETE task; due date updated |
| Activity History | Pass | Chronological order; employee name and timestamp visible |
| Pending Follow-ups | Pass | `followUps=1` filter returned the lead |
| Overdue Follow-ups | Pass | `pendingFollowUp.overdue=true`; priority `Overdue follow-up` |
| Assignment Status | Pass | Incoming Leads assignment label updated after assign / reassign |
| Invalid note / assign / follow-up | Pass | HTTP 400 |
| Unauthenticated action | Pass | HTTP 401 |
| VIEWER rejection | Pass | HTTP 403 |
| Cross-organisation GET / POST | Pass | HTTP 404 |
| Reload persistence | Pass | Activity and note retrieved after reload |
| Reauthentication persistence | Pass | Pre-conversion activity retrieved after login again |
| Before conversion | Pass | Activity and notes recorded on unconverted lead |
| After conversion | Pass | Pre-conversion history retained; later note visible on Opportunity EAR |
| Customer 360 EAR visibility | Pass | Contact EAR list returned the workbench activity |
| No duplicate activity | Pass | Marker count = 1 |
| Collapse / reopen Case Actions | Pass | Collapsed rail and expanded panel both observed |

Summaries:

- `FUNCTIONAL_BAT_SUMMARY pass=23 fail=0`
- Remaining BAT `pass=6 fail=0`
- Linked BAT `pass=8 fail=0`

On the isolated database, Compass gateway organisation and the first organisation by `createdAt` currently match. EAR HTTP list still defaults to that first organisation when a caller does not pass `organizationId`. Workbench list/detail pass the Compass organisation explicitly.

## 8. Regression results

| Gate | Result | Notes |
|---|---|---|
| TypeScript `npx tsc --noEmit` | Pass | Exit 0 |
| Lint on changed UI / types | Pass | No ESLint warnings or errors |
| Isolated production-mode build | Pass | `PROD_BUILD_EXIT=0`; Prisma generate succeeded; migrate-on-build skipped; 227 pages |
| Mandate 01 API BAT | Pass 20/20 | E/F skipped because the first Saarathi lead was already converted; pre-existing selector. Activity certified separately |
| Mandate 01 UI BAT | 11 pass / 1 fail | Workbench checks passed. Final `/dashboard` wait for heading **Digital Leads** failed because the certified Lead Acquisition Dashboard replaced that heading with KPI cards. Pre-existing; Lead Acquisition was not altered |
| RBAC regression BAT | Pass 14/14 | Includes organisation isolation |
| Mobile regression BAT | Pass 36/36 | 320 / 360 / 390 / 430 / 768 and desktop |
| UI refinement BAT | Pass 9/9 | Conversation segregation and compact filters |
| Lead Acquisition Dashboard BAT | Pass 74/74 | Re-run after this closeout; cards and drawers unchanged |

Pre-existing engineering baseline: `tsconfig.server.json` Chanakya Json typing errors remain outside this directive.

## 9. Remaining defects or dependencies

- Founder visual approval is still required against the approved mockup. The mockup image itself was not available in this workspace.
- Mandate 01 UI BAT dashboard heading check remains stale against the certified Lead Acquisition Dashboard.
- EAR HTTP list organisation default remains first-org unless a caller supplies `organizationId`. Isolated certification currently has matching organisations.
- `datetime-local` presentation follows the browser locale.
- True-before mobile screenshots above 320 px were not captured.
- Production Hostinger certification was not executed and is not authorised.

## 10. Proposed milestone commit manifest

Do not commit until Founder visual and functional approval.

Proposed files:

```
src/components/catalyst-one/digital-lead-workbench/digital-lead-workbench.tsx
server/services/digital-lead-workbench/digital-lead-workbench.service.ts
src/lib/digital-lead-workbench/lifecycle.ts
src/types/digital-lead-workbench.ts
src/types/enterprise-activity-registry.ts
server/services/enterprise-activity/enterprise-activity.service.ts
scripts/t1048u-isolated-digital-lead-rbac-bat.mjs
scripts/t1048u-isolated-digital-lead-mobile-bat.mjs
scripts/digital-lead-ui-refinement-capture.mjs
scripts/digital-lead-case-actions-capture.mjs
scripts/digital-lead-case-actions-capture-one.mjs
scripts/digital-lead-case-actions-functional-bat.mjs
scripts/digital-lead-case-actions-remaining-bat.mjs
scripts/digital-lead-case-actions-linked-bat.mjs
scripts/digital-lead-case-actions-mobile-drawer-shot.mjs
scripts/digital-lead-case-actions-probe.mjs
scripts/digital-lead-case-actions-probe-2.mjs
scripts/digital-lead-case-actions-probe-3.mjs
scripts/digital-lead-case-actions-probe-4.mjs
scripts/digital-lead-case-actions-ui-before.mjs
scripts/digital-lead-case-actions-ui-diag.mjs
docs/digital-lead-workbench-case-actions/
```

Keep unrelated dirty COMPASS, journey, ROI, and governed-customer-journey files out of this milestone.

Suggested message, when approved:

```
Preserve the Founder-approved Digital Lead Workbench Case Actions layout and operational recording.
```

## 11. Git status and recovery snapshot

- Branch: `develop/compass-saarathi-marketplace`
- HEAD: `ad63d071727c1a2059f983b885525fd7b84fb209` — Preserve the Founder-approved interactive Lead Acquisition Dashboard.
- Working tree: uncommitted Case Actions work plus unrelated dirty files
- Commit: pending Founder approval
- Recovery snapshot: `C:\RC-Case-Actions-Pending-Founder-Approval-2026-12-24`
- Prior approved snapshot retained: `C:\RC-Three-Milestone-Approved-2026-12-24`

## Business & Functional Certification Report

### Development

- Build Status: Pass
- TypeScript Status: Pass
- Lint Status: Pass
- Smoke Test Status: Pass — isolated login page HTTP 200 after production build restart
- Verify Script Status: Pass — engineering gate only

### E2E Business Scenario

- Scenario ID: DIGITAL-LEAD-CASE-ACTIONS-E2E-001
- Scenario Pack path: `docs/digital-lead-workbench-case-actions/CERTIFICATION-REPORT.md`
- Live run Status: Pass on isolated `http://127.0.0.1:3000`
- Environment URL: `http://127.0.0.1:3000/digital-workbench`
- Related domains covered: assignment, EAR activity/notes, ETE follow-up, Customer 360 EAR, Opportunity EAR, RBAC, organisation isolation, Lead Acquisition Dashboard
- Evidence: persistence and retrieval through workbench detail, Activity tab, EAR list, ETE task list, and reload / reauthentication

### Git

- Branch: `develop/compass-saarathi-marketplace`
- Commit Status: Pending Founder visual and functional approval
- Working tree: uncommitted certified work present

### Production identity (Gate 0)

- Tested hostname: `127.0.0.1`
- Environment: isolated local
- Hosting platform: local Next.js, not Hostinger
- Deployment branch: not applicable
- Applicable release: unverified for production; local HEAD `ad63d071727c1a2059f983b885525fd7b84fb209` plus uncommitted Case Actions work
- Deployed-release evidence: production was not contacted
- Database target: isolated `c1_journey_cert` on `127.0.0.1:51081`
- Execution timestamp: `2026-12-24T19:46:34+05:30`
- Test results: isolated functional Pass
- Unresolved blockers: Founder visual / functional approval; Hostinger freeze

### Deployment

- Deployment Status: not authorised
- Tested URL: `http://127.0.0.1:3000`

### Authentication

Authentication: Unchanged

### Implementation Summary

- Changed: Digital Lead Workbench layout, Case Actions terminology, activity / notes / follow-up operational retrieval
- Files modified: listed in section 4
- Architectural decisions: reuse EAR, ETE, User Registry, and workbench overlay; no new persistence mechanism
- Completed: layout, Case Actions operations, isolated BAT, engineering gates
- Partially Completed: Founder visual acceptance against the missing mockup image
- Pending: Founder approval, then milestone commit if requested

### Final Status

Partially Ready — isolated operational BAT passed. Awaiting Founder visual and functional approval. Not production certified.
