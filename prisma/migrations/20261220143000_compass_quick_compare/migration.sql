-- Additive COMPASS Quick Compare persistence.
-- Soft leads reuse ecm_contacts. This does not create Opportunities or Deals.

CREATE TABLE "quick_compare_sessions" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "public_token_hash" TEXT NOT NULL,
    "contact_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'anonymous',
    "conversation_status" TEXT NOT NULL DEFAULT 'active',
    "assistance_status" TEXT NOT NULL DEFAULT 'none',
    "claimed_by_user_id" TEXT,
    "objective" TEXT,
    "employment_type" TEXT,
    "profile_json" JSONB NOT NULL,
    "attribution_json" JSONB NOT NULL,
    "consent_contact" BOOLEAN NOT NULL DEFAULT false,
    "consent_promo" BOOLEAN NOT NULL DEFAULT false,
    "report_json" JSONB,
    "usage_json" JSONB NOT NULL,
    "linked_opportunity_id" TEXT,
    "last_interaction_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quick_compare_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "quick_compare_messages" (
    "id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quick_compare_messages_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "quick_compare_sessions_public_token_hash_key" ON "quick_compare_sessions"("public_token_hash");
CREATE INDEX "qcs_org_last_idx" ON "quick_compare_sessions"("organization_id", "last_interaction_at" DESC);
CREATE INDEX "qcs_org_contact_idx" ON "quick_compare_sessions"("organization_id", "contact_id");
CREATE INDEX "qcs_org_assist_idx" ON "quick_compare_sessions"("organization_id", "assistance_status");
CREATE INDEX "qcm_session_created_idx" ON "quick_compare_messages"("session_id", "created_at");

ALTER TABLE "quick_compare_sessions"
    ADD CONSTRAINT "quick_compare_sessions_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "quick_compare_sessions"
    ADD CONSTRAINT "quick_compare_sessions_contact_id_fkey"
    FOREIGN KEY ("contact_id") REFERENCES "ecm_contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "quick_compare_messages"
    ADD CONSTRAINT "quick_compare_messages_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "quick_compare_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
