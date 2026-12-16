-- Additive Enterprise Task Engine persistence.
-- Does not alter enterprise_deal_tasks or existing task rows.

CREATE TABLE "enterprise_engine_tasks" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "task_type" TEXT NOT NULL,
    "auto_rule_id" TEXT,
    "business_event" TEXT,
    "assignee_ref" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "priority" TEXT,
    "due_on" TIMESTAMP(3),
    "opportunity_ref" TEXT,
    "deal_id" TEXT,
    "contact_id" TEXT,
    "entity_kind" TEXT,
    "entity_id" TEXT,
    "completed_at" TIMESTAMP(3),
    "task_json" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "enterprise_engine_tasks_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "enterprise_engine_tasks"
    ADD CONSTRAINT "enterprise_engine_tasks_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "eet_org_assignee_status_idx" ON "enterprise_engine_tasks"("organization_id", "assignee_ref", "status");
CREATE INDEX "eet_org_entity_idx" ON "enterprise_engine_tasks"("organization_id", "entity_id");
CREATE INDEX "eet_org_opportunity_idx" ON "enterprise_engine_tasks"("organization_id", "opportunity_ref");

CREATE UNIQUE INDEX "eet_org_rule_entity_key"
    ON "enterprise_engine_tasks"("organization_id", "auto_rule_id", "entity_id")
    WHERE "auto_rule_id" IS NOT NULL AND "entity_id" IS NOT NULL;
