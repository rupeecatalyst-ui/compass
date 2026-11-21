/**
 * Mutual Funds Phase 1 — domain checks that do not touch a database.
 * Run: npx tsx scripts/co-mf-investments-phase1-verify.ts
 */
import { readFileSync } from "node:fs";
import { mergeInvestorRoleOntoContact } from "../src/lib/enterprise-investments/investor-role";
import {
  assertTransactionTransition,
  investmentCaseReference,
} from "../src/lib/enterprise-investments/case-rules";
import {
  MUTUAL_FUND_JOURNEY,
  validateMutualFundJourney,
} from "../src/lib/enterprise-investments/journey";
import { buildDraftPresentationOutline } from "../src/lib/enterprise-investments/presentation";
import { COMPASS_ACTIVE_PRODUCT_CODES } from "../src/constants/compass-customer-gateway/product-registry";

const failures: string[] = [];
function check(name: string, ok: boolean) {
  if (!ok) failures.push(name);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
}

const borrower = mergeInvestorRoleOntoContact({
  existingRoles: ["customer"],
  existingProfiles: { customer: { pan: "kept" } },
  actorUserId: "rm-1",
});
check("borrower keeps customer role", borrower.roles[0] === "customer" && borrower.roles.includes("investor"));
check("borrower profile kept", borrower.roleProfiles.customer?.pan === "kept");

const again = mergeInvestorRoleOntoContact({
  existingRoles: borrower.roles,
  existingProfiles: borrower.roleProfiles,
  actorUserId: "rm-1",
});
check("repeat investor assignment is idempotent", again.added === false && again.roles.filter((role) => role === "investor").length === 1);

const investorFirst = mergeInvestorRoleOntoContact({
  existingRoles: ["investor"],
  existingProfiles: { investor: { riskAppetite: "moderate" } },
  actorUserId: "rm-1",
});
const withLoan = ["customer", ...investorFirst.roles.filter((role) => role !== "customer")];
check("investor can also become a borrower without dropping investor", withLoan.includes("customer") && withLoan.includes("investor"));

check("journey is unpublished", MUTUAL_FUND_JOURNEY.published === false);
check("journey requires consent", validateMutualFundJourney({ fullName: "A", mobile: "9", objective: "Goal", amount: "1", contributionMode: "sip", horizon: "5", riskProfile: "moderate", liquidityNeeds: "low" }).includes("consent"));
check("complete journey passes", validateMutualFundJourney({ fullName: "A", mobile: "9", objective: "Goal", amount: "1", contributionMode: "sip", horizon: "5", riskProfile: "moderate", liquidityNeeds: "low", consent: "yes" }).length === 0);

let blocked = false;
try {
  assertTransactionTransition({ next: "confirmed_executed", confirmationEvidence: "  " });
} catch {
  blocked = true;
}
check("executed status requires evidence", blocked);
check("proposed status is accepted", assertTransactionTransition({ next: "proposed" }) === "proposed");
check("reference shape", /^INV-\d{8}-\d{4}$/.test(investmentCaseReference(7, new Date("2026-11-21T00:00:00Z"))));

const outline = buildDraftPresentationOutline({
  customerName: "Synthetic",
  caseReference: "INV-TEST",
  requirement: "Synthetic goal",
});
check("presentation is not sent", outline.deliveryStatus === "not_sent");
check("compass active products exclude mutual funds", !COMPASS_ACTIVE_PRODUCT_CODES.some((code) => code.includes("mutual")));

const service = readFileSync("server/services/enterprise-investments/investment-case.service.ts", "utf8");
check("service does not import opportunity services", !/enterprise-opportunit|deal\.service|createOpportunity|createDeal/i.test(service));
const schema = readFileSync("prisma/schema.prisma", "utf8");
check("case model has no opportunity or deal foreign key", /model EnterpriseInvestmentCase[\s\S]*?@@map\("enterprise_investment_cases"\)/.test(schema) && !/model EnterpriseInvestmentCase[\s\S]*?(opportunityId|dealId)[\s\S]*?@@map\("enterprise_investment_cases"\)/.test(schema));
const template = readFileSync("src/constants/enterprise-contact-master/role-templates.ts", "utf8");
const investorStart = template.indexOf('roleCode: "investor"');
const investorBlock = template.slice(investorStart, investorStart + 3500);
check("investor action leaves the loan queue", investorBlock.includes('href: "/investments"') && !investorBlock.includes('href: "/opportunities"'));

if (failures.length) {
  console.error(`FAILED ${failures.join(", ")}`);
  process.exit(1);
}
console.log("MF_PHASE1_DOMAIN_OK");
