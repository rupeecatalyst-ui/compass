import { Prisma } from "@prisma/client";

if (typeof window !== "undefined") {
  throw new Error("Enterprise task persistence is server-only.");
}
import type { EteTask } from "@/types/enterprise-task-engine";
import { prisma } from "@server/lib/prisma";

const INTAKE_RULE_ID = "collect-documents";

function asTask(value: Prisma.JsonValue): EteTask {
  return value as unknown as EteTask;
}

function dueDate(value: string | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isUniqueConflict(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "P2002";
}

export async function persistEnterpriseTasks(input: {
  organizationId: string;
  tasks: EteTask[];
  businessEvent?: string;
}): Promise<EteTask[]> {
  const saved: EteTask[] = [];
  for (const task of input.tasks) {
    saved.push(await persistOne(input.organizationId, task, input.businessEvent));
  }
  return saved;
}

async function persistOne(organizationId: string, task: EteTask, businessEvent?: string): Promise<EteTask> {
  if (task.autoRuleId && task.entityId) {
    const existing = await prisma.enterpriseEngineTask.findFirst({
      where: { organizationId, autoRuleId: task.autoRuleId, entityId: task.entityId },
    });
    if (existing) return asTask(existing.taskJson);
  }
  try {
    const created = await prisma.enterpriseEngineTask.create({
      data: {
        id: task.id,
        organizationId,
        taskType: task.taskType,
        autoRuleId: task.autoRuleId ?? null,
        businessEvent: businessEvent ?? null,
        assigneeRef: task.assigneeRef,
        status: task.status ?? "open",
        priority: task.priority ?? null,
        dueOn: dueDate(task.dueOn),
        opportunityRef: task.opportunityRef ?? null,
        dealId: task.dealId ?? null,
        contactId: task.contactId ?? null,
        entityKind: task.entityKind ?? null,
        entityId: task.entityId ?? null,
        completedAt: dueDate(task.completedAt),
        taskJson: task as unknown as Prisma.InputJsonValue,
        createdAt: dueDate(task.createdOn) ?? new Date(),
        updatedAt: dueDate(task.modifiedOn) ?? new Date(),
      },
    });
    return asTask(created.taskJson);
  } catch (error) {
    if (!isUniqueConflict(error) || !task.autoRuleId || !task.entityId) throw error;
    const existing = await prisma.enterpriseEngineTask.findFirst({
      where: { organizationId, autoRuleId: task.autoRuleId, entityId: task.entityId },
    });
    if (!existing) throw error;
    return asTask(existing.taskJson);
  }
}

export async function findIntakeTask(organizationId: string, entityId: string): Promise<EteTask | null> {
  const row = await prisma.enterpriseEngineTask.findFirst({
    where: { organizationId, entityId, autoRuleId: INTAKE_RULE_ID },
  });
  return row ? asTask(row.taskJson) : null;
}

export async function listEnterpriseTasks(organizationId: string): Promise<EteTask[]> {
  const rows = await prisma.enterpriseEngineTask.findMany({
    where: { organizationId },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((row) => asTask(row.taskJson));
}

export async function readEnterpriseTask(organizationId: string, taskId: string): Promise<EteTask | null> {
  const row = await prisma.enterpriseEngineTask.findFirst({
    where: { id: taskId, organizationId },
  });
  return row ? asTask(row.taskJson) : null;
}

export async function saveEnterpriseTaskState(organizationId: string, task: EteTask): Promise<EteTask> {
  const updated = await prisma.enterpriseEngineTask.update({
    where: { id: task.id },
    data: {
      assigneeRef: task.assigneeRef,
      status: task.status ?? "open",
      priority: task.priority ?? null,
      dueOn: dueDate(task.dueOn),
      completedAt: dueDate(task.completedAt),
      taskJson: task as unknown as Prisma.InputJsonValue,
      updatedAt: new Date(),
    },
  });
  return asTask(updated.taskJson);
}

/** Moves only open intake tasks. Completed history keeps its assignee. */
export async function reassignOpenIntakeTasks(input: {
  organizationId: string;
  entityId: string;
  assigneeRef: string;
}): Promise<number> {
  const rows = await prisma.enterpriseEngineTask.findMany({
    where: {
      organizationId: input.organizationId,
      entityId: input.entityId,
      autoRuleId: INTAKE_RULE_ID,
      status: "open",
    },
  });
  let changed = 0;
  for (const row of rows) {
    const task = asTask(row.taskJson);
    if (task.status === "completed" || task.assigneeRef === input.assigneeRef) continue;
    task.assigneeRef = input.assigneeRef;
    task.modifiedOn = new Date().toISOString();
    task.modifiedBy = "assignment";
    await saveEnterpriseTaskState(input.organizationId, task);
    changed += 1;
  }
  return changed;
}
