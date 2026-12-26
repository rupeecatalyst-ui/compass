/**
 * Browser loader for the Enterprise Document Master.
 * Document Center consumes this instead of a local catalogue.
 */

import { authenticatedJsonFetch } from "@/lib/api-client";
import { loanMasterRecordsFromRegistryTypes } from "@/lib/enterprise-document-master/from-registry";
import type { EnterpriseDocumentMasterRecord } from "@/types/enterprise-document-master";
import type { EnterpriseDocumentTypeRecord } from "@/types/enterprise-document-registry";

export async function loadLoanDocumentMasterFromRegistry(): Promise<
  EnterpriseDocumentMasterRecord[]
> {
  const res = await authenticatedJsonFetch(
    "/api/document-registry/types?pageSize=200&status=all",
  );
  const json = (await res.json()) as {
    success?: boolean;
    data?: { items?: EnterpriseDocumentTypeRecord[] };
  };
  if (!res.ok || !json.success) return [];
  return loanMasterRecordsFromRegistryTypes(json.data?.items ?? []);
}
