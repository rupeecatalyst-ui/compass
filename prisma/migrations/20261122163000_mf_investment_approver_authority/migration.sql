-- Mutual Funds approver authority. Additive only. Do not apply to production without approval.

ALTER TABLE "enterprise_investment_recommendations"
  ADD COLUMN IF NOT EXISTS "submitted_by" TEXT,
  ADD COLUMN IF NOT EXISTS "submitted_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "decision_note" TEXT,
  ADD COLUMN IF NOT EXISTS "decided_by" TEXT,
  ADD COLUMN IF NOT EXISTS "decided_at" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "enterprise_investment_approver_grants" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "capability" TEXT NOT NULL DEFAULT 'investment_recommendation_approver',
  "granted_by" TEXT NOT NULL,
  "granted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revoked_at" TIMESTAMP(3),
  "revoked_by" TEXT,
  CONSTRAINT "enterprise_investment_approver_grants_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "eiag_org_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "eiag_user_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "eiag_org_user_capability_key"
  ON "enterprise_investment_approver_grants"("organization_id", "user_id", "capability");
CREATE INDEX IF NOT EXISTS "eiag_user_active_idx"
  ON "enterprise_investment_approver_grants"("user_id", "revoked_at");
