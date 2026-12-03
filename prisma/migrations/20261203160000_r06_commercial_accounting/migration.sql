-- R06 commercial revenue settlements. Additive only.
-- Do not apply to production, staging, or any database that holds customer financial records.
-- Existing invoice, GST, TDS, payment, credit note, and PDF rows are not updated.

ALTER TABLE "enterprise_accounting_cases"
  ADD COLUMN "commercial_mode" TEXT,
  ADD COLUMN "disbursement_snapshot_amount" DECIMAL(18,2),
  ADD COLUMN "disbursement_snapshot_at" TIMESTAMP(3),
  ADD COLUMN "revenue_confirmed_at" TIMESTAMP(3),
  ADD COLUMN "revenue_confirmed_by" TEXT,
  ADD COLUMN "billing_completed_at" TIMESTAMP(3),
  ADD COLUMN "billing_completed_by" TEXT,
  ADD COLUMN "external_billing_reference" TEXT;

ALTER TABLE "enterprise_accounting_cases"
  ADD CONSTRAINT "eac_commercial_mode_chk"
  CHECK ("commercial_mode" IS NULL OR "commercial_mode" IN ('invoice', 'commercial'));

CREATE TABLE "enterprise_commercial_revenue_settlements" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "accounting_case_id" TEXT NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "settlement_date" TIMESTAMP(3) NOT NULL,
  "external_reference" TEXT,
  "remarks" TEXT,
  "supporting_document_id" TEXT,
  "status" TEXT NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "payload_hash" TEXT NOT NULL,
  "submitted_by" TEXT,
  "submitted_at" TIMESTAMP(3),
  "posted_by" TEXT,
  "posted_at" TIMESTAMP(3),
  "rejected_by" TEXT,
  "rejected_at" TIMESTAMP(3),
  "rejection_reason" TEXT,
  "voided_by" TEXT,
  "voided_at" TIMESTAMP(3),
  "void_reason" TEXT,
  "row_version" INTEGER NOT NULL DEFAULT 1,
  "created_by" TEXT NOT NULL,
  "updated_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "enterprise_commercial_revenue_settlements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ecrs_amount_chk" CHECK ("amount" > 0),
  CONSTRAINT "ecrs_status_chk" CHECK ("status" IN ('draft', 'submitted', 'rejected', 'posted', 'voided')),
  CONSTRAINT "ecrs_org_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ecrs_case_fk" FOREIGN KEY ("accounting_case_id") REFERENCES "enterprise_accounting_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ecrs_org_idem_key"
  ON "enterprise_commercial_revenue_settlements"("organization_id", "idempotency_key");
CREATE INDEX "ecrs_org_case_status_idx"
  ON "enterprise_commercial_revenue_settlements"("organization_id", "accounting_case_id", "status");

CREATE TABLE "enterprise_partner_payout_settlements" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "opportunity_id" TEXT NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "settlement_date" TIMESTAMP(3) NOT NULL,
  "external_reference" TEXT,
  "remarks" TEXT,
  "supporting_document_id" TEXT,
  "status" TEXT NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "payload_hash" TEXT NOT NULL,
  "submitted_by" TEXT,
  "submitted_at" TIMESTAMP(3),
  "posted_by" TEXT,
  "posted_at" TIMESTAMP(3),
  "rejected_by" TEXT,
  "rejected_at" TIMESTAMP(3),
  "rejection_reason" TEXT,
  "voided_by" TEXT,
  "voided_at" TIMESTAMP(3),
  "void_reason" TEXT,
  "row_version" INTEGER NOT NULL DEFAULT 1,
  "created_by" TEXT NOT NULL,
  "updated_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "enterprise_partner_payout_settlements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "epps_amount_chk" CHECK ("amount" > 0),
  CONSTRAINT "epps_status_chk" CHECK ("status" IN ('draft', 'submitted', 'rejected', 'posted', 'voided')),
  CONSTRAINT "epps_org_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "epps_opp_fk" FOREIGN KEY ("opportunity_id") REFERENCES "enterprise_opportunities"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "epps_org_idem_key"
  ON "enterprise_partner_payout_settlements"("organization_id", "idempotency_key");
CREATE INDEX "epps_org_opp_status_idx"
  ON "enterprise_partner_payout_settlements"("organization_id", "opportunity_id", "status");

