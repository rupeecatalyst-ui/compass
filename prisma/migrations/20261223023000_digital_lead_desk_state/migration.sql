-- Additive Digital Lead Workbench desk overlay.
-- Identity remains ECM Contact, Quick Compare session, and Opportunity Registry.
-- This table stores workbench lifecycle, assignment, drop governance, and conversion audit only.

CREATE TABLE "digital_lead_desk_states" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "lead_key" TEXT NOT NULL,
    "contact_id" TEXT,
    "quick_compare_session_id" TEXT,
    "opportunity_id" TEXT,
    "workbench_status" TEXT NOT NULL DEFAULT 'new',
    "assigned_user_id" TEXT,
    "drop_reason" TEXT,
    "drop_remarks" TEXT,
    "dropped_by_user_id" TEXT,
    "dropped_at" TIMESTAMP(3),
    "hold_reason" TEXT,
    "held_at" TIMESTAMP(3),
    "converted_by_user_id" TEXT,
    "converted_at" TIMESTAMP(3),
    "first_responded_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "digital_lead_desk_states_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "dlds_org_lead_key" ON "digital_lead_desk_states"("organization_id", "lead_key");
CREATE INDEX "dlds_org_status_idx" ON "digital_lead_desk_states"("organization_id", "workbench_status");
CREATE INDEX "dlds_org_assignee_idx" ON "digital_lead_desk_states"("organization_id", "assigned_user_id");
CREATE INDEX "dlds_org_contact_idx" ON "digital_lead_desk_states"("organization_id", "contact_id");

ALTER TABLE "digital_lead_desk_states" ADD CONSTRAINT "digital_lead_desk_states_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
