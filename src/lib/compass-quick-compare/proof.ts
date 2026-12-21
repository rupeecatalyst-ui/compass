import assert from "node:assert/strict";
import { emptyQuickCompareProfile } from "@/constants/compass-quick-compare";
import { applyExtractedFacts, applyStructuredAnswer, extractNaturalFacts } from "@/lib/compass-quick-compare/conversation";
import { buildQuickCompareReport } from "@/lib/compass-quick-compare/finance";
import { completeQuickCompareTurn, quickCompareOpenAiConfigured } from "@/lib/compass-quick-compare/openai";

const extracted = extractNaturalFacts("I am salaried, income 120000, EMI 42000 at 9.4%");
assert.equal(extracted.employmentType, "salaried");
assert.equal(extracted.monthlyIncome, 120000);
assert.equal(extracted.loans?.[0]?.monthlyEmi, 42000);
assert.equal(extracted.loans?.[0]?.roiPercent, 9.4);

let profile: ReturnType<typeof emptyQuickCompareProfile> = emptyQuickCompareProfile();
profile = applyStructuredAnswer(profile, "objective", "reduce-emi").profile;
profile = applyStructuredAnswer(profile, "employmentType", "salaried").profile;
assert.equal(profile.nextStep, "name");
profile = applyExtractedFacts(profile, extracted);
assert.equal(profile.monthlyIncome, 120000);
assert.equal(profile.nextStep, "name");
profile = applyStructuredAnswer(profile, "fullName", "Asha Mehta").profile;
assert.equal(profile.nextStep, "expenses");
assert.equal(profile.mobile, null);
assert.equal(profile.email, null);

const unknownRoi = buildQuickCompareReport(
  {
    ...emptyQuickCompareProfile(),
    monthlyIncome: 120000,
    hasExistingLoans: true,
    loans: [{ lender: "HDFC", monthlyEmi: 42000, roiPercent: null, outstanding: null, remainingTenureMonths: null }],
  },
  [{ productCode: "HOME_LOAN_BT", minRoiPercent: 8.5, maxTenureMonths: 240, processingFeePct: 0.5 }],
);
assert.equal(unknownRoi.potentialMonthlySaving, null);
assert.equal(unknownRoi.status, "preliminary");
assert.equal(unknownRoi.products.every((row) => row.code !== "education-loan" as never), true);

const comparable = buildQuickCompareReport(
  {
    ...emptyQuickCompareProfile(),
    objective: "balance-transfer",
    monthlyIncome: 150000,
    monthlyExpenses: 40000,
    hasExistingLoans: true,
    loans: [{ lender: "SBI", monthlyEmi: 50000, roiPercent: 9.5, outstanding: 4000000, remainingTenureMonths: 180 }],
  },
  [{ productCode: "HOME_LOAN_BT", minRoiPercent: 8.4, maxTenureMonths: 240, processingFeePct: null }],
);
assert.equal(comparable.scenarios.length, 2);
assert.ok((comparable.scenarios[1]?.totalRepayment ?? 0) > 0);

assert.equal(quickCompareOpenAiConfigured(), false);

async function main() {
  const pending = await completeQuickCompareTurn({ purpose: "dialogue", prompt: "hello" });
  assert.equal(pending.usage.liveOpenAi, false);
  assert.match(pending.text, /TEST DOUBLE/);
  const previousMode = process.env.QUICK_COMPARE_OPENAI_MODE;
  process.env.QUICK_COMPARE_OPENAI_MODE = "outage";
  await assert.rejects(() => completeQuickCompareTurn({ purpose: "dialogue", prompt: "hello" }), /OPENAI_UNAVAILABLE/);
  if (previousMode == null) delete process.env.QUICK_COMPARE_OPENAI_MODE;
  else process.env.QUICK_COMPARE_OPENAI_MODE = previousMode;
  console.log("QUICK_COMPARE_PROOF: PASS");
}

void main();
