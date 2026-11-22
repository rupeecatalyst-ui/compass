-- Mutual Funds Phase 2. Additive only. Do not apply to production without approval.

ALTER TABLE "enterprise_investment_recommendation_lines"
  ADD COLUMN IF NOT EXISTS "investment_mode" TEXT;

ALTER TABLE "enterprise_investment_recommendations"
  ADD COLUMN IF NOT EXISTS "suitability_assessment_id" TEXT;

ALTER TABLE "enterprise_investment_transactions"
  ADD COLUMN IF NOT EXISTS "evidence_status" TEXT,
  ADD COLUMN IF NOT EXISTS "evidence_reference" TEXT,
  ADD COLUMN IF NOT EXISTS "evidence_channel" TEXT,
  ADD COLUMN IF NOT EXISTS "evidence_confirmed_on" TEXT,
  ADD COLUMN IF NOT EXISTS "confirming_employee_id" TEXT;

ALTER TABLE "enterprise_investment_presentations"
  ADD COLUMN IF NOT EXISTS "template_version" TEXT,
  ADD COLUMN IF NOT EXISTS "delivery_error" TEXT;

CREATE TABLE IF NOT EXISTS "enterprise_investment_schemes" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "scheme_code" TEXT NOT NULL,
  "amc_name" TEXT,
  "scheme_name" TEXT NOT NULL,
  "category" TEXT,
  "plan_option" TEXT,
  "direct_or_regular" TEXT,
  "scheme_status" TEXT NOT NULL DEFAULT 'inactive',
  "source" TEXT,
  "effective_from" TIMESTAMP(3),
  "restrictions" TEXT,
  "approval_status" TEXT NOT NULL DEFAULT 'unapproved',
  "catalogue_version" INTEGER NOT NULL DEFAULT 1,
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "enterprise_investment_schemes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eis_org_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "eis_org_code_key" ON "enterprise_investment_schemes"("organization_id", "scheme_code");

CREATE TABLE IF NOT EXISTS "enterprise_investment_suitability_assessments" (
  "id" TEXT NOT NULL,
  "case_id" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'assessment_pending_policy',
  "methodology_version" TEXT,
  "objective" TEXT,
  "horizon" TEXT,
  "risk_answers" JSONB NOT NULL DEFAULT '{}',
  "liquidity_needs" TEXT,
  "financial_capacity" TEXT,
  "investment_experience" TEXT,
  "rationale" TEXT NOT NULL,
  "author_user_id" TEXT NOT NULL,
  "review_status" TEXT NOT NULL DEFAULT 'not_reviewed',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "enterprise_investment_suitability_assessments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eisa_case_fk" FOREIGN KEY ("case_id") REFERENCES "enterprise_investment_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "eisa_case_version_key" ON "enterprise_investment_suitability_assessments"("case_id", "version");
