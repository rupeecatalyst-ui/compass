import { authenticatedJsonFetch } from "@/lib/api-client";
import type { ApiResponse } from "@/types/api";
import type { CommercialManagementMetrics } from "@/lib/enterprise-commercial-accounting";

async function read<T>(response: Response): Promise<T> {
  const body = (await response.json()) as ApiResponse<T>;
  if (!response.ok || !body.success || body.data === undefined) {
    throw new Error(body.error?.message ?? "Commercial accounting request failed");
  }
  return body.data;
}

export type RevenueAccountRow = {
  id: string;
  commercialMode: string | null;
  customerName: string | null;
  dealNumber: string | null;
  product: string | null;
  lender: string | null;
  ownerUserId: string | null;
  ownerName: string | null;
  disbursementDate: string | null;
  actualDisbursed: number | null;
  commissionPercent: number | null;
  grossCommercialRevenue: number | null;
  billingParty: string | null;
  revenueSettled: number;
  revenueOutstanding: number | null;
  status: string;
};

export type CommercialMetricsResponse = {
  asOf: string;
  timeZone: string;
  financialYearStartMonth: number;
  period: CommercialManagementMetrics;
  organisation: CommercialManagementMetrics;
};

export const commercialAccountingClient = {
  async metrics(input?: { financialYear?: string; ownerUserId?: string }) {
    const query = new URLSearchParams({ view: "metrics" });
    if (input?.financialYear) query.set("financialYear", input.financialYear);
    if (input?.ownerUserId) query.set("ownerUserId", input.ownerUserId);
    return read<CommercialMetricsResponse>(
      await authenticatedJsonFetch(`/api/commercial-accounting?${query.toString()}`),
    );
  },
  async registry(params: Record<string, string>) {
    const query = new URLSearchParams({ view: "registry", ...params });
    return read<{ items: RevenueAccountRow[]; total: number }>(
      await authenticatedJsonFetch(`/api/commercial-accounting?${query.toString()}`),
    );
  },
  async obligations() {
    return read<{ items: Array<CommercialManagementMetrics & { opportunityId: string }> }>(
      await authenticatedJsonFetch("/api/commercial-accounting?view=obligations"),
    );
  },
  async caseDetail(caseId: string) {
    return read<Record<string, unknown>>(
      await authenticatedJsonFetch(`/api/commercial-accounting?view=case&caseId=${encodeURIComponent(caseId)}`),
    );
  },
  async post(body: Record<string, unknown>) {
    return read<Record<string, unknown>>(
      await authenticatedJsonFetch("/api/commercial-accounting", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    );
  },
};