CREATE TABLE "enterprise_advantage_settlements" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "opportunity_id" TEXT NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "settlement_date" TIMESTAMP(3) NOT NULL,
  "external_reference" TEXT,
  "remarks" TEXT,
  "supporting_document_id" TEXT,
  "status" TEXT NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "payload_hash" TEXT NOT NULL,
  "submitted_by" TEXT,
  "submitted_at" TIMESTAMP(3),
  "posted_by" TEXT,
  "posted_at" TIMESTAMP(3),
  "rejected_by" TEXT,
  "rejected_at" TIMESTAMP(3),
  "rejection_reason" TEXT,
  "voided_by" TEXT,
  "voided_at" TIMESTAMP(3),
  "void_reason" TEXT,
  "row_version" INTEGER NOT NULL DEFAULT 1,
  "created_by" TEXT NOT NULL,
  "updated_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "enterprise_advantage_settlements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eas_amount_chk" CHECK ("amount" > 0),
  CONSTRAINT "eas_status_chk" CHECK ("status" IN ('draft', 'submitted', 'rejected', 'posted', 'voided')),
  CONSTRAINT "eas_org_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "eas_opp_fk" FOREIGN KEY ("opportunity_id") REFERENCES "enterprise_opportunities"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "eas_org_idem_key"
  ON "enterprise_advantage_settlements"("organization_id", "idempotency_key");
CREATE INDEX "eas_org_opp_status_idx"
  ON "enterprise_advantage_settlements"("organization_id", "opportunity_id", "status");

CREATE TABLE "enterprise_commercial_revenue_adjustments" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "accounting_case_id" TEXT NOT NULL,
  "previous_disbursement_snapshot" DECIMAL(18,2),
  "revised_disbursement_snapshot" DECIMAL(18,2),
  "previous_commission_percent" DECIMAL(9,4),
  "revised_commission_percent" DECIMAL(9,4),
  "previous_confirmed_revenue" DECIMAL(18,2),
  "revised_confirmed_revenue" DECIMAL(18,2),
  "reason" TEXT NOT NULL,
  "authorised_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "enterprise_commercial_revenue_adjustments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ecra_org_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ecra_case_fk" FOREIGN KEY ("accounting_case_id") REFERENCES "enterprise_accounting_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "ecra_org_case_created_idx"
  ON "enterprise_commercial_revenue_adjustments"("organization_id", "accounting_case_id", "created_at");

CREATE TABLE "enterprise_accounting_mode_conversions" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "accounting_case_id" TEXT NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "from_mode" TEXT,
  "to_mode" TEXT NOT NULL,
  "preview_json" JSONB NOT NULL,
  "approved_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "enterprise_accounting_mode_conversions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eamc_org_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "eamc_case_fk" FOREIGN KEY ("accounting_case_id") REFERENCES "enterprise_accounting_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "eamc_org_idem_key"
  ON "enterprise_accounting_mode_conversions"("organization_id", "idempotency_key");
CREATE INDEX "eamc_case_idx"
  ON "enterprise_accounting_mode_conversions"("accounting_case_id");

-- Rollback before any commercial settlement, adjustment, or conversion row exists:
-- DROP TABLE "enterprise_accounting_mode_conversions";
-- DROP TABLE "enterprise_commercial_revenue_adjustments";
-- DROP TABLE "enterprise_advantage_settlements";
-- DROP TABLE "enterprise_partner_payout_settlements";
-- DROP TABLE "enterprise_commercial_revenue_settlements";
-- ALTER TABLE "enterprise_accounting_cases" DROP CONSTRAINT "eac_commercial_mode_chk";
-- ALTER TABLE "enterprise_accounting_cases"
--   DROP COLUMN "external_billing_reference",
--   DROP COLUMN "billing_completed_by",
--   DROP COLUMN "billing_completed_at",
--   DROP COLUMN "revenue_confirmed_by",
--   DROP COLUMN "revenue_confirmed_at",
--   DROP COLUMN "disbursement_snapshot_at",
--   DROP COLUMN "disbursement_snapshot_amount",
--   DROP COLUMN "commercial_mode";
-- After a posted settlement exists, do not drop these tables. Retain the rows and roll the application forward.
