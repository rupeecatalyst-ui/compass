## E2E Business Scenario Pack — Refinement 01 Dashboard & Digital Lead Workbench

### Scenario ID
REFINEMENT-01-E2E-001

### Business path
Founder / Maker signs in → Dashboard quick actions → Digital Lead Workbench Case Actions → unique activity and note → reload → Customer 360 and converted Lead Information

### Preconditions
- Isolated Catalyst One review server at http://localhost:3000
- Isolated certification database on loopback
- Authorised Maker identity from the isolated identity store
- Existing New and Converted digital leads with linked Contact / Opportunity where required

### Steps
1. Open http://localhost:3000/dashboard and confirm the five quick actions.
2. New Contact opens Contacts with the create journey.
3. New Deal opens Loan Journey, then Contacts.
4. Open Tasks opens Tasks with the pending bucket.
5. My Deals opens My Deals with `scope=my_deals`.
6. Documents opens Document Workspace and loads opportunity cards.
7. Open Digital Lead Workbench. Record a unique activity and a unique note on an unconverted linked lead. Confirm both strings on the Activity tab, not only in the Case Actions box.
8. Reload and confirm the same lead and unique strings remain.
9. Open Customer 360 Activity and confirm the unique activity and note.
10. Repeat record / reload on a converted lead. Open Opportunity and confirm unique activity and note on Lead Information Activity Timeline. Open Customer 360 and confirm the same unique strings.
11. Open the Digital Leads drawer and confirm **Assigned Team Member**. Confirm 25/55/20 layout, filters, and Case Actions remain.

### Expected business outcomes
- Quick actions start the authorised workflows.
- Unique activity and note text appear immediately after save and after reload.
- Converted and unconverted linked records show the unique saved text.
- Employee terminology, layout, filters, and drawers remain.

### Related domains (re-run triggers)
- Dashboard quick-action routes
- Digital Lead Workbench selection, Case Actions, and `?lead=` restore
- EAR activity / note persistence and contact / opportunity projection
- Customer 360 and Lead Information timelines
- Contacts create deep link, Loan Journey, Tasks pending bucket, My Deals scope, Document Workspace

### Last run
Date: 25 December 2026  
Environment URL: http://localhost:3000/dashboard · http://localhost:3000/digital-workbench  
Result: Pass  
Evidence notes: unique activity and note visible on Activity, after reload, on Customer 360, and on converted Lead Information. Dashboard five actions opened authorised workflows. HTTP 200 alone was not treated as pass evidence.
