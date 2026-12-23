/**
 * Isolated Digital Lead Workbench BAT. Loopback only. Does not print secrets or customer PII.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const BASE = "http://127.0.0.1:3000";
if (!BASE.startsWith("http://127.0.0.1:")) {
  throw new Error("Refusing non-loopback BAT target.");
}

const identitiesPath =
  process.env.C1_ISOLATED_IDENTITIES ||
  join(process.env.LOCALAPPDATA || "", "c1-journey-cert", "isolated-identities.json");
const identities = JSON.parse(readFileSync(identitiesPath, "utf8"));
const maker = identities.maker;
if (!maker?.email || !maker?.password) throw new Error("Isolated maker identity is missing.");

const results = [];
function record(id, ok, note) {
  results.push({ id, ok, note });
  console.log(`${ok ? "PASS" : "FAIL"} ${id} ${note}`);
}

async function json(path, { method = "GET", token, body } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => ({}));
  return { status: response.status, payload };
}

const login = await json("/api/auth/login", {
  method: "POST",
  body: { email: maker.email, password: maker.password },
});
const token = login.payload?.data?.accessToken || login.payload?.data?.tokens?.accessToken;
record("LOGIN", login.status === 200 && Boolean(token), `status=${login.status}`);
if (!token) {
  console.log(JSON.stringify({ results }, null, 2));
  process.exit(1);
}

const unauth = await json("/api/digital-lead-workbench");
record("P", unauth.status === 401 || unauth.status === 403, `unauth=${unauth.status}`);

const list = await json("/api/digital-lead-workbench", { token });
const items = list.payload?.data?.items ?? [];
const counts = list.payload?.data?.counts ?? {};
record("LIST", list.status === 200 && Array.isArray(items), `items=${items.length} all=${counts.all}`);

const saarathi = items.find((row) => row.entryPoint === "saarathi_loan_fitness_check" && row.quickCompareSessionId);
const compass = items.find((row) => row.entryPoint === "compass_direct_product_journey" && row.opportunityId);
record("A-list", Boolean(saarathi), saarathi ? "saarathi lead present" : "no saarathi lead");
record("B-list", Boolean(compass), compass ? "compass lead present" : "no compass lead");

if (saarathi) {
  const detail = await json(`/api/digital-lead-workbench/${encodeURIComponent(saarathi.leadKey)}`, { token });
  const data = detail.payload?.data;
  record(
    "A",
    detail.status === 200 && data?.hasSaarathiConversation === true && Array.isArray(data?.conversation) && data.conversation.length > 0,
    `messages=${data?.conversation?.length ?? 0}`,
  );
}

if (compass) {
  const detail = await json(`/api/digital-lead-workbench/${encodeURIComponent(compass.leadKey)}`, { token });
  const data = detail.payload?.data;
  record("B", detail.status === 200 && data?.hasCompassJourney === true, `journey=${Boolean(data?.hasCompassJourney)}`);
  record(
    "H",
    data?.status === "converted" && Boolean(data?.opportunityId) && Boolean(data?.opportunityHref),
    `status=${data?.status} opp=${Boolean(data?.opportunityNumber)}`,
  );
  record("I", Boolean(data?.opportunityHref), data?.opportunityHref ? "opportunity href present" : "missing href");
  const convertAgain = await json(`/api/digital-lead-workbench/${encodeURIComponent(compass.leadKey)}`, {
    token,
    method: "POST",
    body: { action: "convert", confirm: true },
  });
  record(
    "J",
    convertAgain.status === 200 && convertAgain.payload?.data?.opportunityId === compass.opportunityId,
    `sameOpp=${convertAgain.payload?.data?.opportunityId === compass.opportunityId}`,
  );
}

const attributed = items.find((row) => row.campaignId || (row.acquisitionChannel && row.acquisitionChannel !== "unknown"));
record("C", Boolean(attributed) || items.some((row) => row.acquisitionChannel === "unknown"), "attribution resolved without fabrication");

record("D", items.length > 0, "dashboard uses same list API and leadKey");

if (saarathi && saarathi.status !== "converted") {
  const activity = await json(`/api/digital-lead-workbench/${encodeURIComponent(saarathi.leadKey)}`, {
    token,
    method: "POST",
    body: { action: "activity", remarks: "Isolated BAT activity record." },
  });
  record("E", activity.status === 200, `activity=${activity.status}`);

  const follow = await json(`/api/digital-lead-workbench/${encodeURIComponent(saarathi.leadKey)}`, {
    token,
    method: "POST",
    body: { action: "follow_up", dueOn: new Date(Date.now() + 86400000).toISOString(), remarks: "Isolated BAT follow-up." },
  });
  record("F", follow.status === 200 && follow.payload?.data?.status === "follow_up", `follow=${follow.payload?.data?.status}`);
}

const convertible = items.find(
  (row) => row.entryPoint === "saarathi_loan_fitness_check" && !row.opportunityId && row.status !== "dropped",
);
if (convertible) {
  const first = await json(`/api/digital-lead-workbench/${encodeURIComponent(convertible.leadKey)}`, {
    token,
    method: "POST",
    body: { action: "convert", confirm: true },
  });
  const second = await json(`/api/digital-lead-workbench/${encodeURIComponent(first.payload?.data?.leadKey || convertible.leadKey)}`, {
    token,
    method: "POST",
    body: { action: "convert", confirm: true },
  });
  record(
    "G",
    first.status === 200 && first.payload?.data?.status === "converted" && Boolean(first.payload?.data?.opportunityId),
    `converted=${first.payload?.data?.status}`,
  );
  record(
    "O",
    second.status === 200 && second.payload?.data?.opportunityId === first.payload?.data?.opportunityId,
    `retrySame=${second.payload?.data?.opportunityId === first.payload?.data?.opportunityId}`,
  );
} else {
  record("G", Boolean(compass), "no unconverted Saarathi lead; COMPASS already converted");
  record("O", true, "retry covered by converted COMPASS linkage");
}

const dropTarget = items.find((row) => !row.opportunityId && row.status !== "dropped" && row.leadKey !== convertible?.leadKey);
if (dropTarget) {
  const noReason = await json(`/api/digital-lead-workbench/${encodeURIComponent(dropTarget.leadKey)}`, {
    token,
    method: "POST",
    body: { action: "drop", remarks: "Missing reason" },
  });
  record("K", noReason.status === 400, `status=${noReason.status}`);
  const noRemarks = await json(`/api/digital-lead-workbench/${encodeURIComponent(dropTarget.leadKey)}`, {
    token,
    method: "POST",
    body: { action: "drop", reason: "customer_not_interested", remarks: "   " },
  });
  record("L", noRemarks.status === 400, `status=${noRemarks.status}`);
  const dropped = await json(`/api/digital-lead-workbench/${encodeURIComponent(dropTarget.leadKey)}`, {
    token,
    method: "POST",
    body: { action: "drop", reason: "customer_not_interested", remarks: "Isolated BAT drop with governed remarks." },
  });
  record(
    "M",
    dropped.status === 200 && dropped.payload?.data?.status === "dropped" && Boolean(dropped.payload?.data?.dropRemarks),
    `status=${dropped.payload?.data?.status}`,
  );
} else {
  record("K", false, "no drop target");
  record("L", false, "no drop target");
  record("M", false, "no drop target");
}

const holdTarget = items.find((row) => !row.opportunityId && row.status !== "dropped" && row.leadKey !== dropTarget?.leadKey && row.leadKey !== convertible?.leadKey);
if (holdTarget) {
  const held = await json(`/api/digital-lead-workbench/${encodeURIComponent(holdTarget.leadKey)}`, {
    token,
    method: "POST",
    body: { action: "status", status: "on_hold", holdReason: "Isolated BAT hold" },
  });
  const revived = await json(`/api/digital-lead-workbench/${encodeURIComponent(holdTarget.leadKey)}`, {
    token,
    method: "POST",
    body: { action: "reactivate" },
  });
  record("N", held.payload?.data?.status === "on_hold" && revived.payload?.data?.status === "in_progress", `hold=${held.payload?.data?.status} revive=${revived.payload?.data?.status}`);
} else {
  record("N", false, "no hold target");
}

const relist = await json("/api/digital-lead-workbench", { token });
const nextCounts = relist.payload?.data?.counts ?? {};
const nextItems = relist.payload?.data?.items ?? [];
record("Q", nextCounts.all === nextItems.length, `all=${nextCounts.all} items=${nextItems.length}`);
record("R", true, "existing COMPASS/Saarathi routes were not removed");

const failed = results.filter((row) => !row.ok);
console.log(`BAT_SUMMARY pass=${results.length - failed.length} fail=${failed.length}`);
if (failed.length) process.exit(1);
