# Milestone 02 — CHANAKYA & OpenAI Operational Intelligence Closure

Date: 26 December 2026  
Environment: isolated `http://127.0.0.1:3000` · database `127.0.0.1:51081` / `c1_journey_cert`  
Status: **DEVELOPMENT COMPLETE — BUSINESS ACCEPTANCE DEFERRED**  
Business Certification: **not declared**  
Production freeze: **ACTIVE**  
Git: uncommitted. No commit, push, Hostinger deploy, production migration, live mailbox, live lender email, or production AI activation.

## Constitutional Health Check

**GREEN.** Existing CHANAKYA document intelligence, credit proposal workspace, conversation OpenAI gateway, EAR, ETE, Deal Engine, and Opportunity snapshot remain the only paths. No parallel engine was introduced.

## Three evidence gates

1. **SSOT.** Document reading stays on `buildChanakyaDocumentIntelligencePack`. Proposal and reply intelligence stay on `creditProposalWorkspaceService`. OpenAI calls stay on `chanakya-conversation-intelligence/model-port`.
2. **Root cause.** Isolated Catalyst One loads `CHANAKYA_CONVERSATION_API_KEY`. Conversation analysis used that key. Image OCR resolved only `DOCUMENT_VISION_API_KEY` / `OPENAI_API_KEY`, so OCR stayed unconfigured. The gateway also discarded token usage and collapsed failures to `null`.
3. **Change.** Wire OCR to the existing CHANAKYA credential, record usage/failure on the existing gateway, persist traces on the Opportunity workspace, and enforce the operational token budget.

## Previously existing functionality reused

- Document reading / OCR ports / financial table extraction
- Governed proposal compose, conflict handling, FOIR/DSCR/LTV refusal
- Credit Workbench proposal workspace, employee approval, isolated lender submit
- Isolated inbound matching, interpretation, ETE follow-up, notifications
- EAR traceability
- Existing CHANAKYA OpenAI credential and conversation model port

## Development completed

- Image OCR now resolves `CHANAKYA_CONVERSATION_API_KEY` after the dedicated vision keys.
- When only the CHANAKYA conversation credential is present, vision uses the conversation model.
- Gateway now returns usage, latency, HTTP status, and failure class.
- Proposal versions and lender-reply recommendations persist AI traces.
- Opportunity workspace accumulates token usage against a configurable operational budget.
- Employee proposal chips show token usage or failure class.
- Generate timeout aligned to 45 seconds.

## Verified defects corrected

- Isolated live OpenAI was available for proposal rewrite while image OCR remained `PROVIDER_NOT_CONFIGURED`.
- Live OpenAI calls left no durable token or failure record.

## Targeted test results

| Check | Result |
|---|---|
| `npx tsc --noEmit` | Pass |
| Targeted ESLint on changed files | Pass |
| Wiring / gateway / analyze telemetry | 17/17 Pass · `TARGETED-RESULTS.json` |
| Isolated lender-reply telemetry | 12/12 Pass · `REPLY-TELEMETRY-RESULTS.json` |
| Live analyze | `live_openai` · 1096 tokens |
| Live reply interpretation | `usedLiveOpenAi=true` · 370 tokens · ETE task and notification queued |

## Outstanding gaps and genuine blockers

- Founder Business Acceptance deferred to consolidated Hostinger review.
- Scanned PDF OCR still requires Azure Document Intelligence or later approved rasterization. Isolated Azure credentials are absent.
- Live intelligence mailbox and operational SMTP remain unauthorised.
- Milestone 01 / 01A carry-forward observations remain on the consolidated tracker. They do not block authorised document binary reading for this milestone.
- Production CHANAKYA / OpenAI activation remains frozen.

## Next

Await Founder authorisation before Milestone 03.
