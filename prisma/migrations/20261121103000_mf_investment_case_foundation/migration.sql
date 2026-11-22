-- Mutual Funds Phase 1. Additive only. Do not apply to production without approval.
-- Investment cases are not loan Opportunities or Deals.

CREATE TABLE IF NOT EXISTS "enterprise_investment_cases" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "contact_id" TEXT NOT NULL,
  "case_reference" TEXT NOT NULL,
  "submission_key" TEXT,
  "requirement_summary" TEXT NOT NULL,
  "objective" TEXT,
  "amount" DECIMAL(18,2),
  "contribution_mode" TEXT,
  "horizon" TEXT,
  "risk_profile" TEXT,
  "liquidity_needs" TEXT,
  "discovery_answers" JSONB NOT NULL DEFAULT '{}',
  "journey_origin" TEXT NOT NULL DEFAULT 'catalyst_one',
  "journey_version" INTEGER NOT NULL DEFAULT 1,
  "owner_id" TEXT,
  "owner_name" TEXT,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "recommendation_status" TEXT NOT NULL DEFAULT 'none',
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "enterprise_investment_cases_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eic_org_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "eic_contact_fk" FOREIGN KEY ("contact_id") REFERENCES "ecm_contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "eic_org_reference_key" ON "enterprise_investment_cases"("organization_id", "case_reference");
CREATE UNIQUE INDEX IF NOT EXISTS "eic_org_submission_key" ON "enterprise_investment_cases"("organization_id", "submission_key");
CREATE INDEX IF NOT EXISTS "eic_org_contact_idx" ON "enterprise_investment_cases"("organization_id", "contact_id");
CREATE INDEX IF NOT EXISTS "eic_org_status_idx" ON "enterprise_investment_cases"("organization_id", "status");

CREATE TABLE IF NOT EXISTS "enterprise_investment_recommendations" (
  "id" TEXT NOT NULL,
  "case_id" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "rationale" TEXT NOT NULL,
  "suitability_evidence" TEXT,
  "approver_id" TEXT,
  "approved_at" TIMESTAMP(3),
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "enterprise_investment_recommendations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eir_case_fk" FOREIGN KEY ("case_id") REFERENCES "enterprise_investment_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "eir_case_version_key" ON "enterprise_investment_recommendations"("case_id", "version");

CREATE TABLE IF NOT EXISTS "enterprise_investment_recommendation_lines" (
  "id" TEXT NOT NULL,
  "recommendation_id" TEXT NOT NULL,
  "scheme_reference" TEXT NOT NULL,
  "scheme_label" TEXT NOT NULL,
  "allocation_amount" DECIMAL(18,2) NOT NULL,
  "allocation_percent" DECIMAL(7,4),
  "rationale" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "enterprise_investment_recommendation_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eirl_recommendation_fk" FOREIGN KEY ("recommendation_id") REFERENCES "enterprise_investment_recommendations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "eirl_recommendation_idx" ON "enterprise_investment_recommendation_lines"("recommendation_id");

CREATE TABLE IF NOT EXISTS "enterprise_investment_transactions" (
  "id" TEXT NOT NULL,
  "case_id" TEXT NOT NULL,
  "recommendation_line_id" TEXT,
  "scheme_reference" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'proposed',
  "confirmation_evidence" TEXT,
  "updated_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "enterprise_investment_transactions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eit_case_fk" FOREIGN KEY ("case_id") REFERENCES "enterprise_investment_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "eit_line_fk" FOREIGN KEY ("recommendation_line_id") REFERENCES "enterprise_investment_recommendation_lines"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "eit_case_status_idx" ON "enterprise_investment_transactions"("case_id", "status");

CREATE TABLE IF NOT EXISTS "enterprise_investment_audits" (
  "id" TEXT NOT NULL,
  "case_id" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "actor_user_id" TEXT NOT NULL,
  "detail" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "enterprise_investment_audits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eia_case_fk" FOREIGN KEY ("case_id") REFERENCES "enterprise_investment_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "eia_case_created_idx" ON "enterprise_investment_audits"("case_id", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "enterprise_investment_presentations" (
  "id" TEXT NOT NULL,
  "case_id" TEXT NOT NULL,
  "recommendation_id" TEXT,
  "version" INTEGER NOT NULL,
  "outline" JSONB NOT NULL,
  "approval_status" TEXT NOT NULL DEFAULT 'draft',
  "storage_ref" TEXT,
  "delivery_status" TEXT NOT NULL DEFAULT 'not_sent',
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "enterprise_investment_presentations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eip_case_fk" FOREIGN KEY ("case_id") REFERENCES "enterprise_investment_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "eip_case_version_key" ON "enterprise_investment_presentations"("case_id", "version");

CREATE TABLE IF NOT EXISTS "enterprise_investment_case_number_sequences" (
  "organization_id" TEXT NOT NULL,
  "day_key" TEXT NOT NULL,
  "next_value" INTEGER NOT NULL DEFAULT 1,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "eic_seq_pk" PRIMARY KEY ("organization_id", "day_key"),
  CONSTRAINT "eic_seq_org_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
