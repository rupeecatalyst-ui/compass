/**
 * Dynamic lender-facing credit proposal refinement.
 * Reuses Chanakya compose output and Opportunity / document evidence.
 * Omits empty or irrelevant sections. Internal assessment stays employee-only.
 */

import { formatINR } from "@/lib/format-currency";
import type { ChanakyaCreditProposalContextPack } from "@/lib/chanakya-credit-proposal/gather-context";
import type {
  ChanakyaCreditProposalDraft,
  ChanakyaCreditProposalInternalAssessment,
  ChanakyaCreditProposalSection,
  ChanakyaCreditProposalSectionId,
} from "@/types/chanakya-credit-proposal";
import type { CreditProposalSourceDocumentRef } from "@/types/credit-proposal-workspace";
import {
  enterpriseFact,
  sourceClassLabel,
} from "@/lib/credit-proposal-workspace/enterprise-proposal-context";

const UNAVAILABLE_RE =
  /information was not available|not available in (?:the )?documents reviewed|not available in catalyst one|not specified|largely incomplete|could not be performed|were not computed|not captured on the transaction/i;

const LENDER_DISCLAIMER =
  "This proposal is prepared from information and documents made available for lender review. The lender should independently verify all figures, identity, income, obligations, and security before any credit decision.";

type FactRow = {
  key: string;
  label: string;
  value: string;
  periodLabel: string | null;
  documentName: string;
};

function present(value: string | null | undefined): string | null {
  const text = value?.trim() ?? "";
  if (!text) return null;
  if (/^not specified$/i.test(text) || /^not selected$/i.test(text)) return null;
  if (UNAVAILABLE_RE.test(text) && text.length < 80) return null;
  return text;
}

function moneyFromText(value: string | null | undefined): string | null {
  const raw = present(value);
  if (!raw) return null;
  const digits = raw.replace(/[^\d.]/g, "");
  const amount = Number(digits);
  if (Number.isFinite(amount) && amount > 0 && !/[a-z]/i.test(raw.replace(/inr|rs\.?/gi, ""))) {
    return formatINR(amount);
  }
  return raw;
}

function classifyEmployment(code: string | null | undefined): "salaried" | "self_employed" | "unknown" {
  const value = (code || "").toLowerCase();
  if (!value) return "unknown";
  if (/self[-\s]?employ|business|professional/.test(value)) return "self_employed";
  if (/salaried|salary|nri/.test(value)) return "salaried";
  return "unknown";
}

function classifySecurity(ctx: ChanakyaCreditProposalContextPack): "secured" | "unsecured" | "unknown" {
  const lending = (ctx.lendingType || "").toLowerCase();
  if (lending.includes("unsecured")) return "unsecured";
  if (lending.includes("secured")) return "secured";
  const product = `${ctx.productCode || ""} ${ctx.productName}`.toLowerCase();
  if (/personal|education|consumer|unsecured|credit.?card/.test(product)) return "unsecured";
  if (/home|housing|lap|mortgage|property|loan against|secured|commercial purchase/.test(product)) {
    return "secured";
  }
  return "unknown";
}

function factsFrom(ctx: ChanakyaCreditProposalContextPack): FactRow[] {
  return (ctx.documentIntelligence.structuredFacts ?? []).map((fact) => ({
    key: fact.key,
    label: fact.label,
    value: fact.value,
    periodLabel: fact.periodLabel ?? null,
    documentName: fact.provenance.displayName,
  }));
}

function factsMatching(facts: FactRow[], keys: string[]): FactRow[] {
  return facts.filter((fact) => keys.includes(fact.key) && present(fact.value));
}

function hasSalaryEvidence(ctx: ChanakyaCreditProposalContextPack, facts: FactRow[]): boolean {
  if (factsMatching(facts, ["employer_name", "gross_salary", "net_salary", "monthly_salary_credit"]).length) {
    return true;
  }
  return ctx.documents.some((doc) => /salary|payslip|form\s*16/i.test(`${doc.name} ${doc.typeRef}`));
}

