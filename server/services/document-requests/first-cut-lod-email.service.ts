/**
 * COMPASS first-cut LOD email.
 * Uses RecipientRouter + operational dispatch. Isolated transport only.
 * Never claims delivery when recipient, assignment, or configuration is incomplete.
 */

import { prisma } from "@server/lib/prisma";
import { generateAndPersistOpportunityLod } from "@server/services/document-requests/opportunity-lod.service";
import { dispatchDocumentRequestOperationalEmail } from "@server/services/enterprise-communication-center/operational-email-dispatch.service";
import { persistEnterpriseTasks } from "@server/services/enterprise-task-engine/ete-durable.store";
import { enterpriseActivityService } from "@server/services/enterprise-activity/enterprise-activity.service";
import { registerEteTask } from "@/lib/enterprise-task-engine/task-registry";
import { ETE_TASK_TYPES } from "@/constants/enterprise-task-engine";
import { COMPASS_PRODUCT_REGISTRY } from "@/constants/compass-customer-gateway/product-registry";
import { EAR_EVENT_KINDS, EAR_SOURCE_SYSTEMS } from "@/constants/enterprise-activity-registry";

const SNAPSHOT_KEY = "compassFirstCutLodEmail";

type EmailState = {
  sourceEventId: string;
  status: "sent" | "pending" | "failed" | "skipped";
  isolated?: boolean;
  reason?: string;
};

function snapshotRecord(snapshot: unknown): Record<string, unknown> {
  return snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
    ? { ...(snapshot as Record<string, unknown>) }
    : {};
}

async function createPendingCommunicationTask(input: {
  organizationId: string;
  opportunityId: string;
  opportunityNumber: string;
  contactId?: string | null;
  assigneeUserId?: string | null;
  reason: string;
}) {
  const task = registerEteTask({
    taskType: ETE_TASK_TYPES.OPPORTUNITY,
    category: "workflow",
    assigneeRef: input.assigneeUserId ? `user:${input.assigneeUserId}` : "system:lod-email",
    opportunityRef: input.opportunityNumber,
    contactId: input.contactId ?? undefined,
    entityKind: "Opportunity",
    entityId: input.opportunityId,
    entityLabel: input.opportunityNumber,
    predefinedDescription: "Follow-up Documents",
    createdBy: "compass-customer-gateway",
    title: "Pending first-cut LOD email",
    description: input.reason,
    priority: "high",
    dueOn: new Date().toISOString(),
    status: "open",
    systemGenerated: true,
    autoRuleId: "first-cut-lod-email-pending",
  });
  await persistEnterpriseTasks({
    organizationId: input.organizationId,
    tasks: [task],
    businessEvent: "first_cut_lod_email_pending",
  });
}

