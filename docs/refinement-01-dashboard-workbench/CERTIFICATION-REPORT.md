# REFINEMENT 01 — Final Dashboard & Digital Lead Workbench Defect Closure

Date: 25 December 2026  
Environment: isolated localhost only  
Catalyst One review URLs: http://localhost:3000/dashboard · http://localhost:3000/digital-workbench  
Database: isolated loopback certification database  
HEAD: `ad63d071727c1a2059f983b885525fd7b84fb209`  
Branch: `develop/compass-saarathi-marketplace`  
Hostinger production freeze remains in force. Production hosts, production databases, and production migrations were not contacted. No commit, push, or deploy was performed.

Workstream 1 / Refinement 03 authentication and onboarding security closure was already complete before this workstream started. Those passed checks were not re-run.

## 1. Three-gate investigation

### Gate 1 — Data and SSOT

| Capability | Authoritative path |
|---|---|
| Dashboard quick actions | `SHELL_QUICK_ACTIONS` on User Home |
| New Contact | `/contacts?create=1` |
| New Deal | `/loan-journey?entry=dashboard` then Contacts |
| Open Tasks | `/tasks?bucket=pending` |
| My Deals | `/my-deals?scope=my_deals` |
| Documents | `/document-workspace` |
| Case Actions activity / note | `POST /api/digital-lead-workbench/:leadKey` · EAR `eventKind: notes` |
| Workbench Activity list | `listLeadActivity` · contactId / opportunityId · `eventBelongsToLead` |
| Linked records | Customer 360 · Lead Information Activity Timeline |

### Gate 2 — Root cause

Earlier API and automated BAT reports could save remarks, so the Founder FAIL was not “the API never stored the text.”

Founder-facing defects:

1. Dashboard quick actions pointed at list pages instead of the authorised create / pending / scoped workflows.
2. Recording activity on a **New** lead moved it to **In Progress**. The list refresh then selected another New lead, so the saved text disappeared from the open case.
3. Reload did not restore the worked lead.
4. Earlier automated checks treated HTTP 200, a confirmation notice, or leftover Case Actions textarea text as success. A hidden mobile notice also produced false BAT failures.

Workbench Activity now reads `detail.activity` from the digital-lead API. The open lead stays selected after refresh and is pinned in `?lead=` so reload restores the same case.

### Gate 3 — Architecture

Constitutional Health Check: **GREEN**. EAR, ETE, User Registry, lifecycle, and permissions were preserved. No new activity engine was added. Layout 25/55/20, conversation colours, filters, Case Actions, and dashboard drawers were retained.

## 2. Implementation summary

- Dashboard quick actions now open the authorised workflows.
- Contacts `create=1` opens the create journey.
- My Deals honours `scope=my_deals`.
- Workbench keeps the open lead selected and restores it from `?lead=` after reload.
- After save, Case Actions switches to the Activity tab and shows the unique saved text.
- Lead Acquisition drawers keep **Assigned Team Member**.

## 3. Investigation of earlier successful API / BAT reports

API diagnostic posts retrieved unique activity and note for converted and unconverted linked leads. The Founder-facing miss was selection / reload / assertion, not silent API loss. Closeout required unique text on the Activity tab, after reload, and on linked records.

## 4. Targeted browser BAT

Passed evidence was preserved across interrupted review-server restarts. HTTP 200 and confirmation notices were not treated as sufficient.

