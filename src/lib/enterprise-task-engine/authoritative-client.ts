import { authenticatedJsonFetch } from "@/lib/api-client";
import type { EteTask } from "@/types/enterprise-task-engine";
import { getEtePorts } from "./composition";

export async function hydrateAuthoritativeEteTasks(): Promise<boolean> {
  const response = await authenticatedJsonFetch("/api/enterprise-tasks");
  if (!response.ok) return false;
  const body = (await response.json()) as { data?: { tasks?: EteTask[] } };
  const tasks = body.data?.tasks;
  if (!Array.isArray(tasks)) return false;
  getEtePorts().tasks.replaceAll(tasks);
  return true;
}

export async function commitAuthoritativeEteAction(
  taskId: string,
  action: "complete" | "reopen" | "reassign",
  assigneeRef?: string,
): Promise<boolean> {
  const response = await authenticatedJsonFetch(
    `/api/enterprise-tasks/${encodeURIComponent(taskId)}`,
    {
      method: "POST",
      body: JSON.stringify({ action, assigneeRef }),
    },
  );
  if (!response.ok) return false;
  return hydrateAuthoritativeEteTasks();
}
