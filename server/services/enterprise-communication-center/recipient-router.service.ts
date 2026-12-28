import { resolveEmailRecipientSelections } from "./recipient-directory.service";
import type { EmailRecipientSelections } from "@/lib/enterprise-communication-center/recipient-selection";
/**
 * CO-ECC-RECIPIENT-001 — Phase 1 RecipientRouter Prisma loader.
 * Loads Opportunity/Deal/Contact/User/WealthPartner SSOT, then calls pure resolver.
 * Does not send email. Does not enable ENCE. Does not touch CHANNEL_PARTNERS.
 */

import {
  resolveTransactionOperationalRecipients,
  type RecipientContactSnapshot,
  type RecipientDealSnapshot,
  type RecipientLenderContactSnapshot,
  type RecipientOpportunitySnapshot,
  type RecipientRouterResolveInput,
  type RecipientRouterResult,
  type RecipientUserSnapshot,
  type RecipientWealthPartnerSnapshot,
  type TransactionPrimaryToRole,
} from "@/lib/enterprise-communication-center/recipient-router";
import type { EnterpriseCommunicationEventType } from "@/types/enterprise-communication-center";
import { prisma } from "@server/lib/prisma";
import { resolvePilotOrganizationId } from "@server/repositories/ecm/organization.repository";

export type LoadRecipientRouterInput = {
  organizationId: string;
  eventType: EnterpriseCommunicationEventType;
  opportunityId?: string | null;
  dealId?: string | null;
  primaryToRole?: TransactionPrimaryToRole;
  internalUserId?: string | null;
  /** Document-request only: signed-in employee when Opportunity has no RM/owner. */
  fallbackManagerUserId?: string | null;
  includePrimaryTo?: EmailRecipientSelections["includePrimaryTo"];
  toRecipients?: EmailRecipientSelections["toRecipients"];
  ccRecipients?: EmailRecipientSelections["ccRecipients"];
};

function mapContact(row: {
  id: string;
  name?: string | null;
  officialEmail: string | null;
  personalEmail: string | null;
  isDeleted: boolean;
}): RecipientContactSnapshot {
  return {
    id: row.id,
    name: row.name,
    officialEmail: row.officialEmail,
    personalEmail: row.personalEmail,
    isDeleted: row.isDeleted,
  };
}

/**
 * Unified transaction email recipient resolution (all primary TO roles).
 * Browser must not supply TO/CC — only ids, eventType, and primaryToRole.
 */
