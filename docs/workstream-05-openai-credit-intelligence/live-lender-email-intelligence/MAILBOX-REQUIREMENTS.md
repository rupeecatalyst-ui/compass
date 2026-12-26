# Live Lender Email Intelligence — Mailbox Requirements

Status: **Isolated certification complete · Live mailbox not authorised**

Chanakya production freeze remains **ACTIVE**. No live mailbox was accessed. No real lender email was sent.

## Isolated mailbox in use

| Item | Value |
|---|---|
| Isolated CC mailbox | `credit-intel@isolated.local` |
| Transport | Isolated synthetic outbox + `ingestSyntheticEmail` |
| Live SMTP | Disabled for this workstream |
| Live IMAP | Not polled |

The dedicated intelligence mailbox is added as a mandatory CC on every isolated lender submission.

## Existing operational infrastructure reused

| Concern | Existing path |
|---|---|
| Outbound operational SMTP | ECC CUSTOMERS profile · `operational-email-dispatch.service.ts` · `smtp-transport.service.ts` |
| SMTP secret | `ECC_CUSTOMERS_SMTP_PASSWORD` (and `ECC_<PROFILE>_SMTP_PASSWORD`) |
| Operational delivery gate | `ECC_OPERATIONAL_SMTP_DELIVERY_ENABLED` |
| Inbound IMAP config | `enterprise_inbound_email_server_configs` · `inbound-email-server-config.service.ts` |
| IMAP secret | `INBOUND_EMAIL_IMAP_PASSWORD` |
| IMAP env fallbacks | `INBOUND_EMAIL_ENABLED` · `INBOUND_EMAIL_IMAP_HOST` · `INBOUND_EMAIL_IMAP_PORT` · `INBOUND_EMAIL_IMAP_USER` · `INBOUND_EMAIL_MAILBOX` |
| Ingestion / thread match | `inboundEmailIngestionService` · `matchInboundEmailTransaction` · unique `(organizationId, messageId)` |
| EAR thread key | Outbound submit emits `sourceSystem: operational_email` with `messageId` |

No second email engine, mailbox registry, Deal engine, or intelligence platform was created.

## Dedicated live mailbox — Founder decision required

Do **not** reuse marketing, personal, or `connect@` mailboxes without Founder approval.

Required before any live test:

1. Founder names the dedicated Rupee Catalyst intelligence mailbox address.
2. Hostinger mailbox is created with IMAP and SMTP access.
3. Server-only secrets are installed. Values must never enter Git, browser, or chat.
4. Existing inbound IMAP infrastructure is pointed at that dedicated mailbox only after Founder authorisation.
5. Lender proposal submissions CC that mailbox.
6. Controlled live test uses Founder-authorised test mailboxes only. Genuine lenders and customers are excluded.

Prepared configuration keys, not activated:

- `CREDIT_INTELLIGENCE_MAILBOX`
- `CREDIT_INTELLIGENCE_IMAP_HOST`
- `CREDIT_INTELLIGENCE_IMAP_USER`
- `CREDIT_INTELLIGENCE_IMAP_PASSWORD`
- `CREDIT_INTELLIGENCE_SMTP_PASSWORD`

Isolated runtime continues to force `credit-intel@isolated.local` even if those keys are later set.

## Controlled live email test plan (not executed)

1. Founder authorises two dedicated test mailboxes: one employee sender and one synthetic lender recipient.
2. Confirm the intelligence mailbox is CC’d.
3. Send one approved proposal to the synthetic lender test mailbox only.
4. Reply from the synthetic lender mailbox with a document request.
5. Confirm thread match, OpenAI interpretation, EAR, ETE, and employee notification.
6. Repeat with a duplicate reply, a failed send, and an unmatched message.

Stop immediately if any message would reach a genuine lender or customer.
