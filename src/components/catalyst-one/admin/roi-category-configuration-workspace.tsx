"use client";

import { useEffect, useState } from "react";
import { authenticatedJsonFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ROI_CATEGORY_CONFIGURATION_PROFILES } from "@/lib/lender-category-gate/roi-category-configuration";

type Profile = {
  productCode: string;
  securityProfile: "secured" | "unsecured";
  label: string;
};

type StoredRow = {
  id: string;
  productCode: string;
  securityProfile: "secured" | "unsecured";
  categoryAAtMost: string;
  categoryBAtMost: string;
  versionNumber: number;
  lifecycleStatus: string;
};

type Effective = {
  productCode: string;
  securityProfile: string;
  status: string;
  versionNumber: number | null;
  statement: string;
};

const PROFILE_LABELS: Record<string, string> = {
  "PERSONAL_LOAN:unsecured": "Personal Loan",
  "LAP:secured": "Loan Against Property",
  "BUSINESS_LOAN_UNSECURED:unsecured": "Unsecured Business Loan",
  "WORKING_CAPITAL_SECURED:secured": "Working Capital Secured",
  "WORKING_CAPITAL_UNSECURED:unsecured": "Working Capital Unsecured",
  "EDUCATION_LOAN:secured": "Education Loan Secured",
  "EDUCATION_LOAN:unsecured": "Education Loan Unsecured",
};

const PROFILES: Profile[] = ROI_CATEGORY_CONFIGURATION_PROFILES.map((profile) => ({
  productCode: profile.productCode,
  securityProfile: profile.securityProfile,
  label: PROFILE_LABELS[`${profile.productCode}:${profile.securityProfile}`] ?? profile.productCode,
}));

export function RoiCategoryConfigurationWorkspace() {
  const [rows, setRows] = useState<StoredRow[]>([]);
  const [effective, setEffective] = useState<Effective[]>([]);
  const [thresholds, setThresholds] = useState<Record<string, { categoryAAtMost: string; categoryBAtMost: string }>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function reload() {
    const response = await authenticatedJsonFetch("/api/admin/roi-category-configuration");
    const body = (await response.json()) as { data?: { rows: StoredRow[]; effective: Effective[] }; error?: { message?: string } };
    if (!response.ok || !body.data) {
      setMessage(body.error?.message ?? "ROI category configuration storage is unavailable.");
      return;
    }
    setRows(body.data.rows);
    setEffective(body.data.effective);
    setMessage(null);
  }

  useEffect(() => {
    void reload();
  }, []);

  function key(profile: Profile) {
    return `${profile.productCode}:${profile.securityProfile}`;
  }

  function latest(profile: Profile) {
    return rows
      .filter((row) => row.productCode === profile.productCode && row.securityProfile === profile.securityProfile)
      .sort((left, right) => right.versionNumber - left.versionNumber)[0];
  }

  async function createDraft(profile: Profile) {
    const values = thresholds[key(profile)] ?? { categoryAAtMost: "", categoryBAtMost: "" };
    setBusy(true);
    const response = await authenticatedJsonFetch("/api/admin/roi-category-configuration", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        intent: "create_draft",
        productCode: profile.productCode,
        securityProfile: profile.securityProfile,
        categoryAAtMost: values.categoryAAtMost,
        categoryBAtMost: values.categoryBAtMost,
      }),
    });
    const body = (await response.json()) as { error?: { message?: string } };
    setBusy(false);
    if (!response.ok) {
      setMessage(body.error?.message ?? "The draft could not be saved.");
      return;
    }
    await reload();
  }

  async function transition(rowId: string, action: "submit_review" | "approve" | "activate") {
    setBusy(true);
    const response = await authenticatedJsonFetch("/api/admin/roi-category-configuration", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ intent: "transition", id: rowId, action }),
    });
    const body = (await response.json()) as { error?: { message?: string } };
    setBusy(false);
    if (!response.ok) {
      setMessage(body.error?.message ?? "The configuration could not be updated.");
      return;
    }
    await reload();
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 p-6">
      <header>
        <h1 className="text-2xl font-semibold text-foreground">ROI Category Configuration</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Approved configuration is the only categorisation authority. A missing configuration publishes no category.
        </p>
      </header>
      {message ? <p className="text-sm text-foreground">{message}</p> : null}
      {PROFILES.map((profile) => {
        const current = latest(profile);
        const published = effective.find(
          (item) => item.productCode === profile.productCode && item.securityProfile === profile.securityProfile,
        );
        const values = thresholds[key(profile)] ?? {
          categoryAAtMost: current?.categoryAAtMost ?? "",
          categoryBAtMost: current?.categoryBAtMost ?? "",
        };
        return (
          <Card key={key(profile)} className="space-y-3 p-4">
            <div>
              <h2 className="text-base font-semibold text-foreground">{profile.label}</h2>
              <p className="text-sm text-foreground">{published?.statement ?? "ROI category configuration is not published."}</p>
              {current ? (
                <p className="text-sm text-muted-foreground">
                  Version {current.versionNumber} is {current.lifecycleStatus}.
                </p>
              ) : null}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm text-foreground">
                Category A at or below
                <Input
                  inputMode="decimal"
                  value={values.categoryAAtMost}
                  onChange={(event) =>
                    setThresholds((currentValues) => {
                      const profileKey = key(profile);
                      const current = currentValues[profileKey] ?? values;
                      return {
                        ...currentValues,
                        [profileKey]: { ...current, categoryAAtMost: event.target.value },
                      };
                    })
                  }
                />
              </label>
              <label className="space-y-1 text-sm text-foreground">
                Category B at or below
                <Input
                  inputMode="decimal"
                  value={values.categoryBAtMost}
                  onChange={(event) =>
                    setThresholds((currentValues) => {
                      const profileKey = key(profile);
                      const current = currentValues[profileKey] ?? values;
                      return {
                        ...currentValues,
                        [profileKey]: { ...current, categoryBAtMost: event.target.value },
                      };
                    })
                  }
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={busy} onClick={() => void createDraft(profile)}>
                Save draft
              </Button>
              {current?.lifecycleStatus === "draft" ? (
                <Button type="button" variant="secondary" disabled={busy} onClick={() => void transition(current.id, "submit_review")}>
                  Submit for review
                </Button>
              ) : null}
              {current?.lifecycleStatus === "checker_review" ? (
                <Button type="button" variant="secondary" disabled={busy} onClick={() => void transition(current.id, "approve")}>
                  Approve
                </Button>
              ) : null}
              {current?.lifecycleStatus === "approved" ? (
                <Button type="button" disabled={busy} onClick={() => void transition(current.id, "activate")}>
                  Activate
                </Button>
              ) : null}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