export async function loadAndResolveTransactionOperationalRecipients(
  input: LoadRecipientRouterInput,
): Promise<RecipientRouterResult> {
  const organizationId = input.organizationId.trim();
  const opportunityId = input.opportunityId?.trim() || null;
  const dealId = input.dealId?.trim() || null;
  // User accounts belong to the existing single pilot organization (User has no org column).
  if (organizationId !== await resolvePilotOrganizationId()) {
    throw Object.assign(new Error("Unauthorized recipient organization"), { statusCode: 404, code: "NOT_FOUND" });
  }

  let deal: RecipientDealSnapshot | null = null;
  let dealLenderId: string | null = null;

  if (dealId) {
    const dealRow = await prisma.enterpriseDeal.findFirst({
      where: { id: dealId, organizationId, isDeleted: false },
      select: {
        id: true,
        opportunityId: true,
        primaryContactId: true,
        companyId: true,
        primaryContactEmail: true,
        relationshipManagerUserId: true,
        primaryOwnerUserId: true,
        lenderId: true,
      },
    });
    if (dealRow) {
      deal = {
        id: dealRow.id,
        opportunityId: dealRow.opportunityId,
        primaryContactId: dealRow.primaryContactId,
        companyId: dealRow.companyId,
        primaryContactEmail: dealRow.primaryContactEmail,
        relationshipManagerUserId: dealRow.relationshipManagerUserId,
        primaryOwnerUserId: dealRow.primaryOwnerUserId,
      };
      dealLenderId = dealRow.lenderId?.trim() || null;
    }
  }

  const oppIdToLoad = opportunityId || deal?.opportunityId || null;
  if (dealId && (!deal || (opportunityId && deal.opportunityId !== opportunityId))) {
    throw Object.assign(new Error("Deal does not belong to this Opportunity"), { statusCode: 404, code: "NOT_FOUND" });
  }
  let opportunity: RecipientOpportunitySnapshot | null = null;
  if (oppIdToLoad) {
    const oppRow = await prisma.enterpriseOpportunity.findFirst({
      where: { id: oppIdToLoad, organizationId, isDeleted: false },
      select: {
        id: true,
        primaryContactId: true,
        companyId: true,
        primaryBorrowerKind: true,
        primaryContactEmail: true,
        relationshipManagerUserId: true,
        primaryOwnerUserId: true,
        sourceWealthPartnerId: true,
      },
    });
    if (oppRow) {
      opportunity = {
        id: oppRow.id,
        primaryContactId: oppRow.primaryContactId,
        companyId: oppRow.companyId,
        primaryBorrowerKind: oppRow.primaryBorrowerKind,
        primaryContactEmail: oppRow.primaryContactEmail,
        relationshipManagerUserId: oppRow.relationshipManagerUserId,
        primaryOwnerUserId: oppRow.primaryOwnerUserId,
        sourceWealthPartnerId: oppRow.sourceWealthPartnerId,
      };
    }
  }

  // Company borrowers have no primary Contact FK. Reuse their governed active
  // Company–Contact links; never infer identity from a company name or email.
  // Only a single unambiguous eligible contact can be the default recipient.
  // Multiple representatives require explicit contact selection in the composer.
  const companyId = deal?.companyId || opportunity?.companyId;
  let companyContact: RecipientContactSnapshot | null = null;
  let requiresCompanyContactSelection = false;
  if (companyId && !deal?.primaryContactId && !opportunity?.primaryContactId) {
    if (opportunity) opportunity = { ...opportunity, primaryContactEmail: null };
    if (deal) deal = { ...deal, primaryContactEmail: null };
    const links = await prisma.ecmCompanyContactLink.findMany({
      where: {
        organizationId, companyId, status: "active",
        company: { organizationId, enabled: true, isDeleted: false, status: { not: "archived" } },
        contact: { organizationId, enabled: true, isDeleted: false, status: { not: "archived" } },
      },
      select: { contact: { select: { id: true, name: true, officialEmail: true, personalEmail: true, isDeleted: true } } },
    });
    const eligible = new Map(links.map(link => [link.contact.id, mapContact(link.contact)]));
    requiresCompanyContactSelection = eligible.size > 1;
    if (eligible.size === 1) {
      companyContact = [...eligible.values()][0];
      if (opportunity) opportunity = { ...opportunity, primaryContactId: companyContact.id };
      if (deal) deal = { ...deal, primaryContactId: companyContact.id };
    }
  }
  const fallbackManagerUserId = input.fallbackManagerUserId?.trim() || null;
  if (
    input.eventType === "document_request" &&
    fallbackManagerUserId &&
    !deal?.relationshipManagerUserId?.trim() &&
    !deal?.primaryOwnerUserId?.trim() &&
    !opportunity?.relationshipManagerUserId?.trim() &&
    !opportunity?.primaryOwnerUserId?.trim()
  ) {
    if (opportunity) {
      opportunity = { ...opportunity, primaryOwnerUserId: fallbackManagerUserId };
    } else if (deal) {
      deal = { ...deal, primaryOwnerUserId: fallbackManagerUserId };
    }
  }

  const contactIds = new Set<string>();
  const userIds = new Set<string>();
  const wpIds = new Set<string>();

  if (deal?.primaryContactId) contactIds.add(deal.primaryContactId);
  if (opportunity?.primaryContactId) contactIds.add(opportunity.primaryContactId);
  if (deal?.relationshipManagerUserId) userIds.add(deal.relationshipManagerUserId);
  if (deal?.primaryOwnerUserId) userIds.add(deal.primaryOwnerUserId);
  if (opportunity?.relationshipManagerUserId) {
    userIds.add(opportunity.relationshipManagerUserId);
  }
  if (opportunity?.primaryOwnerUserId) userIds.add(opportunity.primaryOwnerUserId);
  if (opportunity?.sourceWealthPartnerId) wpIds.add(opportunity.sourceWealthPartnerId);

  const primaryToRole = input.primaryToRole ?? "customer";
  const internalUserId = input.internalUserId?.trim() || null;
  if (primaryToRole === "internal_employee" && internalUserId) {
    userIds.add(internalUserId);
  }

  const contactsById: Record<string, RecipientContactSnapshot | undefined> = {};
  const usersById: Record<string, RecipientUserSnapshot | undefined> = {};
  const authorisedInternalIds = new Set<string>();
  const wealthPartnersById: Record<string, RecipientWealthPartnerSnapshot | undefined> =
    {};

  if (contactIds.size > 0) {
    const contacts = await prisma.ecmContact.findMany({
      where: { organizationId, id: { in: [...contactIds] }, enabled: true, isDeleted: false, status: { not: "archived" } },
      select: {
        id: true,
        name: true,
        officialEmail: true,
        personalEmail: true,
        isDeleted: true,
      },
    });
    for (const c of contacts) {
      contactsById[c.id] = mapContact(c);
    }
  }

  if (userIds.size > 0) {
    const users = await prisma.user.findMany({
      where: { id: { in: [...userIds] } },
      select: { id: true, email: true, isActive: true, role: true },
    });
    for (const u of users) {
      if (u.isActive && u.role !== "VIEWER") authorisedInternalIds.add(u.id);
      usersById[u.id] = {
        id: u.id,
        email: u.email,
        isActive: u.isActive,
      };
    }
  }

  if (wpIds.size > 0) {
    const partners = await prisma.enterpriseWealthPartner.findMany({
      where: { organizationId, id: { in: [...wpIds] }, isDeleted: false },
      select: {
        id: true,
        email: true,
        contactId: true,
        isDeleted: true,
      },
    });

    const linkedContactIds = partners
      .map((p) => p.contactId)
      .filter((id): id is string => Boolean(id));

    const linkedContactsById: Record<string, RecipientContactSnapshot | undefined> = {
      ...contactsById,
    };
    if (linkedContactIds.length > 0) {
      const linked = await prisma.ecmContact.findMany({
        where: { organizationId, id: { in: linkedContactIds } },
        select: {
          id: true,
          officialEmail: true,
          personalEmail: true,
          isDeleted: true,
        },
      });
      for (const c of linked) {
        linkedContactsById[c.id] = mapContact(c);
      }
    }

    for (const p of partners) {
      wealthPartnersById[p.id] = {
        id: p.id,
        email: p.email,
        contactId: p.contactId,
        isDeleted: p.isDeleted,
        contact: p.contactId ? linkedContactsById[p.contactId] ?? null : null,
      };
    }
  }

  const resolveInput: RecipientRouterResolveInput = {
    eventType: input.eventType,
    opportunity,
    deal,
    contactsById,
    usersById,
    wealthPartnersById,
  };

  let lenderContact: RecipientLenderContactSnapshot | null = null;
  if (primaryToRole === "lender" && dealLenderId) {
    const contactRow = await prisma.enterpriseLenderContact.findFirst({
      where: {
        organizationId,
        lenderId: dealLenderId,
        isDeleted: false,
        enabled: true,
        email: { not: null },
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { lenderId: true, email: true },
    });
    if (contactRow?.email?.trim()) {
      lenderContact = {
        lenderId: contactRow.lenderId,
        email: contactRow.email.trim(),
      };
    } else {
      lenderContact = { lenderId: dealLenderId, email: null };
    }
  }

  const internalUser =
    primaryToRole === "internal_employee" && internalUserId && authorisedInternalIds.has(internalUserId)
      ? usersById[internalUserId] ?? null
      : null;

  if (input.includePrimaryTo !== undefined && typeof input.includePrimaryTo !== "boolean") throw Object.assign(new Error("Invalid primary recipient selection"), { statusCode: 400 });
  const additional = await resolveEmailRecipientSelections(organizationId, input.toRecipients, input.ccRecipients);
  const result = resolveTransactionOperationalRecipients({
    ...resolveInput,
    primaryToRole,
    lenderContact,
    internalUser,
    includePrimaryTo: input.includePrimaryTo,
    additionalToEmails: additional.to,
    additionalCcEmails: additional.cc,
  });
  if (!result.ok && result.code === "missing_customer_email" && requiresCompanyContactSelection) {
    return { ...result, code: "customer_contact_selection_required", message: "Company borrower requires an explicit communication Contact selection" };
  }
  return result;
}

/** Customer-primary TO — convenience wrapper for document_request and similar. */
export async function loadAndResolveCustomerFacingRecipients(
  input: LoadRecipientRouterInput,
): Promise<RecipientRouterResult> {
  return loadAndResolveTransactionOperationalRecipients({
    ...input,
    primaryToRole: "customer",
  });
}
