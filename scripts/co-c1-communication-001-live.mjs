/**
 * CO-C1-COMMUNICATION-001 — live Hostinger transaction email certification.
 * Usage: node --env-file=compass/.env.local scripts/co-c1-communication-001-live.mjs
 */
import { resolveConfiguredProductionBase, installProductionBoundary } from "./_lib/authoritative-production-environment.mjs";
installProductionBoundary({ application: "catalyst-one" });
const base = resolveConfiguredProductionBase(process.env.CATALYST_BAT_URL, { application: "catalyst-one" });
const email = process.env.CATALYST_BAT_EMAIL || "";
const password = process.env.CATALYST_BAT_PASSWORD || "";

if (!base || !email || !password) {
  console.error("BAT credentials are not configured. Authenticated certification cannot continue.");
  process.exit(2);
}

const OPP_NUMBER = "OPP-2026-000095";
const DEAL_NUMBER = "DEAL-2026-000103";

async function jsonFetch(path, init = {}) {
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

const report = {
  login: "FAIL",
  opportunityResolved: "SKIP",
  dealResolved: "SKIP",
  preview: "SKIP",
  send: "SKIP",
  deliveryStatus: null,
  to: [],
  cc: [],
  smtpResponse: null,
  failureCode: null,
  sourceEventId: null,
};

try {
  const login = await jsonFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  if (login.status !== 200 || !login.body?.data?.accessToken) {
    console.error("Login failed", login.status, login.body?.error?.message || "");
    process.exit(1);
  }
  report.login = "PASS";
  const auth = { Authorization: `Bearer ${login.body.data.accessToken}` };

  const oppRes = await jsonFetch(
    `/api/enterprise-opportunities?q=${encodeURIComponent(OPP_NUMBER)}&limit=5`,
    { headers: auth },
  );
  const opps = oppRes.body?.items || oppRes.body?.data?.items || [];
  const opp = opps.find((o) => o.opportunityNumber === OPP_NUMBER) || opps[0];
  if (!opp?.id) {
    report.opportunityResolved = "FAIL";
  } else {
    report.opportunityResolved = "PASS";

    const dealRes = await jsonFetch(
      `/api/enterprise-deals?q=${encodeURIComponent(DEAL_NUMBER)}&limit=5`,
      { headers: auth },
    );
    const deals = dealRes.body?.items || dealRes.body?.data?.items || [];
    const deal = deals.find((d) => d.dealNumber === DEAL_NUMBER) || deals[0];
    report.dealResolved = deal?.id ? "PASS" : "FAIL";

    const preview = await jsonFetch("/api/enterprise-transaction-email/preview", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        opportunityId: opp.id,
        dealId: deal?.id ?? null,
        eventType: "customer_communication",
        primaryToRole: "customer",
      }),
    });
    if (preview.status === 200) {
      report.preview = preview.body?.data?.recipientResolution?.ok ? "PASS" : "FAIL";
      if (!preview.body?.data?.operationalDeliveryEnabled) {
        report.send = "SKIP";
        report.failureCode = "OPERATIONAL_DELIVERY_DISABLED";
      }
    } else if (preview.status === 404) {
      report.preview = "FAIL";
      report.failureCode = "API_NOT_DEPLOYED";
    } else {
      report.preview = "FAIL";
    }

    if (report.preview === "PASS" && preview.body?.data?.operationalDeliveryEnabled) {
      const testSubject = `CO-C1-COMM-001 controlled test ${new Date().toISOString()}`;
      const send = await jsonFetch("/api/enterprise-transaction-email/send", {
        method: "POST",
        headers: auth,
        body: JSON.stringify({
          opportunityId: opp.id,
          dealId: deal?.id ?? null,
          eventType: "customer_communication",
          primaryToRole: "customer",
          subject: testSubject,
          textBody:
            "Controlled CO-C1-COMMUNICATION-001 certification email. Safe to ignore.\n\nRupee Catalyst Connect",
          customerDisplayName: opp.primaryContactName || "Smt Test Customer",
          opportunityReference: opp.opportunityNumber,
        }),
      });
      const data = send.body?.data ?? send.body;
      report.deliveryStatus = data?.deliveryStatus ?? null;
      report.to = data?.to ?? [];
      report.cc = data?.cc ?? [];
      report.smtpResponse = data?.smtpResponse ?? null;
      report.failureCode = data?.failureCode ?? null;
      report.sourceEventId = data?.sourceEventId ?? null;
      report.send = data?.deliveryStatus === "sent" ? "PASS" : "FAIL";
    }
  }

  await jsonFetch("/api/auth/logout", { method: "POST", headers: auth });
} catch (err) {
  console.error("Live verify error:", err instanceof Error ? err.message : err);
  process.exit(1);
}

console.log(JSON.stringify(report, null, 2));
const failed =
  report.login === "FAIL" ||
  report.opportunityResolved === "FAIL" ||
  report.preview === "FAIL" ||
  report.send === "FAIL";
process.exit(failed ? 1 : 0);
