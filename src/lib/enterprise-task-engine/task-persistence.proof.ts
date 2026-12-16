import assert from "node:assert/strict";
import type { EteTask } from "@/types/enterprise-task-engine";
import {
  findIntakeTask,
  persistEnterpriseTasks,
  reassignOpenIntakeTasks,
  saveEnterpriseTaskState,
} from "../../../server/services/enterprise-task-engine/ete-durable.store";
import { prisma } from "../../../server/lib/prisma";

const organizationId = "cmrtlilr60001weys1xv2uu5t";
const entityId = `isolated-cert-intake-${Date.now()}`;

function task(id: string, assigneeRef: string): EteTask {
  const now = new Date().toISOString();
  return {
    id,
    taskType: "opportunity",
    assigneeRef,
    predefinedDescription: "Follow-up Documents",
    coOwnerRefs: [],
    escalated: false,
    colourStatus: "blue",
    enabled: true,
    createdBy: "isolated-cert",
    createdOn: now,
    modifiedBy: "isolated-cert",
    modifiedOn: now,
    title: "Collect Documents",
    workType: "Document Collection",
    status: "open",
    priority: "high",
    entityKind: "Opportunity",
    entityId,
    opportunityRef: "OPP-CERT-TASK",
    autoRuleId: "collect-documents",
    systemGenerated: true,
  };
}

async function main() {
  const firstId = `cert-${entityId}-a`;
  const secondId = `cert-${entityId}-b`;
  const [left, right] = await Promise.all([
    persistEnterpriseTasks({ organizationId, tasks: [task(firstId, "user:banker-a")], businessEvent: "opportunity_created" }),
    persistEnterpriseTasks({ organizationId, tasks: [task(secondId, "user:banker-b")], businessEvent: "opportunity_created" }),
  ]);
  assert.equal(left[0]?.id, right[0]?.id);
  const stored = await findIntakeTask(organizationId, entityId);
  assert.ok(stored);
  assert.equal(stored.autoRuleId, "collect-documents");
  const rows = await prisma.enterpriseEngineTask.count({ where: { organizationId, entityId } });
  assert.equal(rows, 1);

  const completed = await saveEnterpriseTaskState(organizationId, {
    ...stored,
    status: "completed",
    enabled: false,
    completedAt: new Date().toISOString(),
    completedBy: "banker-a",
  });
  assert.equal(completed.status, "completed");
  const moved = await reassignOpenIntakeTasks({ organizationId, entityId, assigneeRef: "user:banker-c" });
  assert.equal(moved, 0);
  const still = await findIntakeTask(organizationId, entityId);
  assert.equal(still?.assigneeRef, stored.assigneeRef);

  const reopened = await saveEnterpriseTaskState(organizationId, {
    ...completed,
    status: "open",
    enabled: true,
    completedAt: undefined,
    completedBy: undefined,
  });
  assert.equal(reopened.status, "open");
  const reassigned = await reassignOpenIntakeTasks({ organizationId, entityId, assigneeRef: "user:banker-c" });
  assert.equal(reassigned, 1);
  const after = await findIntakeTask(organizationId, entityId);
  assert.equal(after?.assigneeRef, "user:banker-c");
  assert.equal(after?.status, "open");

  await prisma.enterpriseEngineTask.deleteMany({ where: { organizationId, entityId } });
  console.log("task-persistence-proof: ok");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "task persistence proof failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
