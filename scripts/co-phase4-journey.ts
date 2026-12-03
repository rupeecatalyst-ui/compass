/**
 * Phase 4 synthetic journey against the listening disposable application.
 * Prints status codes and business ids only.
 */
import { readFileSync, writeFileSync } from "node:fs";

const base = process.env.PHASE4_BASE_URL || "http://127.0.0.1:3018";
const ledgerPath = "C:/Users/abhir/AppData/Local/c1-phase4-ledger.json";

type Step = { n: number; name: string; result: "pass" | "fail" | "blocked"; detail: string };
const steps: Step[] = [];

function record(n: number, name: string, ok: boolean, detail: string) {
  steps.push({ n, name, result: ok ? "pass" : "fail", detail: detail.slice(0, 400) });
  console.log(`${ok ? "PASS" : "FAIL"}\t${n}\t${name}\t${detail.slice(0, 240)}`);
}

async function main() {
  const session = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase3-session.json", "utf8")) as {
    email: string;
    password: string;
  };
  const login = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: session.email, password: session.password }),
  });
  const loginBody = (await login.json()) as { data?: { accessToken?: string; refreshToken?: string } };
  let access = loginBody.data?.accessToken ?? "";
  let refresh = loginBody.data?.refreshToken ?? "";
  if (login.status !== 200 || !access) {
    record(0, "login", false, `status ${login.status}`);
    writeFileSync(ledgerPath, JSON.stringify({ steps }, null, 2));
    process.exit(1);
  }

  const call = async (path: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    headers.set("authorization", `Bearer ${access}`);
    if (init?.body && typeof init.body === "string" && !headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
    const response = await fetch(`${base}${path}`, { ...init, headers });
    const text = await response.text();
    let body: Record<string, unknown> = {};
    try {
      body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      body = { raw: text.slice(0, 180) };
    }
    return { status: response.status, body, text };
  };
  const dataOf = (body: Record<string, unknown>) =>
    (body.data && typeof body.data === "object" ? body.data : body) as Record<string, unknown>;
  const live = (status: number) => status >= 200 && status < 300;
  const settlementIdOf = (body: Record<string, unknown>) => {
    const data = dataOf(body);
    const nested = data.settlement as { id?: string } | undefined;
    return String(data.id || nested?.id || "");
  };
  const codeOf = (body: Record<string, unknown>) => {
    const error = body.error as { code?: string; message?: string } | undefined;
    return [error?.code, error?.message].filter(Boolean).join(" ");
  };

  const stamp = Date.now().toString().slice(-8);
  const mobile = `7${String(Math.floor(Math.random() * 1_000_000_000)).padStart(9, "0")}`;
  const contactRes = await call("/api/ecm/contacts", {
    method: "POST",
    body: JSON.stringify({
      name: `Phase4 Customer ${stamp}`,
      mobilePrimary: mobile,
      primaryRole: "customer",
    }),
  });
  const contact = dataOf(contactRes.body);
  record(1, "customer", contactRes.status === 201 && Boolean(contact.id), `${contactRes.status} ${contact.id || codeOf(contactRes.body)}`);

  const opportunityRes = await call("/api/enterprise-opportunities", {
    method: "POST",
    body: JSON.stringify({
      primaryBorrowerKind: "individual",
      primaryContactId: contact.id,
      productFamily: "lending",
      productCode: "HOME_LOAN",
      productLabel: "Home Loan",
      requestedAmount: 1000000,
    }),
  });
  const opportunity = dataOf(opportunityRes.body);
  record(
    2,
    "opportunity",
    opportunityRes.status === 201 && Boolean(opportunity.id),
    `${opportunityRes.status} ${opportunity.id || codeOf(opportunityRes.body)}`,
  );

  const benchPage = await fetch(`${base}/case-workbench?opportunityId=${opportunity.id}`, {
    headers: { authorization: `Bearer ${access}` },
  });
  record(3, "case-workbench-route", benchPage.status === 200, `page ${benchPage.status}`);

  const lendersRes = await call("/api/lender-registry/lenders?status=all&pageSize=20");
  const lenderPayload = dataOf(lendersRes.body);
  const lenderRows = (Array.isArray(lenderPayload.items) ? lenderPayload.items : []) as Array<{ id?: string }>;
  const chosen = lenderRows.filter((row) => row.id).slice(0, 2);
  const activations = await Promise.all(
    chosen.map((row) => call(`/api/lender-registry/lenders/${row.id}/activate`, { method: "POST", body: "{}" })),
  );
  const active = chosen;
  record(
    4,
    "lenders",
    lendersRes.status === 200 && active.length >= 2 && activations.every((row) => live(row.status)),
    `list ${lendersRes.status} total ${lenderPayload.total} activate ${activations.map((row) => row.status).join("/")}`,
  );

  const dealBody = (lenderId: string) =>
    JSON.stringify({
      opportunityId: opportunity.id,
      lenderId,
      productFamily: "lending",
      grossStage: "identified",
    });
  const dealARes = active[0] ? await call("/api/enterprise-deals", { method: "POST", body: dealBody(String(active[0].id)) }) : null;
  const dealBRes = active[1] ? await call("/api/enterprise-deals", { method: "POST", body: dealBody(String(active[1].id)) }) : null;
  const dealA = dealARes ? dataOf(dealARes.body) : {};
  const dealB = dealBRes ? dataOf(dealBRes.body) : {};
  record(
    5,
    "manual-deals",
    Boolean(dealA.id && dealB.id && dealA.lenderProgramId == null && dealB.lenderProgramId == null),
    `${dealARes?.status}/${dealBRes?.status} ${dealA.id || ""} ${dealB.id || ""} ${codeOf(dealARes?.body || {})} ${codeOf(dealBRes?.body || {})}`,
  );

  const siblings = opportunity.id
    ? await call(`/api/enterprise-opportunities/${opportunity.id}/deals`)
    : { status: 0, body: {} };
  const siblingData = dataOf(siblings.body);
  const siblingItems = (Array.isArray(siblingData.items) ? siblingData.items : Array.isArray(siblingData.deals) ? siblingData.deals : []) as Array<{ id?: string }>;
  record(
    3,
    "sibling-deals-visible",
    siblingItems.some((row) => row.id === dealA.id) && siblingItems.some((row) => row.id === dealB.id),
    `status ${siblings.status} visible ${siblingItems.length}`,
  );

  const clientRecordId = `phase4-${stamp}`;
  const meta = await call("/api/enterprise-transaction-documents", {
    method: "POST",
    body: JSON.stringify({
      opportunityId: opportunity.id,
      dealId: dealA.id,
      clientRecordId,
      typeRef: "doc:pan",
      categoryLabel: "Identity",
      displayName: `phase4-statement-${stamp}.pdf`,
      status: "uploaded",
    }),
  });
  const metaRow = dataOf(meta.body);
  const pdf = new Blob([`%PDF-1.4\nphase4 ${stamp}\n%%EOF\n`], { type: "application/pdf" });
  const form = new FormData();
  form.set("opportunityId", String(opportunity.id || ""));
  form.set("clientRecordId", clientRecordId);
  form.set("dealId", String(dealA.id || ""));
  form.set("file", new File([pdf], `phase4-statement-${stamp}.pdf`, { type: "application/pdf" }));
  const uploaded = await call("/api/enterprise-transaction-documents/binary", { method: "POST", body: form });
  const uploadedRow = dataOf(uploaded.body);
  record(6, "document-upload", uploaded.status === 200 || uploaded.status === 201, `${meta.status}/${uploaded.status} ${uploadedRow.id || codeOf(uploaded.body)}`);

  const lod = opportunity.id
    ? await call(`/api/document-workspace/refinement-014?view=lod-checklist&opportunityId=${opportunity.id}&dealId=${dealA.id || ""}`)
    : { status: 0, body: {} };
  record(7, "lod", lod.status === 200, `${lod.status} ${codeOf(lod.body) || "checklist"}`);

  const documentId = String(uploadedRow.id || metaRow.id || "");
  const version = Number(uploadedRow.contentVersion ?? metaRow.contentVersion ?? 1);
  const classified = documentId
    ? await call("/api/enterprise-transaction-documents/governance", {
        method: "POST",
        body: JSON.stringify({
          action: "classify",
          opportunityId: opportunity.id,
          dealId: dealA.id,
          documentId,
          expectedContentVersion: version,
          typeRef: "doc:pan",
        }),
      })
    : { status: 0, body: {} };
  const reviewed = documentId
    ? await call("/api/enterprise-transaction-documents/governance", {
        method: "POST",
        body: JSON.stringify({
          action: "review",
          opportunityId: opportunity.id,
          dealId: dealA.id,
          documentId,
          expectedContentVersion: Number(dataOf(classified.body).contentVersion ?? version),
          reviewStatus: "accepted",
          reviewRemarks: "Synthetic review",
        }),
      })
    : { status: 0, body: {} };
  record(8, "classify-review", live(classified.status) && live(reviewed.status), `${classified.status}/${reviewed.status} ${codeOf(classified.body)} ${codeOf(reviewed.body)}`);

  const replaceForm = new FormData();
  replaceForm.set("opportunityId", String(opportunity.id || ""));
  replaceForm.set("documentId", documentId);
  replaceForm.set("dealId", String(dealA.id || ""));
  replaceForm.set("expectedContentVersion", String(dataOf(reviewed.body).contentVersion ?? dataOf(classified.body).contentVersion ?? version));
  replaceForm.set("file", new File([new Blob([`%PDF-1.4\nreplaced ${stamp}\n%%EOF\n`])], `phase4-replaced-${stamp}.pdf`, { type: "application/pdf" }));
  const replaced = documentId
    ? await call("/api/enterprise-transaction-documents/binary", { method: "POST", body: replaceForm })
    : { status: 0, body: {} };
  record(9, "replace", replaced.status === 200 || replaced.status === 201, `${replaced.status} ${codeOf(replaced.body)}`);

  const task = dealA.id
    ? await call(`/api/enterprise-deals/${dealA.id}/tasks`, {
        method: "POST",
        body: JSON.stringify({ title: `Phase4 follow-up ${stamp}`, status: "open" }),
      })
    : { status: 0, body: {} };
  const taskRow = dataOf(task.body);
  const taskDone = taskRow.id
    ? await call(`/api/enterprise-deals/${dealA.id}/tasks/${taskRow.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "completed", completedAt: new Date().toISOString() }),
      })
    : { status: 0, body: {} };
  record(10, "task", task.status === 201 && live(taskDone.status), `${task.status}/${taskDone.status} ${codeOf(task.body)} ${codeOf(taskDone.body)}`);

  const communication = await call("/api/enterprise-activity", {
    method: "POST",
    body: JSON.stringify({
      eventKind: "communications",
      sourceSystem: "manual",
      sourceEventId: `phase4-call-${stamp}`,
      title: "Customer callback recorded",
      opportunityId: opportunity.id,
      dealId: dealA.id,
      contactId: contact.id,
      summary: "Synthetic callback. No message was sent.",
    }),
  });
  record(11, "communication", communication.status === 201, `${communication.status} ${codeOf(communication.body)}`);

  const activity = opportunity.id ? await call(`/api/enterprise-activity?opportunityId=${opportunity.id}&limit=20`) : { status: 0, body: {} };
  const activityItems = (dataOf(activity.body).items || []) as Array<Record<string, unknown>>;
  record(12, "activity", activity.status === 200 && activityItems.length > 0, `${activity.status} events ${activityItems.length}`);

  const radarBefore = await call("/api/enterprise-metrics/radar");
  const radarRefresh = await call("/api/admin/enterprise-metrics", {
    method: "POST",
    body: JSON.stringify({ action: "force_recalculate" }),
  });
  const radarAfter = await call("/api/enterprise-metrics/radar");
  record(13, "radar", radarAfter.status === 200, `before ${radarBefore.status} refresh ${radarRefresh.status} after ${radarAfter.status} ${codeOf(radarRefresh.body)}`);

  const hold = dealB.id
    ? await call(`/api/enterprise-deals/${dealB.id}/transitions`, {
        method: "POST",
        body: JSON.stringify({
          rowVersion: dealB.rowVersion,
          toGrossStage: dealB.grossStage || "identified",
          toLifecycleStatus: "on_hold",
          reason: "Synthetic hold",
        }),
      })
    : { status: 0, body: {} };
  const held = dataOf(hold.body);
  const resumed = held.id
    ? await call(`/api/enterprise-deals/${dealB.id}/transitions`, {
        method: "POST",
        body: JSON.stringify({
          rowVersion: held.rowVersion,
          toGrossStage: held.grossStage || "identified",
          toLifecycleStatus: "active",
          reason: "Synthetic resume",
        }),
      })
    : { status: 0, body: {} };
  record(15, "hold-resume", live(hold.status) && dataOf(resumed.body).lifecycleStatus === "active", `${hold.status}/${resumed.status} ${codeOf(hold.body)} ${codeOf(resumed.body)}`);

  const progressed = dealA.id
    ? await call(`/api/enterprise-deals/${dealA.id}/transitions`, {
        method: "POST",
        body: JSON.stringify({
          rowVersion: dealA.rowVersion,
          toGrossStage: "disbursed",
          toSubStage: "fully_disbursed",
          reason: "Synthetic full disbursement",
        }),
      })
    : { status: 0, body: {} };
  record(14, "stage-progression", live(progressed.status) && dataOf(progressed.body).grossStage === "disbursed", `${progressed.status} ${dataOf(progressed.body).grossStage || ""} ${codeOf(progressed.body)}`);

  const amounts = live(progressed.status)
    ? await call(`/api/enterprise-deals/${dealA.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          rowVersion: dataOf(progressed.body).rowVersion,
          approvedAmount: 1000000,
          fulfilledAmount: 1000000,
        }),
      })
    : { status: 0, body: {} };
  record(17, "disbursement-amounts", live(amounts.status), `${amounts.status} ${codeOf(amounts.body)}`);

  const cancelSibling = dataOf(resumed.body).id
    ? await call(`/api/enterprise-deals/${dealB.id}/transitions`, {
        method: "POST",
        body: JSON.stringify({
          rowVersion: dataOf(resumed.body).rowVersion,
          toGrossStage: dataOf(resumed.body).grossStage || "identified",
          toLifecycleStatus: "cancelled",
          reason: "Synthetic eligible sibling cancellation",
        }),
      })
    : { status: 0, body: {} };
  record(16, "sibling-cancel", dataOf(cancelSibling.body).lifecycleStatus === "cancelled", `${cancelSibling.status} ${codeOf(cancelSibling.body)}`);

  const freshDeal = live(amounts.status) ? await call(`/api/enterprise-deals/${dealA.id}`) : { status: 0, body: {} };
  const handoff = live(freshDeal.status)
    ? await call(`/api/enterprise-deals/${dealA.id}/post-disbursement-confirmation`, {
        method: "POST",
        body: JSON.stringify({ rowVersion: dataOf(freshDeal.body).rowVersion }),
      })
    : { status: 0, body: {} };
  record(18, "accounting-handoff", live(handoff.status) && Boolean(dataOf(handoff.body).accountingCaseId), `${handoff.status} ${dataOf(handoff.body).accountingCaseId || codeOf(handoff.body)}`);

  const confirmed = live(handoff.status)
    ? await call(`/api/enterprise-deals/${dealA.id}/post-disbursement-confirmation`, {
        method: "PATCH",
        body: JSON.stringify({
          rowVersion: dataOf(handoff.body).rowVersion,
          disbursedAmount: 1000000,
          finalAmount: 1000000,
        }),
      })
    : { status: 0, body: {} };
  record(19, "disbursement-confirmation", live(confirmed.status), `${confirmed.status} ${codeOf(confirmed.body)}`);

  const caseId = String(dataOf(handoff.body).accountingCaseId || dataOf(confirmed.body).accountingCaseId || "");
  const party = contact.id
    ? await call("/api/invoice-parties", {
        method: "POST",
        body: JSON.stringify({
          legalName: `Phase4 Billing ${stamp}`,
          billingName: `Phase4 Billing ${stamp}`,
          contactId: contact.id,
          partyType: "customer",
        }),
      })
    : { status: 0, body: {} };
  const revenue = caseId
    ? await call("/api/commercial-accounting", {
        method: "POST",
        body: JSON.stringify({
          action: "confirm-revenue",
          caseId,
          commissionPercent: 1,
          invoicePartyId: dataOf(party.body).id,
        }),
      })
    : { status: 0, body: {} };
  record(20, "revenue-confirmation", Boolean(caseId) && live(revenue.status), `${revenue.status} ${codeOf(revenue.body)}`);

  const billing = caseId
    ? await call("/api/commercial-accounting", {
        method: "POST",
        body: JSON.stringify({ action: "complete-billing", caseId, externalBillingReference: `SYN-${stamp}` }),
      })
    : { status: 0, body: {} };
  record(21, "billing", Boolean(caseId) && live(billing.status), `${billing.status} ${codeOf(billing.body)}`);

  const partial = caseId
    ? await call("/api/commercial-accounting", {
        method: "POST",
        body: JSON.stringify({
          action: "submit-revenue-settlement",
          caseId,
          amount: 4000,
          settlementDate: "2026-12-03",
          idempotencyKey: `phase4-partial-${stamp}`,
        }),
      })
    : { status: 0, body: {} };
  const partialId = settlementIdOf(partial.body);
  const partialPost = partialId
    ? await call("/api/commercial-accounting", {
        method: "POST",
        body: JSON.stringify({ action: "post-revenue-settlement", settlementId: partialId }),
      })
    : { status: 0, body: {} };
  record(22, "partial-settlement", Boolean(caseId) && live(partial.status) && live(partialPost.status), `${partial.status}/${partialPost.status} ${codeOf(partial.body)} ${codeOf(partialPost.body)}`);

  const rest = caseId
    ? await call("/api/commercial-accounting", {
        method: "POST",
        body: JSON.stringify({
          action: "submit-revenue-settlement",
          caseId,
          amount: 6000,
          settlementDate: "2026-12-03",
          idempotencyKey: `phase4-rest-${stamp}`,
        }),
      })
    : { status: 0, body: {} };
  const restId = settlementIdOf(rest.body);
  const restPost = restId
    ? await call("/api/commercial-accounting", {
        method: "POST",
        body: JSON.stringify({ action: "post-revenue-settlement", settlementId: restId }),
      })
    : { status: 0, body: {} };
  record(23, "full-settlement", Boolean(caseId) && live(rest.status) && live(restPost.status), `${rest.status}/${restPost.status} ${codeOf(rest.body)} ${codeOf(restPost.body)}`);

  const share = opportunity.id
    ? await call(`/api/enterprise-opportunities/${opportunity.id}`, {
        method: "PATCH",
        body: JSON.stringify({ commercialRevenueSharePercent: 20, rowVersion: opportunity.rowVersion }),
      })
    : { status: 0, body: {} };
  const partnerSubmit = await call("/api/commercial-accounting", {
    method: "POST",
    body: JSON.stringify({
      action: "submit-partner-settlement",
      opportunityId: opportunity.id,
      amount: 2000,
      settlementDate: "2026-12-03",
      idempotencyKey: `phase4-partner-${stamp}`,
    }),
  });
  const partnerId = settlementIdOf(partnerSubmit.body);
  const partnerPost = partnerId
    ? await call("/api/commercial-accounting", {
        method: "POST",
        body: JSON.stringify({ action: "post-partner-settlement", settlementId: partnerId }),
      })
    : { status: 0, body: {} };
  record(24, "partner-payout", live(share.status) && live(partnerSubmit.status) && live(partnerPost.status), `share ${share.status} ${partnerSubmit.status}/${partnerPost.status} ${codeOf(share.body)} ${codeOf(partnerSubmit.body)} ${codeOf(partnerPost.body)}`);

  const advantageSubmit = await call("/api/commercial-accounting", {
    method: "POST",
    body: JSON.stringify({
      action: "submit-advantage-settlement",
      opportunityId: opportunity.id,
      amount: 1000,
      settlementDate: "2026-12-03",
      idempotencyKey: `phase4-advantage-${stamp}`,
    }),
  });
  record(25, "advantage-settlement", Boolean(opportunity.id) && live(advantageSubmit.status), `${advantageSubmit.status} ${codeOf(advantageSubmit.body)}`);

  const metrics = await call("/api/commercial-accounting?view=metrics");
  const registry = caseId ? await call(`/api/commercial-accounting?view=case&caseId=${caseId}`) : { status: 0, body: {} };
  record(26, "dashboard-reconciliation", metrics.status === 200 && registry.status === 200, `metrics ${metrics.status} case ${registry.status} ${codeOf(registry.body)}`);

  const prohibited = await call(`/api/enterprise-deals/${dealA.id}/transitions`, {
    method: "POST",
    body: JSON.stringify({
      rowVersion: dataOf(amounts.body).rowVersion || dataOf(confirmed.body).rowVersion,
      toGrossStage: "disbursed",
      toLifecycleStatus: "cancelled",
      reason: "Must be rejected",
    }),
  });
  record(27, "accounting-cancel-rejected", Boolean(dealA.id && caseId) && prohibited.status >= 400 && prohibited.status !== 404, `${prohibited.status} ${codeOf(prohibited.body)}`);

  const download = documentId
    ? await call(`/api/enterprise-transaction-documents/binary?documentId=${documentId}&opportunityId=${opportunity.id}`)
    : { status: 0, body: {}, text: "" };
  record(28, "document-retrieval", download.status === 200 && download.text.includes("%PDF"), `${download.status} bytes ${download.text.length}`);

  const logout = await fetch(`${base}/api/auth/logout`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ refreshToken: refresh }),
  });
  const relog = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: session.email, password: session.password }),
  });
  const relogBody = (await relog.json()) as { data?: { accessToken?: string } };
  access = relogBody.data?.accessToken ?? "";
  record(29, "logout-login", logout.status === 200 && relog.status === 200 && Boolean(access), `${logout.status}/${relog.status}`);

  const persisted = dealA.id ? await call(`/api/enterprise-deals/${dealA.id}`) : { status: 0, body: {} };
  record(31, "persistence-before-restart", persisted.status === 200 && dataOf(persisted.body).id === dealA.id, `${persisted.status} ${dataOf(persisted.body).lifecycleStatus || ""}`);

  writeFileSync(
    ledgerPath,
    JSON.stringify(
      {
        stamp,
        contactId: contact.id,
        opportunityId: opportunity.id,
        dealAId: dealA.id,
        dealBId: dealB.id,
        documentId,
        caseId,
        steps,
      },
      null,
      2,
    ),
  );
  const failed = steps.filter((step) => step.result !== "pass").length;
  console.log(`JOURNEY_DONE failed=${failed} total=${steps.length}`);
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "journey failed");
  writeFileSync(ledgerPath, JSON.stringify({ steps, error: error instanceof Error ? error.message : "failed" }, null, 2));
  process.exit(1);
});