export async function issueCompassFirstCutLodEmail(input: {
  organizationId: string;
  opportunityId: string;
}): Promise<EmailState> {
  const opportunity = await prisma.enterpriseOpportunity.findFirst({
    where: { id: input.opportunityId, organizationId: input.organizationId, isDeleted: false },
  });
  if (!opportunity) {
    return { sourceEventId: "", status: "failed", reason: "Opportunity not found" };
  }

  const sourceEventId = `compass-first-cut-lod:${opportunity.id}`;
  const snapshot = snapshotRecord(opportunity.snapshot);
  const prior = snapshot[SNAPSHOT_KEY] as EmailState | undefined;
  if (prior?.sourceEventId === sourceEventId && (prior.status === "sent" || prior.status === "pending")) {
    return { ...prior, status: "skipped" };
  }

  let lod;
  try {
    lod = await generateAndPersistOpportunityLod({
      organizationId: input.organizationId,
      opportunityId: opportunity.id,
      actorUserId: "compass-customer-gateway",
    });
  } catch (error) {
    const reason =
      error instanceof Error
        ? error.message
        : "First-cut LOD could not be generated. Communication was not sent.";
    await createPendingCommunicationTask({
      organizationId: input.organizationId,
      opportunityId: opportunity.id,
      opportunityNumber: opportunity.opportunityNumber,
      contactId: opportunity.primaryContactId,
      assigneeUserId: opportunity.relationshipManagerUserId || opportunity.primaryOwnerUserId,
      reason,
    });
    const state: EmailState = { sourceEventId, status: "pending", reason };
    await prisma.enterpriseOpportunity.update({
      where: { id: opportunity.id },
      data: { snapshot: { ...snapshot, [SNAPSHOT_KEY]: state } },
    });
    await enterpriseActivityService.emitBestEffort({
      eventKind: EAR_EVENT_KINDS.COMMUNICATIONS,
      sourceSystem: EAR_SOURCE_SYSTEMS.DOCUMENT_REQUEST,
      sourceEventId: `${sourceEventId}:pending`,
      title: "held the first-cut LOD email",
      summary: reason,
      payload: {
        channel: "website_compass",
        opportunityId: opportunity.id,
        status: "pending",
      },
      opportunityId: opportunity.id,
      contactId: opportunity.primaryContactId,
      actorName: "COMPASS",
    });
    return state;
  }

  const persistState = async (state: EmailState) => {
    const latest = await prisma.enterpriseOpportunity.findFirst({
      where: { id: opportunity.id },
      select: { snapshot: true },
    });
    await prisma.enterpriseOpportunity.update({
      where: { id: opportunity.id },
      data: {
        snapshot: {
          ...snapshotRecord(latest?.snapshot),
          [SNAPSHOT_KEY]: state,
        },
      },
    });
  };

  const compassBase = process.env.COMPASS_PUBLIC_URL || "http://127.0.0.1:3011";
  const compassProduct =
    COMPASS_PRODUCT_REGISTRY.find((entry) => entry.enterpriseProductCode === opportunity.productCode)
      ?.compassCode || "personal-loan";
  const uploadUrl = `${compassBase}/apply/${encodeURIComponent(compassProduct)}`;
  const itemised = lod.items
    .map((item, index) => `${index + 1}. ${item.label}${item.mandatory ? " (Mandatory)" : " (Optional)"}`)
    .join("\n");

  const result = await dispatchDocumentRequestOperationalEmail({
    organizationId: input.organizationId,
    opportunityId: opportunity.id,
    opportunityNumber: opportunity.opportunityNumber,
    actorUserId: "compass-customer-gateway",
    actorName: "COMPASS",
    uploadUrl,
    customerDisplayName: opportunity.primaryContactName || "Customer",
    loanProduct: opportunity.productLabel || opportunity.productCode || "Loan",
    borrowerType: opportunity.employmentTypeCode || "Not Specified",
    constitution: opportunity.borrowerLegalConstitution || "Not Specified",
    documentSummary: itemised,
    initiation: "system",
    sourceEventId,
  });

  if (!result.ok) {
    const reason =
      result.deliveryStatus === "recipient_unresolved"
        ? result.message || "Recipient or assigned employee could not be resolved. First-cut LOD was retained."
        : result.message || "Operational email configuration is incomplete. First-cut LOD was retained.";
    await createPendingCommunicationTask({
      organizationId: input.organizationId,
      opportunityId: opportunity.id,
      opportunityNumber: opportunity.opportunityNumber,
      contactId: opportunity.primaryContactId,
      assigneeUserId: opportunity.relationshipManagerUserId || opportunity.primaryOwnerUserId,
      reason,
    });
    const state: EmailState = { sourceEventId, status: "pending", reason };
    await persistState(state);
    await enterpriseActivityService.emitBestEffort({
      eventKind: EAR_EVENT_KINDS.COMMUNICATIONS,
      sourceSystem: EAR_SOURCE_SYSTEMS.DOCUMENT_REQUEST,
      sourceEventId: `${sourceEventId}:pending`,
      title: "held the first-cut LOD email",
      summary: reason,
      payload: {
        channel: "website_compass",
        opportunityId: opportunity.id,
        status: "pending",
      },
      opportunityId: opportunity.id,
      contactId: opportunity.primaryContactId,
      actorName: "COMPASS",
    });
    return state;
  }

  const state: EmailState = { sourceEventId, status: "sent", isolated: true };
  await persistState(state);
  return state;
}
