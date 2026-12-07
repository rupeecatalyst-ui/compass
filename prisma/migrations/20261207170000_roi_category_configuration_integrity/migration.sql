-- Additive integrity for the unapplied ROI category table.
-- Does not update, delete, or backfill any existing business row.

ALTER TABLE "roi_category_configurations"
    ADD CONSTRAINT "roi_cat_maker_checker_check"
    CHECK (
        "lifecycle_status" NOT IN ('approved', 'active')
        OR ("checker_user_id" IS NOT NULL AND "checker_user_id" <> "maker_user_id")
    );

CREATE UNIQUE INDEX "roi_cat_one_active_profile_key"
    ON "roi_category_configurations" ("organization_id", "product_code", "security_profile")
    WHERE "lifecycle_status" = 'active' AND "is_deleted" = false;
