-- Extend the existing ROI profile check to the approved Personal Loan, LAP,
-- and Unsecured Business Loan profiles. Does not insert or update configuration rows.

ALTER TABLE "roi_category_configurations" DROP CONSTRAINT "roi_cat_profile_check";

ALTER TABLE "roi_category_configurations"
    ADD CONSTRAINT "roi_cat_profile_check"
    CHECK (
        ("product_code" = 'PERSONAL_LOAN' AND "security_profile" = 'unsecured')
        OR ("product_code" = 'LAP' AND "security_profile" = 'secured')
        OR ("product_code" = 'BUSINESS_LOAN_UNSECURED' AND "security_profile" = 'unsecured')
        OR ("product_code" = 'WORKING_CAPITAL_SECURED' AND "security_profile" = 'secured')
        OR ("product_code" = 'WORKING_CAPITAL_UNSECURED' AND "security_profile" = 'unsecured')
        OR ("product_code" = 'EDUCATION_LOAN' AND "security_profile" IN ('secured', 'unsecured'))
    );
