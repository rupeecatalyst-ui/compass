## E2E Business Scenario Pack — Five-Product Launch Readiness Audit

### Scenario ID
WORKSTREAM-04-E2E-001

### Business path
Read-only inspection of Catalyst One programme inventory → COMPASS published journeys → Saarathi Loan Fitness Check → Digital Lead Workbench visibility

### Preconditions
- Isolated Catalyst One at http://localhost:3000
- Isolated COMPASS at http://127.0.0.1:3001
- Isolated certification database
- No programme publication or configuration change during the audit

### Steps
1. Inventory current lenders and published / unpublished programmes for the five launch products.
2. Record ROI, tenure, loan limits, FOIR/DBR/LTV, minimum income, and salaried / self-employed flags.
3. Open Document Center for one Opportunity of each launch product and record the Primary Applicant EDIE checklist.
4. Open each COMPASS landing and apply page. Confirm landing CTA, Let's begin, and published journey config.
5. Record OTP and Advantage flags from published journey DTOs.
6. Open Saarathi Loan Fitness Check. Distinguish current live AI availability from earlier test-double certification.
7. Open Digital Lead Workbench and confirm Saarathi leads are visible after load.

### Expected business outcomes
- Current inventory is reported separately from historical certification.
- Test-double Saarathi evidence is not treated as live AI certification.
- Missing configurations and launch blockers are listed without inventing lender policy.

### Related domains (re-run triggers)
- Lender Registry programmes
- Product journey publication
- EDIE Document Center
- COMPASS Advantage schedules
- Saarathi Quick Compare / Digital Lead Workbench

### Last run
Date: 25 December 2026  
Environment URL: http://localhost:3000 · http://127.0.0.1:3001  
Result: Audit complete · Launch status Not Ready  
Evidence: `FIVE-PRODUCT-LAUNCH-READINESS-AUDIT.md` · `PRODUCT-LENDER-MATRIX.md`
