/**
 * Mutual Funds Phase 2 domain checks. No database and no email transport.
 * Run: npx tsx scripts/co-mf-investments-phase2-verify.ts
 */
import { readFileSync } from "node:fs";
import {
  assertDraftAllocation,
  assertTransactionTransition,
} from "../src/lib/enterprise-investments/case-rules";
import { requestInvestmentPresentationDelivery } from "../src/lib/enterprise-investments/delivery";
import {
  MUTUAL_FUND_JOURNEY,
  MUTUAL_FUND_JOURNEY_FIELDS,
  validateMutualFundJourney,
} from "../src/lib/enterprise-investments/journey";
import { COMPASS_ACTIVE_PRODUCT_CODES } from "../src/constants/compass-customer-gateway/product-registry";

const failures: string[] = [];
function check(name: string, ok: boolean) {
  if (!ok) failures.push(name);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
}

check("journey stays unpublished", MUTUAL_FUND_JOURNEY.published === false && MUTUAL_FUND_JOURNEY.publiclyEnabled === false);
check("marketing consent is optional", MUTUAL_FUND_JOURNEY_FIELDS.find((field) => field.fieldId === "consentMarketing")?.required === false);
check("personal, communication, and disclosure consents are separate", ["consentPersonalData", "consentCommunication", "consentDisclosures"].every((key) => MUTUAL_FUND_JOURNEY_FIELDS.some((field) => field.fieldId === key && field.required)));

const version2 = {
  mobile: "9000000199",
  fullName: "Synthetic Investor",
  email: "synthetic@example.test",
  objective: "wealth_creation",
  contributionMode: "both",
  amount: "100000",
  sipAmount: "5000",
  horizon: "7 years",
  riskProfile: "moderate",
  lossAbsorption: "Can continue after a fall",
  liquidityNeeds: "No withdrawal planned",
  experience: "Existing mutual fund SIP",
  consentPersonalData: "yes",
  consentCommunication: "yes",
  consentDisclosures: "yes",
};
check("version 2 journey passes", validateMutualFundJourney(version2).length === 0);
const missingConsents = validateMutualFundJourney({ ...version2, consentPersonalData: "", consentCommunication: "", consentDisclosures: "" });
check("separate consents are required", missingConsents.includes("consentPersonalData") && missingConsents.includes("consentCommunication") && missingConsents.includes("consentDisclosures"));
check("version 1 answers still pass", validateMutualFundJourney({ fullName: "A", mobile: "9", objective: "Goal", amount: "1", contributionMode: "sip", horizon: "5", riskProfile: "moderate", liquidityNeeds: "low", consent: "yes" }).length === 0);

let mixedAccepted = true;
try {
  assertDraftAllocation({
    requirementAmount: "100000",
    sipAmount: "5000",
    lines: [
      { allocationAmount: "60000", allocationPercent: "60", investmentMode: "lump_sum" },
      { allocationAmount: "3000", allocationPercent: "60", investmentMode: "sip" },
    ],
  });
} catch {
  mixedAccepted = false;
}
check("lump-sum and SIP percentages are validated separately", mixedAccepted);

let sipBlocked = false;
try {
  assertDraftAllocation({
    requirementAmount: "100000",
    sipAmount: "5000",
    lines: [
      { allocationAmount: "100000", allocationPercent: "100", investmentMode: "lump_sum" },
      { allocationAmount: "9000", allocationPercent: "100", investmentMode: "sip" },
    ],
  });
} catch {
  sipBlocked = true;
}
check("SIP amount is not added into the lump-sum cap", sipBlocked);

let jumped = false;
try {
  assertTransactionTransition({
    current: "proposed",
    next: "confirmed_executed",
    evidence: {
      transactionReference: "SYN-1",
      confirmationDate: "2026-11-22",
      channel: "synthetic",
      confirmingEmployeeId: "rm-1",
      evidenceStatus: "supplied",
    },
  });
} catch {
  jumped = true;
}
check("execution cannot skip the transition sequence", jumped);

let stringEvidence = false;
try {
  assertTransactionTransition({ current: "submitted", next: "confirmed_executed", confirmationEvidence: "synthetic-external-confirmation" });
} catch {
  stringEvidence = true;
}
check("a text evidence string cannot confirm execution", stringEvidence);

const allowed = assertTransactionTransition({
  current: "submitted",
  next: "confirmed_executed",
  evidence: {
    transactionReference: "SYN-1",
    confirmationDate: "2026-11-22",
    channel: "synthetic",
    confirmingEmployeeId: "rm-1",
    evidenceStatus: "supplied",
  },
});
check("structured supplied evidence can confirm from submitted", allowed === "confirmed_executed");

let verified = false;
try {
  assertTransactionTransition({
    current: "submitted",
    next: "confirmed_executed",
    evidence: {
      transactionReference: "SYN-1",
      confirmationDate: "2026-11-22",
      channel: "synthetic",
      confirmingEmployeeId: "rm-1",
      evidenceStatus: "independently_verified",
    },
  });
} catch {
  verified = true;
}
check("independent verification is not claimed", verified);

const delivery = requestInvestmentPresentationDelivery({ recipientEmail: "synthetic@example.test", presentationVersion: 1 });
check("email delivery stays blocked", delivery.sent === false && delivery.deliveryStatus === "not_sent");
check("mutual funds stay out of public COMPASS products", !COMPASS_ACTIVE_PRODUCT_CODES.some((code) => code.includes("mutual")));
const service = readFileSync("server/services/enterprise-investments/investment-case.service.ts", "utf8");
check("approval method cannot approve", service.includes("approveRecommendation") && service.includes("authorised recommendation approver has not been defined"));
check("service still does not create loans", !/createOpportunity|createDeal/i.test(service));

if (failures.length) {
  console.error(`FAILED ${failures.join(", ")}`);
  process.exit(1);
}
console.log("MF_PHASE2_DOMAIN_OK");
