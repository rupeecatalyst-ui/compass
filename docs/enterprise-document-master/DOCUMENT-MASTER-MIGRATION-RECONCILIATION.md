# Enterprise Document Master — Migration and Reconciliation

**Environment:** isolated localhost only  
**Catalyst One:** `http://127.0.0.1:3000`  
**COMPASS:** `http://127.0.0.1:3011`  
**Database:** isolated Postgres `127.0.0.1:51081` / `c1_journey_cert`  
**Production freeze:** Chanakya / Hostinger freeze remains active. This migration was applied only to the isolated certification database.

## Decision

Catalyst One now has one loan-document authority:

| Concern | Authority |
|---|---|
| Document definition and applicability | `EnterpriseDocumentType` where `masterScope = loan` |
| Administration | `/admin/document-types` |
| LOD generation | `generateOpportunityLod` → `resolveMasterChecklistItems` |
| Durable first-cut LOD | `EnterpriseDocumentCustomerRequest` `requestKind = lod_checklist` |
| COMPASS checklist | Catalyst One LOD API, projected to COMPASS |
| Chanakya required documents | Persisted Opportunity LOD labels |

The certified EDIE catalogue remains the **migration seed and compatibility fallback** when master records are omitted. Runtime Opportunity, Document Center, COMPASS, and Chanakya paths load the Prisma master.

Lender programme overlays may supplement the master. They are not a second document master.

## Isolated schema change

Migration: `prisma/migrations/20261226090000_enterprise_document_master_applicability/`

Additive columns on `enterprise_document_types`:

- `master_scope`
- `mandatory`
- `requirement_period`
- `applicable_product_codes`
- `applicable_borrower_profiles`
- `applicable_constitutions`
- `applicability_all_products`
- `applicability_all_borrower_profiles`
- `applicability_all_constitutions`
- `lod_rules`
- `custom_metadata`

Rollback: `rollback.sql` drops only these additive columns and the supporting index. Existing document type rows, uploaded files, historical requests, participant ownership, and audit history are preserved.

No production migrate, no Hostinger deploy, no live email.

## Isolated master inventory

Latest isolated count:

- Loan-scoped document types: **48**
- Explicit Select All on products + borrower profiles + constitutions: **PAN Card only**
- Persisted `lod_checklist` requests: **17** at count time; later BAT created additional isolated requests

Primary Bank Statement is mandatory across launch products, using two certified codes rather than one universal code:

| Code | Products | Period |
|---|---|---|
| `doc:bank-statement` | Home Loan, Home Loan BT, Personal Loan, Unsecured Business Loan, and other non-LAP credit products | Primary operating account |
| `doc:bank-statement-12m` | LAP and Working Capital | Latest 12 months |

This preserves the certified EDIE period difference. Both codes are Select All on borrower profiles and constitutions.

## Applicability rules

A document is applicable when **all three** dimensions match, then existing conditional rules apply.

- Within one dimension, selections are OR
- Across dimensions, the rule is AND
- Select All is an explicit boolean
- Empty selections do **not** mean All
- Salaried borrowers with no captured constitution are matched as Individual
- Unknown self-employed / company constitution does **not** match constitution-specific documents
- Unknown product is never silently treated as Home Loan
- Unknown employment is never silently treated as Salaried

Conditional rules retained on the same document definition:

- Choice groups for identity and address proof
- Stage minimums, including Home Loan property folder at `soft_approval`
- Secured-facility conditions
- Existing-facility conditions
- GST-applicable overlay for GST returns
- Exceptional combinations, including Working Capital secured property ownership

## Certified mapping reconciliation

| Document | Mapping |
|---|---|
| PAN Card | Select All products, profiles, constitutions; mandatory |
| Primary Bank Statement | Mandatory; product-specific period codes above |
| Salary Slips | Salaried + Individual; income products including LAP |
| Partnership Deed | Partnership constitution; self-employed / company profiles |
| LLP Agreement | LLP only |
| COI | LLP, Private Limited, Public Limited, OPC |
| MOA / AOA | Private Limited and Public Limited |
| Board Resolution | Private Limited, Public Limited, LLP |
| Property ownership | LAP; secured only; WC secured exceptional combination |
| Property folder | Home Loan / Home Loan BT; stage-gated |
| BT sanction, statement, foreclosure, RTR | Home Loan Balance Transfer only |
| ITR / financials 2 years | LAP self-employed / company only |
| GST returns | Unsecured Business Loan and Working Capital; optional unless GST applicable |

Salaried LAP first-cut LOD observed on isolated Prisma master:

`doc:aadhaar`, `doc:property-ownership`, `doc:pan`, `doc:bank-statement-12m`, `doc:salary-slip`

It does **not** include ITR or business financials.

## Custom document

`doc:contract-letter` was created and mapped from administration without a code change. Isolated Personal Loan LOD and the isolated first-cut email both include Contract Letter.

## Retrieval compatibility

- Existing document type codes (`doc:*`) were retained
- Document Center hydrates the persisted Opportunity LOD and aligns checklist rows to that durable list
- Opportunity runtime now projects captured `borrowerLegalConstitution` so constitution documents resolve on Document Center
- COMPASS apply pages no longer carry a hardcoded application document list
- Chanakya credit-proposal context reads persisted LOD labels

## Items not retired

Legacy EDIE catalogue, choice-group helpers, and programme overlay merge remain until Founder clearance. They are no longer the Opportunity / COMPASS / Chanakya first-cut authority when master records are loaded.
