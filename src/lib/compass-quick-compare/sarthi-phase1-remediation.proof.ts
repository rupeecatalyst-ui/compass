import assert from "node:assert/strict";
import { extractNaturalFacts, welcomeUniversalProfile } from "@/lib/compass-quick-compare/conversation";
import {
  applyOnboardingAnswer,
  applyOnboardingCorrections,
  applySarthiDialogueFacts,
  applyVolunteeredOnboardingFacts,
  nextOnboardingStep,
  resolveCityAnswer,
} from "@/lib/compass-quick-compare/onboarding";

type MatrixRow = { id: string; pass: boolean; detail: string };
const financialRows: MatrixRow[] = [];
const cityRows: MatrixRow[] = [];

function record(rows: MatrixRow[], id: string, pass: boolean, detail: string) {
  rows.push({ id, pass, detail });
}

function expectFacts(
  id: string,
  text: string,
  expected: {
    additionalFunding?: number | null;
    monthlyIncome?: number | null;
    annualTurnover?: number | null;
    emi?: number | null;
    outstanding?: number | null;
    employmentType?: "salaried" | "self-employed" | null;
    product?: string | null;
  },
) {
  const facts = extractNaturalFacts(text);
  const checks: string[] = [];
  if ("additionalFunding" in expected) {
    const actual = facts.additionalFunding ?? null;
    checks.push(`loan ${actual} expected ${expected.additionalFunding ?? null}`);
    if (actual !== (expected.additionalFunding ?? null)) {
      record(financialRows, id, false, checks.join("; "));
      return;
    }
  }
  if ("monthlyIncome" in expected) {
    const actual = facts.monthlyIncome ?? null;
    checks.push(`income ${actual} expected ${expected.monthlyIncome ?? null}`);
    if (actual !== (expected.monthlyIncome ?? null)) {
      record(financialRows, id, false, checks.join("; "));
      return;
    }
  }
  if ("annualTurnover" in expected) {
    const actual = facts.annualTurnover ?? null;
    checks.push(`turnover ${actual} expected ${expected.annualTurnover ?? null}`);
    if (actual !== (expected.annualTurnover ?? null)) {
      record(financialRows, id, false, checks.join("; "));
      return;
    }
  }
  if ("emi" in expected) {
    const actual = facts.loans?.[0]?.monthlyEmi ?? null;
    checks.push(`emi ${actual} expected ${expected.emi ?? null}`);
    if (actual !== (expected.emi ?? null)) {
      record(financialRows, id, false, checks.join("; "));
      return;
    }
  }
  if ("outstanding" in expected) {
    const actual = facts.loans?.[0]?.outstanding ?? null;
    checks.push(`outstanding ${actual} expected ${expected.outstanding ?? null}`);
    if (actual !== (expected.outstanding ?? null)) {
      record(financialRows, id, false, checks.join("; "));
      return;
    }
  }
  if ("employmentType" in expected) {
    const actual = facts.employmentType ?? null;
    checks.push(`employment ${actual} expected ${expected.employmentType ?? null}`);
    if (actual !== (expected.employmentType ?? null)) {
      record(financialRows, id, false, checks.join("; "));
      return;
    }
  }
  if ("product" in expected) {
    const actual = facts.requestedLaunchProduct ?? null;
    checks.push(`product ${actual} expected ${expected.product ?? null}`);
    if (actual !== (expected.product ?? null)) {
      record(financialRows, id, false, checks.join("; "));
      return;
    }
  }
  record(financialRows, id, true, checks.join("; "));
}

