# Saarathi production OpenAI credential arrangement

Status: prepared, not installed. Subject to privacy approval and production approval.

This arrangement does not create a production key, change Hostinger environment variables, or activate live Saarathi in production.

## Separation

| Environment | Credential | Holder |
|---|---|---|
| Isolated development | Restricted development OpenAI key | Isolated Catalyst One process environment only |
| Production | Separate restricted production service-account key | Catalyst One Hostinger server environment only, after approval |

The development key must not be copied into production. The production key must not be copied into isolated start scripts, COMPASS, the browser, Git, chat, screenshots, or logs.

## Production placement

1. Create a dedicated production OpenAI project and a restricted service-account key after privacy and production approval.
2. Install the key only as Catalyst One server-side `OPENAI_API_KEY`.
3. Keep `QUICK_COMPARE_OPENAI_API_KEY` unused in production unless a later approval names it as the sole production variable.
4. Keep COMPASS free of OpenAI credentials. COMPASS continues to call Catalyst One through the existing gateway.
5. Keep spending controls: session token cap, output cap, timeout, retry, daily INR budget, and OpenAI project spend limit.
6. Do not send PAN, Aadhaar, or other unnecessary identity documents in Saarathi prompts.

## Installation method after approval

Use a masked Hostinger environment-variable entry performed by an authorised operator. Do not paste the secret into Cursor chat, source files, GitHub, or production documentation.

## Current state

- Isolated live certification: accepted
- Production credential: not created in this closure
- Production activation: not authorised
