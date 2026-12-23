/**
 * Durable Catalyst One registry reads for SARATHI connectors.
 * Uses existing Product Registry and Lender Programme APIs.
 * Never falls back to seed/demo product or local policy stores.
 */

import { authenticatedJsonFetch } from "@/lib/api-client";

export type DurableProductProjection = {
  id: string;
  code: string;
  label: string;
  lifecycleStatus: string;
};

export type DurableProgrammePolicyProjection = {
  id: string;
  code: string;
  label: string;
  productCode: string | null;
  minRoiPercent: number | null;
  minCibil: number | null;
  maxFoirPercent: number | null;
  minIncomeAmount: number | null;
};

function asItems(body: unknown): unknown[] {
  if (!body || typeof body !== "object") return [];
  const data = (body as { data?: { items?: unknown[] } }).data;
  return Array.isArray(data?.items) ? data.items : [];
}

export async function readDurableProductRegistry(
  hint?: string,
  productId?: string,
): Promise<DurableProductProjection[]> {
  const params = new URLSearchParams({
    presentation: "canonical",
    pageSize: "50",
    enabled: "true",
  });
  if (hint?.trim()) params.set("search", hint.trim());
  const response = await authenticatedJsonFetch(`/api/product-registry/products?${params}`);
  if (!response.ok) return [];
  const items = asItems(await response.json().catch(() => ({})));
  const mapped = items
    .map((row) => {
      const item = row as Record<string, unknown>;
      return {
        id: String(item.id ?? ""),
        code: String(item.code ?? ""),
        label: String(item.label ?? ""),
        lifecycleStatus: String(item.lifecycleStatus ?? ""),
      };
    })
    .filter((row) => row.id && row.code);
  if (productId) return mapped.filter((row) => row.id === productId);
  if (!hint?.trim()) return mapped.slice(0, 5);
  const needle = hint.trim().toLowerCase();
  return mapped
    .filter(
      (row) =>
        row.label.toLowerCase().includes(needle) ||
        row.code.toLowerCase().includes(needle.replace(/\s+/g, "_")),
    )
    .slice(0, 3);
}

export async function readDurablePublishedProgrammePolicies(): Promise<
  DurableProgrammePolicyProjection[]
> {
  const response = await authenticatedJsonFetch(
    "/api/lender-registry/programs?pageSize=200&status=active&enabled=true",
  );
  if (!response.ok) return [];
  const items = asItems(await response.json().catch(() => ({})));
  return items
    .map((row) => {
      const item = row as Record<string, unknown>;
      return {
        id: String(item.id ?? ""),
        code: String(item.code ?? ""),
        label: String(item.label ?? ""),
        productCode: item.productCode == null ? null : String(item.productCode),
        minRoiPercent:
          typeof item.minRoiPercent === "number"
            ? item.minRoiPercent
            : typeof item.roiPercent === "number"
              ? item.roiPercent
              : null,
        minCibil: typeof item.minCibil === "number" ? item.minCibil : null,
        maxFoirPercent: typeof item.maxFoirPercent === "number" ? item.maxFoirPercent : null,
        minIncomeAmount: typeof item.minIncomeAmount === "number" ? item.minIncomeAmount : null,
        live:
          item.isLivePublished === true &&
          item.publicationState === "published" &&
          item.completenessState === "complete",
      };
    })
    .filter((row) => row.id && row.live)
    .map((row) => ({
      id: row.id,
      code: row.code,
      label: row.label,
      productCode: row.productCode,
      minRoiPercent: row.minRoiPercent,
      minCibil: row.minCibil,
      maxFoirPercent: row.maxFoirPercent,
      minIncomeAmount: row.minIncomeAmount,
    }))
    .slice(0, 8);
}
