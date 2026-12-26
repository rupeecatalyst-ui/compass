# Milestone 04 — Catalyst One Operational Defect Closure & Approved Refinements

**Status:** DEVELOPMENT COMPLETE — BUSINESS ACCEPTANCE DEFERRED  
**Environment:** isolated localhost only  
**Catalyst One:** `http://127.0.0.1:3000`  
**Database:** isolated Postgres `127.0.0.1:51081` / `c1_journey_cert`  
**Date:** 2026-12-26  
**Production freeze:** ACTIVE  
**Git:** uncommitted work present. No commit, push, Hostinger deploy, production migrate, live customer communication, lender programme publication, or production AI activation.

Business Certification is **not** granted. Milestone 05 is **not** authorised.

## 1. Constitutional Health Check

**GREEN**

- Catalyst One remains the sole SSOT.
- One Opportunity continues to own many lender Deals.
- Case Workbench activity reads Enterprise Activity Registry / conversation activity. No second activity store.
- Document Center continues to consume the persisted Opportunity LOD and Document Registry.
- Customer 360, ownership, permissions, source governance, and Accounting integrations were not redesigned.
- Published production lender programmes were not changed.

## 2. Existing functionality reused

- Opportunity Registry, Enterprise Deal Registry, EAR, conversation activity, Document Registry, persisted LOD, Document Master / EDIE
- Case Workbench desk, expand / split view, existing columns, filters, dates, and actions
- My Deals `my_deals` / `my_team` scopes
- Authorised document binary route already used by download / registry preview
- Canonical product and lender-stage labels already used by the Case Workbench read model

Customer 360, opportunity assignment / handover, Dialogue / Activity Centre, tasks, follow-ups, and notifications were treated as existing operational surfaces. No verified gap required a new module.

## 3. Approved refinements completed

- Case Workbench Live Activity Feed: compact single-line ticker in normal / split view; wider activity column when Deals are expanded; latest EAR activity first; existing date retained; full text on hover / accessible label
- My Assigned Deals and My Team Deals filter labels on My Deals scope controls

## 4. Verified defects corrected

| Observation | Correction |
|---|---|
| Persisted Opportunity LOD omitted item status, so employee hydration defaulted every item to `pending` | `GET /api/enterprise-opportunities/:id/lod` now returns durable status and projects received status from the matching active Document Registry record |
| Document Center Complete vs LOD pending | Checklist alignment now treats uploaded / under verification / verified as received; Document Center reloads persisted LOD after upload |
| Upload did not update persisted LOD item status | Document upsert / replace marks the matching LOD item received without overwriting verified items |
| Document Center preview used only the in-session blob cache | Viewer now retrieves the authorised binary, matching download / registry preview |
| Optional LOD rows | 01A optional-only category rows remain in place |
| Case Workbench Last activity showed only a date | Desk now shows the date plus latest governed activity text |

## 5. Targeted technical test results

| Check | Result |
|---|---|
| `npx tsc --noEmit` | Pass |
| Targeted ESLint on changed client files | Pass — 0 errors |
| Isolated targeted script `scripts/milestone-04-c1-operational-targeted.mjs` | Pass 15 / 15 |
| LOD status projection | Pass — 10 / 10 items returned status; uploaded item `uploaded` |
| Authorised binary retrieval | Pass — 45 bytes, `application/pdf` |
| Deal / Opportunity EAR activity projection | Pass |
| Assigned / team Deal search | Pass |

Evidence: `docs/c1-operational-defect-closure/TARGETED-RESULTS.json`

## 6. Outstanding gaps and genuine blockers

- Hostinger Founder Business Acceptance remains deferred.
- Representative visual confirmation of the loaded Case Workbench ticker and My Deals labels is a Hostinger acceptance requirement. Isolated `next dev` restarted on memory pressure during capture; the first screenshot still showed Loading. No further localhost performance investigation was undertaken.
- The isolated stub PDF remains a 45-byte non-standard fixture. Binary retrieval passed. In-browser PDF rendering of that fixture is not a production-file proof.
- UI clipping / nested-scroll observations from earlier localhost walks remain for Hostinger visual acceptance. OPP-2026-000168 was not re-inspected.
- Milestone 02 / 03 carry-forwards remain unchanged.

## 7. Updated consolidated milestone tracker

See `docs/chanakya-openai-operational-intelligence/CONSOLIDATED-MILESTONE-TRACKER.md`.
