/**
 * Founder-approved COMPASS customer journey refinements (28 Dec 2026).
 * Rewrites an existing published Product Journey into a new draft.
 * Field ids and option values stay those the assessment engines already read.
 */
import {
  getApprovedCustomerEnquiryAmountRange,
  getApprovedCustomerEnquiryTenureRange,
} from "@/constants/enterprise-product-master/requested-amount-limits";
import { LAP_CONSTITUTION_OPTIONS } from "@/lib/governed-customer-questionnaire/lap-draft";
import { PERSONAL_LOAN_SALARIED_SCOPE_FIELD_ID } from "@/lib/governed-customer-questionnaire/personal-loan-answers";
import type {
  JourneyCondition,
  JourneyFieldDraft,
  JourneyProfileVariant,
  JourneySliderConfig,
  JourneyStageDraft,
} from "@/lib/product-journey/publication";

export const CUSTOMER_JOURNEY_REFINEMENT_SOURCE = "compass-customer-journey-refinement-2026-12-28";
export const SALARIED_SCOPE_FIELD_ID = PERSONAL_LOAN_SALARIED_SCOPE_FIELD_ID;
export const REQUESTED_TENURE_FIELD_ID = "requestedTenureMonths";

const LAKH = 1_00_000;
const CRORE = 1_00_00_000;

const eq = (fieldId: string, value: string): JourneyCondition => ({ op: "equals", fieldId, value });
const anyOf = (fieldId: string, values: string[]): JourneyCondition => ({
  op: "or",
  conditions: values.map((value) => eq(fieldId, value)),
});

const SALARIED = eq("employmentTypeCode", "salaried");
const PROFESSIONAL = eq("employmentTypeCode", "self-employed-professional");
const BUSINESS = eq("employmentTypeCode", "self-employed-business");
const SELF_EMPLOYED = anyOf("employmentTypeCode", ["self-employed-professional", "self-employed-business"]);
const UBL_PROFESSIONAL = eq("businessConstitution", "individual");

const currency = (min: number, max: number, extra: Partial<JourneySliderConfig> = {}): JourneySliderConfig => ({
  unit: "currency",
  min,
  max,
  ...extra,
});
const incomeSlider = () => currency(10_000, 20 * LAKH);
const turnoverSlider = () => currency(LAKH, 100 * CRORE);
const obligationSlider = () =>
  currency(0, 5 * LAKH, { responsiveTo: { fieldIds: ["monthlyIncomeLabel", "netMonthlySalary"], multiplier: 1 } });
const propertySlider = (from: string[]) =>
  currency(10 * LAKH, 25 * CRORE, { responsiveTo: { fieldIds: from, multiplier: 3 } });
const ageSlider = (): JourneySliderConfig => ({ unit: "years", min: 18, max: 80 });
const vintageSlider = (): JourneySliderConfig => ({ unit: "years", min: 0, max: 40 });

const CIBIL_LABEL = "What is your approximate CIBIL score?";
const CIBIL_HELP = "Choose the range closest to your credit score. If you are not sure, choose Not Known.";
const SALARY_LABEL = "What is your net monthly salary?";
const SALARY_HELP = "The amount credited to your bank account each month.";

function profile(
  when: JourneyCondition,
  label: string,
  helpText?: string,
  options?: JourneyProfileVariant["options"],
): JourneyProfileVariant {
  return { when, label, ...(helpText ? { helpText } : {}), ...(options ? { options } : {}) };
}

const PROFESSIONAL_NATURE: NonNullable<JourneyProfileVariant["options"]> = [
  { value: "professional-services", label: "Professional practice (CA, lawyer, architect, consultant)" },
  { value: "healthcare", label: "Medical or healthcare practice" },
  { value: "information-technology", label: "IT or technology practice" },
  { value: "financial-services", label: "Finance or accounting practice" },
  { value: "education", label: "Education or training practice" },
  { value: "construction", label: "Engineering or construction practice" },
  { value: "other", label: "Other profession (specify)" },
];

