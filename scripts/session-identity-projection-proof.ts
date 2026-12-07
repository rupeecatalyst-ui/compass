/**
 * Common assessment identity projection.
 * Session identity wins. Missing identity is not invented.
 * Home Loan and Home Loan BT inputs without identity fields stay unchanged.
 */
import assert from "node:assert/strict";
import { projectAuthenticatedSessionIdentity } from "@/lib/compass-customer-gateway/customer-identity";
import { executeEducationLoanJourney } from "@/lib/governed-customer-questionnaire/education-loan-execute";
import { educationLoanJourneyDraft } from "@/lib/governed-customer-questionnaire/education-loan-draft";
import { personalLoanJourneyDraft } from "@/lib/governed-customer-questionnaire/personal-loan-draft";
import { lapJourneyDraft } from "@/lib/governed-customer-questionnaire/lap-draft";
import { unsecuredBusinessLoanJourneyDraft } from "@/lib/governed-customer-questionnaire/unsecured-business-loan-draft";
import { workingCapitalJourneyDraft } from "@/lib/governed-customer-questionnaire/working-capital-draft";
import { validatePersonalLoanAnswers } from "@/lib/governed-customer-questionnaire/personal-loan-answers";
import { validateLapAnswers } from "@/lib/governed-customer-questionnaire/lap-answers";
import { validateUnsecuredBusinessLoanAnswers } from "@/lib/governed-customer-questionnaire/unsecured-business-loan-answers";
import { unsecuredBusinessLoanLocalProgrammes } from "@/lib/governed-customer-questionnaire/unsecured-business-loan-fixtures";

const identityFields = [
  { fieldId: "mobile", purpose: "identity" },
  { fieldId: "displayName", purpose: "identity" },
] as const;

const session = { mobile: "9876543210", displayName: "Meera Iyer" };
const other = { mobile: "9123456780", displayName: "Arun Shah" };

for (const draft of [
  personalLoanJourneyDraft(),
  lapJourneyDraft(),
  unsecuredBusinessLoanJourneyDraft(),
  educationLoanJourneyDraft(),
  workingCapitalJourneyDraft(),
]) {
  assert.equal(draft.fields.find((field) => field.fieldId === "mobile")?.purpose, "identity");
  assert.equal(draft.fields.find((field) => field.fieldId === "displayName")?.purpose, "identity");
}

const captured = {
  ageYears: "24",
  residenceCity: "Mumbai",
  residenceAccommodation: "rented",
  employmentType: "salaried",
  organisationType: "private_limited",
  totalWorkExperienceYears: "3",
  currentOrganisationExperienceYears: "2",
  netMonthlySalary: "80000",
  studyLocation: "india",
  courseType: "undergraduate",
  fieldOfStudy: "engineering",
  fundingRequirement: "1200000",
  collateralChoice: "no",
  existingMonthlyEmi: "0",
  cibilBand: "band_750_plus",
  repaymentHistory: "all_on_time",
  mobile: "1111111111",
  displayName: "Forged Customer",
};

const projected = projectAuthenticatedSessionIdentity(captured, session, identityFields);
assert.equal(projected.mobile, "9876543210");
assert.equal(projected.displayName, "Meera Iyer");
const closed = executeEducationLoanJourney({
  answers: projected,
  programmes: [],
});
assert.deepEqual(closed.errors, []);
assert.equal(
  closed.recommendations.message,
  "Education Loan recommendations stay closed until the score-conversion contract is approved.",
);

const omitted = { ...captured };
delete omitted.mobile;
delete omitted.displayName;
const fromSession = projectAuthenticatedSessionIdentity(omitted, session, educationLoanJourneyDraft().fields);
assert.equal(fromSession.mobile, "9876543210");
assert.equal(fromSession.displayName, "Meera Iyer");
assert.deepEqual(executeEducationLoanJourney({ answers: fromSession }).errors, []);

const firstCapture = projectAuthenticatedSessionIdentity(
  { ...omitted, displayName: "Meera Iyer", mobile: "1111111111" },
  { mobile: "9876543210", displayName: "COMPASS Prospect" },
  identityFields,
);
assert.equal(firstCapture.mobile, "9876543210");
assert.equal(firstCapture.displayName, "Meera Iyer");
const stillMissing = projectAuthenticatedSessionIdentity(
  { ...omitted },
  { mobile: "9876543210", displayName: "COMPASS Prospect" },
  identityFields,
);
assert.equal(stillMissing.displayName, undefined);
assert.ok(executeEducationLoanJourney({ answers: stillMissing }).errors.includes("MISSING_REQUIRED"));

const noMobile = projectAuthenticatedSessionIdentity(
  { ...captured },
  { mobile: "", displayName: "Meera Iyer" },
  identityFields,
);
assert.equal(noMobile.mobile, undefined);
assert.ok(executeEducationLoanJourney({ answers: noMobile }).errors.includes("MISSING_REQUIRED"));

const customerA = projectAuthenticatedSessionIdentity({}, session, identityFields);
const customerB = projectAuthenticatedSessionIdentity({}, other, identityFields);
assert.notEqual(customerA.mobile, customerB.mobile);
assert.notEqual(customerA.displayName, customerB.displayName);
customerA.mobile = "0000000000";
assert.equal(customerB.mobile, "9123456780");

for (const validate of [validatePersonalLoanAnswers, validateLapAnswers, validateUnsecuredBusinessLoanAnswers]) {
  const missing = validate({ employmentType: "salaried" }, "complete");
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.ok(missing.errors.includes("MISSING_IDENTITY"));
  const filled = projectAuthenticatedSessionIdentity(
    { employmentType: "salaried", mobile: "1111111111", displayName: "Forged Customer" },
    session,
    identityFields,
  );
  const checked = validate(filled, "complete");
  assert.equal(checked.ok, false);
  if (!checked.ok) assert.equal(checked.errors.includes("MISSING_IDENTITY"), false);
}

const homeLoanInputs = { loanAmount: 2500000, propertyCity: "Mumbai" };
const homeLoanFields = [
  { fieldId: "loanAmount", purpose: "recommendation" },
  { fieldId: "propertyCity", purpose: "recommendation" },
];
assert.equal(
  projectAuthenticatedSessionIdentity(homeLoanInputs, session, homeLoanFields),
  homeLoanInputs,
);

const base = unsecuredBusinessLoanLocalProgrammes()[0]?.programme;
assert.ok(base);
console.log("SESSION_IDENTITY_PROJECTION: PASS");
