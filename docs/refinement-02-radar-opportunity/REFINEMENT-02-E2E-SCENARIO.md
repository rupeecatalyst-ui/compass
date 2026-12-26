## E2E Business Scenario Pack — Refinement 02 CHANAKYA Radar & Opportunity Workspace

### Scenario ID
REFINEMENT-02-E2E-001

### Business path
Maker signs in → CHANAKYA Radar → Document Center and Credit Workbench for a Home Loan Opportunity → Unsecured Business Loan Opportunity → LIFE → programme association check for all five launch products

### Preconditions
- Isolated Catalyst One review server at http://localhost:3000
- Isolated certification database on loopback
- Authorised Maker identity from the isolated identity store
- Published programmes present for Home Loan, Home Loan Balance Transfer, Personal Loan, Loan Against Property, and Unsecured Business Loan
- Workstream 2 / Refinement 01 already closed on the same isolated review server

### Steps
1. Open http://localhost:3000/chanakya-radar.
2. Confirm the CHANAKYA Programme Evidence card is absent.
3. Confirm the dedicated Last Intelligence Refresh card is absent.
4. Confirm the signature quote remains, with compact spacing.
5. Open the intelligence information icon and confirm last refresh, next scheduled refresh, and snapshot status.
6. Confirm the Radar, intelligence score, and four operational quadrants are visible. Confirm Operational Vector, Concern, Trend, and scope filter remain.
7. Switch Radar → Kanban → Radar. Confirm Refresh Intelligence remains available.
8. Open Document Center for a Home Loan Opportunity. Confirm the Programme LOD Overlay card is absent and the Home Loan checklist remains.
9. Open Credit Workbench for the same Home Loan Opportunity. Confirm the Proposal Programme / Version card is absent and Home Loan document categories remain.
10. Open CHANAKYA Recommendation and LIFE for the Home Loan Opportunity. Confirm no Unsecured Business Loan or Home Loan programme from another product is cited as the operative programme.
11. Open Document Center, Credit Workbench, and LIFE for an Unsecured Business Loan Opportunity. Confirm the product is Unsecured Business Loan, business-document categories remain, and no Home Loan programme such as `BASE_BOI_HOME_LOAN` is displayed.
12. Repeat Document Center product visibility for Home Loan Balance Transfer, Personal Loan, and Loan Against Property.
13. Confirm each launch product maps to exactly one live published programme with the matching product code.

### Expected business outcomes
- Radar remains the operational intelligence surface, with scoring, filters, refresh, and Radar/Kanban switching preserved.
- Document Center and Credit Workbench no longer show standalone programme cards.
- Programme identity is bound to the Opportunity product. An Unsecured Business Loan does not inherit a Home Loan programme.
- EDIE document requirements follow the Opportunity product.
- LIFE and CHANAKYA Recommendation do not adopt an unrelated latest published programme.

### Related domains (re-run triggers)
- Radar snapshot chrome, refresh, filters, and Radar/Kanban switching
- Published programme query and product matching
- Document Center LOD / EDIE checklist
- Credit Workbench proposal citation and document categories
- CHANAKYA Recommendation and LIFE
- Opportunity product capture for the five launch products

### Last run
Date: 25 December 2026  
Environment URL: http://localhost:3000/chanakya-radar  
Result: Pass  
Evidence: `AFTER-CLOSEOUT-BAT.json`, before/after screenshots in `screenshots/`
