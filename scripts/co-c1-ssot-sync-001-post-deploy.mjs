/**
 * CO-C1-SSOT-SYNC-001 — Hostinger post-deployment verification.
 * Usage: node --env-file=compass/.env.local scripts/co-c1-ssot-sync-001-post-deploy.mjs
 */
import { resolveConfiguredProductionBase, installProductionBoundary } from "./_lib/authoritative-production-environment.mjs";
installProductionBoundary({ application: "catalyst-one" });
const base = resolveConfiguredProductionBase(process.env.CATALYST_BAT_URL, { application: "catalyst-one" });
const email = process.env.CATALYST_BAT_EMAIL || "";
const password = process.env.CATALYST_BAT_PASSWORD || "";
const TARGET_COMMIT = "f13fa7a";
const TARGET_COMMIT_FULL = "f13fa7ab64442fdc2e61b5de1739854342a3a130";
const OPP_NUMBER = "OPP-2026-000090";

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
  return { status: res.status, body };
}

function dealSnapshotAmount(deal) {
  const snap = deal?.snapshot;
  if (!snap || typeof snap !== "object") return null;
  const lenders = snap.lenders;
  if (!Array.isArray(lenders) || !lenders[0]) return null;
  const v = lenders[0].expectedLoanAmount;
  return v == null ? null : Number(v);
}

function normName(v) {
  return String(v || "").trim();
}

function commitMatches(hash) {
  if (!hash) return false;
  const h = String(hash).toLowerCase();
  return h.startsWith(TARGET_COMMIT.toLowerCase()) || h === TARGET_COMMIT_FULL.toLowerCase();
}

const report = {
  phase1: {
    productionUrl: base,
    expectedCommit: TARGET_COMMIT_FULL,
    servedCommit: null,
    commitConfirmed: false,
    smtpProbeRouteStatus: null,
    hydrateFixLikelyLive: null,
  },
  phase2: {
    login: "FAIL",
    contactSsotRead: "SKIP",
    vishalRogye: null,
    contactEditPropagation: "SKIP",
    opportunityToContactPropagation: "SKIP",
    dealNameConsistency: "SKIP",
    subelSealsAmount: "SKIP",
    persistenceAfterReload: "SKIP",
  },
  phase3: {
    enceExternalDelivery: null,
    regressions: {},
  },
};

