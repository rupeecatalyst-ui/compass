/**
 * Read existing Catalyst One SSOTs into the lender credit proposal context.
 * Does not create registries, forms, or intelligence engines.
 * Customer mobile numbers and email addresses are never copied into this pack.
 */

import "server-only";

import { prisma } from "@server/lib/prisma";
import { ecmCompanyService } from "@server/services/ecm/company.service";
import { ecmContactService } from "@server/services/ecm/contact.service";
import { parseLeadInformationLendingExtension } from "@/constants/lead-information-workspace";
import { readOpportunityParticipantsFromExtension } from "@/lib/lead-opportunity-journey/opportunity-loan-structure";
import { redactCustomerContactPiiForAiContext } from "@/lib/chanakya-enterprise-read-context/redact-pii";
import type { ChanakyaCreditProposalStreamRequest } from "@/types/chanakya-credit-proposal";
import type { EcmContact } from "@/types/enterprise-contact-master";
import type { EcmCompany } from "@/types/enterprise-company-master";
import type { LoanParticipant } from "@/types/loan-participant";

import {
  CREDIT_WORKBENCH_STATED_KEY,
  mergeCreditWorkbenchStatedIntoLendingExtension,
  sanitizeWorkbenchStated,
} from "./workbench-stated";

export { CREDIT_WORKBENCH_STATED_KEY, mergeCreditWorkbenchStatedIntoLendingExtension };

export type ProposalFactSourceClass =
  | "customer_declared"
  | "employee_entered"
  | "document_verified"
  | "governed_calculation";

export type EnterpriseProposalFact = {
  id: string;
  label: string;
  value: string;
  sourceClass: ProposalFactSourceClass;
  sourceLabel: string;
};

export type EnterpriseProposalParticipant = {
  role: string;
  name: string;
  relationship: string | null;
  constitution: string | null;
  employmentType: string | null;
  isPropertyOwner: boolean | null;
  ownershipPercentage: number | null;
};

export type EnterpriseProposalContext = {
  facts: EnterpriseProposalFact[];
  participants: EnterpriseProposalParticipant[];
  workbenchStated: NonNullable<ChanakyaCreditProposalStreamRequest["stated"]>;
  mergedStated: NonNullable<ChanakyaCreditProposalStreamRequest["stated"]>;
  remarks: string | null;
  approxCibilScore: string | null;
};

export type EnterpriseSourceConflict = {
  field: string;
  message: string;
};

function present(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const text = String(value).trim();
  return text ? text : null;
}

function moneyText(value: unknown): string | null {
  if (value == null || value === "") return null;
  const amount = typeof value === "number" ? value : Number(String(value).replace(/,/g, ""));
  if (!Number.isFinite(amount)) return present(value);
  return String(amount);
}

function pushFact(
  facts: EnterpriseProposalFact[],
  id: string,
  label: string,
  raw: unknown,
  sourceClass: ProposalFactSourceClass,
  sourceLabel: string,
) {
  const value = present(raw);
  if (!value) return;
  facts.push({ id, label, value, sourceClass, sourceLabel });
}

export function sanitizeProposalStated(
  raw: unknown,
): NonNullable<ChanakyaCreditProposalStreamRequest["stated"]> {
  return sanitizeWorkbenchStated(raw);
}

export function readPersistedWorkbenchStated(
  lendingExtension: unknown,
): NonNullable<ChanakyaCreditProposalStreamRequest["stated"]> {
  if (!lendingExtension || typeof lendingExtension !== "object" || Array.isArray(lendingExtension)) {
    return {};
  }
  return sanitizeProposalStated(
    (lendingExtension as Record<string, unknown>)[CREDIT_WORKBENCH_STATED_KEY],
  );
}

