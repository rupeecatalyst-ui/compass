# Milestone 08B — Proposed Hostinger Staging Configuration

Date: 26 December 2026  
Status: **PLAN ONLY — not provisioned**  
Vercel: **not used**  
Founder approval of this exact plan is required before any website, database, DNS, or environment change.

## Existing resources verified 26 December

Hostinger Business Web Hosting, Asia (India), expires 2027-06-30:

- 9 of 100 websites used
- Disk 3.35 GB of 200 GB
- Inodes 103513 of 600000
- RAM 3072 MB shared · CPU 2 cores · max processes 120
- Live snapshot: CPU avg 1% peak 19%; memory avg 77 MB peak 619 MB

Production applications already on this plan:

- Catalyst One `catalyst-one.rupeecatalyst.com` · Node 22 · root `./` · branch `compass-hl03-conversation-first` · SHA `d139e765`
- COMPASS `rupeecatalyst.com` / `www.rupeecatalyst.com` · Node 24 · root `compass` · branch `compass-hostinger-production` · SHA `d139e765`

Placeholder PHP/HTML `*.hostingersite.com` sites are not Node staging substitutes.

Supabase production project `unpjfzvlokovobxgvazo` remains production-only. Isolated local `51081` / `51082` are not Hostinger-reachable.

## Minimum practical staging

1. Two new Hostinger Node.js web apps on the existing Business plan:
   - Catalyst One staging, Node 22, root `./`
   - COMPASS staging, Node 24, root `compass`
2. Non-production hostnames, not the production domains. Exact names to be approved before DNS.
3. Deploy from a **non-watched** branch. Staging auto-deployment **OFF**.
4. Separate non-production Supabase project. Do **not** restore production into staging. Restore-to-new-project would copy production customer records.
5. Staging environment variables use only staging database credentials and staging Catalyst One URL. No production write credentials.
6. Authenticated Founder Business Acceptance on staging only.

## Staging safety switches

Keep disabled on staging:

- Live customer / lender communications and production SMTP / SMS
- Commercial programme publication
- Campaign send
- Production tracking / pixels
- Unauthorised CHANAKYA / OpenAI / Sarathi production AI
- `PRISMA_MIGRATE_DEPLOY_ON_BUILD`

Use isolated OTP / email transports only if Founder later authorises staging BAT fixtures. Keep synthetic `M02-*` / `JC-*` programmes and isolated customer fixtures off any commercial path.

## Incremental cost

| Item | Evidence | Incremental cost |
|---|---|---|
| Two extra Hostinger Node websites | Current plan 9/100 websites | No extra website purchase indicated while under 100. Shared 3 GB RAM may become tight; BAT load unverified. |
| Isolated Supabase project on the existing Pro org | Official Supabase pricing: additional Micro project from about USD 10/month | About USD 10/month if a new Micro project is created. Exact invoice depends on compute and disk. |
| Restore-to-new-project BETA | Visible on production backups page | Not recommended for staging because it copies production data. |
| PITR | Disabled; public add-on price USD 100/month per 7 days | Not required for this staging plan. |

No paid service is to be created until this plan is approved.

## Not authorised by this plan

Provisioning, public staging endpoints, production credential reuse, production migrate, production deploy, Vercel, or 08C / 08D.