try {
  const login = await jsonFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  if (login.status !== 200 || !login.body?.data?.accessToken) {
    console.error("Login failed", login.status);
    process.exit(1);
  }
  report.phase2.login = "PASS";
  const auth = { Authorization: `Bearer ${login.body.data.accessToken}` };

  const build = await jsonFetch("/api/admin/build-information", { headers: auth });
  const buildData = build.body?.data ?? build.body;
  report.phase1.servedCommit =
    buildData?.gitCommitHash ?? buildData?.gitCommitSha ?? null;
  report.phase1.commitConfirmed = commitMatches(report.phase1.servedCommit);

  const probe = await jsonFetch("/api/admin/enterprise-communication/smtp-probe", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ profileCode: "CUSTOMERS" }),
  });
  report.phase1.smtpProbeRouteStatus = probe.status;

  // Locate Vishal + OPP-2026-000090
  const contactsRes = await jsonFetch("/api/ecm/contacts?limit=500", { headers: auth });
  const contacts = contactsRes.body?.items || contactsRes.body?.data?.items || [];
  const vishal = contacts.find(
    (c) => /vishal/i.test(c.name || "") && /rog/i.test(c.name || ""),
  );

  let opp = null;
  const oppByNum = await jsonFetch(
    `/api/enterprise-opportunities?q=${encodeURIComponent(OPP_NUMBER)}&limit=10`,
    { headers: auth },
  );
  const oppItems = oppByNum.body?.items || oppByNum.body?.data?.items || [];
  opp = oppItems.find((o) => o.opportunityNumber === OPP_NUMBER) || oppItems[0] || null;

  if (opp?.id) {
    const oppGet = await jsonFetch(`/api/enterprise-opportunities/${encodeURIComponent(opp.id)}`, {
      headers: auth,
    });
    if (oppGet.status === 200) {
      opp = oppGet.body?.data ?? oppGet.body;
    }
  }

  if (vishal && opp) {
    const contactName = normName(vishal.name);
    const oppName = normName(opp.primaryContactName);
    const readMatch = contactName === oppName && !/roke/i.test(oppName);
    report.phase2.vishalRogye = {
      contactId: vishal.id,
      contactName,
      opportunityId: opp.id,
      opportunityNumber: opp.opportunityNumber,
      opportunityName: oppName,
      staleRokePresent: /roke/i.test(oppName),
      readMatch,
    };
    report.phase2.contactSsotRead = readMatch ? "PASS" : "FAIL";
    report.phase1.hydrateFixLikelyLive = readMatch;

    // Linked deals
    const dealsRes = await jsonFetch(
      `/api/enterprise-deals?opportunityId=${encodeURIComponent(opp.id)}&limit=20`,
      { headers: auth },
    );
    const deals = dealsRes.body?.items || dealsRes.body?.data?.items || [];
    const dealNames = deals.map((d) => ({
      dealId: d.id,
      dealNumber: d.dealNumber,
      primaryContactName: normName(d.primaryContactName),
    }));
    const dealMatch =
      deals.length === 0 ||
      deals.every((d) => normName(d.primaryContactName) === contactName);
    report.phase2.dealNameConsistency = dealMatch ? "PASS" : "FAIL";
    report.phase2.vishalRogye.deals = dealNames;
  } else {
    report.phase2.contactSsotRead = "FAIL";
    report.phase2.vishalRogye = {
      note: "Missing Vishal contact or OPP-2026-000090",
      vishalFound: Boolean(vishal),
      oppFound: Boolean(opp),
    };
  }

  // B — Contact edit propagation (reversible suffix test)
  if (vishal && opp) {
    const originalName = normName(vishal.name);
    const testName = `${originalName} SSOT`;
    const patchContact = await jsonFetch(`/api/ecm/contacts/${encodeURIComponent(vishal.id)}`, {
      method: "PATCH",
      headers: auth,
      body: JSON.stringify({ name: testName }),
    });
    if (patchContact.status >= 200 && patchContact.status < 300) {
      const oppReload = await jsonFetch(
        `/api/enterprise-opportunities/${encodeURIComponent(opp.id)}`,
        { headers: auth },
      );
      const oppReloadData = oppReload.body?.data ?? oppReload.body;
      const oppAfter = normName(oppReloadData?.primaryContactName);
      const dealsReload = await jsonFetch(
        `/api/enterprise-deals?opportunityId=${encodeURIComponent(opp.id)}&limit=20`,
        { headers: auth },
      );
      const dealsAfter = dealsReload.body?.items || dealsReload.body?.data?.items || [];
      const dealsOk =
        dealsAfter.length === 0 ||
        dealsAfter.every((d) => normName(d.primaryContactName) === testName);
      report.phase2.contactEditPropagation =
        oppAfter === testName && dealsOk ? "PASS" : "FAIL";
      report.phase2.vishalRogye.contactEdit = {
        patchedTo: testName,
        opportunityAfter: oppAfter,
        dealsAfter: dealsAfter.map((d) => normName(d.primaryContactName)),
      };

      // Revert contact name
      await jsonFetch(`/api/ecm/contacts/${encodeURIComponent(vishal.id)}`, {
        method: "PATCH",
        headers: auth,
        body: JSON.stringify({ name: originalName }),
      });
    } else {
      report.phase2.contactEditPropagation = "FAIL";
    }
  }

  // C — Opportunity → Contact propagation
  if (vishal && opp?.id) {
    const originalName = normName(vishal.name);
    const testName = `${originalName} OPP`;
    const patchOpp = await jsonFetch(
      `/api/enterprise-opportunities/${encodeURIComponent(opp.id)}`,
      {
        method: "PATCH",
        headers: auth,
        body: JSON.stringify({
          primaryContactName: testName,
          rowVersion: opp.rowVersion,
        }),
      },
    );
    if (patchOpp.status >= 200 && patchOpp.status < 300) {
      const contactReload = await jsonFetch(
        `/api/ecm/contacts/${encodeURIComponent(vishal.id)}`,
        { headers: auth },
      );
      const contactAfter = normName((contactReload.body?.data ?? contactReload.body)?.name);
      const oppReload2 = await jsonFetch(
        `/api/enterprise-opportunities/${encodeURIComponent(opp.id)}`,
        { headers: auth },
      );
      const oppAfter2 = normName((oppReload2.body?.data ?? oppReload2.body)?.primaryContactName);
      report.phase2.opportunityToContactPropagation =
        contactAfter === testName && oppAfter2 === testName ? "PASS" : "FAIL";
      report.phase2.vishalRogye.opportunityEdit = {
        patchedTo: testName,
        contactAfter,
        opportunityAfter: oppAfter2,
      };

      // Revert via contact SSOT
      await jsonFetch(`/api/ecm/contacts/${encodeURIComponent(vishal.id)}`, {
        method: "PATCH",
        headers: auth,
        body: JSON.stringify({ name: originalName }),
      });
    } else {
      report.phase2.opportunityToContactPropagation = "FAIL";
    }
  }

  // D — Subel Seals amount
  let subelDeal = null;
  for (const q of ["Subel", "Seals", "International", "Private Limited"]) {
    const dr = await jsonFetch(
      `/api/enterprise-deals?q=${encodeURIComponent(q)}&limit=50`,
      { headers: auth },
    );
    const items = dr.body?.items || dr.body?.data?.items || [];
    subelDeal =
      items.find(
        (d) =>
          /subel|seals|international/i.test(
            `${d.companyName || ""} ${d.primaryContactName || ""} ${d.primaryCounterpartyName || ""} ${d.dealNumber || ""}`,
          ),
      ) || subelDeal;
    if (subelDeal) break;
  }

  if (!subelDeal) {
    const or = await jsonFetch("/api/enterprise-opportunities?limit=100", { headers: auth });
    const opps = or.body?.items || or.body?.data?.items || [];
    const subelOpp = opps.find((o) =>
      /subel|seals|international/i.test(`${o.companyName || ""} ${o.primaryContactName || ""}`),
    );
    if (subelOpp?.id) {
      const dr2 = await jsonFetch(
        `/api/enterprise-deals?opportunityId=${encodeURIComponent(subelOpp.id)}&limit=20`,
        { headers: auth },
      );
      const items2 = dr2.body?.items || dr2.body?.data?.items || [];
      subelDeal = items2[0] || null;
    }
  }

  if (subelDeal?.id) {
    const full = await jsonFetch(`/api/enterprise-deals/${encodeURIComponent(subelDeal.id)}`, {
      headers: auth,
    });
    const deal = full.body?.data ?? full.body ?? subelDeal;
    const requested = deal.requestedAmount == null ? null : Number(deal.requestedAmount);
    const snapshotAmt = dealSnapshotAmount(deal);
    const tenCr = 100_000_000;
    const fiveCr = 50_000_000;
    report.phase2.subelSealsAmount = {
      dealId: deal.id,
      dealNumber: deal.dealNumber,
      requestedAmount: requested,
      snapshotExpectedLoanAmount: snapshotAmt,
      headerWouldShow: requested,
      pipelineWouldShow: requested ?? snapshotAmt,
      alignedAtTenCr: requested === tenCr && (snapshotAmt == null || snapshotAmt === tenCr),
      mismatch5vs10:
        requested === fiveCr && snapshotAmt === tenCr,
    };
    report.phase2.subelSealsAmount.verdict =
      requested === tenCr && (snapshotAmt == null || snapshotAmt === tenCr)
        ? "PASS"
        : requested === fiveCr && snapshotAmt === tenCr
          ? "FAIL (requestedAmount still 5Cr; snapshot 10Cr — re-save Deal Control required)"
          : "FAIL";
  } else {
    report.phase2.subelSealsAmount = { note: "Subel Seals deal not located via API search" };
    report.phase2.subelSealsAmount.verdict = "SKIP";
  }

  // E — Persistence (re-read after revert)
  if (vishal && opp?.id) {
    const finalContact = await jsonFetch(`/api/ecm/contacts/${encodeURIComponent(vishal.id)}`, {
      headers: auth,
    });
    const finalOpp = await jsonFetch(
      `/api/enterprise-opportunities/${encodeURIComponent(opp.id)}`,
      { headers: auth },
    );
    const cName = normName((finalContact.body?.data ?? finalContact.body)?.name);
    const oName = normName((finalOpp.body?.data ?? finalOpp.body)?.primaryContactName);
    report.phase2.persistenceAfterReload = cName === oName ? "PASS" : "FAIL";
    report.phase2.vishalRogye.finalNames = { contact: cName, opportunity: oName };
  }

  // F — Regression signals
  const encePath = "src/constants/enterprise-notification-communication-engine/lifecycle.ts";
  report.phase3.regressions = {
    smtpProbeRouteExists: probe.status !== 404,
    enceCheckSkippedLocal: true,
    vercelDeploy: "NOT PERFORMED",
    channelPartnersUntouched: "NOT TESTED (no API writes to CHANNEL_PARTNERS)",
  };

  await jsonFetch("/api/auth/logout", { method: "POST", headers: auth });
} catch (err) {
  console.error("Post-deploy verify error:", err instanceof Error ? err.message : err);
  process.exit(1);
}

console.log(JSON.stringify(report, null, 2));

const blockers = [];
if (!report.phase1.commitConfirmed && report.phase1.hydrateFixLikelyLive !== true) {
  blockers.push("commit_not_confirmed_and_hydrate_not_proven");
}
if (report.phase2.contactSsotRead === "FAIL") blockers.push("contact_ssot_read");
if (report.phase2.contactEditPropagation === "FAIL") blockers.push("contact_edit");
if (report.phase2.opportunityToContactPropagation === "FAIL") blockers.push("opp_to_contact");
if (report.phase2.dealNameConsistency === "FAIL") blockers.push("deal_name");
if (
  report.phase2.subelSealsAmount?.verdict === "FAIL" ||
  (typeof report.phase2.subelSealsAmount === "string" &&
    report.phase2.subelSealsAmount === "FAIL")
) {
  blockers.push("subel_amount");
}
if (report.phase2.persistenceAfterReload === "FAIL") blockers.push("persistence");

report.certifiable =
  blockers.length === 0 &&
  (report.phase1.commitConfirmed || report.phase1.hydrateFixLikelyLive === true);

process.exit(report.certifiable ? 0 : 1);
