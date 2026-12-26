-- Enterprise Document Master applicability (additive, reversible).
-- Isolated localhost only. Does not drop, truncate, or rewrite existing rows.

ALTER TABLE "enterprise_document_types" ADD COLUMN "master_scope" TEXT NOT NULL DEFAULT 'organization';
ALTER TABLE "enterprise_document_types" ADD COLUMN "mandatory" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "enterprise_document_types" ADD COLUMN "requirement_period" TEXT;
ALTER TABLE "enterprise_document_types" ADD COLUMN "applicable_product_codes" JSONB;
ALTER TABLE "enterprise_document_types" ADD COLUMN "applicable_borrower_profiles" JSONB;
ALTER TABLE "enterprise_document_types" ADD COLUMN "applicable_constitutions" JSONB;
ALTER TABLE "enterprise_document_types" ADD COLUMN "applicability_all_products" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "enterprise_document_types" ADD COLUMN "applicability_all_borrower_profiles" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "enterprise_document_types" ADD COLUMN "applicability_all_constitutions" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "enterprise_document_types" ADD COLUMN "lod_rules" JSONB;
ALTER TABLE "enterprise_document_types" ADD COLUMN "custom_metadata" JSONB;

CREATE INDEX "edtype_org_scope_enabled_idx" ON "enterprise_document_types"("organization_id", "master_scope", "enabled");
