import { Suspense } from "react";
import { DigitalLeadWorkbench } from "@/components/catalyst-one/digital-lead-workbench/digital-lead-workbench";
import { ChanakyaLoadingExperience } from "@/components/catalyst-one/chanakya-loading";

export default function DigitalLeadWorkbenchPage() {
  return (
    <Suspense
      fallback={
        <ChanakyaLoadingExperience
          module="enterprise"
          statusLabel="Preparing Digital Lead Workbench..."
          density="panel"
        />
      }
    >
      <DigitalLeadWorkbench />
    </Suspense>
  );
}
