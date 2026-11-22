-- Mutual Fund scheme catalogue foundation. Additive only. Do not apply to production without approval.
-- Registration stays unapproved and inactive. This migration does not import schemes.

ALTER TABLE "enterprise_investment_schemes"
  ADD COLUMN "option_type" TEXT,
  ADD COLUMN "isin" TEXT,
  ADD COLUMN "amfi_scheme_code" TEXT,
  ADD COLUMN "governance_status" TEXT NOT NULL DEFAULT 'draft',
  ADD COLUMN "last_verified_at" TIMESTAMP(3),
  ADD COLUMN "riskometer" TEXT;

CREATE UNIQUE INDEX "eis_org_isin_key"
  ON "enterprise_investment_schemes"("organization_id", "isin");
CREATE UNIQUE INDEX "eis_org_amfi_code_key"
  ON "enterprise_investment_schemes"("organization_id", "amfi_scheme_code");

CREATE TABLE "enterprise_investment_scheme_audits" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "scheme_id" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "actor_user_id" TEXT NOT NULL,
  "detail" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "enterprise_investment_scheme_audits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eisaudit_org_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "eisaudit_scheme_fk" FOREIGN KEY ("scheme_id") REFERENCES "enterprise_investment_schemes"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "eisaudit_scheme_created_idx"
  ON "enterprise_investment_scheme_audits"("scheme_id", "created_at" DESC);