function turnoverVariants(when: JourneyCondition): JourneyProfileVariant[] {
  return [
    profile(
      when,
      "What are your annual gross professional receipts?",
      "The total fees your practice receives in a year, before expenses.",
    ),
  ];
}
const TURNOVER_LABEL = "What is your business's annual gross turnover?";
const TURNOVER_HELP = "Your total yearly sales or revenue, before expenses. This is not your profit.";

function constitutionVariants(): JourneyProfileVariant[] {
  return [
    profile(
      PROFESSIONAL,
      "How is your professional practice registered?",
      "Choose the option that matches how your practice is set up.",
      LAP_CONSTITUTION_OPTIONS.map((option) => ({
        value: option.value,
        ...(option.value === "individual" ? { label: "Individual practitioner" } : {}),
      })),
    ),
    profile(
      BUSINESS,
      "How is your business registered?",
      "Choose the option that matches how your business is set up.",
      LAP_CONSTITUTION_OPTIONS.filter((option) => option.value !== "individual").map((option) => ({
        value: option.value,
      })),
    ),
  ];
}

class FieldSet {
  private readonly byId: Map<string, JourneyFieldDraft>;

  constructor(fields: JourneyFieldDraft[]) {
    this.byId = new Map(structuredClone(fields).map((field) => [field.fieldId, field]));
  }

  edit(fieldId: string, patch: Partial<JourneyFieldDraft>, drop: Array<keyof JourneyFieldDraft> = []): JourneyFieldDraft {
    const field = this.byId.get(fieldId);
    if (!field) throw new Error(`REFINEMENT_FIELD_MISSING:${fieldId}`);
    Object.assign(field, patch);
    for (const key of drop) delete field[key];
    return field;
  }

  add(field: JourneyFieldDraft): void {
    this.byId.set(field.fieldId, field);
  }

  relabel(fieldId: string, labels: Record<string, string>): void {
    const field = this.edit(fieldId, {});
    field.options = field.options?.map((option) => ({ ...option, label: labels[option.value] ?? option.label }));
  }

  ordered(order: string[]): JourneyFieldDraft[] {
    const missing = [...this.byId.keys()].filter((id) => !order.includes(id));
    if (missing.length) throw new Error(`REFINEMENT_UNORDERED_FIELDS:${missing.join(",")}`);
    return order.map((id, index) => {
      const field = this.edit(id, { sequence: (index + 1) * 10 });
      return field;
    });
  }
}

function enquiryAmount(productCode: string): Partial<JourneyFieldDraft> {
  const range = getApprovedCustomerEnquiryAmountRange(productCode);
  if (!range) throw new Error(`CUSTOMER_ENQUIRY_RANGE_MISSING:${productCode}`);
  return {
    fieldType: "currency",
    min: range.min,
    max: range.max,
    slider: currency(range.min, range.max, { productLimit: "enquiry_amount" }),
  };
}

function tenureField(productCode: string, stageId: string): JourneyFieldDraft {
  const range = getApprovedCustomerEnquiryTenureRange(productCode);
  if (!range) throw new Error(`CUSTOMER_ENQUIRY_TENURE_MISSING:${productCode}`);
  const years = range.max % 12 === 0 ? ` (${range.max / 12} years)` : "";
  return {
    fieldId: REQUESTED_TENURE_FIELD_ID,
    stageId,
    label: "Over how long would you like to repay this loan?",
    helpText: `Choose a repayment period in months, up to ${range.max} months${years}.`,
    fieldType: "number",
    required: true,
    sequence: 0,
    purpose: "recommendation",
    min: range.min,
    max: range.max,
    slider: { unit: "months", min: range.min, max: range.max, productLimit: "enquiry_tenure" },
  };
}

