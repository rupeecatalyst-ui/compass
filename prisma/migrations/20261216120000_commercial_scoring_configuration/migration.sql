-- Additive commercial scoring configuration.
-- Does not alter ROI category rows, Home Loan tables, or existing business data.

CREATE TABLE "commercial_scoring_configurations" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "product_code" TEXT NOT NULL,
    "security_profile" TEXT NOT NULL,
    "scoring_json" JSONB NOT NULL,
    "lineage_id" TEXT NOT NULL,
    "version_number" INTEGER NOT NULL DEFAULT 1,
    "previous_version_id" TEXT,
    "lifecycle_status" TEXT NOT NULL DEFAULT 'draft',
    "labelled_unapproved" BOOLEAN NOT NULL DEFAULT true,
    "simulation_only" BOOLEAN NOT NULL DEFAULT true,
    "maker_user_id" TEXT NOT NULL,
    "checker_user_id" TEXT,
    "effective_from" TIMESTAMP(3) NOT NULL,
    "effective_until" TIMESTAMP(3),
    "approved_at" TIMESTAMP(3),
    "activated_at" TIMESTAMP(3),
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "audit_json" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "commercial_scoring_configurations_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "commercial_scoring_configurations"
    ADD CONSTRAINT "commercial_scoring_configurations_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "commercial_scoring_configurations"
    ADD CONSTRAINT "scoring_profile_check"
    CHECK (
        ("product_code" = 'PERSONAL_LOAN' AND "security_profile" = 'unsecured')
        OR ("product_code" = 'LAP' AND "security_profile" = 'secured')
        OR ("product_code" = 'BUSINESS_LOAN_UNSECURED' AND "security_profile" = 'unsecured')
        OR ("product_code" = 'WORKING_CAPITAL_SECURED' AND "security_profile" = 'secured')
        OR ("product_code" = 'WORKING_CAPITAL_UNSECURED' AND "security_profile" = 'unsecured')
        OR ("product_code" = 'EDUCATION_LOAN' AND "security_profile" IN ('secured', 'unsecured'))
    );

ALTER TABLE "commercial_scoring_configurations"
    ADD CONSTRAINT "scoring_maker_checker_check"
    CHECK (
        "lifecycle_status" NOT IN ('approved', 'active')
        OR ("checker_user_id" IS NOT NULL AND "checker_user_id" <> "maker_user_id")
    );

CREATE UNIQUE INDEX "scoring_org_lineage_version_key"
    ON "commercial_scoring_configurations"("organization_id", "lineage_id", "version_number");

CREATE INDEX "scoring_org_profile_status_idx"
    ON "commercial_scoring_configurations"("organization_id", "product_code", "security_profile", "lifecycle_status");

CREATE UNIQUE INDEX "scoring_one_active_profile_key"
    ON "commercial_scoring_configurations" ("organization_id", "product_code", "security_profile")
    WHERE "lifecycle_status" = 'active' AND "is_deleted" = false;
