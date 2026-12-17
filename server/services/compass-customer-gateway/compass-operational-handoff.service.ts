/**
 * COMPASS first-submission operational handoff — delegates to existing Catalyst One services.
 * Idempotent via snapshot.compassOperationalHandoffAt.
 */
import { generateTasksForBusinessEvent } from "@/lib/enterprise-task-engine/auto-generation";
import { listEteTasks } from "@/lib/enterprise-task-engine/task-registry";
import { EAR_SOURCE_SYSTEMS } from "@/constants/enterprise-activity-registry";
import { emitOpportunityLifecycleToEarBestEffort } from "@server/services/enterprise-activity/opportunity-lifecycle-ear";
import { enterpriseActivityService } from "@server/services/enterprise-activity/enterprise-activity.service";
import { enterpriseNotificationService } from "@server/services/enterprise-notification/enterprise-notification.service";
import { eneEventTitle } from "@/constants/enterprise-notification-engine";
import { assignCompassIntakeOwner } from "@server/services/compass-customer-gateway/compass-intake-assignment.service";

export const COMPASS_OPERATIONAL_HANDOFF_SNAPSHOT_KEY = "compassOperationalHandoffAt";

type HandoffOpportunity = {
  id: string;
  opportunityNumber: string;
  primaryContactId: string | null;
  primaryContactName: string | null;
  productCode: string | null;
  productLabel: string | null;
  city: string | null;
  requestedAmount: unknown;
};

function formatAmountLabel(amount: unknown): string | null {
  if (amount == null) return null;
  const n =
    typeof amount === "object" && amount !== null && "toNumber" in amount
      ? (amount as { toNumber: () => number }).toNumber()
      : Number(amount);
  if (!Number.isFinite(n) || n <= 0) return null;
  return `₹${n.toLocaleString("en-IN")}`;
}

export function snapshotHasOperationalHandoff(snapshot: unknown): boolean {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return false;
  return Boolean((snapshot as Record<string, unknown>)[COMPASS_OPERATIONAL_HANDOFF_SNAPSHOT_KEY]);
}

export async function executeCompassFirstSubmissionHandoff(input: {
  organizationId: string;
  opportunity: HandoffOpportunity;
  previousLifecycle: string;
  actorUserId?: string | null;
  skipLifecycleEar?: boolean;
}): Promise<{ emitted: boolean }> {
  const customerName = input.opportunity.primaryContactName || "Customer";
  const product = input.opportunity.productLabel || "Home Loan";
  const amount = formatAmountLabel(input.opportunity.requestedAmount);

  if (!input.skipLifecycleEar) {
    await emitOpportunityLifecycleToEarBestEffort({
      opportunityId: input.opportunity.id,
      action: "lifecycle_changed",
      title: `COMPASS application submitted — ${input.opportunity.opportunityNumber}`,
      fromStatus: input.previousLifecycle,
      toStatus: "requirement_captured",
      actorUserId: input.actorUserId ?? null,
      opportunityNumber: input.opportunity.opportunityNumber,
      contactId: input.opportunity.primaryContactId,
    });
  }

  let assignment: { status: string; userId: string | null; name: string | null; reason: string | null } = {
    status: "unassigned",
    userId: null,
    name: null,
    reason: "NO_ELIGIBLE_INVESTMENT_BANKER",
  };
  try {
    assignment = await assignCompassIntakeOwner({
      organizationId: input.organizationId,
      opportunityId: input.opportunity.id,
      productCode: input.opportunity.productCode,
      city: input.opportunity.city,
    });
  } catch {
    assignment = { status: "unassigned", userId: null, name: null, reason: "ASSIGNMENT_UNAVAILABLE" };
  }

  await enterpriseActivityService.emitBestEffort({
    eventKind: "opportunity",
    sourceSystem: EAR_SOURCE_SYSTEMS.OPPORTUNITY,
    sourceEventId: `compass:${input.opportunity.id}:customer_submitted`,
    title: "Customer submitted application via COMPASS",
    summary: `${customerName} submitted ${product} application ${input.opportunity.opportunityNumber} via COMPASS website.`,
    payload: {
      channel: "website_compass",
      lifecycleFrom: input.previousLifecycle,
      lifecycleTo: "requirement_captured",
      assignmentStatus: assignment.status,
      assignmentUserId: assignment.userId,
      assignmentReason: assignment.reason,
    },
    opportunityId: input.opportunity.id,
    contactId: input.opportunity.primaryContactId,
    actorUserId: input.actorUserId ?? null,
    actorName: "COMPASS Customer",
  });

  const { findIntakeTask, persistEnterpriseTasks } = await import(
    "@server/services/enterprise-task-engine/ete-durable.store"
  );
  let durable = false;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2 && !durable; attempt += 1) {
    try {
      const created = generateTasksForBusinessEvent({
        event: "opportunity_created",
        entityKind: "Opportunity",
        entityId: input.opportunity.id,
        entityLabel: input.opportunity.opportunityNumber,
        opportunityRef: input.opportunity.opportunityNumber,
        contactId: input.opportunity.primaryContactId ?? undefined,
        assigneeRef: assignment.userId ? `user:${assignment.userId}` : "system:compass-intake",
        createdBy: input.actorUserId ?? "compass-customer-gateway",
        borrowerName: customerName,
        loanProduct: product,
      });
      if (created.length > 0) {
        const saved = await persistEnterpriseTasks({
          organizationId: input.organizationId,
          tasks: created,
          businessEvent: "opportunity_created",
        });
        durable = saved.length > 0;
      } else {
        const stored = await findIntakeTask(input.organizationId, input.opportunity.id);
        if (stored) {
          durable = true;
        } else {
          const pending = listEteTasks().filter((task) =>
            task.autoRuleId === "collect-documents" &&
            (task.entityId === input.opportunity.id ||
              task.opportunityRef === input.opportunity.opportunityNumber),
          );
          if (pending.length > 0) {
            const saved = await persistEnterpriseTasks({
              organizationId: input.organizationId,
              tasks: pending,
              businessEvent: "opportunity_created",
            });
            durable = saved.length > 0;
          }
        }
      }
    } catch (error) {
      lastError = error;
    }
  }
  if (!durable) {
    throw lastError instanceof Error ? lastError : new Error("INTAKE_TASK_NOT_DURABLE");
  }

  await enterpriseNotificationService.fanOutBestEffort({
    organizationId: input.organizationId,
    eventType: "OPPORTUNITY_CREATED",
    sourceEventId: `compass-submit:${input.opportunity.id}`,
    sourceSystem: "compass",
    title: eneEventTitle("OPPORTUNITY_CREATED"),
    body: [customerName, product, amount].filter(Boolean).join(" · "),
    description: assignment.status === "assigned"
      ? "Submitted via COMPASS website and assigned to an eligible investment banker."
      : assignment.status === "preserved"
        ? "Submitted via COMPASS website. The existing opportunity owner was retained."
        : `Submitted via COMPASS website. ${assignment.reason ?? "NO_ELIGIBLE_INVESTMENT_BANKER"}.`,
    explicitRecipientUserIds: assignment.userId ? [assignment.userId] : undefined,
    actorUserId: input.actorUserId ?? null,
    opportunityId: input.opportunity.id,
    contactId: input.opportunity.primaryContactId,
    customerName,
    productLabel: product,
    amountLabel: amount,
    href: `/opportunities?opportunityId=${encodeURIComponent(input.opportunity.id)}`,
  });

  return { emitted: true };
}
