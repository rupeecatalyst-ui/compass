import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractNaturalFacts, welcomeUniversalProfile } from "@/lib/compass-quick-compare/conversation";
import { applySarthiDialogueFacts } from "@/lib/compass-quick-compare/onboarding";
import {
  applyAuthorizedSarthiFacts,
  authorizeSarthiAnalysisProposal,
  parseSarthiAnalysisProposal,
  shouldInvokeSarthiAnalysis,
  shouldSummarizeSarthiContext,
  liveSarthiAiAllowed,
} from "@/lib/compass-quick-compare/analysis-facts";
import {
  budgetContinuityCopy,
  continuityRecoveryCopy,
  outageCopy,
  universalFallbackReply,
} from "@/lib/compass-quick-compare/universal";
import { QUICK_COMPARE_LIMITS } from "@/constants/compass-quick-compare";

const founder =
  "I need an unsecured business loan of 2 crore. My business is manufacturing in Mumbai. My existing EMI is 1 lakh per month. My business turnover is around 100 crore and income is about 10 crore rupees a year.";

const founderFacts = extractNaturalFacts(founder);
assert.equal(founderFacts.additionalFunding, 20000000);
assert.equal(founderFacts.annualTurnover, 1000000000);
assert.equal(founderFacts.monthlyIncome, Math.round(100000000 / 12));
assert.equal(founderFacts.loans?.[0]?.monthlyEmi, 100000);
assert.equal(founderFacts.requestedLaunchProduct, "BUSINESS_LOAN_UNSECURED");
assert.equal(founderFacts.employmentType, "self-employed");
assert.notEqual(founderFacts.monthlyIncome, founderFacts.annualTurnover);

const persisted = applySarthiDialogueFacts(welcomeUniversalProfile(), founder);
assert.equal(persisted.additionalFunding, 20000000);
assert.equal(persisted.annualTurnover, 1000000000);
assert.equal(persisted.monthlyIncome, Math.round(100000000 / 12));
assert.equal(persisted.loans[0]?.monthlyEmi, 100000);
assert.equal(persisted.city, "Mumbai");

assert.equal(shouldInvokeSarthiAnalysis(founder), true);
assert.equal(shouldInvokeSarthiAnalysis("I need a home loan of 50 lakh"), false);
assert.equal(shouldInvokeSarthiAnalysis("My salary is 1.2 lakh"), false);

const hindi = extractNaturalFacts("मुझे 2 करोड़ का अनसिक्योर्ड बिज़नेस लोन चाहिए। मेरी आय 10 करोड़ सालाना है।");
assert.equal(hindi.additionalFunding, 20000000);
assert.equal(hindi.monthlyIncome, Math.round(100000000 / 12));

const hinglish = extractNaturalFacts("Mujhe 2 crore ka business loan chahiye. Turnover 100 crore hai aur income 10 crore saalana hai.");
assert.equal(hinglish.additionalFunding, 20000000);
assert.equal(hinglish.annualTurnover, 1000000000);
assert.equal(hinglish.monthlyIncome, Math.round(100000000 / 12));

const mixed = extractNaturalFacts("Loan 50 lakh, EMI 25000 monthly, outstanding 30 lakh, income 2 lakh a year.");
assert.equal(mixed.additionalFunding, 5000000);
assert.equal(mixed.loans?.[0]?.monthlyEmi, 25000);
assert.equal(mixed.loans?.[0]?.outstanding, 3000000);

const corrected = applySarthiDialogueFacts(
  { ...welcomeUniversalProfile(), additionalFunding: 20000000, monthlyIncome: 100000 },
  "Actually the loan amount is 80 lakh instead.",
);
assert.equal(corrected.additionalFunding, 8000000);
assert.equal(shouldInvokeSarthiAnalysis("Actually the loan amount is 80 lakh instead."), true);

const parsed = parseSarthiAnalysisProposal(
  JSON.stringify({
    requestedLoanAmount: 20000000,
    annualTurnover: 1000000000,
    annualIncome: 100000000,
    monthlyIncome: null,
    monthlyEmi: 100000,
    outstanding: null,
    employmentType: "self-employed",
    businessNature: "manufacturing",
    city: "Mumbai",
    intent: "unsecured business loan",
  }),
);
assert.ok(parsed);
const authorized = authorizeSarthiAnalysisProposal({
  utterance: founder,
  proposal: parsed!,
  profile: welcomeUniversalProfile(),
});
assert.equal(authorized.additionalFunding, 20000000);
assert.equal(authorized.annualTurnover, 1000000000);
assert.equal(authorized.monthlyIncome, Math.round(100000000 / 12));
assert.equal(authorized.monthlyEmi, 100000);

const rejected = authorizeSarthiAnalysisProposal({
  utterance: founder,
  proposal: {
    requestedLoanAmount: 20000000,
    annualTurnover: 1000000000,
    annualIncome: null,
    monthlyIncome: 1000000000,
    monthlyEmi: 100000,
  },
  profile: welcomeUniversalProfile(),
});
assert.notEqual(rejected.monthlyIncome, 1000000000);
assert.equal(rejected.annualTurnover, 1000000000);

const applied = applyAuthorizedSarthiFacts(welcomeUniversalProfile(), authorized);
assert.equal(applied.annualTurnover, 1000000000);
assert.equal(applied.monthlyIncome, Math.round(100000000 / 12));

assert.equal(
  shouldSummarizeSarthiContext({
    messageCount: 81,
    promptTokens: 100,
    completionTokens: 20,
    maxSessionTokens: QUICK_COMPARE_LIMITS.maxSessionTokens,
  }),
  true,
);
assert.equal(
  liveSarthiAiAllowed({
    openaiCalls: 24,
    maxCalls: QUICK_COMPARE_LIMITS.maxUniversalOpenAiCalls,
    spendToday: 10,
    dailyBudget: QUICK_COMPARE_LIMITS.dailyBudgetInr,
  }),
  false,
);
assert.equal(
  liveSarthiAiAllowed({
    openaiCalls: 3,
    maxCalls: QUICK_COMPARE_LIMITS.maxUniversalOpenAiCalls,
    spendToday: 10,
    dailyBudget: QUICK_COMPARE_LIMITS.dailyBudgetInr,
  }),
  true,
);

const facing = [
  universalFallbackReply({
    language: "en",
    profile: { ...welcomeUniversalProfile(), requestedLaunchProduct: "BUSINESS_LOAN_UNSECURED" },
    customerText: founder,
  }),
  budgetContinuityCopy("en", welcomeUniversalProfile()),
  continuityRecoveryCopy("en"),
  outageCopy("en"),
].join(" ");
assert.doesNotMatch(facing, /published programmes|governed outcome|Catalyst One|TURN_LIMIT|live_openai|fallback/i);
assert.match(facing, /adviser|saved|continue/i);

const service = readFileSync("server/services/compass-quick-compare/quick-compare.service.ts", "utf8");
assert.doesNotMatch(service, /throw new Error\("TURN_LIMIT"\)/);
assert.match(service, /analysisKind: "extract"/);
assert.match(service, /legacy_turn_cap_continued/);
assert.match(service, /budgetContinuityCopy/);
assert.match(service, /liveSarthiAiAllowed/);
assert.match(service, /maxUniversalOpenAiCalls/);
assert.match(readFileSync("src/lib/compass-quick-compare/openai.ts", "utf8"), /response_format/);
assert.match(readFileSync("src/app/api/compass/quick-compare/turn/route.ts", "utf8"), /Your earlier information is saved/);

console.log("SARTHI_AI_INTELLIGENCE_PROOF: PASS");
