# Mandate 02 — Isolated certification report

**Date:** 2026-12-24  
**Scope:** Customer-facing COMPASS Saarathi / Loan Fitness Check, including all five Founder-approved refinements of 22 December and the 24 December closure requirements.  
**Mandate 01:** Closed at `f92456aa95c5a7f43a30375b6bb52fb67101f47a`. This Mandate 02 work did not change Digital Lead Workbench.  
**Push / deploy:** Not performed.

## Implementation summary

- Customer refusal is exactly: `I specialise in loans and financing solutions. This query falls outside my area of expertise.`
- Employee Bible SB-03 remains: `I'm not trained for this subject.`
- Domain validation runs before any LLM call.
- First-turn domain enrichment no longer treats absent memory as an established consultation.
- Recommendations reuse published Catalyst One programmes and `recommendPublishedLendersFromOptions`.
- A customer can interrupt structured qualification with a relevant financing question and resume at the pending question.
- Incomplete assessments resume only after OTP verification; the public token is rotated.

## Closure requirements

| # | Requirement | Result |
|---|-------------|--------|
| 1 | Exact Recommendation Engine code-path evidence | Pass — see `MANDATE-02-CLOSURE-EVIDENCE.md` |
| 2 | First-turn bypass closed; employee Bible preserved | Pass |
| 3 | Interrupt financing question, then resume pending question | Pass |
| 4 | Isolated production-mode build, TypeScript, relevant lint | See engineering section |
| 5 | Standalone Mandate 02 candidate and commit manifest | See checkpoint section |
| 6 | Recovery snapshot and local engineering checkpoint | See checkpoint section |
| 7 | Isolated OpenAI credential configuration identified | Identified; credential absent; live AI pending |

## Engineering gates

| Gate | Result |
|------|--------|
| C1 `tsc --noEmit` | PASS |
| COMPASS `tsc --noEmit` | PASS |
| `tsc -p tsconfig.server.json --noEmit` | FAIL — pre-existing `chanakya-conversation.repository.ts` Json typing; file unchanged by Mandate 02 |
| Relevant C1 / COMPASS lint | PASS |
| Isolated C1 production build | PASS — Prisma probe `UP_TO_DATE`; migrate skipped |
| Isolated COMPASS production build | PASS |
| Standalone C1 + COMPASS production candidate | Conversation, first-turn, interrupt, recommendations, handoff PASS |
| OTP resume on production `NODE_ENV` | Fail-closed as designed — isolated OTP test transport is ignored when `NODE_ENV=production`. OTP resume remains certified on isolated development runtime. |

## Isolated identity

| Item | Value |
|------|--------|
| Catalyst One | `http://127.0.0.1:3000` |
| COMPASS | `http://127.0.0.1:3001` |
| Database | `c1_journey_cert@127.0.0.1:51081` |
| Isolation gate | PASS |
| Hosting | Local isolated certification, not Hostinger production |
| Live OpenAI | Absent in C1 and COMPASS env |

## BAT results

### Test-double / deterministic

| Pack | Result |
|------|--------|
| `QUICK_COMPARE_PROOF` | PASS |
| QC API BAT (isolated development runtime) | 19/19 PASS |
| QC API BAT (standalone production candidate) | Conversation / interrupt / recommendations PASS; OTP resume fail-closed under production `NODE_ENV` |
| First-turn bypass | PASS |
| Interrupt / resume | PASS |
| Five launch products | PASS |
| Memory skip | PASS |
| Secure resume | PASS |
| Mobile 320 / 360 / 390 / 430 | PASS |
| Five-product UI reports | PASS |
| Desktop 1280 branding | PASS |
| C1 employee first-turn probe | PASS — Bible refusal unchanged |

### Live AI

**Pending.** No isolated OpenAI credential is configured. Live-model refusal, greeting, jailbreak, and recommendation language were not certified.

## Outstanding defects / limits

1. Live OpenAI BAT remains pending until an isolated credential is provided.
2. `tsc -p tsconfig.server.json --noEmit` fails on pre-existing `server/repositories/chanakya-conversation/chanakya-conversation.repository.ts` Json typing. That file is unchanged by Mandate 02.
3. Keyboard-safe layout uses `visualViewport` and `--qc-keyboard-inset`. Playwright cannot fully emulate a device OS keyboard.
4. Production Hostinger was not tested, deployed, or migrated.

## Final status

**Partially Ready.** Isolated test-double BAT and engineering closure passed. Live AI certification is pending. This is not production readiness.

---

## Business & Functional Certification Report

### Development

- Build Status: ✅ Isolated C1 and COMPASS production-mode builds
- TypeScript Status: ✅ C1 `tsc --noEmit` and COMPASS `tsc --noEmit`; ⚠️ server tsc baseline defect unrelated to Mandate 02
- Lint Status: ✅ relevant Mandate 02 files
- Smoke Test Status: ✅ Isolated standalone C1 and COMPASS production servers
- Verify Script Status: ✅ `QUICK_COMPARE_PROOF: PASS` (engineering gate only)

### E2E Business Scenario

- Scenario ID: MANDATE-02-E2E-001
- Scenario Pack path: `docs/co-mandate-02/MANDATE-02-E2E-SCENARIO.md`
- Live run Status: ✅ Pass on isolated COMPASS for test-double paths; ⏸️ Live AI pending
- Environment URL: http://127.0.0.1:3001/quick-compare
- Related domains covered: domain gate, QC service, recommendations, journey publication, conversation layout, OTP resume
- Evidence: first-turn refusal, interrupt/resume, five product reports, exact refusal, memory skip, OTP resume

### Git

- Branch: `develop/compass-saarathi-marketplace`
- Commit Status: local engineering checkpoint after successful certification
- Working tree: unrelated dirty files preserved
- Parent HEAD: `f92456aa95c5a7f43a30375b6bb52fb67101f47a`

### Production identity (Gate 0)

- Tested hostname: `127.0.0.1`
- Environment: isolated local certification
- Hosting platform: local Next.js, not Hostinger
- Deployment branch: not applicable
- Applicable release: unverified for production
- Deployed-release evidence: production was not contacted
- Database target: isolated `c1_journey_cert` on `127.0.0.1:51081`
- Execution timestamp: 2026-12-24
- Test results: isolated test-double Pass; live AI pending
- Unresolved blockers: isolated OpenAI credential absent

### Deployment

- Deployment Status: not authorised
- Tested URL: http://127.0.0.1:3001/quick-compare

### Authentication

Authentication: ✅ Unchanged

### Implementation Summary

- Changed: Mandate 02 customer Saarathi closure, governed recommendations, first-turn bypass closure, interrupt/resume, five approved refinements
- Files modified: see `docs/co-mandate-02/MANDATE-02-MILESTONE-MANIFEST.md`
- Architectural decisions: customer SB-03 override only on COMPASS; employee Bible unchanged; no new recommendation engine
- Completed: closure evidence, test-double BAT, isolated engineering gates
- Partially Completed: live AI BAT
- Pending: live AI certification with an isolated OpenAI credential

### Final Status

🟡 Partially Ready
