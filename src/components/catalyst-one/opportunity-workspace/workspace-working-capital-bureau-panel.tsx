"use client";

import { useCallback, useEffect, useState } from "react";
import { authenticatedJsonFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";

const BANDS = [
  { value: "strong", label: "Strong credit profile" },
  { value: "satisfactory", label: "Satisfactory credit profile" },
  { value: "moderate", label: "Moderate credit risk" },
  { value: "elevated", label: "Elevated credit risk" },
] as const;

export function WorkspaceWorkingCapitalBureauPanel({ opportunityId }: { opportunityId: string }) {
  const [band, setBand] = useState<string>("");
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const response = await authenticatedJsonFetch(`/api/enterprise-opportunities/${opportunityId}/working-capital-bureau`);
    const body = await response.json() as { data?: { band?: string | null } };
    setSaved(body.data?.band ?? null);
    setBand(body.data?.band ?? "");
  }, [opportunityId]);

  useEffect(() => {
    void load().catch(() => setError("Bureau assessment could not be loaded."));
  }, [load]);

  return (
    <div className="space-y-3 rounded-lg border border-white/10 p-3">
      <p className="text-sm text-zinc-200">Working Capital bureau assessment</p>
      <p className="text-xs text-zinc-400">
        Internal Credit & Risk bands. These are not official CMR equivalents. Customers are not asked for a CMR rating.
      </p>
      <select
        className="h-9 rounded-md border border-white/10 bg-transparent px-2 text-sm text-zinc-100"
        value={band}
        onChange={(event) => setBand(event.target.value)}
      >
        <option value="">Information unavailable</option>
        {BANDS.map((item) => (
          <option key={item.value} value={item.value}>{item.label}</option>
        ))}
      </select>
      <Button
        type="button"
        size="sm"
        onClick={() => {
          void (async () => {
            setError(null);
            const response = await authenticatedJsonFetch(`/api/enterprise-opportunities/${opportunityId}/working-capital-bureau`, {
              method: "POST",
              body: JSON.stringify({ band }),
            });
            if (!response.ok) {
              setError("Bureau assessment was not recorded.");
              return;
            }
            await load();
          })();
        }}
      >
        Record bureau assessment
      </Button>
      {saved ? <p className="text-xs text-zinc-400">Recorded band: {saved}</p> : <p className="text-xs text-zinc-400">Bureau assessment is pending.</p>}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