expectFacts("hi-mixed-loan-then-income", "मुझे दिल्ली में 75 लाख का होम लोन चाहिए। मैं नौकरीपेशा हूँ। मेरी आय 2 लाख है।", {
  additionalFunding: 7500000,
  monthlyIncome: 200000,
  employmentType: "salaried",
  product: "HOME_LOAN",
});
expectFacts("en-loan-then-income", "I need a home loan of 75 lakh. My income is 2 lakh.", {
  additionalFunding: 7500000,
  monthlyIncome: 200000,
  product: "HOME_LOAN",
});
expectFacts("en-income-then-loan", "My income is 2 lakh. I need a home loan of 75 lakh.", {
  additionalFunding: 7500000,
  monthlyIncome: 200000,
  product: "HOME_LOAN",
});
expectFacts("hinglish-loan-then-income", "Mujhe 75 lakh ka home loan chahiye. Meri income 2 lakh hai.", {
  additionalFunding: 7500000,
  monthlyIncome: 200000,
  product: "HOME_LOAN",
});
expectFacts("hinglish-income-then-loan", "Meri income 2 lakh hai. Mujhe 75 lakh ka home loan chahiye.", {
  additionalFunding: 7500000,
  monthlyIncome: 200000,
  product: "HOME_LOAN",
});
expectFacts("one-sentence-loan-and-income", "I need a home loan of 75 lakh and my income is 2 lakh.", {
  additionalFunding: 7500000,
  monthlyIncome: 200000,
});
expectFacts("emi-and-requested", "I need a personal loan of 8 lakh. EMI is 12000.", {
  additionalFunding: 800000,
  emi: 12000,
  product: "PERSONAL_LOAN",
});
expectFacts("outstanding-and-emi", "Outstanding loan is 40 lakh and EMI is 35000.", {
  additionalFunding: null,
  outstanding: 4000000,
  emi: 35000,
});
expectFacts("turnover-and-business-loan", "My annual turnover is 80 lakh and I need a business loan of 50 lakh.", {
  additionalFunding: 5000000,
  monthlyIncome: null,
  annualTurnover: 8000000,
  product: "BUSINESS_LOAN_UNSECURED",
});
expectFacts("lap-indian-currency", "I need a loan against property of ₹1.2 crore. Salary is ₹1,50,000.", {
  additionalFunding: 12000000,
  monthlyIncome: 150000,
  product: "LAP",
});
expectFacts("numeric-indian-grouping", "Need ₹75,00,000 home loan. Income ₹2,00,000.", {
  additionalFunding: 7500000,
  monthlyIncome: 200000,
});
expectFacts("hindi-written-numbers", "मुझे पचहत्तर लाख का होम लोन चाहिए। मेरी आय दो लाख है।", {
  additionalFunding: 7500000,
  monthlyIncome: 200000,
  product: "HOME_LOAN",
});
expectFacts("home-loan-bt", "I need a home loan balance transfer of 60 lakh. Outstanding is 45 lakh.", {
  additionalFunding: 6000000,
  outstanding: 4500000,
  product: "HOME_LOAN_BT",
});
expectFacts("preserve-50-lakh", "I need a home loan of 50 lakh", { additionalFunding: 5000000, product: "HOME_LOAN" });
expectFacts("preserve-salary-15-lakh", "salary 15 lakh", { monthlyIncome: 1500000, additionalFunding: null });
expectFacts("preserve-salary-1.2-lakh", "My salary is 1.2 lakh", { monthlyIncome: 120000, additionalFunding: null });
expectFacts("preserve-hinglish-1.2-crore", "Mujhe 1.2 crore ka home loan chahiye", {
  additionalFunding: 12000000,
  product: "HOME_LOAN",
});
expectFacts("preserve-hindi-75-lakh", "मुझे 75 लाख का होम लोन चाहिए।", { additionalFunding: 7500000, product: "HOME_LOAN" });
expectFacts("preserve-annual-income-and-loan", "I stay in Delhi, my age is 75 years, I have an income of roughly ₹5 crore a year, and I need a home loan of ₹20 crore.", {
  monthlyIncome: Math.round(50000000 / 12),
  additionalFunding: 200000000,
});
expectFacts("ambiguous-two-loan-amounts", "I need 50 lakh or 80 lakh home loan.", { additionalFunding: null, product: "HOME_LOAN" });
expectFacts("correction-amount", "Actually I need 80 lakh instead.", { additionalFunding: 8000000 });
expectFacts("language-switch-then-hindi-loan", "Switch to Hindi. मुझे 75 लाख का होम लोन चाहिए। मेरी आय 2 लाख है।", {
  additionalFunding: 7500000,
  monthlyIncome: 200000,
  product: "HOME_LOAN",
});

