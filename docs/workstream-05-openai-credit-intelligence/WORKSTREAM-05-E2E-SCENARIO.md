## E2E Business Scenario Pack — OpenAI Credit Intelligence

### Scenario ID
WORKSTREAM-05-E2E-001

### Business path
Opportunity Document Center → Analyze Proposal → Credit Workbench Proposal workspace → employee edit / approve → confirmed isolated lender submission → linked Deal → isolated lender reply interpretation

### Preconditions
- Isolated Catalyst One at http://localhost:3000
- Isolated COMPASS at http://127.0.0.1:3001
- Isolated certification database on 127.0.0.1:51081
- Isolated maker identity from the certification identity file
- No live mailbox access
- No real lender SMTP
- Isolated OpenAI credential absent

### Steps
1. Sign in on isolated Catalyst One.
2. Open Document Center for an authorised Opportunity and confirm **Analyze Proposal**.
3. Upload or reuse a synthetic authorised document and analyse it.
4. Confirm the saved draft cites source document references from the uploaded binary.
5. Edit the draft, re-analyse, and confirm version history.
6. Approve the current version.
7. Copy or download the proposal and confirm no Deal is created by copy/download alone.
8. Send to Lender using an authorised Contact Registry recipient, CC/BCC, attachment selection, preview, and employee confirmation.
9. Confirm the isolated mailbox `credit-intel@isolated.local` is CC’d and no live email is sent.
10. Confirm the first confirmed submission creates one linked Deal and a resubmission reuses it.
11. Record a lender-specific decline and confirm the parent Opportunity is not closed by that decline.
12. Ingest a synthetic lender reply, confirm matching, interpretation, EAR/ETE persistence, duplicate skip, and unmatched quarantine.
13. Confirm a material lifecycle recommendation without automatic Opportunity closure.

### Expected business outcomes
- Analysis reads authorised uploaded document binaries.
- Draft, versions, and approval persist on the Opportunity.
- Confirmed initial submission creates one Deal; resubmission does not duplicate it.
- Copy/download do not create a Deal.
- Decline recording does not close the parent Opportunity.
- Isolated reply matching, interpretation, duplicate skip, and unmatched quarantine succeed.
- Live OpenAI certification remains blocked while the isolated credential is absent.

### Related domains (re-run triggers)
- Document Registry / authorised binary retrieval
- Opportunity snapshot persistence
- Credit Workbench Proposal workspace
- Lender Contact Registry
- Deal Engine uniqueness
- Inbound email matching and quarantine
- EAR and ETE

### Last run
Date: 25 December 2026  
Environment URL: http://localhost:3000 · http://127.0.0.1:3001  
Result: Pass for isolated synthetic BAT · Live AI certification blocked  
Evidence: `BAT-RESULTS.json` · `UI-BAT.json` · screenshots
