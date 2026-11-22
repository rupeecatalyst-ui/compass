-- Durable EPDE documents and investment approval evidence. Additive only.
-- Do not apply to production without approval. This migration publishes no policy and grants no permission.

CREATE TABLE "enterprise_epde_policies" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "policy_code" TEXT NOT NULL,
  "lifecycle_status" TEXT NOT NULL,
  "definition" JSONB NOT NULL,
  "definition_hash" TEXT NOT NULL,
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "enterprise_epde_policies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eep_org_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "eep_org_code_key" ON "enterprise_epde_policies"("organization_id", "policy_code");

CREATE TABLE "enterprise_epde_policy_versions" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "policy_id" TEXT NOT NULL,
  "version_major" INTEGER NOT NULL,
  "version_minor" INTEGER NOT NULL,
  "lifecycle_status" TEXT NOT NULL,
  "definition" JSONB NOT NULL,
  "definition_hash" TEXT NOT NULL,
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "enterprise_epde_policy_versions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eepv_org_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "eepv_policy_fk" FOREIGN KEY ("policy_id") REFERENCES "enterprise_epde_policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "eepv_policy_version_key" ON "enterprise_epde_policy_versions"("policy_id", "version_major", "version_minor");

CREATE TABLE "enterprise_epde_policy_audits" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "policy_id" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "actor_user_id" TEXT NOT NULL,
  "detail" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "enterprise_epde_policy_audits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eepa_org_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "eepa_policy_fk" FOREIGN KEY ("policy_id") REFERENCES "enterprise_epde_policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "eepa_policy_created_idx" ON "enterprise_epde_policy_audits"("policy_id", "created_at" DESC);

CREATE TABLE "enterprise_investment_grant_audits" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "capability" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "actor_user_id" TEXT NOT NULL,
  "detail" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "enterprise_investment_grant_audits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eiga_org_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "eiga_org_capability_idx" ON "enterprise_investment_grant_audits"("organization_id", "capability", "created_at" DESC);

CREATE TABLE "enterprise_investment_approval_evidence" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "recommendation_id" TEXT NOT NULL,
  "recommendation_version" INTEGER NOT NULL,
  "assessment_id" TEXT,
  "assessment_version" INTEGER,
  "methodology_id" TEXT,
  "methodology_version" TEXT,
  "methodology_hash" TEXT,
  "scheme_snapshots" JSONB,
  "distribution_policy_id" TEXT,
  "distribution_policy_hash" TEXT,
  "approver_grant_id" TEXT,
  "actor_user_id" TEXT,
  "decided_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "enterprise_investment_approval_evidence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eiaevi_org_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "eiaevi_recommendation_fk" FOREIGN KEY ("recommendation_id") REFERENCES "enterprise_investment_recommendations"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "eiaevi_recommendation_idx" ON "enterprise_investment_approval_evidence"("recommendation_id");
