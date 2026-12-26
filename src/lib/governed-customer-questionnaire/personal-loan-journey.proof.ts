import assert from "node:assert/strict";
import { governedPublicStages } from "@/lib/product-journey/publication";
import { compareCibilBandToMinimum } from "@/lib/governed-customer-questionnaire/cibil-band";
import {
  clearPersonalLoanConditionalAnswers,
  validatePersonalLoanAnswers,
} from "@/lib/governed-customer-questionnaire/personal-loan-answers";
import { personalLoanLocalProgrammes } from "@/lib/governed-customer-questionnaire/personal-loan-fixtures";
import { executePersonalLoanJourney as executePersonalLoanJourneyRaw } from "@/lib/governed-customer-questionnaire/personal-loan-execute";
import { approvedScoringRows } from "@/lib/commercial-intelligence/scoring-configuration";

const approvedPersonalLoanScoring = approvedScoringRows("PERSONAL_LOAN", "unsecured");
function executePersonalLoanJourney(input: Parameters<typeof executePersonalLoanJourneyRaw>[0]) {
  return executePersonalLoanJourneyRaw({ ...input, scoringRows: input.scoringRows ?? approvedPersonalLoanScoring });
}
import {
  PERSONAL_LOAN_PUBLIC_EMPLOYMENT_HIDDEN,
  personalLoanJourneyDraft,
} from "@/lib/governed-customer-questionnaire/personal-loan-draft";
import { assertGovernedQuestionnairePublication } from "@/lib/governed-customer-questionnaire/publication-guard";
import { PERSONAL_LOAN_BINDINGS } from "@/lib/governed-customer-questionnaire/personal-loan-draft";
import { projectPersonalLoanJourneyConfig } from "@/lib/governed-customer-questionnaire/personal-loan-project";

const draft = personalLoanJourneyDraft();
const publication = assertGovernedQuestionnairePublication(draft, PERSONAL_LOAN_BINDINGS);
assert.equal(publication.ok, true, publication.errors.join(","));
assert.equal(draft.publiclyEnabled, false);
assert.equal(draft.advantageEnabled, false);
assert.equal(draft.lodSource, "opportunity_lod");
assert.equal(draft.fields.some((field) => field.fieldId === "employmentType"), false);
assert.equal(draft.fields.some((field) => field.purpose === "document"), false);

const unbound = structuredClone(draft);
unbound.fields.push({
  fieldId: "employerName",
  stageId: "questions",
  label: "Who is your employer?",
  fieldType: "short_text",
  required: true,
  sequence: 999,
  purpose: "recommendation",
});
const rejected = assertGovernedQuestionnairePublication(unbound, PERSONAL_LOAN_BINDINGS);
assert.equal(rejected.ok, false);
assert.ok(rejected.errors.some((error) => error.includes("UNBOUND_REQUIRED_QUESTION:employerName")));

const labels = draft.fields.map((field) => field.label);
assert.deepEqual(labels, [
  "What is your mobile number?",
  "What is your full name?",
  "What is your age?",
  "What type of organisation do you work for?",
  "What is your total work experience?",
  "How many years have you been working with your current organisation?",
  "What is your net monthly salary?",
  "Which city do you currently reside in?",
  "What type of residence do you currently live in?",
  "How much funding do you require?",
  "What is your total existing monthly EMI amount?",
  "What is your CIBIL score?",
  "How has your loan repayment history been?",
  "How many EMIs have been delayed in the last 12 months?",
]);

const organisation = draft.fields.find((field) => field.fieldId === "organisationType");
assert.deepEqual(organisation?.options?.map((option) => option.label), [
  "Government Organisation",
  "Public Sector Undertaking (PSU)",
  "Multinational Company (MNC)",
  "Public Limited Company",
  "Private Limited Company",
  "Proprietorship / Partnership Firm",
  "Limited Liability Partnership (LLP)",
  "Other Organisation",
]);

const on = projectPersonalLoanJourneyConfig({
  compassProductCode: "personal-loan",
  enterpriseProductCode: "PERSONAL_LOAN",
  productLabel: "Personal Loan",
  transactionType: "fresh",
  isSecured: false,
  borrowerKind: "individual",
  otpVerification: "on",
  otpEnabled: true,
});
const off = projectPersonalLoanJourneyConfig({
  compassProductCode: "personal-loan",
  enterpriseProductCode: "PERSONAL_LOAN",
  productLabel: "Personal Loan",
  transactionType: "fresh",
  isSecured: false,
  borrowerKind: "individual",
  otpVerification: "off",
  otpEnabled: false,
});
assert.equal(on.otpVerification, "on");
assert.ok(on.stages.includes("otp"));
assert.equal(off.otpVerification, "off");
assert.equal(off.stages.includes("otp"), false);
assert.equal(off.dtoSource, "local_unpublished_journey");
assert.equal(off.advantageEnabled, false);
assert.deepEqual(governedPublicStages(draft.stages, "required", "off").map((stage) => stage.kind).filter((kind) => kind === "otp"), []);

