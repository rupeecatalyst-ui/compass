import { formatAuthError } from "@server/validators/auth.validators";
import { fromAuthError, successResponse } from "@/lib/api/auth-route-utils";
import {
  PUBLIC_ORGANIZATION_REGISTRATION_DISABLED_CODE,
  PUBLIC_ORGANIZATION_REGISTRATION_DISABLED_MESSAGE,
  PUBLIC_ORGANIZATION_REGISTRATION_ENABLED,
} from "@/constants/public-organization-registration";
import { organizationOnboardingService } from "@server/services/organization-onboarding.service";
import { z } from "zod";

const registerOrganizationSchema = z
  .object({
    organizationName: z.string().min(2),
    fullName: z.string().min(2),
    email: z.string().email().transform((v) => v.trim().toLowerCase()),
    mobile: z.string().min(8),
    companyType: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    employeeCount: z.string().optional(),
    password: z.string().min(8),
    confirmPassword: z.string().min(8),
    acceptTerms: z.boolean(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

function denyPublicRegistration() {
  return fromAuthError({
    status: 403,
    body: {
      success: false,
      error: {
        code: PUBLIC_ORGANIZATION_REGISTRATION_DISABLED_CODE,
        message: PUBLIC_ORGANIZATION_REGISTRATION_DISABLED_MESSAGE,
      },
    },
  });
}

/** Public organisation registration is closed. Architecture retained for Founder reactivation. */
export async function GET() {
  return denyPublicRegistration();
}

export async function POST(request: Request) {
  if (!PUBLIC_ORGANIZATION_REGISTRATION_ENABLED) {
    return denyPublicRegistration();
  }
  try {
    const body = registerOrganizationSchema.parse(await request.json());
    const result = await organizationOnboardingService.registerOrganization(body);
    return successResponse(result);
  } catch (err) {
    const formatted = formatAuthError(err);
    return fromAuthError(formatted);
  }
}
