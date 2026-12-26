# Milestone 08A / 08B — Outstanding Migration Inventory

Date: 26 December 2026  
Production schema evidence: authenticated Supabase Table Editor, project `unpjfzvlokovobxgvazo`, read-only  
Production migrations executed: **none**  
Isolated migrate `UP_TO_DATE` is **not** treated as production compatibility.

## Release-candidate migrations

| Migration | Classification | Local / remote | Production evidence | Release need | Rollback |
|---|---|---|---|---|---|
| `20261223023000_digital_lead_desk_state` | Additive · Already applied | Present on local HEAD and remote `d139e765` | `_prisma_migrations` finished 2026-12-25 15:43:18. Table `digital_lead_desk_states` present, 19 columns, 0 estimated rows | Not outstanding | Dropping the table would destroy desk overlay rows. Do not roll back as part of this release. |
| `20261226090000_enterprise_document_master_applicability` | Additive | Untracked locally. Absent on remote `d139e765`. Comment says isolated localhost only | Absent from `_prisma_migrations`. `enterprise_document_types` still 24 columns. `master_scope` absent | **Required** by reconciled Document Master / LOD code and `prisma/schema.prisma` | Local `rollback.sql` drops the new index and columns. That reverse path is potentially destructive of any values written after apply. Forward apply is additive with defaults. |

Forward SQL adds `master_scope`, `mandatory`, `requirement_period`, applicability JSON columns, `lod_rules`, `custom_metadata`, and index `edtype_org_scope_enabled_idx`. Defaults keep existing rows readable.

## Historical `_prisma_migrations` rows — not outstanding schema work

Production `_prisma_migrations` = 99 records = 97 committed folders + 2 unfinished duplicate attempts.

| Migration | Finished sibling | Unfinished row | SQL character | Action |
|---|---|---|---|---|
| `20260724200000_co_arch_003_active_opportunity_uniqueness` | finished 2026-07-24 16:21:44 | unfinished `finished_at` null | Data transformation + potentially destructive index replace | Already applied. Do not re-run. Do not delete the unfinished row in this closure. |
| `20260725010000_adr_018_w1_opportunity_lifecycle` | finished 2026-07-24 19:46:58, checksum matches local CRLF SQL | unfinished older checksum | Enum `ADD VALUE` only | Already applied. Do not re-run. Do not delete the unfinished row in this closure. |

## Counts

- Local migration folders: 98, including untracked Document Master applicability
- Local HEAD and remote `d139e765`: 97 committed folders
- Production latest finished migration: desk state, 25 December 2026 15:43:18

## Compatibility conclusion

The only outstanding production migration required by the reconciled release candidate is `20261226090000_enterprise_document_master_applicability`. Apply it only after Founder authorisation, a fresh verified backup, and with `PRISMA_MIGRATE_DEPLOY_ON_BUILD` remaining false. Do not execute it in this closure.