function hasBusinessEvidence(ctx: ChanakyaCreditProposalContextPack, facts: FactRow[]): boolean {
  if (
    present(ctx.stated.statedTurnover) ||
    present(ctx.stated.statedNatureOfBusiness) ||
    present(ctx.companyName) ||
    factsMatching(facts, ["declared_income", "gst_taxable_turnover", "revenue"]).length
  ) {
    return true;
  }
  return (
    ctx.creditIntelligence.financialProfile.years.length > 0 ||
    ctx.creditIntelligence.gstAnalysis.returns.length > 0 ||
    factsMatching(facts, ["gst_taxable_turnover", "revenue", "pat", "declared_income"]).length > 0
  );
}

function excerptValue(excerpts: string[], pattern: RegExp): string | null {
  for (const excerpt of excerpts) {
    const match = excerpt.match(pattern);
    if (match?.[1]) return present(match[1]);
  }
  return null;
}

function titleCase(value: string | null): string | null {
  if (!value) return null;
  return value.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function hasBankingEvidence(ctx: ChanakyaCreditProposalContextPack): boolean {
  return ctx.creditIntelligence.bankingAnalysis.availability !== "NOT_AVAILABLE";
}

function hasObligationEvidence(ctx: ChanakyaCreditProposalContextPack, facts: FactRow[]): boolean {
  return Boolean(
    present(ctx.stated.statedObligations) ||
      ctx.stated.statedObligations === "0" ||
      enterpriseFact(ctx.enterpriseContext?.facts, ["opp.obligations", "cw.statedObligations"]) ||
      factsMatching(facts, ["existing_emi"]).length,
  );
}

function hasPropertyEvidence(ctx: ChanakyaCreditProposalContextPack): boolean {
  return Boolean(
    present(ctx.stated.statedPropertyType) ||
      present(ctx.stated.statedPropertyValue) ||
      present(ctx.stated.statedPropertyLocation) ||
      enterpriseFact(ctx.enterpriseContext?.facts, [
        "opp.propertyValue",
        "opp.propertyCategory",
        "cw.statedPropertyValue",
      ]) ||
      ctx.creditIntelligence.propertyAnalysis.availability !== "NOT_AVAILABLE" ||
      ctx.documents.some((doc) => /property|sale\s*agreement|title|valuation|collateral/i.test(`${doc.name} ${doc.typeRef}`)),
  );
}

function kv(label: string, value: string | null): string | null {
  return value ? `- **${label}:** ${value}` : null;
}

function sourcedKv(
  ctx: ChanakyaCreditProposalContextPack,
  label: string,
  ids: string[],
): string | null {
  const fact = enterpriseFact(ctx.enterpriseContext?.facts, ids);
  if (!fact) return null;
  return kv(label, `${fact.value} (${sourceClassLabel(fact.sourceClass)} · ${fact.sourceLabel})`);
}

function conflicted(ctx: ChanakyaCreditProposalContextPack, field: string): boolean {
  return (ctx.sourceConflicts ?? []).some((row) => row.field === field);
}

function table(headers: string[], rows: string[][]): string {
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
  ].join("\n");
}

function section(
  id: ChanakyaCreditProposalSectionId,
  title: string,
  lines: Array<string | null>,
  evidenceSources: ChanakyaCreditProposalSection["evidenceSources"],
): ChanakyaCreditProposalSection | null {
  const body = lines.filter((line): line is string => Boolean(line && line.trim())).join("\n");
  if (!body.trim()) return null;
  if (UNAVAILABLE_RE.test(body) && body.split("\n").filter((line) => line.trim()).length <= 2) {
    return null;
  }
  return { id, title, body, evidenceSources, included: true };
}

function assemble(sections: ChanakyaCreditProposalSection[]): string {
  return sections.map((row) => `## ${row.title}\n\n${row.body}`).join("\n\n");
}