function overlayStated(
  persisted: NonNullable<ChanakyaCreditProposalStreamRequest["stated"]>,
  request: NonNullable<ChanakyaCreditProposalStreamRequest["stated"]>,
): NonNullable<ChanakyaCreditProposalStreamRequest["stated"]> {
  return { ...persisted, ...request };
}

function customerProfile(contact: EcmContact | null): Record<string, string> {
  const profile = contact?.roleProfiles?.customer;
  if (!profile || typeof profile !== "object") return {};
  return profile;
}

function assessmentKnown(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const fact = value as { state?: unknown; value?: unknown };
  if (fact.state !== "known") return null;
  if (fact.value == null) return null;
  if (typeof fact.value === "object") {
    const nested = fact.value as { amount?: unknown; value?: unknown };
    return present(nested.amount ?? nested.value ?? fact.value);
  }
  return present(fact.value);
}

function readAssessmentSection(factsJson: unknown, section: string): Record<string, unknown> {
  if (!factsJson || typeof factsJson !== "object" || Array.isArray(factsJson)) return {};
  const row = (factsJson as Record<string, unknown>)[section];
  if (!row || typeof row !== "object" || Array.isArray(row)) return {};
  return row as Record<string, unknown>;
}

function compassAnswer(answers: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = present(answers[key]);
    if (value) return value;
  }
  return null;
}

async function loadContactSafe(contactId: string | null): Promise<EcmContact | null> {
  if (!contactId) return null;
  try {
    const contact = await ecmContactService.getById(contactId);
    return contact ? (redactCustomerContactPiiForAiContext(contact) as EcmContact) : null;
  } catch {
    return null;
  }
}

async function loadCompanySafe(companyId: string | null): Promise<EcmCompany | null> {
  if (!companyId) return null;
  try {
    const company = await ecmCompanyService.getById(companyId);
    return company ? (redactCustomerContactPiiForAiContext(company) as EcmCompany) : null;
  } catch {
    return null;
  }
}

function participantSafe(
  participant: LoanParticipant,
  contact: EcmContact | null,
): EnterpriseProposalParticipant | null {
  const name = present(participant.name) || present(contact?.name);
  if (!name) return null;
  const profile = customerProfile(contact);
  return {
    role: present(participant.role) || "other",
    name,
    relationship: present(participant.relationship),
    constitution: present(participant.constitution),
    employmentType: present(contact?.employmentType) || present(profile.employmentType),
    isPropertyOwner: participant.isPropertyOwner === true ? true : participant.isPropertyOwner === false ? false : null,
    ownershipPercentage:
      typeof participant.ownershipPercentage === "number" && Number.isFinite(participant.ownershipPercentage)
        ? participant.ownershipPercentage
        : null,
  };
}