function homeLoanFields(productCode: "HOME_LOAN" | "HOME_LOAN_BT", fields: JourneyFieldDraft[]): JourneyFieldDraft[] {
  const set = new FieldSet(fields);
  const bt = productCode === "HOME_LOAN_BT";
  const amountId = bt ? "outstandingLoanAmountLabel" : "requestedAmountLabel";
  const before = { stageId: "recommendation", purpose: "recommendation" as const };

  set.edit("employmentTypeCode", {
    label: "How do you earn your income?",
    helpText: "We will only ask questions that apply to you.",
  });
  set.relabel("employmentTypeCode", {
    salaried: "Salaried employee",
    "self-employed-professional": "Self-employed professional",
    "self-employed-business": "Business owner",
  });
  set.edit("ageYears", { label: "What is your age?", helpText: "Your age in years.", slider: ageSlider() });
  set.edit("residency", { label: "What is your residency status?", helpText: "Choose the status that applies to you." });
  set.relabel("residency", {
    resident: "Resident Indian",
    nri: "Non-Resident Indian (NRI)",
    pio: "Person of Indian Origin (PIO)",
  });

  if (bt) {
    set.edit("currentLendingInstitution", {
      label: "Who is your current home loan lender?",
      helpText: "Search for the bank or lender you currently repay.",
    });
    set.edit("outstandingLoanAmountLabel", {
      label: "How much is still outstanding on this home loan?",
      helpText: "This is the amount you want to transfer.",
      ...enquiryAmount(productCode),
    });
  } else {
    set.edit("requestedAmountLabel", {
      label: "How much home loan do you need?",
      helpText: "Enter the loan amount you are looking for.",
      ...enquiryAmount(productCode),
    });
  }
  set.add(tenureField(productCode, "recommendation"));

  set.edit("propertyCity", { label: "Which city is the property in?", helpText: "Search and choose the city." });
  set.edit("propertyCategory", {
    label: "What type of property is this?",
    helpText: "Home loans are mainly for residential property. For other property types, a specialist will review your request.",
  });
  set.relabel("propertyCategory", {
    residential: "Residential home",
    commercial: "Commercial property",
    plot: "Plot or land",
  });
  set.edit("constructionStatus", {
    label: "Is the property ready to move in or under construction?",
    helpText: "Choose the current stage of the property.",
  });
  set.relabel("constructionStatus", { ready: "Ready to move in", under_construction: "Under construction" });
  set.edit("propertyValueLabel", {
    label: "What is the estimated value of the property?",
    helpText: "Your best estimate of what the property is worth today.",
    fieldType: "currency",
    min: 1,
    slider: propertySlider([amountId]),
  }, ["max"]);

  set.edit("monthlyIncomeLabel", {
    ...before,
    label: SALARY_LABEL,
    helpText: SALARY_HELP,
    fieldType: "currency",
    required: true,
    visibleWhen: SALARIED,
    min: 1,
    slider: incomeSlider(),
  }, ["max", "requiredWhen", "notRequiredWhenFilled"]);

  set.add({
    fieldId: "businessConstitution",
    stageId: "recommendation",
    label: "How is your business or professional practice registered?",
    helpText: "This helps us prepare the right document list for you.",
    fieldType: "single_select",
    required: true,
    sequence: 0,
    purpose: "recommendation",
    visibleWhen: SELF_EMPLOYED,
    options: LAP_CONSTITUTION_OPTIONS.map((option) => ({ ...option })),
    profileVariants: constitutionVariants(),
  });

  set.edit("annualTurnoverLabel", {
    ...before,
    label: TURNOVER_LABEL,
    helpText: TURNOVER_HELP,
    fieldType: "currency",
    required: true,
    visibleWhen: SELF_EMPLOYED,
    min: 1,
    slider: turnoverSlider(),
    profileVariants: turnoverVariants(PROFESSIONAL),
  }, ["max", "requiredWhen", "notRequiredWhenFilled"]);

  set.edit("existingMonthlyObligations", {
    ...before,
    label: bt
      ? "What are your other monthly EMIs, apart from this home loan?"
      : "How much do you pay in EMIs each month?",
    helpText: bt
      ? "Leave out the EMI of the home loan you are transferring. Include your other loans and card EMIs. Enter 0 if you have none."
      : "Add up the monthly EMIs on your existing loans and cards. Enter 0 if you have none.",
    fieldType: "currency",
    required: true,
    min: 0,
    slider: obligationSlider(),
  }, ["max"]);

  set.edit("approxCibilScore", { label: CIBIL_LABEL, helpText: CIBIL_HELP });

  set.edit("employerName", {
    stageId: "application",
    purpose: "application",
    required: false,
    label: "Which organisation do you work for?",
    helpText: "Optional. This helps our team prepare your application.",
    visibleWhen: SALARIED,
  });
  set.edit("occupation", {
    stageId: "application",
    purpose: "application",
    required: false,
    label: "What does your business do?",
    helpText: "Optional. This helps our team prepare your application.",
    visibleWhen: SELF_EMPLOYED,
    profileVariants: [profile(PROFESSIONAL, "What is your profession?")],
  });

  const property = ["propertyCity", "propertyCategory", "constructionStatus", "propertyValueLabel"];
  const finances = ["monthlyIncomeLabel", "businessConstitution", "annualTurnoverLabel", "existingMonthlyObligations", "approxCibilScore"];
  const application = ["employerName", "occupation"];

  if (!bt) {
    return set.ordered([
      "employmentTypeCode",
      "ageYears",
      "residency",
      "requestedAmountLabel",
      REQUESTED_TENURE_FIELD_ID,
      ...property,
      ...finances,
      ...application,
    ]);
  }

  const delayed = eq("repaymentTrack", "no");
  set.edit("repaymentTrack", {
    ...before,
    required: true,
    label: "Have you repaid this home loan on time?",
    helpText: "Tell us about the home loan you want to transfer.",
  });
  set.edit("delayedEmiCount", {
    ...before,
    required: true,
    fieldType: "number",
    label: "How many EMIs were delayed on this home loan?",
    helpText: "Count the EMIs that were paid late on the home loan you are transferring.",
    visibleWhen: delayed,
    min: 1,
    max: 120,
    slider: { unit: "count", min: 1, max: 24 },
  }, ["requiredWhen"]);

  return set.ordered([
    "employmentTypeCode",
    "currentLendingInstitution",
    "outstandingLoanAmountLabel",
    REQUESTED_TENURE_FIELD_ID,
    "ageYears",
    "residency",
    ...property,
    ...finances,
    "repaymentTrack",
    "delayedEmiCount",
    ...application,
  ]);
}