export function buildInternalCreditAssessment(input: {
  ctx: ChanakyaCreditProposalContextPack;
  sourceDocuments: CreditProposalSourceDocumentRef[];
}): ChanakyaCreditProposalInternalAssessment {
  const { ctx, sourceDocuments } = input;
  const facts = factsFrom(ctx);
  const employment = classifyEmployment(ctx.employmentType);
  const security = classifySecurity(ctx);
  const salaryEvidence = hasSalaryEvidence(ctx, facts);
  const inconsistencies: string[] = [];

  if (employment === "self_employed" && salaryEvidence) {
    inconsistencies.push(
      "Opportunity is classified as self-employed, but salary-slip or salary-credit evidence is present. Do not treat salary as business income, and do not assume a revised employment classification until an employee confirms the borrower profile.",
    );
  }
  if (employment === "salaried" && hasBusinessEvidence(ctx, facts) && !salaryEvidence) {
    inconsistencies.push(
      "Opportunity is classified as salaried, but business or turnover evidence is present without salary evidence. Confirm the income profile before lender submission.",
    );
  }
  for (const conflict of ctx.sourceConflicts ?? []) {
    inconsistencies.push(conflict.message);
  }

  const missingDocuments = ctx.intelligence.recommendations
    .filter((row) => row.id !== "edie_extraction")
    .filter((row) => {
      if (row.id === "income_evidence" || row.id === "salary" || row.categoryHint === "salary") {
        return employment !== "self_employed" && !salaryEvidence;
      }
      if (row.categoryHint === "gst") {
        return !factsMatching(facts, ["gst_taxable_turnover", "gstin"]).length &&
          !ctx.documents.some((doc) => /gst/i.test(`${doc.name} ${doc.typeRef}`));
      }
      if (row.categoryHint === "banking") {
        return !hasBankingEvidence(ctx) &&
          !ctx.documents.some((doc) => /bank/i.test(`${doc.name} ${doc.typeRef}`));
      }
      if (row.categoryHint === "financial_statements") {
        const financialsOnFile = ctx.documents.some((doc) =>
          /financ|profit|p\s*&\s*l|balance\s*sheet/i.test(`${doc.name} ${doc.typeRef}`),
        );
        return (
          !financialsOnFile &&
          ctx.creditIntelligence.financialProfile.years.length === 0 &&
          !factsMatching(facts, ["revenue", "pat"]).length
        );
      }
      if (row.categoryHint === "itr") {
        return !factsMatching(facts, ["declared_income"]).length &&
          !ctx.documents.some((doc) => /\bitr\b/i.test(`${doc.name} ${doc.typeRef}`));
      }
      if (row.categoryHint === "property") return !hasPropertyEvidence(ctx);
      return true;
    })
    .map((row) => `${row.title}: ${row.reason}`);

  const unsupported: string[] = [];
  if (!ctx.intelligence.financialEnginesAvailable) {
    unsupported.push(
      "FOIR, DSCR, and LTV were not calculated by a governed ratio engine and must not be stated as computed ratios.",
    );
  }
  if (employment === "self_employed" && salaryEvidence) {
    unsupported.push("Salary figures must not be presented as business turnover or business income.");
  }
  const financialsOnFile = ctx.documents.some((doc) =>
    /financ|profit|p\s*&\s*l|balance\s*sheet/i.test(`${doc.name} ${doc.typeRef}`),
  );
  if (
    financialsOnFile &&
    !factsMatching(facts, ["revenue", "pat"]).length &&
    ctx.creditIntelligence.financialProfile.years.length === 0
  ) {
    unsupported.push(
      "Financial statements are on file, but revenue or profit figures were not extracted and must not be invented.",
    );
  }
  const gstOnFile = ctx.documents.some((doc) => /gst/i.test(`${doc.name} ${doc.typeRef}`));
  if (gstOnFile && !factsMatching(facts, ["gst_taxable_turnover"]).length) {
    unsupported.push(
      "A GST document is on file, but taxable turnover was not extracted and must not be invented.",
    );
  }

  const verification = [
    "Verify borrower identity and KYC against original documents.",
    "Verify income figures against the source documents cited in the internal evidence trail.",
  ];
  if (hasObligationEvidence(ctx, facts)) {
    verification.push("Verify declared obligations and EMI amounts against statements or sanction letters.");
  }
  if (security === "secured" || hasPropertyEvidence(ctx)) {
    verification.push("Verify property title, valuation, and security enforceability where a secured facility is proposed.");
  }
  if (inconsistencies.length) {
    verification.push("Reconcile the flagged source discrepancies before lender submission.");
  }

  const concerns: string[] = [];
  if (inconsistencies.length) concerns.push(...inconsistencies);
  if (ctx.documentIntelligence.documentsRequiringOcr > 0) {
    concerns.push(
      `${ctx.documentIntelligence.documentsRequiringOcr} document(s) require OCR before their content can be relied upon.`,
    );
  }
  if (!present(ctx.purpose)) {
    concerns.push("Loan purpose is not confirmed on the Opportunity Registry.");
  }

  const nextActions = [
    "Review the lender-facing proposal against source documents.",
    ...inconsistencies.map(() => "Confirm borrower classification and income treatment with the customer file."),
    ...missingDocuments.slice(0, 4).map((row) => `Collect or confirm: ${row.split(":")[0]}`),
    "Approve only after employee review. Lender submission remains a separate confirmed action.",
  ];

  const sourceEvidence = facts.slice(0, 24).map((fact) => ({
    label: fact.label,
    value: fact.value,
    source: `Document verified · ${fact.documentName}`,
  }));
  for (const fact of (ctx.enterpriseContext?.facts ?? []).slice(0, 40)) {
    sourceEvidence.push({
      label: fact.label,
      value: fact.value,
      source: `${sourceClassLabel(fact.sourceClass)} · ${fact.sourceLabel}`,
    });
  }
  for (const doc of sourceDocuments.slice(0, 12)) {
    sourceEvidence.push({
      label: doc.displayName,
      value: `${doc.readingStatus}; readable characters ${doc.textCharCount}`,
      source: doc.typeRef,
    });
  }

  const ready = inconsistencies.length === 0;
  return {
    missingDocuments,
    dataInconsistencies: inconsistencies,
    unsupportedFinancialConclusions: unsupported,
    mandatoryVerificationRequirements: verification,
    creditConcerns: concerns,
    recommendedNextActions: nextActions,
    sourceEvidence,
    proposalReadiness: ready ? "ready_for_employee_review" : "not_ready_for_lender_submission",
    readyForLenderSubmission: ready,
    readinessSummary: ready
      ? "Proposal may proceed to employee review and approval. Lender submission still requires explicit confirmation."
      : "Proposal is not ready for lender submission until the internal inconsistencies are resolved.",
  };
}