export async function loadEnterpriseProposalSources(input: {
  opportunity: Record<string, unknown>;
  requestStated?: ChanakyaCreditProposalStreamRequest["stated"];
}): Promise<EnterpriseProposalContext> {
  const opp = input.opportunity;
  const facts: EnterpriseProposalFact[] = [];
  const lending = parseLeadInformationLendingExtension(opp.lendingExtension);
  const persistedStated = readPersistedWorkbenchStated(opp.lendingExtension);
  const requestStated = sanitizeProposalStated(input.requestStated ?? {});
  const workbenchStated = overlayStated(persistedStated, requestStated);

  pushFact(facts, "opp.number", "Opportunity number", opp.opportunityNumber, "employee_entered", "Opportunity Registry");
  pushFact(facts, "opp.borrower", "Borrower", opp.primaryContactName || opp.companyName, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.product", "Product", opp.productLabel || opp.productCode, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.amount", "Required amount", moneyText(opp.requestedAmount), "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.tenure", "Requested tenure (months)", opp.requestedTenureMonths, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.employment", "Employment type", opp.employmentTypeCode, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.city", "City", opp.cityLabel, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.state", "State", opp.stateLabel, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.age", "Borrower age (years)", opp.borrowerAgeYears, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.constitution", "Legal constitution", opp.borrowerLegalConstitution, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.residency", "Residency", opp.residency, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.income", "Monthly income", moneyText(opp.monthlyIncomeRupees), "customer_declared", "Opportunity Registry");
  if (opp.existingMonthlyObligationsRupees === 0 || opp.existingMonthlyObligationsRupees === "0") {
    pushFact(facts, "opp.obligations", "Existing monthly obligations", "0", "customer_declared", "Opportunity Registry");
  } else {
    pushFact(
      facts,
      "opp.obligations",
      "Existing monthly obligations",
      moneyText(opp.existingMonthlyObligationsRupees),
      "customer_declared",
      "Opportunity Registry",
    );
  }
  pushFact(facts, "opp.propertyValue", "Property value", moneyText(opp.propertyValueRupees), "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.propertyCategory", "Property category", opp.propertyCategory, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.construction", "Construction status", opp.constructionStatus, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.txnType", "Transaction type", opp.transactionType, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.company", "Company", opp.companyName, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.btRoi", "Current ROI (%)", moneyText(opp.currentRoiPercent), "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.btEmi", "Current home loan EMI", moneyText(opp.currentHomeLoanEmiRupees), "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.btTenure", "Remaining tenure (months)", opp.remainingTenureMonths, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.btStart", "Existing loan start date", opp.loanStartDate, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.btTrack", "Repayment track", opp.repaymentTrack, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.btDelayed", "Delayed EMI count", opp.delayedEmiCount, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.cibil", "Approximate CIBIL", lending.approxCibilScore, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.btInstitution", "Current lending institution", lending.btInstitutionName, "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.btAmount", "Outstanding loan amount", moneyText(lending.btAmount), "customer_declared", "Opportunity Registry");
  pushFact(facts, "opp.remarks", "Transaction remarks", lending.remarks, "employee_entered", "Opportunity Registry");

  const contactId = present(opp.primaryContactId);
  const contact = await loadContactSafe(contactId);
  const profile = customerProfile(contact);
  if (contact) {
    pushFact(facts, "contact.city", "City", contact.city, "customer_declared", "Contact Registry");
    pushFact(facts, "contact.state", "State", contact.state, "customer_declared", "Contact Registry");
    pushFact(facts, "contact.address", "Address", contact.address, "customer_declared", "Contact Registry");
    pushFact(facts, "contact.employment", "Employment type", contact.employmentType, "customer_declared", "Contact Registry");
    pushFact(facts, "contact.employer", "Employer", profile.employerName, "customer_declared", "Contact Registry");
    pushFact(facts, "contact.designation", "Designation", profile.designation, "customer_declared", "Contact Registry");
    pushFact(facts, "contact.businessName", "Business name", profile.businessName, "customer_declared", "Contact Registry");
    pushFact(facts, "contact.industry", "Industry", profile.industry, "customer_declared", "Contact Registry");
    pushFact(facts, "contact.nature", "Nature of business", profile.natureOfBusiness, "customer_declared", "Contact Registry");
    pushFact(facts, "contact.vintage", "Years in business", profile.yearsInBusiness, "customer_declared", "Contact Registry");
    pushFact(facts, "contact.turnover", "Annual turnover", profile.annualTurnover, "customer_declared", "Contact Registry");
  }

  const company = await loadCompanySafe(present(opp.companyId));
  if (company) {
    pushFact(facts, "company.name", "Company", company.companyName, "customer_declared", "Company Registry");
    pushFact(facts, "company.constitution", "Constitution", company.constitution, "customer_declared", "Company Registry");
    pushFact(facts, "company.industry", "Industry", company.industry, "customer_declared", "Company Registry");
    pushFact(facts, "company.nature", "Nature of business", company.natureOfBusiness, "customer_declared", "Company Registry");
    pushFact(facts, "company.vintage", "Years in business", company.yearsInBusiness, "customer_declared", "Company Registry");
    pushFact(facts, "company.turnover", "Annual turnover", company.annualTurnover, "customer_declared", "Company Registry");
    pushFact(facts, "company.profit", "Approximate net profit", company.approximateNetProfit, "customer_declared", "Company Registry");
    pushFact(facts, "company.employees", "Employee strength", company.employeeStrength, "customer_declared", "Company Registry");
  }

  for (const [key, label] of [
    ["statedIncomeMonthly", "Stated monthly income"],
    ["statedObligations", "Stated obligations"],
    ["statedTurnover", "Stated turnover"],
    ["statedBusinessVintage", "Stated business vintage"],
    ["statedNatureOfBusiness", "Nature of business"],
    ["statedConstitution", "Business constitution"],
    ["statedPropertyType", "Stated property type"],
    ["statedPropertyValue", "Stated property value"],
    ["statedPropertyLocation", "Stated property location"],
    ["notes", "Credit Workbench notes"],
  ] as const) {
    pushFact(facts, `cw.${key}`, label, workbenchStated[key], "employee_entered", "Credit Workbench");
  }

  const opportunityId = present(opp.id);
  const organizationId = present(opp.organizationId);
  if (opportunityId && organizationId) {
    try {
      const assessment = await prisma.enterpriseOpportunityAssessment.findUnique({
        where: { opportunityId },
      });
      if (assessment && assessment.organizationId === organizationId) {
        const draft = assessment.draftFactsJson;
        const borrower = readAssessmentSection(draft, "borrower");
        const income = readAssessmentSection(draft, "incomeAndObligations");
        const property = readAssessmentSection(draft, "property");
        const cibil = readAssessmentSection(draft, "cibil");
        const bt = readAssessmentSection(draft, "balanceTransfer");
        const se = readAssessmentSection(draft, "selfEmployedEvidence");
        const co = readAssessmentSection(draft, "coApplicant");
        pushFact(facts, "assess.residency", "Residency", assessmentKnown(borrower.residency), "customer_declared", "Saarathi assessment");
        pushFact(facts, "assess.age", "Borrower age (years)", assessmentKnown(borrower.ageYears), "customer_declared", "Saarathi assessment");
        pushFact(facts, "assess.income", "Monthly income", assessmentKnown(income.monthlyIncome), "customer_declared", "Saarathi assessment");
        pushFact(facts, "assess.obligations", "Existing monthly obligations", assessmentKnown(income.existingMonthlyObligations), "customer_declared", "Saarathi assessment");
        pushFact(facts, "assess.tenure", "Requested tenure (months)", assessmentKnown(income.requestedTenureMonths), "customer_declared", "Saarathi assessment");
        pushFact(facts, "assess.propertyValue", "Property value", assessmentKnown(property.propertyValue), "customer_declared", "Saarathi assessment");
        pushFact(facts, "assess.propertyCategory", "Property category", assessmentKnown(property.propertyCategory), "customer_declared", "Saarathi assessment");
        pushFact(facts, "assess.propertyCity", "Property city", assessmentKnown(property.propertyCity), "customer_declared", "Saarathi assessment");
        pushFact(facts, "assess.cibil", "CIBIL", assessmentKnown(cibil.exactScore) || assessmentKnown(cibil.expectedBand), "customer_declared", "Saarathi assessment");
        pushFact(facts, "assess.btLender", "Current lending institution", assessmentKnown(bt.existingLenderInstitution), "customer_declared", "Saarathi assessment");
        pushFact(facts, "assess.btEmi", "Current home loan EMI", assessmentKnown(bt.currentHomeLoanEmi), "customer_declared", "Saarathi assessment");
        pushFact(facts, "assess.turnover", "Turnover", assessmentKnown(se.turnover), "customer_declared", "Saarathi assessment");
        pushFact(facts, "assess.profit", "Profit", assessmentKnown(se.profit), "customer_declared", "Saarathi assessment");
        pushFact(facts, "assess.coName", "Co-applicant", assessmentKnown(co.participantRef), "customer_declared", "Saarathi assessment");
        pushFact(facts, "assess.coIncome", "Co-applicant income", assessmentKnown(co.contributedIncome), "customer_declared", "Saarathi assessment");
      }
    } catch {
      /* assessment table may be absent in older isolated snapshots */
    }

    try {
      const compass = await prisma.compassHomeLoanAssessment.findUnique({
        where: { opportunityId },
      });
      if (compass && compass.organizationId === organizationId) {
        const answers =
          compass.normalisedAnswersJson &&
          typeof compass.normalisedAnswersJson === "object" &&
          !Array.isArray(compass.normalisedAnswersJson)
            ? (compass.normalisedAnswersJson as Record<string, unknown>)
            : {};
        pushFact(facts, "compass.income", "Monthly income", compassAnswer(answers, ["monthlyIncome", "monthlyIncomeLabel"]), "customer_declared", "Saarathi assessment");
        pushFact(facts, "compass.obligations", "Existing monthly obligations", compassAnswer(answers, ["existingMonthlyObligations", "existingEmi"]), "customer_declared", "Saarathi assessment");
        pushFact(facts, "compass.propertyValue", "Property value", compassAnswer(answers, ["propertyValue", "propertyValueLabel"]), "customer_declared", "Saarathi assessment");
        pushFact(facts, "compass.propertyCity", "Property city", compassAnswer(answers, ["propertyCity", "city"]), "customer_declared", "Saarathi assessment");
        pushFact(facts, "compass.purpose", "Purpose", compassAnswer(answers, ["loanPurpose"]), "customer_declared", "Saarathi assessment");
        pushFact(facts, "compass.coIncome", "Co-applicant income", compassAnswer(answers, ["coApplicantIncome"]), "customer_declared", "Saarathi assessment");
        pushFact(facts, "compass.coRelation", "Co-applicant relationship", compassAnswer(answers, ["coApplicantRelationship"]), "customer_declared", "Saarathi assessment");
      }
    } catch {
      /* COMPASS assessment is optional */
    }
  }

  const storedParticipants = readOpportunityParticipantsFromExtension(opp.lendingExtension);
  const participants: EnterpriseProposalParticipant[] = [];
  for (const participant of storedParticipants) {
    if (participant.status === "inactive") continue;
    if (participant.role === "primary_applicant") continue;
    const related =
      participant.entityType === "individual" ? await loadContactSafe(participant.entityId) : null;
    const safe = participantSafe(participant, related);
    if (safe) participants.push(safe);
  }
  if (participants.length) {
    pushFact(
      facts,
      "opp.participants",
      "Co-applicants / other participants",
      participants
        .map((row) => [row.role.replace(/_/g, " "), row.name, row.relationship].filter(Boolean).join(" · "))
        .join("; "),
      "employee_entered",
      "Opportunity Registry",
    );
  }

  const mergedStated: NonNullable<ChanakyaCreditProposalStreamRequest["stated"]> = {
    statedIncomeMonthly:
      workbenchStated.statedIncomeMonthly ||
      moneyText(opp.monthlyIncomeRupees) ||
      undefined,
    statedObligations:
      workbenchStated.statedObligations ||
      (opp.existingMonthlyObligationsRupees === 0 || opp.existingMonthlyObligationsRupees === "0"
        ? "0"
        : moneyText(opp.existingMonthlyObligationsRupees) || undefined),
    statedTurnover:
      workbenchStated.statedTurnover ||
      present(company?.annualTurnover) ||
      present(profile.annualTurnover) ||
      undefined,
    statedBusinessVintage:
      workbenchStated.statedBusinessVintage ||
      present(company?.yearsInBusiness) ||
      present(profile.yearsInBusiness) ||
      undefined,
    statedNatureOfBusiness:
      workbenchStated.statedNatureOfBusiness ||
      present(company?.natureOfBusiness) ||
      present(profile.natureOfBusiness) ||
      undefined,
    statedConstitution:
      workbenchStated.statedConstitution ||
      present(opp.borrowerLegalConstitution) ||
      present(company?.constitution) ||
      undefined,
    statedPropertyType:
      workbenchStated.statedPropertyType ||
      present(opp.propertyCategory) ||
      undefined,
    statedPropertyValue:
      workbenchStated.statedPropertyValue ||
      moneyText(opp.propertyValueRupees) ||
      undefined,
    statedPropertyLocation:
      workbenchStated.statedPropertyLocation ||
      present(opp.cityLabel) ||
      present(contact?.city) ||
      undefined,
    notes: workbenchStated.notes,
  };

  return {
    facts,
    participants,
    workbenchStated,
    mergedStated,
    remarks: present(lending.remarks),
    approxCibilScore: present(lending.approxCibilScore),
  };
}

export function enterpriseFact(
  facts: EnterpriseProposalFact[] | undefined,
  ids: string[],
): EnterpriseProposalFact | null {
  if (!facts?.length) return null;
  for (const id of ids) {
    const hit = facts.find((row) => row.id === id && present(row.value));
    if (hit) return hit;
  }
  return null;
}

export function parseComparableAmount(value: string | null | undefined): number | null {
  if (!value) return null;
  const digits = value.replace(/,/g, "").replace(/[^\d.]/g, "");
  const amount = Number(digits);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export function amountsConflict(left: string | null | undefined, right: string | null | undefined): boolean {
  const a = parseComparableAmount(left);
  const b = parseComparableAmount(right);
  if (a == null || b == null) return false;
  if (a === 0 && b === 0) return false;
  if (a === 0 || b === 0) return true;
  const ratio = Math.min(a, b) / Math.max(a, b);
  return ratio < 0.98;
}

function normalizeName(value: string | null | undefined): string | null {
  const text = present(value);
  return text ? text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() : null;
}

export function detectEnterpriseSourceConflicts(input: {
  facts: EnterpriseProposalFact[];
  documentFacts: Array<{ key: string; value: string; label: string; documentName: string }>;
}): EnterpriseSourceConflict[] {
  const conflicts: EnterpriseSourceConflict[] = [];
  const fact = (id: string) => enterpriseFact(input.facts, [id])?.value ?? null;
  const doc = (keys: string[]) =>
    input.documentFacts.find((row) => keys.includes(row.key) && present(row.value)) ?? null;

  const incomeSources = [
    { label: "Opportunity Registry", value: fact("opp.income") },
    { label: "Credit Workbench", value: fact("cw.statedIncomeMonthly") },
    { label: "Saarathi assessment", value: fact("assess.income") || fact("compass.income") },
    {
      label: "Salary evidence",
      value: doc(["gross_salary", "monthly_salary_credit", "net_salary"])?.value ?? null,
    },
  ].filter((row) => present(row.value));
  for (let i = 0; i < incomeSources.length; i += 1) {
    for (let j = i + 1; j < incomeSources.length; j += 1) {
      if (amountsConflict(incomeSources[i]!.value, incomeSources[j]!.value)) {
        conflicts.push({
          field: "income",
          message: `Monthly income differs between ${incomeSources[i]!.label} (${incomeSources[i]!.value}) and ${incomeSources[j]!.label} (${incomeSources[j]!.value}). Reconcile before lender submission.`,
        });
      }
    }
  }

  const obligationSources = [
    { label: "Opportunity Registry", value: fact("opp.obligations") },
    { label: "Credit Workbench", value: fact("cw.statedObligations") },
    { label: "Saarathi assessment", value: fact("assess.obligations") || fact("compass.obligations") },
    { label: "Document evidence", value: doc(["existing_emi"])?.value ?? null },
  ].filter((row) => row.value != null && row.value !== "");
  for (let i = 0; i < obligationSources.length; i += 1) {
    for (let j = i + 1; j < obligationSources.length; j += 1) {
      if (amountsConflict(obligationSources[i]!.value, obligationSources[j]!.value)) {
        conflicts.push({
          field: "obligations",
          message: `Existing obligations differ between ${obligationSources[i]!.label} (${obligationSources[i]!.value}) and ${obligationSources[j]!.label} (${obligationSources[j]!.value}). Reconcile before lender submission.`,
        });
      }
    }
  }

  const declaredTurnover = [
    { label: "Company Registry", value: fact("company.turnover") },
    { label: "Contact Registry", value: fact("contact.turnover") },
    { label: "Credit Workbench", value: fact("cw.statedTurnover") },
    { label: "Saarathi assessment", value: fact("assess.turnover") },
  ].filter((row) => present(row.value));
  const documentedTurnover = [
    { label: "GST evidence", value: doc(["gst_taxable_turnover"])?.value ?? null },
    { label: "Financial statements", value: doc(["revenue"])?.value ?? null },
  ].filter((row) => present(row.value));
  for (let i = 0; i < declaredTurnover.length; i += 1) {
    for (let j = i + 1; j < declaredTurnover.length; j += 1) {
      if (amountsConflict(declaredTurnover[i]!.value, declaredTurnover[j]!.value)) {
        conflicts.push({
          field: "turnover",
          message: `Turnover differs between ${declaredTurnover[i]!.label} (${declaredTurnover[i]!.value}) and ${declaredTurnover[j]!.label} (${declaredTurnover[j]!.value}). Reconcile before lender submission.`,
        });
      }
    }
  }
  for (const declared of declaredTurnover) {
    for (const documented of documentedTurnover) {
      if (amountsConflict(declared.value, documented.value)) {
        conflicts.push({
          field: "turnover",
          message: `Turnover differs between ${declared.label} (${declared.value}) and ${documented.label} (${documented.value}). Reconcile before lender submission.`,
        });
      }
    }
  }

  const propertySources = [
    { label: "Opportunity Registry", value: fact("opp.propertyValue") },
    { label: "Credit Workbench", value: fact("cw.statedPropertyValue") },
    { label: "Saarathi assessment", value: fact("assess.propertyValue") || fact("compass.propertyValue") },
  ].filter((row) => present(row.value));
  for (let i = 0; i < propertySources.length; i += 1) {
    for (let j = i + 1; j < propertySources.length; j += 1) {
      if (amountsConflict(propertySources[i]!.value, propertySources[j]!.value)) {
        conflicts.push({
          field: "property",
          message: `Property value differs between ${propertySources[i]!.label} (${propertySources[i]!.value}) and ${propertySources[j]!.label} (${propertySources[j]!.value}). Reconcile before lender submission.`,
        });
      }
    }
  }

  const employerContact = normalizeName(fact("contact.employer"));
  const employerDoc = normalizeName(doc(["employer_name"])?.value);
  if (employerContact && employerDoc && employerContact !== employerDoc && !employerContact.includes(employerDoc) && !employerDoc.includes(employerContact)) {
    conflicts.push({
      field: "employer",
      message: `Employer name differs between Contact Registry (${fact("contact.employer")}) and salary evidence (${doc(["employer_name"])?.value}). Reconcile before lender submission.`,
    });
  }

  const seen = new Set<string>();
  return conflicts.filter((row) => {
    if (seen.has(row.message)) return false;
    seen.add(row.message);
    return true;
  });
}

export function sourceClassLabel(sourceClass: ProposalFactSourceClass): string {
  if (sourceClass === "customer_declared") return "Customer declared";
  if (sourceClass === "employee_entered") return "Employee entered";
  if (sourceClass === "document_verified") return "Document verified";
  return "Governed calculation";
}
