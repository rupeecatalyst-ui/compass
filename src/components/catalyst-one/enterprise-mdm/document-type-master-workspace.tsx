"use client";

/**
 * Enterprise Document Master — single loan-document administration workspace.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { getAccessToken } from "@/lib/api-client";
import { canWriteEnterpriseMdm } from "@/constants/enterprise-mdm";
import { useAuthContext } from "@/components/providers/auth-provider";
import { PageHeader } from "@/components/design-system/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ControlledMultiSelect } from "@/components/catalyst-one/product-programme-operations/controlled-multi-select";
import {
  DOCUMENT_MASTER_BORROWER_PROFILES,
  DOCUMENT_MASTER_CATEGORIES,
  DOCUMENT_MASTER_CONSTITUTIONS,
  DOCUMENT_MASTER_PRODUCT_OPTIONS,
  documentCodeFromLabel,
  loanDocumentApplicabilityError,
} from "@/constants/enterprise-document-master";
import { listProductMaster } from "@/lib/enterprise-product-master/admin-client";

type DocType = {
  id: string;
  code: string;
  label: string;
  description?: string | null;
  category?: string;
  enabled?: boolean;
  status?: string;
  mandatory?: boolean;
  requirementPeriod?: string | null;
  applicableProductCodes?: string[];
  applicableBorrowerProfiles?: string[];
  applicableConstitutions?: string[];
  applicabilityAllProducts?: boolean;
  applicabilityAllBorrowerProfiles?: boolean;
  applicabilityAllConstitutions?: boolean;
  customMetadata?: Record<string, unknown> | null;
  masterScope?: string;
};

type Draft = {
  code: string;
  label: string;
  description: string;
  category: string;
  mandatory: boolean;
  enabled: boolean;
  requirementPeriod: string;
  products: string[];
  profiles: string[];
  constitutions: string[];
  allProducts: boolean;
  allProfiles: boolean;
  allConstitutions: boolean;
  collectionHint: string;
};

const EMPTY_DRAFT: Draft = {
  code: "",
  label: "",
  description: "",
  category: "identity",
  mandatory: true,
  enabled: true,
  requirementPeriod: "",
  products: [],
  profiles: [],
  constitutions: [],
  allProducts: false,
  allProfiles: false,
  allConstitutions: false,
  collectionHint: "",
};

async function parse<T>(res: Response): Promise<T> {
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json?.error?.message ?? `Request failed (${res.status})`);
  }
  return json.data as T;
}

function collectionHintOf(row: DocType): string {
  const hint = row.customMetadata?.collectionHint;
  return typeof hint === "string" ? hint : "";
}

function draftFromRow(row: DocType): Draft {
  return {
    code: row.code,
    label: row.label,
    description: row.description ?? "",
    category: row.category ?? "general",
    mandatory: Boolean(row.mandatory),
    enabled: row.enabled !== false,
    requirementPeriod: row.requirementPeriod ?? "",
    products: row.applicableProductCodes ?? [],
    profiles: row.applicableBorrowerProfiles ?? [],
    constitutions: row.applicableConstitutions ?? [],
    allProducts: Boolean(row.applicabilityAllProducts),
    allProfiles: Boolean(row.applicabilityAllBorrowerProfiles),
    allConstitutions: Boolean(row.applicabilityAllConstitutions),
    collectionHint: collectionHintOf(row),
  };
}

function labelsFor(
  all: boolean | undefined,
  selected: string[] | undefined,
  options: readonly { id: string; label: string }[],
  allLabel: string,
): string {
  if (all) return allLabel;
  const ids = selected ?? [];
  if (!ids.length) return "Not configured";
  return ids
    .map((id) => options.find((option) => option.id === id)?.label ?? id)
    .join(", ");
}

export function DocumentTypeMasterWorkspace() {
  const { user } = useAuthContext();
  const canWrite = canWriteEnterpriseMdm(user?.role);
  const [items, setItems] = useState<DocType[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [productOptions, setProductOptions] = useState(
    DOCUMENT_MASTER_PRODUCT_OPTIONS.map((row) => ({ id: row.id, label: row.label })),
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = getAccessToken();
      const res = await fetch("/api/document-registry/types?pageSize=200&status=all", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await parse<{ items: DocType[] }>(res);
      setItems((data.items ?? []).filter((row) => row.masterScope !== "organization" || row.code.startsWith("doc:")));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load document types");
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void listProductMaster({ presentation: "canonical" })
      .then((data) => {
        const options = (data.items ?? [])
          .filter((row) => row.enabled !== false)
          .map((row) => ({ id: row.code, label: row.label }));
        if (options.length) setProductOptions(options);
      })
      .catch(() => undefined);
  }, []);

  const payload = useMemo(() => {
    const customMetadata: Record<string, unknown> | null = draft.collectionHint.trim()
      ? { collectionHint: draft.collectionHint.trim() }
      : null;
    return {
      code: draft.code || documentCodeFromLabel(draft.label),
      label: draft.label,
      description: draft.description,
      category: draft.category,
      enabled: draft.enabled,
      status: draft.enabled ? "active" : "inactive",
      masterScope: "loan",
      mandatory: draft.mandatory,
      requirementPeriod: draft.requirementPeriod || null,
      applicableProductCodes: draft.allProducts ? productOptions.map((row) => row.id) : draft.products,
      applicableBorrowerProfiles: draft.allProfiles
        ? DOCUMENT_MASTER_BORROWER_PROFILES.map((row) => row.id)
        : draft.profiles,
      applicableConstitutions: draft.allConstitutions
        ? DOCUMENT_MASTER_CONSTITUTIONS.map((row) => row.id)
        : draft.constitutions,
      applicabilityAllProducts: draft.allProducts,
      applicabilityAllBorrowerProfiles: draft.allProfiles,
      applicabilityAllConstitutions: draft.allConstitutions,
      customMetadata,
    };
  }, [draft, productOptions]);

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((row) => {
      if (categoryFilter !== "all" && (row.category ?? "") !== categoryFilter) return false;
      const active = row.enabled !== false && row.status !== "inactive";
      if (statusFilter === "active" && !active) return false;
      if (statusFilter === "inactive" && active) return false;
      if (!q) return true;
      return [row.label, row.category, row.description, row.requirementPeriod]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q));
    });
  }, [items, query, categoryFilter, statusFilter]);

  const save = async () => {
    if (!canWrite) return;
    setSaving(true);
    setError(null);
    try {
      if (!draft.label.trim()) throw new Error("Document name is required.");
      const applicabilityError = loanDocumentApplicabilityError(payload);
      if (applicabilityError) throw new Error(applicabilityError);
      const token = getAccessToken();
      const body = payload;
      const res = await fetch(
        editingId ? `/api/document-registry/types/${editingId}` : "/api/document-registry/types",
        {
          method: editingId ? "PATCH" : "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(body),
        },
      );
      await parse(res);
      setDraft(EMPTY_DRAFT);
      setEditingId(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const setActive = async (row: DocType, enabled: boolean) => {
    if (!canWrite) return;
    const token = getAccessToken();
    const path = enabled ? "activate" : "deactivate";
    await parse(
      await fetch(`/api/document-registry/types/${row.id}/${path}`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }),
    );
    await load();
  };

  return (
    <div className="space-y-4 p-4 md:p-6 lg:p-8">
      <PageHeader
        title="Enterprise Document Master"
        description="Define each loan document once, then map products, borrower profiles and constitutions. Generated LODs use this master."
        actions={
          <Button type="button" size="sm" variant="outline" onClick={() => void load()}>
            Refresh
          </Button>
        }
      />
      {!canWrite ? (
        <p className="text-sm text-muted-foreground">Read-only access for your role.</p>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {canWrite ? (
        <Card className="space-y-4 border-border/60 p-4">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <Label>Document name</Label>
              <Input
                value={draft.label}
                onChange={(e) => setDraft((prev) => ({ ...prev, label: e.target.value }))}
                placeholder="Contract Letter"
              />
            </div>
            <div className="space-y-1">
              <Label>Category</Label>
              <select
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                value={draft.category}
                onChange={(e) => setDraft((prev) => ({ ...prev, category: e.target.value }))}
              >
                {DOCUMENT_MASTER_CATEGORIES.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Requirement period / details</Label>
              <Input
                value={draft.requirementPeriod}
                onChange={(e) => setDraft((prev) => ({ ...prev, requirementPeriod: e.target.value }))}
                placeholder="Last 3 months"
              />
            </div>
            <div className="space-y-1">
              <Label>Customer collection hint</Label>
              <Input
                value={draft.collectionHint}
                onChange={(e) => setDraft((prev) => ({ ...prev, collectionHint: e.target.value }))}
                placeholder="Upload a signed copy"
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Description / customer instructions</Label>
            <Textarea
              value={draft.description}
              onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
            />
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.mandatory}
                onChange={(e) => setDraft((prev) => ({ ...prev, mandatory: e.target.checked }))}
              />
              Mandatory
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft((prev) => ({ ...prev, enabled: e.target.checked }))}
              />
              Active
            </label>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <ControlledMultiSelect
              label="Applicable Products"
              values={draft.allProducts ? productOptions.map((row) => row.id) : draft.products}
              options={productOptions}
              allowSelectAll
              allSelected={draft.allProducts}
              onSelectAllChange={(next) => setDraft((prev) => ({ ...prev, allProducts: next }))}
              onChange={(next) => setDraft((prev) => ({ ...prev, products: next, allProducts: false }))}
            />
            <ControlledMultiSelect
              label="Applicable Borrower Profiles"
              values={
                draft.allProfiles
                  ? DOCUMENT_MASTER_BORROWER_PROFILES.map((row) => row.id)
                  : draft.profiles
              }
              options={DOCUMENT_MASTER_BORROWER_PROFILES}
              allowSelectAll
              allSelected={draft.allProfiles}
              onSelectAllChange={(next) => setDraft((prev) => ({ ...prev, allProfiles: next }))}
              onChange={(next) => setDraft((prev) => ({ ...prev, profiles: next, allProfiles: false }))}
            />
            <ControlledMultiSelect
              label="Applicable Constitutions"
              values={
                draft.allConstitutions
                  ? DOCUMENT_MASTER_CONSTITUTIONS.map((row) => row.id)
                  : draft.constitutions
              }
              options={DOCUMENT_MASTER_CONSTITUTIONS}
              allowSelectAll
              allSelected={draft.allConstitutions}
              onSelectAllChange={(next) => setDraft((prev) => ({ ...prev, allConstitutions: next }))}
              onChange={(next) =>
                setDraft((prev) => ({ ...prev, constitutions: next, allConstitutions: false }))
              }
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Empty selections do not mean All. Use Select All for explicit universal applicability.
            A document applies only when product, borrower profile and constitution all match.
            Product, borrower profile and constitution options come from the governed enterprise masters.
          </p>
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={saving} onClick={() => void save()}>
              {editingId ? "Save document" : "Create document"}
            </Button>
            {editingId ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setEditingId(null);
                  setDraft(EMPTY_DRAFT);
                }}
              >
                Cancel
              </Button>
            ) : null}
          </div>
        </Card>
      ) : null}

      <Card className="space-y-3 border-border/60 p-4">
        <div className="grid gap-3 md:grid-cols-3">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search documents"
            aria-label="Search documents"
          />
          <select
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
          >
            <option value="all">All categories</option>
            {DOCUMENT_MASTER_CATEGORIES.map((row) => (
              <option key={row.id} value={row.id}>
                {row.label}
              </option>
            ))}
          </select>
          <select
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </Card>

      <Card className="overflow-hidden border-border/60">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Document Name</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Applicable Products</TableHead>
              <TableHead>Applicable Borrower Profiles</TableHead>
              <TableHead>Applicable Constitutions</TableHead>
              <TableHead>Requirement Status</TableHead>
              <TableHead>Active / Inactive</TableHead>
              <TableHead>Edit</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={8} className="text-sm text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : visibleItems.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-sm text-muted-foreground">
                  No loan documents found. Create a document or adjust the search filters.
                </TableCell>
              </TableRow>
            ) : (
              visibleItems.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="text-xs font-medium">{row.label}</TableCell>
                  <TableCell className="text-xs">
                    {DOCUMENT_MASTER_CATEGORIES.find((item) => item.id === row.category)?.label ??
                      row.category ??
                      "—"}
                  </TableCell>
                  <TableCell className="max-w-[180px] text-xs">
                    {labelsFor(row.applicabilityAllProducts, row.applicableProductCodes, productOptions, "All products")}
                  </TableCell>
                  <TableCell className="max-w-[160px] text-xs">
                    {labelsFor(
                      row.applicabilityAllBorrowerProfiles,
                      row.applicableBorrowerProfiles,
                      DOCUMENT_MASTER_BORROWER_PROFILES,
                      "All profiles",
                    )}
                  </TableCell>
                  <TableCell className="max-w-[160px] text-xs">
                    {labelsFor(
                      row.applicabilityAllConstitutions,
                      row.applicableConstitutions,
                      DOCUMENT_MASTER_CONSTITUTIONS,
                      "All constitutions",
                    )}
                  </TableCell>
                  <TableCell className="text-xs">{row.mandatory ? "Mandatory" : "Optional"}</TableCell>
                  <TableCell>
                    <Badge variant={row.enabled ? "default" : "outline"}>
                      {row.enabled !== false ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell className="space-x-2 text-right">
                    {canWrite ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingId(row.id);
                            setDraft(draftFromRow(row));
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void setActive(row, !row.enabled)}
                        >
                          {row.enabled ? "Deactivate" : "Activate"}
                        </Button>
                      </>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
