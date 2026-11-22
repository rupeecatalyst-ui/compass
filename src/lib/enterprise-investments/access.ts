import { ROLES } from "@/constants/roles";

export type InvestmentActor = {
  userId: string;
  role: string;
};

export type InvestmentAccessDecision = {
  view: boolean;
  modify: boolean;
};

const INVESTMENT_ADMIN_ROLES = new Set<string>([ROLES.SUPER_ADMIN, ROLES.ADMIN]);

export function isInvestmentAdministrator(role: string): boolean {
  return INVESTMENT_ADMIN_ROLES.has(role);
}

/**
 * View: assigned RM, a supervisor in their reporting downline, or an administrator.
 * Modify: assigned RM or an administrator. Supervisor view does not grant writes.
 * An unassigned case is visible only to an administrator.
 */
export function decideInvestmentAccess(input: {
  actor: InvestmentActor;
  caseOwnerId?: string | null;
  downlineUserIds: readonly string[];
}): InvestmentAccessDecision {
  if (isInvestmentAdministrator(input.actor.role)) {
    return { view: true, modify: true };
  }
  const ownerId = input.caseOwnerId?.trim() || "";
  if (!ownerId) return { view: false, modify: false };
  const visible = new Set(input.downlineUserIds.map((id) => id.trim()).filter(Boolean));
  visible.add(input.actor.userId);
  if (!visible.has(ownerId)) return { view: false, modify: false };
  return { view: true, modify: ownerId === input.actor.userId };
}