function selfEmployedProfileFields(set: FieldSet, professional: JourneyCondition): void {
  set.edit("natureOfBusiness", {
    label: "What does your business do?",
    helpText: "Choose the activity closest to your business.",
    profileVariants: [
      profile(professional, "What is your profession?", "Choose the area closest to your practice.", PROFESSIONAL_NATURE),
    ],
  });
  set.edit("natureOfBusinessOther", {
    label: "Please describe your business",
    profileVariants: [profile(professional, "Please tell us your profession")],
  });
  set.edit("businessVintageYears", {
    label: "How many years has your business been operating?",
    helpText: "Completed years.",
    min: 0,
    max: 100,
    slider: vintageSlider(),
    profileVariants: [profile(professional, "How long have you practised independently?", "Completed years of independent practice.")],
  });
  set.edit("annualTurnover", {
    label: TURNOVER_LABEL,
    helpText: TURNOVER_HELP,
    min: 1,
    slider: turnoverSlider(),
    profileVariants: turnoverVariants(professional),
  }, ["max"]);
}

function creditFields(set: FieldSet): void {
  set.edit("cibilBand", { label: CIBIL_LABEL, helpText: CIBIL_HELP });
  set.edit("repaymentHistory", {
    label: "How have your loan repayments been so far?",
    helpText: "Think about your current and past loans.",
  });
  set.edit("delayedEmiCount", { helpText: "Count the EMIs paid late in the last 12 months." });
}