const base = {
  mobile: "9876543210",
  displayName: "Asha Rao",
  ageYears: "35",
  organisationType: "private_limited",
  totalWorkExperienceYears: "7",
  currentOrganisationExperienceYears: "3",
  netMonthlySalary: "100000",
  residenceCity: "Mumbai",
  residenceAccommodation: "rented",
  fundingRequirement: "500000",
  existingMonthlyEmi: "10000",
  cibilBand: "band_750_plus",
  repaymentHistory: "all_on_time",
};

const assessed = executePersonalLoanJourney({ answers: base, programmes: personalLoanLocalProgrammes() });
assert.deepEqual(assessed.errors, []);
assert.equal(assessed.recommendations.cards.length, 2);
assert.deepEqual(assessed.recommendations.cards.map((card) => card.displayName), ["Axis Bank", "HDFC Bank"]);
assert.deepEqual(assessed.recommendations.cards.map((card) => card.programmeId), ["PL-AXIS", "PL-HDFC"]);
assert.equal(assessed.recommendations.cards[0]?.tentativeOfferLabel, "₹5,00,000");
assert.equal(assessed.recommendations.cards[0]?.offerCaption, "Eligible recommendation");
assert.equal(assessed.recommendations.cards[0]?.matchScore, 100);
assert.equal(assessed.recommendations.cards[0]?.matchState, "100.000000");
assert.equal(assessed.recommendations.cards[1]?.matchScore, 95);
assert.equal(assessed.recommendations.cards[1]?.matchState, "95.000000");
assert.equal(assessed.assessments[0]?.funding.tentativeEligibleOffer, "500000.00");
assert.equal(assessed.assessments[0]?.outcome, "fully_assessed_eligible");
assert.equal(assessed.assessments[0]?.matchPercent, "100.000000");
assert.equal(assessed.assessments[0]?.consumed.residenceClassification, "known");
assert.ok(
  draft.stages.find((stage) => stage.stageId === "documents")!.sequence <
    draft.stages.find((stage) => stage.stageId === "review")!.sequence,
);

const facts = validatePersonalLoanAnswers(base, "complete");
assert.equal(facts.ok, true);
if (facts.ok) {
  assert.equal(facts.facts.employmentType.value, PERSONAL_LOAN_PUBLIC_EMPLOYMENT_HIDDEN);
  assert.equal(facts.facts.monthlyIncome.value, "100000.00");
  assert.equal(facts.facts.existingMonthlyObligations.value, "10000.00");
  assert.equal(facts.facts.totalWorkExperienceMonths.value, 84);
  assert.equal(facts.facts.currentOrganisationExperienceMonths.value, 36);
  assert.equal(facts.facts.cibilScore.state, "missing");
  assert.equal(facts.captured.residenceAccommodation, "rented");
  assert.equal(facts.facts.residency.state, "known");
  assert.equal(facts.facts.residency.value, "resident");
  assert.equal(facts.facts.legalConstitution.value, "individual");
  assert.equal(facts.facts.residenceClassification.value, "rented");
  assert.equal(facts.facts.delayedEmiCount.state, "not_applicable");
}

const overlap = executePersonalLoanJourney({
  answers: { ...base, cibilBand: "band_700_749" },
  programmes: personalLoanLocalProgrammes(),
});
const axis = overlap.assessments.find((row) => row.programmeId === "PL-AXIS");
const hdfc = overlap.assessments.find((row) => row.programmeId === "PL-HDFC");
assert.equal(axis?.outcome, "fully_assessed_eligible");
assert.equal(hdfc?.outcome, "unverified_mandatory");
assert.equal(hdfc?.funding.tentativeEligibleOffer, null);
assert.equal(overlap.recommendations.cards.find((card) => card.programmeId === "PL-HDFC")?.offerCaption?.includes("Unverified"), true);
assert.equal(compareCibilBandToMinimum("band_700_749", 730), "unverified");
assert.equal(compareCibilBandToMinimum("band_750_plus", 730), "pass");
assert.equal(compareCibilBandToMinimum("band_650_699", 700), "fail");

