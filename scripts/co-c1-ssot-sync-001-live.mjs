/**
 * CO-C1-SSOT-SYNC-001 — live Hostinger verification (reads CATALYST_BAT_* from env).
 * Usage: node --env-file=.env.local scripts/co-c1-ssot-sync-001-live.mjs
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
  return { status: res.status, body, headers: res.headers };
}

function dealAmountFromSnapshot(deal) {
  const snap = deal?.snapshot;
  if (!snap || typeof snap !== "object") return null;
  const lenders = snap.lenders;
  if (!Array.isArray(lenders) || !lenders[0]) return null;
  const v = lenders[0].expectedLoanAmount;
  return v == null ? null : Number(v);
}

const report = {
  login: "FAIL",
  contactOpportunityNameMatch: "SKIP",
  dealAmountRegistryVsSnapshot: "SKIP",
  subelSeals: null,
  vishalRogye: null,
};

try {
  const login = await jsonFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  if (login.status !== 200 || !login.body?.data?.accessToken) {
    console.error("Login failed", login.status, login.body?.error?.message || login.body?.success);
    process.exit(1);
  }
  report.login = "PASS";
  const auth = { Authorization: `Bearer ${login.body.data.accessToken}` };

  const contacts = await jsonFetch("/api/ecm/contacts?limit=250", { headers: auth });
  const items = contacts.body?.items || contacts.body?.data?.items || [];
  const vishal = items.find((c) =>
    /vishal/i.test(c.name || "") && /rog/i.test(c.name || ""),
  );
  if (vishal) {
    let oppItems = [];
    const byContact = await jsonFetch(
      `/api/enterprise-opportunities?primaryContactId=${encodeURIComponent(vishal.id)}&limit=10`,
      { headers: auth },
    );
    oppItems = byContact.body?.items || byContact.body?.data?.items || [];
    if (!oppItems.length) {
      const byQ = await jsonFetch(
        `/api/enterprise-opportunities?q=${encodeURIComponent("Vishal")}&limit=20`,
        { headers: auth },
      );
      oppItems = (byQ.body?.items || byQ.body?.data?.items || []).filter(
        (o) => o.primaryContactId === vishal.id,
      );
    }
    const opp = oppItems[0];
    const match =
      opp &&
      String(opp.primaryContactName || "").trim() === String(vishal.name || "").trim();
    report.vishalRogye = {
      contactName: vishal.name,
      opportunityId: opp?.id || null,
      opportunityNumber: opp?.opportunityNumber || null,
      opportunityName: opp?.primaryContactName || null,
      match,
    };
    report.contactOpportunityNameMatch = opp ? (match ? "PASS" : "FAIL") : "SKIP";
  } else {
    report.vishalRogye = { note: "Contact not found in first 250 rows" };
    report.contactOpportunityNameMatch = "SKIP";
  }

  const deals = await jsonFetch("/api/enterprise-deals?q=Seals&limit=20", { headers: auth });
  let dealItems = deals.body?.items || deals.body?.data?.items || [];
  if (!dealItems.length) {
    const deals2 = await jsonFetch("/api/enterprise-deals?q=Subel&limit=20", { headers: auth });
    dealItems = deals2.body?.items || deals2.body?.data?.items || [];
  }
  const subel = dealItems.find(
    (d) =>
      /subel/i.test(d.companyName || "") ||
      /subel/i.test(d.primaryContactName || "") ||
      /subel/i.test(d.primaryCounterpartyName || ""),
  );
  if (subel) {
    const requested = subel.requestedAmount == null ? null : Number(subel.requestedAmount);
    const snapshotAmt = dealAmountFromSnapshot(subel);
    const aligned =
      requested != null &&
      snapshotAmt != null &&
      Math.round(requested) === Math.round(snapshotAmt);
    report.subelSeals = {
      dealId: subel.id,
      dealNumber: subel.dealNumber,
      requestedAmount: requested,
      snapshotExpectedLoanAmount: snapshotAmt,
      aligned,
    };
    report.dealAmountRegistryVsSnapshot = aligned ? "PASS" : "FAIL";
  } else {
    report.subelSeals = { note: "Subel deal not found in search" };
    report.dealAmountRegistryVsSnapshot = "SKIP";
  }

  await jsonFetch("/api/auth/logout", { method: "POST", headers: auth });
} catch (err) {
  console.error("Live verify error:", err instanceof Error ? err.message : err);
  process.exit(1);
}

console.log(JSON.stringify(report, null, 2));
const failed =
  report.login === "FAIL" ||
  report.contactOpportunityNameMatch === "FAIL" ||
  report.dealAmountRegistryVsSnapshot === "FAIL";
process.exit(failed ? 1 : 0);