function lapFields(fields: JourneyFieldDraft[]): JourneyFieldDraft[] {
  const set = new FieldSet(fields);
  const range = getApprovedCustomerEnquiryAmountRange("LAP");
  if (!range) throw new Error("CUSTOMER_ENQUIRY_RANGE_MISSING:LAP");
  set.edit("employmentTypeCode", { label: "How do you earn your income?", helpText: "We will only ask questions that apply to you." });
  set.relabel("employmentTypeCode", {
    salaried: "Salaried employee",
    "self-employed-professional": "Self-employed professional",
    "self-employed-business": "Business owner",
  });
  set.edit("monthlyIncomeLabel", { label: SALARY_LABEL, helpText: SALARY_HELP, min: 1, slider: incomeSlider() }, ["max"]);
  set.edit("businessConstitution", {
    label: "How is your business or professional practice registered?",
    profileVariants: constitutionVariants(),
  });
  selfEmployedProfileFields(set, PROFESSIONAL);
  set.edit("propertyMarketValue", {
    helpText: "What the property is worth today. You will tell us the loan amount separately.",
    min: 1,
    slider: propertySlider([]),
  }, ["max"]);
  set.edit("outstandingLoanAmount", {
    helpText: "The amount still left to repay on this loan.",
    min: 1,
    max: range.max,
    slider: currency(LAKH, range.max, { responsiveTo: { fieldIds: ["propertyMarketValue"], multiplier: 1 } }),
  });
  set.edit("fundingIntent", {
    label: "What would you like to do with this loan?",
    profileVariants: [
      profile(
        { op: "lt", fieldId: "outstandingLoanAmount", value: range.min },
        "What would you like to do with this loan?",
        `We can help with loans from ₹${range.min / LAKH} Lakh. Adding extra funding brings your total within that range.`,
        [{ value: "balance_transfer_top_up" }],
      ),
      profile(
        { op: "gte", fieldId: "outstandingLoanAmount", value: range.max },
        "What would you like to do with this loan?",
        "Your outstanding amount is already at the highest loan amount we offer here.",
        [{ value: "balance_transfer" }],
      ),
    ],
  });
  set.edit("freshFunding", {
    label: "How much loan do you need against this property?",
    ...enquiryAmount("LAP"),
  });
  set.edit("additionalFunding", {
    label: "How much extra funding do you need?",
    helpText: "Enter only the extra amount you want on top of your outstanding loan.",
    min: 1,
    max: range.max,
    slider: currency(LAKH, range.max, { combinedWith: { fieldId: "outstandingLoanAmount", min: range.min, max: range.max } }),
  });
  creditFields(set);
  return set.ordered([...fields].sort((a, b) => a.sequence - b.sequence).map((field) => field.fieldId));
}

function businessLoanFields(fields: JourneyFieldDraft[]): JourneyFieldDraft[] {
  const set = new FieldSet(fields);
  set.edit("businessConstitution", {
    label: "How is your business or professional practice registered?",
    helpText: "Independent professionals practising in their own name can choose Individual professional.",
  });
  set.relabel("businessConstitution", { individual: "Individual professional (practising in own name)" });
  selfEmployedProfileFields(set, UBL_PROFESSIONAL);
  set.edit("fundingRequirement", {
    label: "How much funding does your business need?",
    profileVariants: [profile(UBL_PROFESSIONAL, "How much funding does your practice need?")],
    ...enquiryAmount("BUSINESS_LOAN_UNSECURED"),
  });
  set.add(tenureField("BUSINESS_LOAN_UNSECURED", "questions"));
  set.edit("businessCity", {
    label: "Which city does your business operate from?",
    profileVariants: [profile(UBL_PROFESSIONAL, "Which city do you practise from?")],
  });
  set.edit("hasExistingBusinessLoans", {
    profileVariants: [profile(UBL_PROFESSIONAL, "Do you have any existing loans for your practice?")],
  });
  const loans = set.edit("existingBusinessLoans", {
    label: "Tell us about your existing business loans",
    helpText: "Add each loan once, with its lender and loan amount.",
    profileVariants: [profile(UBL_PROFESSIONAL, "Tell us about your existing practice loans")],
  });
  loans.children = loans.children?.map((child) =>
    child.fieldId === "originalAmount"
      ? { ...child, label: "Loan amount", min: 1, slider: currency(LAKH, 5 * CRORE) }
      : child.fieldId === "lenderId"
        ? { ...child, label: "Lender" }
        : child,
  );
  creditFields(set);
  return set.ordered([
    "mobile",
    "displayName",
    "businessConstitution",
    "natureOfBusiness",
    "natureOfBusinessOther",
    "businessVintageYears",
    "fundingRequirement",
    REQUESTED_TENURE_FIELD_ID,
    "annualTurnover",
    "businessCity",
    "hasExistingBusinessLoans",
    "existingBusinessLoans",
    "cibilBand",
    "repaymentHistory",
    "delayedEmiCount",
  ]);
}

