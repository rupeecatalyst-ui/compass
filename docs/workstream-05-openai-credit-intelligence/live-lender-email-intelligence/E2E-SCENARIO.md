# E2E Business Scenario Pack — Live Lender Email Intelligence

### Scenario ID
LIVE-LENDER-EMAIL-INTELLIGENCE-E2E-001

### Business path
Approved proposal → employee confirmation → isolated lender submission → Deal create/reuse → synthetic lender response → OpenAI interpretation → EAR recording → ETE task → employee notification

### Preconditions
- Isolated Catalyst One at `http://127.0.0.1:3000`
- Isolated certification database on `127.0.0.1:51081` / `c1_journey_cert`
- Isolated maker identity from the certification identity file
- Isolated OpenAI credential present in the localhost process
- No live mailbox access
- No real lender SMTP

### Steps
1. Sign in on isolated Catalyst One.
2. Create an isolated Opportunity with authorised documents and analyse the proposal.
3. Approve the current proposal version.
4. Confirm copy/download alone does not create a Deal.
5. Attempt submission with a missing attachment and confirm it is rejected.
6. Simulate a failed delivery and confirm no Deal is created.
7. Submit the approved proposal to an authorised lender Contact Registry recipient with the isolated intelligence mailbox in CC.
8. Retry the same approved version and confirm no duplicate email or Deal.
9. Submit to a second lender and confirm a separate Deal.
10. Simulate ambiguous delivery, confirm retry is blocked, then reconcile as delivered and reuse the existing Deal.
11. Ingest a synthetic lender reply on the outbound thread, including a malicious instruction and customer contact channels.
12. Confirm live OpenAI interpretation, privacy filtering, EAR, ETE follow-up task, and employee notification.
13. Confirm duplicate inbound skip, wrong-thread quarantine, lender decline without Opportunity closure, and employee confirmation of any material recommendation.

### Expected business outcomes
- Only an approved proposal can be submitted.
- Failed sends do not create Deals.
- Repeat submissions to the same lender reuse the existing Deal.
- Different lenders create separate Deals.
- OpenAI extracts only facts present in the reply.
- Lender statements are not applied as enterprise decisions.
- Customer mobile numbers and email addresses do not enter interpretation output.
- Unmatched or ambiguous emails enter manual review.

### Related domains (re-run triggers)
- Credit proposal workspace submit / inbound interpretation
- Deal Engine create/reuse
- Inbound email matching
- EAR / ETE / notification emission
- Privacy redaction before OpenAI

### Last run
Date: 2026-12-26 · Environment: `http://127.0.0.1:3000` · Result: Pass 34/34 · Evidence: `CERT-RESULTS.json` · Opportunity `OPP-2026-000040`