const unknown = validatePersonalLoanAnswers({ ...base, cibilBand: "not_known" }, "complete");
assert.equal(unknown.ok, true);
if (unknown.ok) assert.equal(unknown.facts.cibilScore.state, "explicitly_unknown");
const unknownCards = executePersonalLoanJourney({
  answers: { ...base, cibilBand: "not_known" },
  programmes: personalLoanLocalProgrammes(),
});
assert.equal(unknownCards.recommendations.cards.length, 0);
assert.equal(unknownCards.recommendations.assistedOffer?.headline, "Assisted offer");

const missingBand = validatePersonalLoanAnswers({ ...base, cibilBand: "" }, "partial");
assert.equal(missingBand.ok, true);
if (missingBand.ok) assert.equal(missingBand.facts.cibilScore.state, "missing");

const zero = validatePersonalLoanAnswers({
  ...base,
  existingMonthlyEmi: "0",
  repaymentHistory: "no_existing_loans",
}, "complete");
assert.equal(zero.ok, true);
if (zero.ok) {
  assert.equal(zero.firstTimeBorrower, true);
  assert.equal(zero.facts.repaymentHistory.state, "not_applicable");
  assert.equal(zero.facts.existingMonthlyObligations.value, "0.00");
}

const contradicted = validatePersonalLoanAnswers({
  ...base,
  existingMonthlyEmi: "10000",
  repaymentHistory: "no_existing_loans",
}, "partial");
assert.equal(contradicted.ok, false);
if (!contradicted.ok) assert.ok(contradicted.errors.includes("FIRST_TIME_CONTRADICTS_EXISTING_EMI"));

const experience = validatePersonalLoanAnswers({
  ...base,
  totalWorkExperienceYears: "4",
  currentOrganisationExperienceYears: "6",
}, "partial");
assert.equal(experience.ok, false);
if (!experience.ok) assert.ok(experience.errors.includes("CURRENT_EXPERIENCE_EXCEEDS_TOTAL"));

const hidden = validatePersonalLoanAnswers({
  ...base,
  repaymentHistory: "all_on_time",
  delayedEmiCount: "2",
}, "partial");
assert.equal(hidden.ok, false);
const cleared = clearPersonalLoanConditionalAnswers({
  ...base,
  repaymentHistory: "all_on_time",
  delayedEmiCount: "2",
});
assert.equal(cleared.delayedEmiCount, undefined);
const visibleDelay = validatePersonalLoanAnswers({
  ...base,
  repaymentHistory: "occasional",
  delayedEmiCount: "2",
}, "complete");
assert.equal(visibleDelay.ok, true);

const outside = executePersonalLoanJourney({
  answers: { ...base, fundingRequirement: "250000" },
  programmes: personalLoanLocalProgrammes(),
});
assert.ok(outside.errors.includes("OUTSIDE_PUBLIC_DISCOVERY_RANGE"));
assert.equal(outside.assessments.length, 0);
assert.equal(outside.recommendations.assistedOffer, null);
assert.equal(outside.recommendations.cards.length, 0);

const restricted = structuredClone(personalLoanLocalProgrammes()[0]!);
restricted.programme.additionalEligibilityFilters = {
  version: 1,
  root: {
    kind: "group",
    id: "residence",
    combinator: "AND",
    children: [
      { kind: "predicate", id: "home", fieldId: "residenceClassification", operator: "EQUALS", value: "self_owned" },
      { kind: "predicate", id: "delay", fieldId: "delayedEmiCount", operator: "LESS_THAN_OR_EQUAL", value: 1 },
    ],
  },
};
const residenceFail = executePersonalLoanJourney({
  answers: { ...base, repaymentHistory: "occasional", delayedEmiCount: "2" },
  programmes: [restricted],
});
assert.equal(residenceFail.errors.length, 0);
assert.ok(residenceFail.assessments[0]?.policies.some((row) => row.reason === "residenceClassification" && row.verdict === "fail"));
assert.ok(residenceFail.assessments[0]?.policies.some((row) => row.reason === "delayedEmiCount" && row.verdict === "fail"));
assert.notEqual(residenceFail.recommendations.cards[0]?.offerCaption, "Eligible recommendation");

const unrestricted = executePersonalLoanJourney({ answers: base, programmes: personalLoanLocalProgrammes() });
assert.equal(unrestricted.assessments[0]?.policies.some((row) => row.id.startsWith("filter:")), false);

const none = executePersonalLoanJourney({ answers: base, programmes: [] });
assert.equal(none.recommendations.cards.length, 0);
assert.equal(none.recommendations.assistedOffer?.headline, "Assisted offer");

console.log("PERSONAL_LOAN_JOURNEY: PASS");