const mixedOnboard = applyOnboardingAnswer(
  welcomeUniversalProfile(),
  "मुझे दिल्ली में 75 लाख का होम लोन चाहिए। मैं नौकरीपेशा हूँ। मेरी आय 2 लाख है।",
).profile;
record(
  financialRows,
  "persist-onboarding-mixed-hindi",
  mixedOnboard.additionalFunding === 7500000 &&
    mixedOnboard.monthlyIncome === 200000 &&
    mixedOnboard.cityId === "delhi-dl" &&
    mixedOnboard.employmentType === "salaried" &&
    mixedOnboard.requestedLaunchProduct === "HOME_LOAN",
  JSON.stringify({
    loan: mixedOnboard.additionalFunding,
    income: mixedOnboard.monthlyIncome,
    cityId: mixedOnboard.cityId,
    employmentType: mixedOnboard.employmentType,
    product: mixedOnboard.requestedLaunchProduct,
  }),
);

const resumed = applySarthiDialogueFacts(
  { ...mixedOnboard, additionalFunding: 7500000, monthlyIncome: 200000 },
  "मेरी आय 2 लाख है।",
);
record(
  financialRows,
  "resume-income-does-not-overwrite-loan",
  resumed.additionalFunding === 7500000 && resumed.monthlyIncome === 200000,
  JSON.stringify({ loan: resumed.additionalFunding, income: resumed.monthlyIncome }),
);

const corrected = applyOnboardingCorrections(
  { ...welcomeUniversalProfile(), requestedLaunchProduct: "HOME_LOAN", additionalFunding: 7500000 },
  "Actually I need 80 lakh instead.",
);
record(
  financialRows,
  "correction-updates-loan",
  corrected.additionalFunding === 8000000,
  JSON.stringify({ loan: corrected.additionalFunding }),
);

function expectCity(id: string, text: string, cityId: string | null) {
  const resolved = resolveCityAnswer(text);
  const actual = resolved?.cityId ?? null;
  record(cityRows, id, actual === cityId, `actual ${actual} expected ${cityId}`);
}

expectCity("en-stay-pune", "I stay in Pune.", "pune-mh");
expectCity("en-based-mumbai", "I am based in Mumbai.", "mumbai-mh");
expectCity("hinglish-mumbai-mein", "Mujhe Mumbai mein home loan chahiye.", "mumbai-mh");
expectCity("hinglish-pune-rehta", "Main Pune mein rehta hoon.", "pune-mh");
expectCity("hi-delhi-mein", "मुझे दिल्ली में होम लोन चाहिए।", "delhi-dl");
expectCity("en-in-pune-loan", "I need a home loan of 40 lakh in Pune.", "pune-mh");
expectCity("en-live-new-delhi", "I live in New Delhi.", "new-delhi-dl");
expectCity("alias-mumbai", "मुंबई", "mumbai-mh");
expectCity("alias-pune", "पुणे", "pune-mh");
expectCity("negative-no-city", "I need a home loan.", null);
expectCity("negative-unknown-city", "I stay in Atlantis.", null);
expectCity("ambiguous-two-cities", "Mumbai or Pune", null);
expectCity("ambiguous-residence-property", "I stay in Pune but the property is in Mumbai.", null);

const capturedCity = applyVolunteeredOnboardingFacts(
  { ...welcomeUniversalProfile(), languageChosen: true },
  "Mujhe Mumbai mein home loan chahiye.",
);
record(
  cityRows,
  "city-captured-skips-reask",
  capturedCity.cityId === "mumbai-mh" && nextOnboardingStep({ ...capturedCity, employmentType: "salaried" }) !== "city",
  JSON.stringify({ cityId: capturedCity.cityId, next: nextOnboardingStep({ ...capturedCity, employmentType: "salaried" }) }),
);

const alreadyCaptured = applyVolunteeredOnboardingFacts(
  { ...welcomeUniversalProfile(), city: "Pune", cityId: "pune-mh", cityState: "Maharashtra" },
  "I am salaried.",
);
record(
  cityRows,
  "already-captured-city-preserved",
  alreadyCaptured.cityId === "pune-mh",
  JSON.stringify({ cityId: alreadyCaptured.cityId }),
);

function printMatrix(title: string, rows: MatrixRow[]) {
  console.log(title);
  for (const row of rows) {
    console.log(`${row.pass ? "PASS" : "FAIL"} ${row.id} · ${row.detail}`);
  }
}

printMatrix("FINANCIAL_EXTRACTION_MATRIX", financialRows);
printMatrix("CITY_EXTRACTION_MATRIX", cityRows);

const failed = [...financialRows, ...cityRows].filter((row) => !row.pass);
assert.equal(failed.length, 0, failed.map((row) => row.id).join(", "));
console.log("SARTHI_PHASE1_REMEDIATION_PROOF: PASS");