function personalLoanFields(fields: JourneyFieldDraft[]): JourneyFieldDraft[] {
  const set = new FieldSet(fields);
  const confirmed = eq(SALARIED_SCOPE_FIELD_ID, "yes");
  set.add({
    fieldId: SALARIED_SCOPE_FIELD_ID,
    stageId: "questions",
    label: "Are you a salaried employee?",
    helpText: "This Personal Loan is for people who receive a monthly salary from an employer.",
    fieldType: "single_select",
    required: true,
    sequence: 0,
    purpose: "recommendation",
    options: [
      { value: "yes", label: "Yes, I receive a monthly salary" },
      { value: "no", label: "No, I earn in another way" },
    ],
  });
  set.edit("fundingRequirement", { label: "How much personal loan do you need?", ...enquiryAmount("PERSONAL_LOAN") });
  set.edit("ageYears", { helpText: "Your age in years.", min: 18, max: 80, slider: ageSlider() });
  set.edit("totalWorkExperienceYears", {
    label: "What is your total work experience?",
    helpText: "Include all the jobs you have held, in years and months.",
    min: 0,
    max: 60,
    slider: { unit: "years_months", min: 0, max: 40 },
  });
  set.edit("currentOrganisationExperienceYears", {
    label: "How long have you worked with your current employer?",
    helpText: "In years and months. This cannot be more than your total work experience.",
    min: 0,
    max: 60,
    slider: {
      unit: "years_months",
      min: 0,
      max: 20,
      responsiveTo: { fieldIds: ["totalWorkExperienceYears"], multiplier: 1 },
      notAbove: {
        fieldId: "totalWorkExperienceYears",
        message: "This cannot be more than your total work experience.",
      },
    },
  });
  set.edit("netMonthlySalary", { label: SALARY_LABEL, helpText: SALARY_HELP, min: 1, slider: incomeSlider() }, ["max"]);
  set.edit("existingMonthlyEmi", {
    label: "How much do you pay in EMIs each month?",
    helpText: "Add up the monthly EMIs on your existing loans and cards. Enter 0 if you have none.",
    min: 0,
    slider: obligationSlider(),
  }, ["max"]);
  set.edit("residenceCity", { label: "Which city do you live in?" });
  set.edit("residenceAccommodation", {
    label: "What kind of home do you live in?",
    helpText: "Choose the option that best describes your current home.",
  });
  creditFields(set);

  const order = [
    "fundingRequirement",
    "ageYears",
    "organisationType",
    "totalWorkExperienceYears",
    "currentOrganisationExperienceYears",
    "netMonthlySalary",
    "existingMonthlyEmi",
    "residenceCity",
    "residenceAccommodation",
    "cibilBand",
    "repaymentHistory",
    "delayedEmiCount",
  ];
  for (const id of order) {
    const field = set.edit(id, {});
    field.visibleWhen = field.visibleWhen ? { op: "and", conditions: [confirmed, field.visibleWhen] } : confirmed;
  }
  return set.ordered(["mobile", "displayName", SALARIED_SCOPE_FIELD_ID, ...order]);
}

export function refineCustomerJourneyFields(productCode: string, fields: JourneyFieldDraft[]): JourneyFieldDraft[] {
  switch (productCode) {
    case "HOME_LOAN":
    case "HOME_LOAN_BT":
      return homeLoanFields(productCode, fields);
    case "LAP":
      return lapFields(fields);
    case "BUSINESS_LOAN_UNSECURED":
      return businessLoanFields(fields);
    case "PERSONAL_LOAN":
      return personalLoanFields(fields);
    default:
      throw new Error(`REFINEMENT_UNSUPPORTED_PRODUCT:${productCode}`);
  }
}

/** Documents come before the final Review. */
export function refineCustomerJourneyStages(stages: JourneyStageDraft[]): JourneyStageDraft[] {
  const next = structuredClone(stages).sort((a, b) => a.sequence - b.sequence);
  const documents = next.find((stage) => stage.kind === "documents");
  const review = next.find((stage) => stage.kind === "review");
  if (documents && review && documents.sequence > review.sequence) {
    [documents.sequence, review.sequence] = [review.sequence, documents.sequence];
  }
  return next.sort((a, b) => a.sequence - b.sequence);
}
