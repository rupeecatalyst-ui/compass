import { z } from "zod";
import { organizationOnboardingService } from "@server/services/organization-onboarding.service";
import { formatAuthError } from "@server/validators/auth.validators";
import { errorResponse, fromAuthError, successResponse } from "@/lib/api/auth-route-utils";

const acceptInvitationSchema = z
  .object({
    token: z.string().min(16),
    email: z.string().email().transform((v) => v.trim().toLowerCase()).optional(),
    fullName: z.string().optional(),
    mobile: z.string().optional(),
    password: z.string().min(8),
    confirmPassword: z.string().min(8),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

/** Preview a time-limited employee invitation. Token required. */
export async function GET(request: Request) {
  try {
    const token = new URL(request.url).searchParams.get("token") || "";
    const preview = await organizationOnboardingService.previewInvitation(token);
    return successResponse(preview);
  } catch (err) {
    const formatted = formatAuthError(err);
    return fromAuthError(formatted);
  }
}

/** Accept Invitation — token-bound, single-use, never creates an organisation or employee. */
export async function POST(request: Request) {
  try {
    const raw = await request.json();
    if (!raw || typeof raw !== "object" || !("token" in raw) || !String((raw as { token?: unknown }).token || "").trim()) {
      return errorResponse(403, "INVITATION_TOKEN_REQUIRED", "A valid invitation token is required");
    }
    const body = acceptInvitationSchema.parse(raw);
    const result = await organizationOnboardingService.acceptInvitation(body);
    return successResponse(result);
  } catch (err) {
    const formatted = formatAuthError(err);
    return fromAuthError(formatted);
  }
}
