import { Suspense } from "react";
import { ContactsWorkspace } from "@/components/catalyst-one/directory/directory-workspace";
import { ChanakyaLoadingExperience } from "@/components/catalyst-one/chanakya-loading";

/** CO-SPRINT-094 — Enterprise Contact Registry (Enterprise Table Standard). */
export default function ContactsPage() {
  return (
    <Suspense
      fallback={
        <ChanakyaLoadingExperience
          module="contacts"
          statusLabel="Preparing Enterprise Contacts..."
          density="panel"
        />
      }
    >
      <div className="px-6 pt-4">
        <a href="/contacts/quick-compare" className="text-sm text-primary underline-offset-4 hover:underline">
          COMPASS Quick Compare soft leads
        </a>
      </div>
      <ContactsWorkspace />
    </Suspense>
  );
}
