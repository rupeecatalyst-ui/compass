-- Additive ROI category configuration.
-- Stores approved thresholds for Working Capital and Education Loan security profiles.
-- Does not backfill thresholds and does not alter existing product, journey, or weight rows.

CREATE TABLE "roi_category_configurations" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "product_code" TEXT NOT NULL,
    "security_profile" TEXT NOT NULL,
    "category_a_at_most" TEXT NOT NULL,
    "category_b_at_most" TEXT NOT NULL,
    "lineage_id" TEXT NOT NULL,
    "version_number" INTEGER NOT NULL DEFAULT 1,
    "previous_version_id" TEXT,
    "lifecycle_status" TEXT NOT NULL DEFAULT 'draft',
    "labelled_unapproved" BOOLEAN NOT NULL DEFAULT true,
    "simulation_only" BOOLEAN NOT NULL DEFAULT true,
    "maker_user_id" TEXT NOT NULL,
    "checker_user_id" TEXT,
    "approved_at" TIMESTAMP(3),
    "activated_at" TIMESTAMP(3),
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "audit_json" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "roi_category_configurations_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "roi_category_configurations"
    ADD CONSTRAINT "roi_category_configurations_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "roi_category_configurations"
    ADD CONSTRAINT "roi_cat_lifecycle_status_check"
    CHECK ("lifecycle_status" IN ('draft', 'checker_review', 'approved', 'rejected', 'active', 'superseded'));

ALTER TABLE "roi_category_configurations"
    ADD CONSTRAINT "roi_cat_profile_check"
    CHECK (
        ("product_code" = 'WORKING_CAPITAL_SECURED' AND "security_profile" = 'secured')
        OR ("product_code" = 'WORKING_CAPITAL_UNSECURED' AND "security_profile" = 'unsecured')
        OR ("product_code" = 'EDUCATION_LOAN' AND "security_profile" IN ('secured', 'unsecured'))
    );

CREATE UNIQUE INDEX "roi_cat_org_lineage_version_key"
    ON "roi_category_configurations" ("organization_id", "lineage_id", "version_number");

CREATE INDEX "roi_cat_org_profile_status_idx"
    ON "roi_category_configurations" ("organization_id", "product_code", "security_profile", "lifecycle_status");
