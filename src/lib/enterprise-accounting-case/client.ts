import { authenticatedJsonFetch } from "@/lib/api-client";
import type { ApiResponse } from "@/types/api";
import type {
  ConfirmPostDisbursementInput,
  EnterpriseAccountingCaseQuery,
  UpdateEnterpriseAccountingCaseInput,
} from "@/types/enterprise-accounting-case";

export type EnterpriseAccountingCaseDealDto = {
  dealNumber?: string | null;
  opportunityId?: string | null;
  primaryContactName?: string | null;
  productLabel?: string | null;
  primaryCounterpartyName?: string | null;
  invoicePartyId?: string | null;
  invoiceParty?: {
    id: string;
    displayName: string;
    gstin?: string | null;
    stateLabel?: string | null;
    invoiceEmail?: string | null;
    billingAddress?: string | null;
    tdsApplicable?: boolean;
    tdsRatePercent?: number | null;
  } | null;
};

export type EnterpriseAccountingCaseDto = Record<string, unknown> & {
  id: string;
  dealId: string;
  rowVersion: number;
  deal?: EnterpriseAccountingCaseDealDto | null;
};

async function read<T>(response: Response): Promise<T> {
  const body = (await response.json()) as ApiResponse<T>;
  if (!response.ok || !body.success || body.data === undefined) {
    throw new Error(body.error?.message ?? "Accounting Case request failed");
  }
  return body.data;
}

export const enterpriseAccountingCaseClient = {
  async list(query: EnterpriseAccountingCaseQuery = {}) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== "") params.set(key, String(value));
    }
    return read<{
      items: EnterpriseAccountingCaseDto[];
      total: number;
      page: number;
      pageSize: number;
      totalPages: number;
    }>(
      await authenticatedJsonFetch(
        `/api/accounting-cases${params.size ? `?${params.toString()}` : ""}`,
      ),
    );
  },

  async get(caseId: string) {
    return read<EnterpriseAccountingCaseDto>(
      await authenticatedJsonFetch(`/api/accounting-cases/${encodeURIComponent(caseId)}`),
    );
  },

  async update(caseId: string, input: UpdateEnterpriseAccountingCaseInput) {
    return read<EnterpriseAccountingCaseDto>(
      await authenticatedJsonFetch(`/api/accounting-cases/${encodeURIComponent(caseId)}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    );
  },

  async confirm(dealId: string, input: ConfirmPostDisbursementInput) {
    return read<{
      dealId: string;
      accountingCaseId: string;
      rowVersion: number;
      confirmedAt: string;
    }>(
      await authenticatedJsonFetch(
        `/api/enterprise-deals/${encodeURIComponent(dealId)}/post-disbursement-confirmation`,
        { method: "PATCH", body: JSON.stringify(input) },
      ),
    );
  },
};

/** Read-only overlay. The registry still caps each page at 100. */
const ACCOUNTING_STAGE_OVERLAY_PAGE_SIZE = 100;
const ACCOUNTING_STAGE_OVERLAY_MAX_PAGES = 20;

/**
 * Every linked Accounting Case the caller is allowed to see.
 * A later page failure keeps the pages already read. The first page still throws.
 */
export async function listAccountingCasesForStageOverlay(): Promise<EnterpriseAccountingCaseDto[]> {
  const items: EnterpriseAccountingCaseDto[] = [];
  let page = 1;
  for (;;) {
    let result: {
      items: EnterpriseAccountingCaseDto[];
      total: number;
      pageSize: number;
    };
    try {
      result = await enterpriseAccountingCaseClient.list({
        page,
        pageSize: ACCOUNTING_STAGE_OVERLAY_PAGE_SIZE,
      });
    } catch (error) {
      if (page === 1) throw error;
      break;
    }
    items.push(...(result.items ?? []));
    const size = result.pageSize || ACCOUNTING_STAGE_OVERLAY_PAGE_SIZE;
    if (page * size >= result.total || (result.items ?? []).length === 0) break;
    page += 1;
    if (page > ACCOUNTING_STAGE_OVERLAY_MAX_PAGES) break;
  }
  return items;
}
