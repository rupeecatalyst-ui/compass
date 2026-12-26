-- Reversible rollback for isolated localhost only.
DROP INDEX IF EXISTS "edtype_org_scope_enabled_idx";
ALTER TABLE "enterprise_document_types" DROP COLUMN IF EXISTS "custom_metadata";
ALTER TABLE "enterprise_document_types" DROP COLUMN IF EXISTS "lod_rules";
ALTER TABLE "enterprise_document_types" DROP COLUMN IF EXISTS "applicability_all_constitutions";
ALTER TABLE "enterprise_document_types" DROP COLUMN IF EXISTS "applicability_all_borrower_profiles";
ALTER TABLE "enterprise_document_types" DROP COLUMN IF EXISTS "applicability_all_products";
ALTER TABLE "enterprise_document_types" DROP COLUMN IF EXISTS "applicable_constitutions";
ALTER TABLE "enterprise_document_types" DROP COLUMN IF EXISTS "applicable_borrower_profiles";
ALTER TABLE "enterprise_document_types" DROP COLUMN IF EXISTS "applicable_product_codes";
ALTER TABLE "enterprise_document_types" DROP COLUMN IF EXISTS "requirement_period";
ALTER TABLE "enterprise_document_types" DROP COLUMN IF EXISTS "mandatory";
ALTER TABLE "enterprise_document_types" DROP COLUMN IF EXISTS "master_scope";
