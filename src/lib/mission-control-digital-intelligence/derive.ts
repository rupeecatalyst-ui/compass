/**
 * Mission Control digital acquisition derive.
 * Groups captured Digital Lead / Opportunity / Deal facts. Does not invent values.
 */

import type {
  MissionControlDigitalIntelligencePack,
  MissionControlDigitalNamedCount,
  MissionControlDigitalRegisterRow,
} from "@/types/mission-control-digital-intelligence";

function countBy(rows: MissionControlDigitalRegisterRow[], key: (row: MissionControlDigitalRegisterRow) => string): MissionControlDigitalNamedCount[] {
  const map = new Map<string, number>();
  for (const row of rows) {
    const name = key(row).trim() || "Unspecified";
    map.set(name, (map.get(name) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}

function bucket(iso: string, kind: "hour" | "day" | "week" | "month"): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unspecified";
  if (kind === "hour") return `${String(date.getHours()).padStart(2, "0")}:00`;
  if (kind === "day") return date.toISOString().slice(0, 10);
  if (kind === "month") return date.toISOString().slice(0, 7);
  const copy = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = copy.getUTCDay() || 7;
  copy.setUTCDate(copy.getUTCDate() - day + 1);
  return `Week of ${copy.toISOString().slice(0, 10)}`;
}

function seriesFromBuckets(rows: MissionControlDigitalRegisterRow[], kind: "hour" | "day" | "week" | "month"): MissionControlDigitalNamedCount[] {
  return countBy(rows, (row) => bucket(row.receivedAt, kind)).sort((a, b) => a.name.localeCompare(b.name));
}

export function deriveMissionControlDigitalIntelligence(input: {
  register: MissionControlDigitalRegisterRow[];
  unidentifiedJourneyStarts: number;
  recordScope: "isolated_certification" | "governed_records";
  asOf?: string;
  extras: {
    assessmentsCompleted: number;
    lenderMatchAssessments: number;
    documentsUploaded: number;
    advantageCommitments: number;
    dealsLinked: number;
    logins: number;
    sanctions: number;
    disbursements: number;
    capturedLandingPages?: number;
    capturedCreatives?: number;
  };
}): MissionControlDigitalIntelligencePack {
  const register = input.register;
  const hourly = seriesFromBuckets(register, "hour");
  const peak = [...hourly].sort((a, b) => b.value - a.value)[0];
  const opportunitiesCreated = register.filter((row) => Boolean(row.opportunityId)).length;
  const lostOrDropped = register.filter((row) => row.conversionStatus === "lost").length;
  const unattended = register.filter((row) => row.assignedLabel === "Unassigned" && row.conversionStatus === "open").length;
  const unassigned = register.filter((row) => !row.assignedUserId).length;
  const converted = register.filter((row) => row.conversionStatus === "converted").length;
  const identified = register.filter((row) => row.customerKind !== "unidentified").length;
  const recommendations = register.filter((row) => row.eligibilityStatus !== "Not assessed").length;

  return {
    asOf: input.asOf ?? new Date().toISOString(),
    recordScope: input.recordScope,
    commercialPerformanceLabel:
      input.recordScope === "isolated_certification" ? "isolated_certification_records" : "governed_records",
    unidentifiedJourneyStarts: input.unidentifiedJourneyStarts,
    identifiedEnquiries: register.length,
    opportunitiesCreated,
    assessmentsCompleted: input.extras.assessmentsCompleted,
    lenderMatchAssessments: input.extras.lenderMatchAssessments,
    documentsUploaded: input.extras.documentsUploaded,
    advantageCommitments: input.extras.advantageCommitments,
    dealsLinked: input.extras.dealsLinked,
    logins: input.extras.logins,
    sanctions: input.extras.sanctions,
    disbursements: input.extras.disbursements,
    lostOrDropped,
    unattended,
    unassigned,
    availability: {
      pageVisits: "unavailable",
      localityPin: "unavailable",
      campaignSpend: "unavailable",
      marketingRoi: "unavailable",
      eligibleAmount: input.extras.lenderMatchAssessments > 0 ? "actual" : "unavailable",
      incomeBands: "unavailable",
      advertisementCreative: (input.extras.capturedCreatives ?? 0) > 0 ? "actual" : "unavailable",
      landingPage: (input.extras.capturedLandingPages ?? 0) > 0 ? "actual" : "unavailable",
    },
    hourly,
    daily: seriesFromBuckets(register, "day"),
    weekly: seriesFromBuckets(register, "week"),
    monthly: seriesFromBuckets(register, "month"),
    peakHourLabel: peak ? `${peak.name} (${peak.value})` : "Unavailable",
    sources: countBy(register, (row) => row.sourceLabel),
    campaigns: countBy(register, (row) => row.campaignLabel),
    products: countBy(register, (row) => row.productLabel),
    geography: countBy(register, (row) => row.geographyLabel),
    employment: countBy(register, (row) => row.employmentLabel),
    customerKinds: countBy(register, (row) => row.customerKind),
    eligibility: countBy(register, (row) => row.eligibilityStatus),
    journeyFunnel: [
      { name: "Unidentified journey starts", value: input.unidentifiedJourneyStarts },
      { name: "Identified digital enquiries", value: register.length },
      { name: "Identity captured", value: identified },
      { name: "Opportunity created", value: opportunitiesCreated },
      { name: "Assessment / recommendation recorded", value: recommendations },
      { name: "Documents uploaded", value: input.extras.documentsUploaded },
      { name: "Converted to Deal", value: converted },
    ],
    conversionFunnel: [
      { name: "Digital enquiries", value: register.length },
      { name: "Opportunities", value: opportunitiesCreated },
      { name: "Lender Deals", value: input.extras.dealsLinked },
      { name: "Logins", value: input.extras.logins },
      { name: "Sanctions", value: input.extras.sanctions },
      { name: "Disbursements", value: input.extras.disbursements },
      { name: "Lost / dropped", value: lostOrDropped },
    ],
    commercialNotes: [
      "Campaign expenditure is unavailable because no governed spend ledger is persisted.",
      "Cost per lead, cost per eligible Opportunity, cost per acquisition, and marketing ROI are unavailable without actual spend.",
      "Attributed revenue is reported only from recorded Deal receipts; isolated certification records are not commercial performance.",
      "Page visits, locality, and PIN code remain unavailable unless later captured by governed tracking.",
      (input.extras.capturedLandingPages ?? 0) > 0
        ? "Landing page is reported only from captured first-party path records."
        : "Landing page is unavailable until a governed landing path is captured.",
      (input.extras.capturedCreatives ?? 0) > 0
        ? "Advertisement creative is reported only from captured utm_content records."
        : "Advertisement creative is unavailable until utm_content is captured.",
    ],
    register,
  };
}

export function applyDigitalRegisterFilters(
  rows: MissionControlDigitalRegisterRow[],
  query: URLSearchParams,
): MissionControlDigitalRegisterRow[] {
  const from = query.get("from");
  const to = query.get("to");
  const hour = query.get("hour");
  const product = (query.get("product") ?? "").trim().toLowerCase();
  const geography = (query.get("geography") ?? "").trim().toLowerCase();
  const source = (query.get("source") ?? "").trim().toLowerCase();
  const campaign = (query.get("campaign") ?? "").trim().toLowerCase();
  const employee = query.get("employee");
  const eligibility = query.get("eligibility");
  const conversion = query.get("conversion");

  return rows.filter((row) => {
    const received = new Date(row.receivedAt);
    if (from && received < new Date(from)) return false;
    if (to && received > new Date(`${to}T23:59:59`)) return false;
    if (hour != null && hour !== "" && String(received.getHours()) !== hour) return false;
    if (product && !row.productLabel.toLowerCase().includes(product)) return false;
    if (geography && !row.geographyLabel.toLowerCase().includes(geography)) return false;
    if (source && row.sourceLabel.toLowerCase() !== source && !row.sourceLabel.toLowerCase().includes(source)) return false;
    if (campaign && !row.campaignLabel.toLowerCase().includes(campaign)) return false;
    if (employee === "unassigned" && row.assignedUserId) return false;
    if (employee && employee !== "unassigned" && row.assignedUserId !== employee) return false;
    if (eligibility && row.eligibilityStatus !== eligibility) return false;
    if (conversion && row.conversionStatus !== conversion) return false;
    return true;
  });
}