| Check | Result | Evidence |
|---|---|---|
| New Contact create journey | Pass | `CLOSEOUT-BAT.json` · `closeout-new-contact.png` |
| New Deal Loan Journey then Contacts | Pass | `CLOSEOUT-BAT.json` · `closeout-new-deal.png` |
| Open Tasks pending bucket | Pass | `CLOSEOUT-BAT.json` · `closeout-open-tasks.png` |
| My Deals scoped registry | Pass | `CLOSEOUT-BAT.json` · `closeout-my-deals.png` |
| Documents workspace loaded | Pass | `CLOSEOUT-REMAINING-BAT.json` · `closeout-documents.png` |
| Unconverted unique activity / note / reload | Pass | `CLOSEOUT-REMAINING-BAT.json` · `closeout-unconverted-saved.png` · `closeout-unconverted-reload.png` |
| Converted unique activity / note / reload | Pass | `CLOSEOUT-REMAINING-BAT.json` · `closeout-converted-saved.png` · `closeout-converted-reload.png` |
| Unconverted Customer 360 unique activity and note | Pass | `closeout-unconverted-360-activity.png` · `closeout-unconverted-360-note.png` |
| Converted Lead Information unique activity and note | Pass | `closeout-converted-opportunity-activity.png` · `closeout-converted-opportunity-note.png` |
| Converted Customer 360 unique activity and note | Pass | `CLOSEOUT-TAIL-BAT.json` · `closeout-converted-360-activity.png` · `closeout-converted-360-note.png` |
| Assigned Team Member drawer terminology | Pass | `CLOSEOUT-PRESERVE-BAT.json` · `closeout-dashboard-drawer.png` |
| 25/55/20 layout, filters, Case Actions | Pass | `CLOSEOUT-PRESERVE-BAT.json` · `closeout-workbench.png` |
| Authenticated dashboard and workbench review | Pass | `closeout-dashboard-final.png` · `closeout-workbench.png` |

Interrupted attempts (`CLOSEOUT-BAT.json` chunk timeout after My Deals; remaining run stopped after converted Opportunity when the review server dropped layout chunks) did not invalidate the later successful unique-content and linked-record checks.

## 5. Localhost review

Open http://localhost:3000/dashboard  
Open http://localhost:3000/digital-workbench

---

## Business & Functional Certification Report

### Development
- Build Status: ⚠️ Isolated production build not re-run in this refinement
- TypeScript Status: ⚠️ not re-run in this closeout
- Lint Status: ⚠️ not re-run in this closeout
- Smoke Test Status: ✅ authenticated dashboard and workbench rendered
- Verify Script Status: ✅ browser BAT engineering gate only

### E2E Business Scenario
- Scenario ID: REFINEMENT-01-E2E-001
- Scenario Pack path: `docs/refinement-01-dashboard-workbench/REFINEMENT-01-E2E-SCENARIO.md`
- Live run Status: ✅ Pass
- Environment URL: http://localhost:3000/dashboard · http://localhost:3000/digital-workbench
- Related domains covered: dashboard quick actions, Contacts create, Loan Journey, Tasks, My Deals, Document Workspace, Digital Lead Workbench Case Actions, EAR linked timelines
- Evidence: unique activity and note visible on Activity, after reload, on Customer 360, and on converted Lead Information

### Git
- Branch: `develop/compass-saarathi-marketplace`
- Commit Status: ⏸️ Not requested
- Working tree: uncommitted certified work present, including earlier preserved milestones

### Production identity (Gate 0)
- Tested hostname: localhost
- Environment: local isolated
- Hosting platform: local Next.js review server
- Deployment branch: not applicable
- Applicable release: unverified
- Deployed-release evidence: local working tree only
- Database target: isolated certification database
- Execution timestamp: 2026-12-24T20:16:38.714Z
- Test results: pass
- Unresolved blockers: Founder morning review

Do not substitute the local Git commit for a deployed release.

### Deployment
- Deployment Status: not authorised
- Tested URL: http://localhost:3000/dashboard · http://localhost:3000/digital-workbench

### Authentication
Authentication: ✅ Unchanged

### Implementation Summary
- Changed: dashboard quick-action routes; workbench lead selection and reload restore; Case Actions Activity retrieval; drawer terminology retained
- Files modified: `user-home-dashboard.tsx`, `lead-acquisition-kpi-section.tsx`, `digital-lead-workbench.tsx`, `directory-workspace.tsx`, `my-deals-workspace.tsx`, certification evidence
- Architectural decisions: reuse authorised workflows; EAR remains the activity SSOT; no new engine
- Completed: Founder-facing navigation and unique activity / note persistence closeout on isolated localhost
- Partially Completed: None
- Pending: Founder morning approval

### Final Status
🟡 Partially Ready — isolated BAT passed; Founder review pending. Not Business Certified.
