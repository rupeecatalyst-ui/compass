import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { welcomeUniversalProfile } from "@/lib/compass-quick-compare/conversation";
import {
  applyOnboardingAnswer,
  applySarthiDialogueFacts,
  nextOnboardingStep,
} from "@/lib/compass-quick-compare/onboarding";
import { rewriteRepeatedConfirmedAsk } from "@/lib/compass-quick-compare/ask-once";
import {
  findUnconfirmedAmount,
  isSarthiFinancialQuestion,
} from "@/lib/compass-quick-compare/universal";
import { extractNaturalFacts } from "@/lib/compass-quick-compare/conversation";
import { budgetContinuityCopy, outageCopy } from "@/lib/compass-quick-compare/universal";
import { liveSarthiAiAllowed } from "@/lib/compass-quick-compare/analysis-facts";
import { QUICK_COMPARE_LIMITS } from "@/constants/compass-quick-compare";

assert.equal(isSarthiFinancialQuestion("How does a Loan Against Property work?"), true);
assert.equal(isSarthiFinancialQuestion("लोन अगेंस्ट प्रॉपर्टी कैसे काम करता है?"), true);
assert.equal(isSarthiFinancialQuestion("LAP kaise kaam karta hai?"), true);
assert.equal(
  isSarthiFinancialQuestion("Please summarise the financial information I already shared and explain how a Loan Against Property works."),
  true,
);
assert.equal(isSarthiFinancialQuestion("Rahul Kapoor"), false);
assert.equal(isSarthiFinancialQuestion("salaried"), false);

const named = applyOnboardingAnswer(
  {
    ...welcomeUniversalProfile(),
    employmentType: "self-employed",
    city: "Mumbai",
    cityId: "mumbai",
    requestedLaunchProduct: "LAP",
  },
  "How does a Loan Against Property work?",
);
assert.equal(named.profile.fullName, null);
assert.match(named.error ?? "", /full name/i);
assert.doesNotMatch(named.error ?? "", /120 characters/);

const turnoverPending = findUnconfirmedAmount("25 CRORE", {
  lastAssistant: "What is your annual business turnover?",
});
assert.equal(turnoverPending?.field, "annualTurnover");
assert.equal(turnoverPending?.period, "annual");
assert.equal(turnoverPending?.value, 250000000);

const turnoverFacts = applySarthiDialogueFacts(
  { ...welcomeUniversalProfile(), employmentType: "self-employed", requestedLaunchProduct: "BUSINESS_LOAN_UNSECURED" },
  "25 CRORE",
  "What is your annual business turnover?",
);
assert.equal(turnoverFacts.annualTurnover, 250000000);

const incomeConfirmed = rewriteRepeatedConfirmedAsk("Did you mean monthly income of ₹4,00,000 (4 lakh)? Please confirm yes or no.", {
  ...welcomeUniversalProfile(),
  monthlyIncome: 400000,
  hasExistingLoans: true,
  loans: [{ lender: null, monthlyEmi: null, roiPercent: null, outstanding: null, remainingTenureMonths: null }],
});
assert.match(incomeConfirmed, /existing monthly EMI/i);
assert.doesNotMatch(incomeConfirmed, /did you mean monthly income/i);

const emiYes = applySarthiDialogueFacts(
  { ...welcomeUniversalProfile(), monthlyIncome: 400000, hasExistingLoans: null },
  "YES",
  "Do you have any existing EMIs?",
);
assert.equal(emiYes.hasExistingLoans, true);

const emiAmount = applySarthiDialogueFacts(emiYes, "2 lakh", "What is your existing monthly EMI amount?");
assert.equal(emiAmount.loans[0]?.monthlyEmi, 200000);

const noFunding = applySarthiDialogueFacts(
  { ...emiAmount, additionalFunding: null },
  "No additional funding is required.",
  "How much loan amount do you need?",
);
assert.equal(noFunding.additionalFunding, 0);
const loopRewrite = rewriteRepeatedConfirmedAsk("How much loan amount do you need?", noFunding);
assert.doesNotMatch(loopRewrite, /how much loan amount/i);
const emiLoop = rewriteRepeatedConfirmedAsk("Do you have any existing EMIs?", noFunding);
assert.doesNotMatch(emiLoop, /do you have any existing EMIs/i);

const founder =
  "I need an unsecured business loan of 2 crore. My business is manufacturing in Mumbai. My existing EMI is 1 lakh per month. My business turnover is around 100 crore and income is about 10 crore rupees a year.";
const founderFacts = extractNaturalFacts(founder);
assert.equal(founderFacts.additionalFunding, 20000000);
assert.equal(founderFacts.annualTurnover, 1000000000);
assert.equal(founderFacts.monthlyIncome, Math.round(100000000 / 12));
assert.equal(founderFacts.loans?.[0]?.monthlyEmi, 100000);

assert.equal(
  liveSarthiAiAllowed({
    openaiCalls: 24,
    maxCalls: QUICK_COMPARE_LIMITS.maxUniversalOpenAiCalls,
    spendToday: 10,
    dailyBudget: QUICK_COMPARE_LIMITS.dailyBudgetInr,
  }),
  false,
);
assert.match(budgetContinuityCopy("en", welcomeUniversalProfile()), /adviser|continue|saved/i);
assert.match(outageCopy("en"), /adviser|continue|saved|try/i);

const workbench = readFileSync("src/components/catalyst-one/digital-lead-workbench/digital-lead-workbench.tsx", "utf8");
assert.match(workbench, /const sender = saarathi \? "Sarthi"/);
assert.doesNotMatch(workbench, /saarathi \? "Saarathi"/);
assert.match(readFileSync("compass/src/config/saarathi-entry.ts", "utf8"), /name: "Sarthi"/);
assert.match(readFileSync("server/services/compass-quick-compare/quick-compare.service.ts", "utf8"), /onboarding_question_answered/);
assert.match(readFileSync("server/services/compass-quick-compare/quick-compare.service.ts", "utf8"), /isSarthiFinancialQuestion/);

const onboardingReady = {
  ...welcomeUniversalProfile(),
  employmentType: "salaried" as const,
  city: "Pune",
  cityId: "pune",
  requestedLaunchProduct: "HOME_LOAN",
  fullName: "Test User",
  mobile: "9876543210",
  mobileVerified: true,
  email: "test.user@example.com",
  consentContact: true,
};
assert.equal(nextOnboardingStep(onboardingReady), "dialogue");

console.log("SARTHI_CONVERSATION_CONTROL_PROOF: PASS");