export function refineLenderFacingProposal(input: {
  ctx: ChanakyaCreditProposalContextPack;
  composed: ChanakyaCreditProposalDraft;
  sourceDocuments: CreditProposalSourceDocumentRef[];
}): ChanakyaCreditProposalDraft {
  const { ctx, composed, sourceDocuments } = input;
  const facts = factsFrom(ctx);
  const excerpts = sourceDocuments.map((doc) => doc.excerpt || "").filter(Boolean);
  const employment = classifyEmployment(ctx.employmentType);
  const security = classifySecurity(ctx);
  const salaryFacts = factsMatching(facts, [
    "employer_name",
    "gross_salary",
    "net_salary",
    "monthly_salary_credit",
  ]);
  const obligationFacts = factsMatching(facts, ["existing_emi"]);
  const amount = ctx.loanAmount > 0 ? formatINR(ctx.loanAmount) : null;
  const borrower = present(ctx.borrowerName);
  const product = present(ctx.productName);
  const purpose = present(ctx.purpose);

  const salaryConflict =
    employment === "self_employed" && hasSalaryEvidence(ctx, facts);

  const sections: ChanakyaCreditProposalSection[] = [];

  const summaryBits = [
    borrower && product && amount
      ? `${borrower} has requested a ${product} facility of ${amount}.`
      : borrower && product
        ? `${borrower} has requested a ${product} facility.`
        : null,
    purpose ? `Stated purpose: ${purpose}.` : null,
    salaryFacts.length && !salaryConflict
      ? "Income evidence includes salary figures extracted from authorised uploaded documents."
      : null,
    !salaryConflict && hasBusinessEvidence(ctx, facts) && employment !== "salaried"
      ? "Business or financial-statement evidence is available for lender review."
      : null,
  ];
  const executive = section(
    "executive_summary",
    "Executive summary",
    summaryBits,
    ["transaction", "documents", "edie_facts"],
  );
  if (executive) sections.push(executive);

  const coApplicantLines = (ctx.enterpriseContext?.participants ?? []).map((row) =>
    kv(
      titleCase(row.role.replace(/_/g, " ")) || "Participant",
      [
        row.name,
        row.relationship,
        row.employmentType,
        row.isPropertyOwner ? "property owner" : null,
        row.ownershipPercentage != null ? `${row.ownershipPercentage}% ownership` : null,
      ]
        .filter(Boolean)
        .join(" · "),
    ),
  );
  const borrowerSection = section(
    "borrower_profile",
    "Borrower profile",
    [
      kv("Borrower", borrower),
      sourcedKv(ctx, "Company", ["company.name", "opp.company", "contact.businessName"]),
      sourcedKv(ctx, "City", ["opp.city", "contact.city"]),
      sourcedKv(ctx, "State", ["opp.state", "contact.state"]),
      sourcedKv(ctx, "Address", ["contact.address"]),
      sourcedKv(ctx, "Age (years)", ["opp.age", "assess.age"]),
      sourcedKv(ctx, "Residency", ["opp.residency", "assess.residency"]),
      sourcedKv(ctx, "Legal constitution", ["opp.constitution", "company.constitution"]),
      kv(
        "Borrower profile",
        employment === "salaried"
          ? "Salaried"
          : employment === "self_employed"
            ? "Self-employed"
            : present(ctx.employmentType),
      ),
      kv("Transaction type", titleCase(present(ctx.transactionType))),
      sourcedKv(ctx, "Approximate CIBIL", ["opp.cibil", "assess.cibil"]),
      ...coApplicantLines,
    ],
    ["transaction"],
  );
  if (borrowerSection) sections.push(borrowerSection);

  if (employment !== "self_employed" && !conflicted(ctx, "employer")) {
    const employerFact = enterpriseFact(ctx.enterpriseContext?.facts, ["contact.employer"]);
    const employerDoc = present(salaryFacts.find((row) => row.key === "employer_name")?.value);
    const employmentSection = section(
      "business_overview",
      "Employment profile",
      [
        kv(
          "Employer",
          employerDoc
            ? `${employerDoc} (Document verified)`
            : employerFact
              ? `${employerFact.value} (${sourceClassLabel(employerFact.sourceClass)} · ${employerFact.sourceLabel})`
              : null,
        ),
        sourcedKv(ctx, "Designation", ["contact.designation"]),
      ],
      ["transaction", "documents", "edie_facts"],
    );
    if (employmentSection) sections.push(employmentSection);
  }

  if (employment === "self_employed" || (employment !== "salaried" && (hasBusinessEvidence(ctx, facts) || present(ctx.companyName)))) {
    const businessSection = section(
      "business_overview",
      "Business profile",
      [
        sourcedKv(ctx, "Business / company", ["company.name", "opp.company", "contact.businessName"]) ||
          kv("Business / company", present(ctx.companyName)),
        sourcedKv(ctx, "Nature of business", ["cw.statedNatureOfBusiness", "company.nature", "contact.nature"]) ||
          kv("Nature of business", excerptValue(excerpts, /nature of business[:\s]+([A-Za-z][A-Za-z0-9 &'-]{2,60})/i)),
        sourcedKv(ctx, "Constitution", ["cw.statedConstitution", "company.constitution", "opp.constitution"]),
        sourcedKv(ctx, "Industry", ["company.industry", "contact.industry"]),
        sourcedKv(ctx, "Business vintage", ["cw.statedBusinessVintage", "company.vintage", "contact.vintage"]) ||
          kv("Business vintage", excerptValue(excerpts, /(?:business vintage|vintage)[:\s]+([A-Za-z0-9 ]{2,40})/i)),
        conflicted(ctx, "turnover")
          ? null
          : sourcedKv(ctx, "Annual turnover", ["cw.statedTurnover", "company.turnover", "contact.turnover", "assess.turnover"]),
        sourcedKv(ctx, "Approximate net profit", ["company.profit", "assess.profit"]),
        salaryConflict
          ? "Salary documents are on file. Those figures are not presented here as business income."
          : null,
      ],
      ["transaction", "credit_workbench", "edie_facts"],
    );
    if (businessSection) sections.push(businessSection);
  }

  const requirement = section(
    "loan_requirement",
    "Loan requirement and purpose",
    [
      kv("Product", product),
      kv("Requested amount", amount),
      sourcedKv(ctx, "Requested tenure (months)", ["opp.tenure", "assess.tenure"]),
      kv("Purpose", purpose),
      kv("Security", security === "unknown" ? null : security === "secured" ? "Secured" : "Unsecured"),
      sourcedKv(ctx, "Current lending institution", ["opp.btInstitution", "assess.btLender"]),
      sourcedKv(ctx, "Outstanding loan amount", ["opp.btAmount"]),
      sourcedKv(ctx, "Current ROI (%)", ["opp.btRoi"]),
      sourcedKv(ctx, "Current home loan EMI", ["opp.btEmi", "assess.btEmi"]),
      sourcedKv(ctx, "Remaining tenure (months)", ["opp.btTenure"]),
      sourcedKv(ctx, "Existing loan start date", ["opp.btStart"]),
      sourcedKv(ctx, "Repayment track", ["opp.btTrack"]),
      sourcedKv(ctx, "Delayed EMI count", ["opp.btDelayed"]),
    ],
    ["transaction"],
  );
  if (requirement) sections.push(requirement);

  const incomeRows: string[][] = [];
  if (!salaryConflict && !conflicted(ctx, "income")) {
    for (const fact of salaryFacts.filter((row) => row.key !== "employer_name")) {
      incomeRows.push([fact.label, moneyFromText(fact.value) || fact.value, `Document verified · ${fact.documentName}`]);
    }
    const declaredIncome = enterpriseFact(ctx.enterpriseContext?.facts, [
      "cw.statedIncomeMonthly",
      "opp.income",
      "assess.income",
      "compass.income",
    ]);
    if (declaredIncome && employment !== "self_employed") {
      incomeRows.push([
        declaredIncome.label,
        moneyFromText(declaredIncome.value) || declaredIncome.value,
        `${sourceClassLabel(declaredIncome.sourceClass)} · ${declaredIncome.sourceLabel}`,
      ]);
    }
  }
  if (!conflicted(ctx, "turnover") && present(ctx.stated.statedTurnover) && employment !== "salaried") {
    const turnoverFact = enterpriseFact(ctx.enterpriseContext?.facts, [
      "cw.statedTurnover",
      "company.turnover",
      "contact.turnover",
    ]);
    incomeRows.push([
      turnoverFact?.label || "Turnover",
      moneyFromText(ctx.stated.statedTurnover) || ctx.stated.statedTurnover!,
      turnoverFact
        ? `${sourceClassLabel(turnoverFact.sourceClass)} · ${turnoverFact.sourceLabel}`
        : "Credit Workbench",
    ]);
  }
  if (employment !== "salaried" && !salaryConflict) {
    for (const fact of factsMatching(facts, ["revenue", "gst_taxable_turnover", "declared_income", "pat"])) {
      incomeRows.push([
        fact.label,
        moneyFromText(fact.value) || fact.value,
        `Document verified · ${fact.documentName}`,
      ]);
    }
    const excerptRevenue = excerptValue(
      excerpts,
      /(?:revenue from operations|total revenue|turnover|revenue)[:\s]+(₹?\s*[\d,]+\.?\d*)/i,
    );
    const excerptGst = excerptValue(excerpts, /(?:taxable value|taxable turnover)[:\s]+(₹?\s*[\d,]+\.?\d*)/i);
    if (excerptRevenue && !incomeRows.some((row) => /revenue|turnover/i.test(row[0] || ""))) {
      incomeRows.push(["Revenue / Turnover", moneyFromText(excerptRevenue) || excerptRevenue, "Financial statements"]);
    }
    if (excerptGst && !incomeRows.some((row) => /gst/i.test(row[0] || ""))) {
      incomeRows.push(["GST taxable turnover", moneyFromText(excerptGst) || excerptGst, "GST return"]);
    }
  }
  for (const year of ctx.creditIntelligence.financialProfile.years.slice(0, 4)) {
    const revenue = (ctx.creditIntelligence.financialProfile.factsByYear[year] ?? []).find(
      (fact) => fact.field === "revenue" && fact.value,
    );
    if (revenue?.value) {
      incomeRows.push([
        `Revenue ${year}`.trim(),
        String(revenue.value),
        revenue.provenance?.documentName || "Financial statements",
      ]);
    }
  }
  if (incomeRows.length) {
    const financial = section(
      "financial_analysis",
      employment === "salaried" ? "Financial performance" : "Financial performance",
      [table(["Particulars", "Figure", "Source"], incomeRows)],
      ["documents", "edie_facts", "credit_workbench"],
    );
    if (financial) sections.push(financial);
  }

  if (hasBankingEvidence(ctx)) {
    const banking = ctx.creditIntelligence.bankingAnalysis;
    const bankLines: Array<string | null> = [];
    for (const account of banking.accounts.slice(0, 4)) {
      bankLines.push(
        kv(
          account.bankName || "Bank account",
          [account.accountType, account.statementPeriod].filter(Boolean).join(" · ") || "Reviewed",
        ),
      );
      bankLines.push(kv("Opening balance", present(account.openingBalance)));
      bankLines.push(kv("Closing balance", present(account.closingBalance)));
      bankLines.push(kv("Total credits", present(account.totalCredits)));
      bankLines.push(kv("Total debits", present(account.totalDebits)));
    }
    bankLines.push(kv("Average balance", present(banking.aggregate.averageBalance)));
    const bankingSection = section("banking_analysis", "Banking analysis", bankLines, [
      "documents",
      "edie_facts",
    ]);
    if (bankingSection) sections.push(bankingSection);
  }

  if (hasObligationEvidence(ctx, facts) && !conflicted(ctx, "obligations")) {
    const obligationFact = enterpriseFact(ctx.enterpriseContext?.facts, [
      "cw.statedObligations",
      "opp.obligations",
      "assess.obligations",
      "compass.obligations",
    ]);
    const obligationValue =
      obligationFact?.value === "0"
        ? "None declared"
        : moneyFromText(obligationFact?.value) || present(obligationFact?.value);
    const obligationSection = section(
      "credit_context",
      "Existing loan obligations",
      [
        obligationFact
          ? kv(
              "Existing monthly obligations",
              `${obligationValue} (${sourceClassLabel(obligationFact.sourceClass)} · ${obligationFact.sourceLabel})`,
            )
          : kv("Stated obligations", moneyFromText(ctx.stated.statedObligations) || (ctx.stated.statedObligations === "0" ? "None declared" : null)),
        ...obligationFacts.map((fact) =>
          kv(fact.label, `${moneyFromText(fact.value) || fact.value} (Document verified · ${fact.documentName})`),
        ),
      ],
      ["transaction", "credit_workbench", "edie_facts"],
    );
    if (obligationSection) sections.push(obligationSection);
  }

  const propertyType =
    present(enterpriseFact(ctx.enterpriseContext?.facts, ["cw.statedPropertyType", "opp.propertyCategory"])?.value) ||
    present(ctx.stated.statedPropertyType) ||
    present(ctx.creditIntelligence.propertyAnalysis.propertyType) ||
    excerptValue(excerpts, /property type[:\s]+([A-Za-z][A-Za-z0-9 &'/-]{2,60}?)(?=\.|$|\n|property)/i);
  const propertyValue = conflicted(ctx, "property")
    ? null
    : moneyFromText(enterpriseFact(ctx.enterpriseContext?.facts, ["cw.statedPropertyValue", "opp.propertyValue"])?.value) ||
      moneyFromText(ctx.stated.statedPropertyValue) ||
      moneyFromText(ctx.creditIntelligence.propertyAnalysis.statedValue) ||
      moneyFromText(excerptValue(excerpts, /property value[:\s]+(₹?\s*[\d,]+\.?\d*)/i));
  const propertyLocation =
    present(ctx.stated.statedPropertyLocation) ||
    present(ctx.creditIntelligence.propertyAnalysis.location) ||
    excerptValue(excerpts, /property location[:\s]+([A-Za-z][A-Za-z0-9 ,'-]{1,60}?)(?=\.|$|\n|property)/i);
  if (security !== "unsecured" && (propertyType || propertyValue || propertyLocation || hasPropertyEvidence(ctx))) {
    const propertySection = section(
      "property_security",
      "Property and security details",
      [
        kv("Property type", propertyType),
        kv("Property value", propertyValue),
        kv("Property location", propertyLocation),
        sourcedKv(ctx, "Construction status", ["opp.construction"]),
        sourcedKv(ctx, "Property city", ["assess.propertyCity", "compass.propertyCity"]),
      ],
      ["credit_workbench", "documents", "transaction"],
    );
    if (propertySection) sections.push(propertySection);
  }

  const risks: string[] = [];
  if (ctx.creditIntelligence.auditorAnalysis.observations.length) {
    for (const observation of ctx.creditIntelligence.auditorAnalysis.observations.slice(0, 3)) {
      if (present(observation.observation)) risks.push(observation.observation);
    }
  }
  if (risks.length) {
    const concerns = section(
      "key_concerns",
      "Relevant credit risks",
      risks.map((row) => `- ${row}`),
      ["edie_facts", "documents"],
    );
    if (concerns) sections.push(concerns);
  }

  const facility = section(
    "proposed_structure",
    "Proposed facility",
    [
      kv("Facility", product),
      kv("Amount", amount),
      kv("Indicative ROI / range", present(ctx.programmeCitation?.roiRange)),
      kv("Published programme", present(ctx.programmeCitation?.programmeCode)),
    ],
    ["transaction", "lender_product"],
  );
  if (facility) sections.push(facility);

  const reviewedDocs = sourceDocuments
    .filter((doc) => doc.hasBinary || doc.textCharCount > 0)
    .map((doc) => doc.displayName)
    .filter(Boolean);
  const references = section(
    "evidence_notes",
    "Document references",
    [
      reviewedDocs.length ? reviewedDocs.map((name) => `- ${name}`).join("\n") : null,
      "",
      LENDER_DISCLAIMER,
    ],
    ["documents"],
  );
  if (references) sections.push(references);

  const uniqueSections: ChanakyaCreditProposalSection[] = [];
  const seenTitles = new Set<string>();
  for (const row of sections) {
    if (seenTitles.has(row.title)) continue;
    seenTitles.add(row.title);
    uniqueSections.push(row);
  }

  return {
    ...composed,
    sections: uniqueSections,
    fullText: assemble(uniqueSections),
    gaps: [],
  };
}

export function lenderProposalContainsUnavailableFiller(text: string): boolean {
  const matches = text.match(/information was not available in the documents reviewed/gi);
  return Boolean(matches && matches.length > 0);
}

function materialFigures(text: string): string[] {
  return [
    ...new Set(
      (text.match(/\d[\d,]{2,}/g) ?? [])
        .map((raw) => raw.replace(/,/g, ""))
        .filter((digits) => digits.length >= 4 && !/^20\d{2}$/.test(digits)),
    ),
  ];
}

export function openAiProposalLooksSafe(input: {
  candidate: string;
  evidenceCorpus: string;
  requiredFiguresFrom?: string;
}): boolean {
  const text = input.candidate.trim();
  if (text.length < 80) return false;
  if (lenderProposalContainsUnavailableFiller(text)) return false;
  if (/documentId|textCharCount|binary=|Excerpt \(untrusted|CHANAKYA document analysis/i.test(text)) {
    return false;
  }
  const numbers = text.match(/\d[\d,]{2,}/g) ?? [];
  const corpus = input.evidenceCorpus.replace(/,/g, "");
  for (const raw of numbers) {
    const digits = raw.replace(/,/g, "");
    if (digits.length < 3) continue;
    if (/^20\d{2}$/.test(digits)) continue;
    if (!corpus.includes(digits) && !input.evidenceCorpus.includes(raw)) return false;
  }
  if (input.requiredFiguresFrom) {
    const rewrittenDigits = text.replace(/,/g, "");
    for (const digits of materialFigures(input.requiredFiguresFrom)) {
      if (!rewrittenDigits.includes(digits)) return false;
    }
  }
  return true;
}
