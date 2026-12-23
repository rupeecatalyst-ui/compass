import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthGuard } from "@/components/auth/auth-guard";
import { DIGITAL_LEAD_ROLES, isDigitalLeadWorkbenchRole } from "@/constants/digital-lead-workbench";
import { ROUTES } from "@/constants/routes";
import { verifyAccessToken } from "@server/services/token.service";
import { DigitalLeadWorkbenchDeniedRedirect } from "./denied-redirect";

/**
 * Server-side RBAC boundary for Digital Lead Workbench.
 * Role policy remains DIGITAL_LEAD_ROLES. Unauthorised users never receive the workbench shell.
 * Denied roles leave through a document navigation to Contacts so the URL cannot stall
 * behind the nested dashboard client router.
 */
function readWorkbenchRole(token: string): string | null {
  try {
    return verifyAccessToken(token).role;
  } catch {
    return null;
  }
}

export default async function DigitalLeadWorkbenchLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const token = (await cookies()).get("compass-access-token")?.value;
  if (!token) {
    redirect(`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.DIGITAL_WORKBENCH)}`);
  }

  const role = readWorkbenchRole(token);
  if (!role) {
    redirect(`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.DIGITAL_WORKBENCH)}`);
  }

  if (!isDigitalLeadWorkbenchRole(role)) {
    return <DigitalLeadWorkbenchDeniedRedirect />;
  }

  return (
    <AuthGuard allowedRoles={[...DIGITAL_LEAD_ROLES]}>
      {children}
    </AuthGuard>
  );
}
