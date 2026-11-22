/**
 * Synthetic Mutual Fund presentation sample. No database and no customer delivery.
 * Run: node --import tsx scripts/co-mf-presentation-branding-sample.ts
 */
import { readFileSync } from "node:fs";
import { INVESTMENT_DISTRIBUTOR_PROFILE } from "../src/constants/enterprise-investments/distributor-profile";
import {
  INVESTMENT_PRESENTATION_TEMPLATE_VERSION,
  writeDraftInvestmentPresentation,
} from "../src/lib/enterprise-investments/presentation-document";

const failures: string[] = [];
function check(name: string, ok: boolean) {
  if (!ok) failures.push(name);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
}

async function main() {
const filePath = await writeDraftInvestmentPresentation({
  customerName: "Synthetic Presentation Subject",
  caseReference: "INV-SYNTH-BRAND-0001",
  objective: "Wealth creation",
  requirement: "Monthly investing with a separate lump sum",
  amount: "100000",
  sipAmount: "5000",
  contributionMode: "both",
  horizon: "7 years",
  suitabilityStatus: "assessment_pending_policy",
  lines: [
    {
      schemeLabel: "Synthetic unapproved scheme",
      allocationAmount: "60000",
      allocationPercent: "60",
      investmentMode: "lump_sum",
      rationale: "Draft lump sum",
    },
    {
      schemeLabel: "Synthetic unapproved scheme",
      allocationAmount: "3000",
      allocationPercent: "60",
      investmentMode: "sip",
      rationale: "Draft SIP",
    },
  ],
  rationale: "Synthetic draft. Not approved.",
  recommendationVersion: 1,
  presentationVersion: 1,
  presentationDate: new Date("2026-11-22T10:00:00+05:30"),
  approvalStatus: "draft",
});

const bytes = readFileSync(filePath);
const text = bytes.toString("utf8");
const logo = readFileSync(INVESTMENT_DISTRIBUTOR_PROFILE.logoFile);
check("template version is the branded generator", INVESTMENT_PRESENTATION_TEMPLATE_VERSION === "rc-investment-proposal-v2");
check("official logo bytes are embedded unchanged", bytes.includes(logo));
check("logo is stored as JPEG", text.includes("image/jpeg") && text.includes("ppt/media/logo.jpg"));
check("cover title is present", text.includes("Mutual Fund Investment Proposal"));
check("approved footer is present", text.includes(INVESTMENT_DISTRIBUTOR_PROFILE.footer));
check("ARN is present", text.includes("ARN-146135"));
check("legal footer name is present", text.includes("Peakprofits Capital Services Private Limited"));
check("ARN stays unverified", text.includes("ARN verification status: Unverified"));
check("no verified-registration claim", !text.includes("AMFI-registered"));
check("no EUIN was invented", text.includes("EUIN: Not recorded"));
check("draft status is present", text.includes("Draft — not an approved recommendation"));
check("no performance figures were added", !text.includes("expected return") && !text.includes("CAGR") && !text.includes("guaranteed"));
check("ten slide parts exist", text.split("ppt/slides/slide").length - 1 >= 10);

if (failures.length > 0) {
  console.error(`MF_PRESENTATION_BRAND_FAIL ${failures.length}`);
  process.exit(1);
}
console.log(`MF_PRESENTATION_BRAND_OK ${filePath}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "sample generation failed");
  process.exit(1);
});
