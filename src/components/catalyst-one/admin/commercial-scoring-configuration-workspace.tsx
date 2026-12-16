"use client";

import { useEffect, useState } from "react";
import { authenticatedJsonFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type Profile = {
  productCode: string;
  securityProfile: "secured" | "unsecured";
  label: string;
};

type StoredRow = {
  id: string;
  productCode: string;
  securityProfile: "secured" | "unsecured";
  versionNumber: number;
  lifecycleStatus: string;
  effectiveFrom: string;
  contract: { roiMarks?: { A?: string } };
};

type Effective = {
  productCode: string;
  securityProfile: string;
  status: string;
  versionNumber: number | null;
  statement: string;
};

const PROFILES: Profile[] = [
  { productCode: "PERSONAL_LOAN", securityProfile: "unsecured", label: "Personal Loan" },
  { productCode: "LAP", securityProfile: "secured", label: "Loan Against Property" },
  { productCode: "BUSINESS_LOAN_UNSECURED", securityProfile: "unsecured", label: "Unsecured Business Loan" },
  { productCode: "EDUCATION_LOAN", securityProfile: "secured", label: "Education Loan Secured" },
  { productCode: "EDUCATION_LOAN", securityProfile: "unsecured", label: "Education Loan Unsecured" },
  { productCode: "WORKING_CAPITAL_SECURED", securityProfile: "secured", label: "Working Capital Secured" },
  { productCode: "WORKING_CAPITAL_UNSECURED", securityProfile: "unsecured", label: "Working Capital Unsecured" },
];

export function CommercialScoringConfigurationWorkspace() {
  const [rows, setRows] = useState<StoredRow[]>([]);
  const [effective, setEffective] = useState<Effective[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function reload() {
    const response = await authenticatedJsonFetch("/api/admin/commercial-scoring-configuration");
    const body = (await response.json()) as { data?: { rows: StoredRow[]; effective: Effective[] }; error?: { message?: string } };
    if (!response.ok || !body.data) {
      setMessage(body.error?.message ?? "Commercial scoring configuration storage is unavailable.");
      return;
    }
    setRows(body.data.rows);
    setEffective(body.data.effective);
    setMessage(null);
  }

  useEffect(() => {
    void reload();
  }, []);

  function latest(profile: Profile) {
    return rows
      .filter((row) => row.productCode === profile.productCode && row.securityProfile === profile.securityProfile)
      .sort((left, right) => right.versionNumber - left.versionNumber)[0];
  }

  async function createDraft(profile: Profile) {
    setBusy(true);
    const response = await authenticatedJsonFetch("/api/admin/commercial-scoring-configuration", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        intent: "create_draft",
        productCode: profile.productCode,
        securityProfile: profile.securityProfile,
        effectiveFrom: new Date().toISOString(),
        seedApproved: true,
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

  async function transition(rowId: string, action: "submit_review" | "approve" | "reject" | "activate") {
    setBusy(true);
    const response = await authenticatedJsonFetch("/api/admin/commercial-scoring-configuration", {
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
        <h1 className="text-2xl font-semibold text-foreground">Commercial Scoring Configuration</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Marks, conversion bands, and weightages. ROI category configuration remains the interest-rate threshold authority.
          A missing or invalid configuration withholds the score.
        </p>
      </header>
      {message ? <p className="text-sm text-foreground">{message}</p> : null}
      {PROFILES.map((profile) => {
        const current = latest(profile);
        const published = effective.find((row) => row.productCode === profile.productCode && row.securityProfile === profile.securityProfile);
        return (
          <Card key={`${profile.productCode}:${profile.securityProfile}`} className="flex flex-col gap-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-foreground">{profile.label}</h2>
                <p className="text-sm text-muted-foreground">{published?.statement ?? "Not loaded."}</p>
              </div>
              <Button type="button" disabled={busy} onClick={() => void createDraft(profile)}>Draft approved values</Button>
            </div>
            {current ? (
              <div className="flex flex-wrap items-center gap-2 text-sm text-foreground">
                <span>Version {current.versionNumber}</span>
                <span>{current.lifecycleStatus}</span>
                <span>ROI A {current.contract?.roiMarks?.A ?? "Not Specified"}</span>
                {current.lifecycleStatus === "draft" ? <Button type="button" disabled={busy} onClick={() => void transition(current.id, "submit_review")}>Submit review</Button> : null}
                {current.lifecycleStatus === "checker_review" ? <Button type="button" disabled={busy} onClick={() => void transition(current.id, "approve")}>Approve</Button> : null}
                {current.lifecycleStatus === "checker_review" ? <Button type="button" disabled={busy} onClick={() => void transition(current.id, "reject")}>Reject</Button> : null}
                {current.lifecycleStatus === "approved" ? <Button type="button" disabled={busy} onClick={() => void transition(current.id, "activate")}>Activate</Button> : null}
              </div>
            ) : null}
          </Card>
        );
      })}
    </div>
  );
}
