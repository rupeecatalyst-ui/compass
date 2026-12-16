import { ROLES } from "@/constants/roles";

const INTAKE_QUEUE_REF = "system:compass-intake";

export function canReadEnterpriseTask(input: {
  assigneeRef: string;
  actorUserId: string;
  actorRole: string;
  downlineUserIds: string[];
  orgWide: boolean;
}): boolean {
  if (input.orgWide) return true;
  const actorRef = `user:${input.actorUserId}`;
  if (input.assigneeRef === actorRef) return true;
  if (input.assigneeRef.startsWith("user:")) {
    const assigneeId = input.assigneeRef.slice("user:".length);
    if (input.downlineUserIds.includes(assigneeId)) return true;
  }
  if (input.assigneeRef === INTAKE_QUEUE_REF) {
    return input.actorRole === ROLES.MANAGER || input.actorRole === ROLES.ADMIN || input.actorRole === ROLES.SUPER_ADMIN;
  }
  return false;
}
