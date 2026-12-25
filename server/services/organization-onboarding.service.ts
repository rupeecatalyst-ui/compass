/**
 * CO-SPRINT-118 — Organization registration & invitation acceptance.
 * Additive services on existing Prisma Organization + User models.
 * Does not change role/permission architecture or session security.
 */
import type { Role } from "@prisma/client";
import {
  PUBLIC_ORGANIZATION_REGISTRATION_DISABLED_CODE,
  PUBLIC_ORGANIZATION_REGISTRATION_DISABLED_MESSAGE,
  PUBLIC_ORGANIZATION_REGISTRATION_ENABLED,
} from "@/constants/public-organization-registration";
import { prisma, isDatabaseAvailable } from "../lib/prisma";
import { hashPassword } from "../utils/password";
import { authService } from "./auth.service";
import { invitationEngineRepository } from "../repositories/invitation-engine/invitation-engine.repository";
import { resolvePilotOrganizationId } from "../repositories/ecm/organization.repository";

function slugifyOrgName(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || `org-${Date.now().toString(36)}`;
}

function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "Admin", lastName: "User" };
  if (parts.length === 1) return { firstName: parts[0]!, lastName: "-" };
  return { firstName: parts[0]!, lastName: parts.slice(1).join(" ") };
}

export interface RegisterOrganizationInput {
  organizationName: string;
  fullName: string;
  email: string;
  mobile: string;
  companyType?: string;
  city?: string;
  state?: string;
  employeeCount?: string;
  password: string;
  acceptTerms: boolean;
}

export interface AcceptInvitationInput {
  token: string;
  email?: string;
  fullName?: string;
  mobile?: string;
  password: string;
}

async function ensureUniqueSlug(base: string): Promise<string> {
  let slug = base;
  let n = 0;
  while (await prisma.organization.findUnique({ where: { slug } })) {
    n += 1;
    slug = `${base}-${n}`;
  }
  return slug;
}

