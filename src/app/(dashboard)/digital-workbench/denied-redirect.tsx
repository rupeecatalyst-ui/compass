"use client";

import { useEffect } from "react";
import { ChanakyaLoadingExperience } from "@/components/catalyst-one/chanakya-loading";
import { ROUTES } from "@/constants/routes";

/**
 * Hard navigation for roles outside DIGITAL_LEAD_ROLES.
 * Nested client routing can leave VIEWER on the workbench URL after Contacts has loaded.
 */
export function DigitalLeadWorkbenchDeniedRedirect() {
  useEffect(() => {
    window.location.replace(ROUTES.CONTACTS);
  }, []);

  return (
    <ChanakyaLoadingExperience
      module="enterprise"
      statusLabel="Preparing your workspace..."
      fullScreen
      density="page"
    />
  );
}