export const organizationOnboardingService = {
  async registerOrganization(input: RegisterOrganizationInput) {
    if (!PUBLIC_ORGANIZATION_REGISTRATION_ENABLED) {
      throw Object.assign(new Error(PUBLIC_ORGANIZATION_REGISTRATION_DISABLED_MESSAGE), {
        statusCode: 403,
        code: PUBLIC_ORGANIZATION_REGISTRATION_DISABLED_CODE,
      });
    }
    if (!isDatabaseAvailable()) {
      throw Object.assign(new Error("Database not configured"), {
        statusCode: 503,
        code: "SERVICE_UNAVAILABLE",
      });
    }
    if (!input.acceptTerms) {
      throw Object.assign(new Error("You must accept Terms & Privacy"), {
        statusCode: 400,
        code: "TERMS_REQUIRED",
      });
    }

    const email = input.email.trim().toLowerCase();
    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      throw Object.assign(new Error("An account with this email already exists"), {
        statusCode: 409,
        code: "EMAIL_EXISTS",
      });
    }

    const organizationName = input.organizationName.trim();
    if (!organizationName) {
      throw Object.assign(new Error("Organization name is required"), {
        statusCode: 400,
        code: "VALIDATION_ERROR",
      });
    }

    const slug = await ensureUniqueSlug(slugifyOrgName(organizationName));
    const { firstName, lastName } = splitFullName(input.fullName);
    const passwordHash = await hashPassword(input.password);

    const meta = [
      input.companyType ? `type:${input.companyType}` : null,
      input.city ? `city:${input.city}` : null,
      input.state ? `state:${input.state}` : null,
      input.employeeCount ? `employees:${input.employeeCount}` : null,
    ]
      .filter(Boolean)
      .join("|");

    const result = await prisma.$transaction(async (tx) => {
      const organization = await tx.organization.create({
        data: {
          name: organizationName,
          slug,
          isActive: true,
        },
      });

      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          firstName,
          lastName,
          mobile: input.mobile.trim() || null,
          department: meta || null,
          role: "SUPER_ADMIN" as Role,
          isActive: true,
          mustChangePassword: false,
        },
      });

      return { organization, user };
    });

    // Initialize default workspace context is pilot-scoped today; org record is created for lifecycle.
    const session = await authService.login(email, input.password);
    return {
      organization: {
        id: result.organization.id,
        name: result.organization.name,
        slug: result.organization.slug,
      },
      ...session,
    };
  },

  async previewInvitation(token: string) {
    if (!isDatabaseAvailable()) {
      throw Object.assign(new Error("Database not configured"), {
        statusCode: 503,
        code: "SERVICE_UNAVAILABLE",
      });
    }
    const invitation = await loadValidEmployeeInvitation(token);
    return {
      email: invitation.recipientEmail,
      recipientName: invitation.recipientName,
      roleBinding: invitation.entityLabel,
      expiresAt: invitation.expiresAt.toISOString(),
    };
  },

  /**
   * Accept a time-limited, single-use employee invitation.
   * Never creates a user or organisation. Preserves assigned role and branch.
   */
  async acceptInvitation(input: AcceptInvitationInput) {
    if (!isDatabaseAvailable()) {
      throw Object.assign(new Error("Database not configured"), {
        statusCode: 503,
        code: "SERVICE_UNAVAILABLE",
      });
    }

    const invitation = await loadValidEmployeeInvitation(input.token);
    const email = invitation.recipientEmail.trim().toLowerCase();
    if (input.email && input.email.trim().toLowerCase() !== email) {
      throw Object.assign(new Error("Invitation email does not match the authorised employee"), {
        statusCode: 403,
        code: "INVITATION_EMAIL_MISMATCH",
      });
    }

    const user = await prisma.user.findUnique({ where: { id: invitation.entityId } });
    if (!user || !user.isActive || user.email.trim().toLowerCase() !== email) {
      throw Object.assign(new Error("Invitation not found or no longer valid"), {
        statusCode: 404,
        code: "INVITATION_INVALID",
      });
    }

    const expectedRole = invitation.entityLabel?.match(/role:([A-Z_]+)/)?.[1];
    if (expectedRole && expectedRole !== user.role) {
      throw Object.assign(new Error("Invitation role binding is no longer valid"), {
        statusCode: 409,
        code: "INVITATION_ROLE_MISMATCH",
      });
    }

    const names = input.fullName?.trim() ? splitFullName(input.fullName) : null;
    const passwordHash = await hashPassword(input.password);

    await prisma.$transaction(async (tx) => {
      const consumed = await tx.enterpriseInvitation.updateMany({
        where: {
          id: invitation.id,
          status: { in: ["draft", "link_generated", "invite_sent"] },
          useCount: { lt: invitation.maxUses },
        },
        data: {
          status: "activated",
          activatedAt: new Date(),
          useCount: invitation.useCount + 1,
          modifiedBy: user.id,
        },
      });
      if (consumed.count !== 1) {
        throw Object.assign(new Error("Invitation has already been used"), {
          statusCode: 410,
          code: "ALREADY_USED",
        });
      }
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          mustChangePassword: false,
          ...(names ? { firstName: names.firstName, lastName: names.lastName } : {}),
          ...(input.mobile?.trim() ? { mobile: input.mobile.trim() } : {}),
        },
      });
    });

    const session = await authService.login(email, input.password);
    return {
      joined: true,
      role: user.role,
      ...session,
    };
  },
};

async function loadValidEmployeeInvitation(token: string) {
  const trimmed = token.trim();
  if (!trimmed) {
    throw Object.assign(new Error("A valid invitation token is required"), {
      statusCode: 403,
      code: "INVITATION_TOKEN_REQUIRED",
    });
  }
  const invitation = await invitationEngineRepository.findByToken(trimmed);
  if (!invitation || invitation.inviteeKind !== "internal_employee") {
    throw Object.assign(new Error("Invitation not found or no longer valid"), {
      statusCode: 404,
      code: "INVITATION_INVALID",
    });
  }
  const organizationId = await resolvePilotOrganizationId();
  if (invitation.organizationId !== organizationId) {
    throw Object.assign(new Error("Invitation is not valid for this organisation"), {
      statusCode: 403,
      code: "INVITATION_ORG_MISMATCH",
    });
  }
  if (invitation.expiresAt.getTime() <= Date.now() || invitation.status === "expired") {
    throw Object.assign(new Error("Invitation has expired"), {
      statusCode: 410,
      code: "EXPIRED",
    });
  }
  if (invitation.status === "cancelled") {
    throw Object.assign(new Error("Invitation was cancelled"), {
      statusCode: 410,
      code: "CANCELLED",
    });
  }
  if (invitation.status === "activated" || invitation.useCount >= invitation.maxUses) {
    throw Object.assign(new Error("Invitation has already been used"), {
      statusCode: 410,
      code: "ALREADY_USED",
    });
  }
  return invitation;
}
