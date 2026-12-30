/**
 * COMPASS journey configuration — projection of Enterprise Initial Data Collection (IDC).
 * Catalyst One owns field definitions; this module transforms IDC into a public COMPASS DTO.
 */
import {
  ENTERPRISE_IDC_VERSION,
  EMPLOYMENT_TYPE_FIELD_KEY,
  MONTHLY_INCOME_FIELD_KEY,
  SALARIED_EMPLOYMENT_TYPE_CODES,
  SALARIED_MONTHLY_INCOME_MAX,
  SELF_EMPLOYED_EMPLOYMENT_TYPE_CODES,
  SELF_EMPLOYED_MONTHLY_INCOME_MAX,
} from "@/constants/enterprise-initial-data-collection";
import { resolveVisibleIdcSections } from "@/lib/enterprise-initial-data-collection";
import type { IdcFieldDef } from "@/types/enterprise-initial-data-collection";
import type {
  CompassJourneyConfigDto,
  CompassJourneyFieldDef,
  CompassJourneyFieldType,
  CompassProductCode,
} from "@/types/compass-customer-gateway";
import {
  COMPASS_PRODUCT_REGISTRY,
  getCompassProductDefinition,
  parseActiveCompassProductCode,
} from "@/constants/compass-customer-gateway/product-registry";
import { findCompassProductDefinition } from "@/lib/compass-customer-gateway/public-programme-match";
import { canonicalizeProductCode } from "@/lib/product-programme-operations/product-aliases";
import {
  getApprovedMaxRequestedAmountRupees,
  getApprovedRequestedAmountMaxLabel,
} from "@/constants/enterprise-product-master";
import {
  getApprovedCustomerEnquiryAmountRange,
  getApprovedCustomerEnquiryTenureRange,
} from "@/constants/enterprise-product-master/requested-amount-limits";
import { bootstrapProductJourneyFields } from "@/constants/product-journey/bootstrap";
import { resolveJourneyFieldsSafe } from "@server/services/product-journey/product-journey-definition.service";
import { journeyFieldMatchesIdcKey, resolveProductJourneyFieldLabel } from "@/lib/product-journey";
import type { ProductJourneyFieldRow } from "@/types/product-journey-definition";
import { buildPartnerOpportunityJourneyConfig } from "@server/services/partner-gateway/partner-opportunity-journey-config.service";
import {
  compassOtpChallengeAvailable,
  compassOtpDigitLength,
  compassOtpMode,
} from "@/lib/compass-otp/adapter";
import {
  classifyPublicField,
  journeyRoleSource,
} from "@/lib/compass-customer-gateway/public-question-plan";
import {
  buildJourneyDraftFromProjection,
  governedPublicStages,
  journeyPublicationState,
  normalizeMobileCapture,
  normalizeOtpVerification,
  resolvePublishedJourney,
  type JourneyCondition,
  type JourneyDraft,
  type JourneyFieldDraft,
} from "@/lib/product-journey/publication";
import {
  localUnpublishedJourneysEnabled,
  projectPersonalLoanJourneyConfig,
} from "@/lib/governed-customer-questionnaire/personal-loan-project";
import { projectLapJourneyConfig } from "@/lib/governed-customer-questionnaire/lap-project";
import { projectUnsecuredBusinessLoanJourneyConfig } from "@/lib/governed-customer-questionnaire/unsecured-business-loan-project";
import { projectLocalJourneyConfig } from "@/lib/governed-customer-questionnaire/local-journey-project";
import { educationLoanJourneyDraft } from "@/lib/governed-customer-questionnaire/education-loan-draft";
import { workingCapitalJourneyDraft } from "@/lib/governed-customer-questionnaire/working-capital-draft";

const IDENTITY_KEYS = new Set(["mobile", "mobilePrimary", "displayName"]);

function compassOtpEnabled(): boolean {
  return compassOtpChallengeAvailable();
}

function compassOtpPublicFields() {
  const mode = compassOtpMode();
  return {
    otpMode: mode,
    otpDigitLength: compassOtpDigitLength(),
    otpSimulated: mode === "staging_test",
  };
}

export function projectPublicEqualsGate(
  condition: JourneyCondition | undefined,
): { field?: string; values?: string[] } {
  if (!condition) return {};
  if (condition.op === "equals") {
    if (!condition.fieldId || condition.value == null) return {};
    return { field: condition.fieldId, values: [String(condition.value)] };
  }
  if (condition.op !== "or" || condition.conditions.length === 0) return {};
  const parts = condition.conditions.map((child) => projectPublicEqualsGate(child));
  if (parts.some((part) => !part.field || !part.values?.length)) return {};
  const field = parts[0]?.field;
  if (!field || parts.some((part) => part.field !== field)) return {};
  return { field, values: parts.flatMap((part) => part.values ?? []) };
}

function equalsCondition(condition: JourneyCondition | undefined) {
  return projectPublicEqualsGate(condition);
}

function monthlyIncomeMaxWhenMap(): Record<string, number> {
  const map: Record<string, number> = {};
  for (const code of SALARIED_EMPLOYMENT_TYPE_CODES) {
    map[code] = SALARIED_MONTHLY_INCOME_MAX;
  }
  for (const code of SELF_EMPLOYED_EMPLOYMENT_TYPE_CODES) {
    map[code] = SELF_EMPLOYED_MONTHLY_INCOME_MAX;
  }
  return map;
}

function hlbtCustomerHelp(
  enterpriseProductCode: string,
  fieldKey: string,
  helpText: string | undefined,
): string | undefined {
  if (enterpriseProductCode !== "HOME_LOAN_BT") return helpText;
  if (fieldKey === "annualTurnoverLabel") {
    return "Annual business turnover. This is turnover, not profit, taxable income, or monthly business income.";
  }
  if (fieldKey === "monthlyIncomeLabel" || fieldKey === "monthlyIncome") {
    return "Monthly salary income.";
  }
  if (fieldKey === "existingMonthlyObligations") {
    return "Other monthly EMIs. Do not include the EMI of the home loan you want to transfer. Enter 0 if there are none.";
  }
  return helpText;
}

function mapControlType(field: IdcFieldDef): CompassJourneyFieldType {
  if (field.control === "city_search") return "city";
  if (field.control === "select" || field.control === "lender_search") return "select";
  if (field.inputMode === "tel") return "tel";
  if (field.control === "number") {
    return /amount|income|emi|obligation|value|turnover|outstanding/i.test(field.key) ? "currency" : "number";
  }
  return "text";
}

function mapIdcField(
  field: IdcFieldDef,
  optionSets: ReturnType<typeof buildPartnerOpportunityJourneyConfig>["optionSets"],
  groupId: string,
  enterpriseProductCode: string,
): CompassJourneyFieldDef {
  const options = field.optionSet
    ? optionSets[field.optionSet as keyof typeof optionSets]?.map((o) => ({
        value: o.value,
        label: o.label,
        ...(o.parentId ? { parentId: o.parentId } : {}),
      }))
    : undefined;

  const isRequestedAmount = field.key === "requestedAmountLabel" || field.key === "loanAmount";
  const isMonthlyIncome = field.key === MONTHLY_INCOME_FIELD_KEY || field.key === "monthlyIncome";
  const requestedMax = isRequestedAmount
    ? getApprovedMaxRequestedAmountRupees(enterpriseProductCode)
    : null;

  return {
    fieldId: field.key,
    label: field.label,
    helpText: field.helpText,
    fieldType: mapControlType(field),
    required: Boolean(field.required),
    sequence: field.displayOrder,
    groupId,
    options,
    min: field.validation?.min,
    max: isRequestedAmount ? requestedMax ?? undefined : field.validation?.max,
    visibleWhenField: field.visibleWhenField,
    visibleWhenValues: field.visibleWhenValues,
    requiredWhenField: field.requiredWhenField,
    requiredWhenValues: field.requiredWhenValues,
    notRequiredWhenFilled: field.notRequiredWhenFilled,
    maxWhenField: isMonthlyIncome ? field.requiredWhenField || EMPLOYMENT_TYPE_FIELD_KEY : undefined,
    maxWhenMap: isMonthlyIncome ? monthlyIncomeMaxWhenMap() : undefined,
    purpose: classifyPublicField({ fieldId: field.key }),
    purposeSource: journeyRoleSource({}),
  };
}

export async function buildCompassJourneyConfig(
  organizationId: string,
  productCode: CompassProductCode,
  pinnedVersion?: number | null,
): Promise<CompassJourneyConfigDto> {
  const definition = getCompassProductDefinition(productCode);
  let journeyFields: ProductJourneyFieldRow[] = [];
  try {
    journeyFields = await resolveJourneyFieldsSafe({
      organizationId,
      productCode: definition.enterpriseProductCode,
    });
  } catch {
    journeyFields = bootstrapProductJourneyFields(definition.enterpriseProductCode);
  }
  const partnerConfig = buildPartnerOpportunityJourneyConfig();
  const transactionType = definition.transactionType;
  const values = {
    transactionType,
    lendingType: definition.isSecured ? "secured" : "unsecured",
  };
  const effectiveJourney =
    journeyFields && journeyFields.length > 0
      ? [...journeyFields]
      : bootstrapProductJourneyFields(definition.enterpriseProductCode);
  const captureRows = [...effectiveJourney]
    .filter((row) => row.capture)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  const visibleSections = resolveVisibleIdcSections(partnerConfig.detailSections, {
    primaryBorrowerKind: definition.borrowerKind,
    productCode: definition.enterpriseProductCode,
    values,
    journeyFields: captureRows,
  });

  const fields: CompassJourneyFieldDef[] = [];
  for (const section of visibleSections) {
    for (const field of section.fields) {
      if (captureRows.length > 0 && !IDENTITY_KEYS.has(field.key) && !captureRows.some((row) => journeyFieldMatchesIdcKey(row, field.key))) {
        continue;
      }
      const match = captureRows.find((row) => journeyFieldMatchesIdcKey(row, field.key));
      const mapped = mapIdcField(
        field,
        partnerConfig.optionSets,
        section.sectionId,
        definition.enterpriseProductCode,
      );
      fields.push({
        ...mapped,
        label:
          definition.enterpriseProductCode === "HOME_LOAN_BT" && match?.label ? match.label : mapped.label,
        helpText: hlbtCustomerHelp(definition.enterpriseProductCode, field.key, mapped.helpText),
        required: match ? match.mandatoryForRecommendation : Boolean(field.required),
        capture: true,
        mandatoryForRecommendation: match?.mandatoryForRecommendation,
        applicability: match?.applicability,
        captureStepId: match?.captureStepId ?? null,
        sequence: match?.displayOrder ?? field.displayOrder,
      });
    }
  }

  const hasMobile = fields.some((f) => f.fieldId === "mobilePrimary" || f.fieldId === "mobile");
  if (!hasMobile) {
    const mobileCapture = partnerConfig.customerCapture.fields.find(
      (f) => f.key === "mobilePrimary" || f.inputMode === "tel",
    );
    if (mobileCapture) {
      fields.unshift({
        ...mapIdcField(
          mobileCapture,
          partnerConfig.optionSets,
          "identity",
          definition.enterpriseProductCode,
        ),
        capture: true,
        captureStepId: "mobile",
      });
    }
  }

  for (const row of captureRows) {
    const already = fields.some((field) => field.fieldId === row.fieldId || (row.idcKeys ?? []).includes(field.fieldId));
    if (already) continue;
    if (!row.captureStepId) continue;
    fields.push({
      fieldId: row.fieldId,
      label: resolveProductJourneyFieldLabel(row.fieldId, row.label),
      fieldType: "text",
      required: row.mandatoryForRecommendation,
      sequence: row.displayOrder,
      groupId: "product_journey",
      capture: true,
      mandatoryForRecommendation: row.mandatoryForRecommendation,
      applicability: row.applicability,
      captureStepId: row.captureStepId,
    });
  }

  fields.sort((a, b) => a.sequence - b.sequence);
  const base = {
    productCode,
    enterpriseProductCode: definition.enterpriseProductCode,
    productLabel: definition.productLabel,
    transactionType: definition.transactionType,
    isSecured: definition.isSecured,
    borrowerKind: definition.borrowerKind,
    otpEnabled: false,
    ...compassOtpPublicFields(),
    mobileCapture: "required" as const,
    otpVerification: "off" as const,
    requestedAmountMax: getApprovedMaxRequestedAmountRupees(definition.enterpriseProductCode),
    requestedAmountMaxLabel: getApprovedRequestedAmountMaxLabel(definition.enterpriseProductCode),
    requestedAmountMin: getApprovedCustomerEnquiryAmountRange(definition.enterpriseProductCode)?.min ?? null,
    requestedTenureRange: getApprovedCustomerEnquiryTenureRange(definition.enterpriseProductCode),
  };
  const journeyCode = definition.enterpriseProductCode;
  const pinned = pinnedVersion != null ? await resolvePublishedJourney(organizationId, journeyCode, pinnedVersion) : null;
  const publicationState = await journeyPublicationState(organizationId, journeyCode);
  const published =
    pinnedVersion != null
      ? pinned
      : publicationState === "unavailable"
        ? null
        : await resolvePublishedJourney(organizationId, journeyCode, null);
  if (pinnedVersion != null && !published) {
    return {
      ...base,
      configVersion: partnerConfig.version || ENTERPRISE_IDC_VERSION,
      fields,
      stages: [],
      journeyUnavailable: true,
      dtoSource: "enterprise_initial_data_collection",
    };
  }
  if (pinnedVersion == null && publicationState === "unavailable") {
    return {
      ...base,
      configVersion: partnerConfig.version || ENTERPRISE_IDC_VERSION,
      fields: [],
      stages: [],
      journeyUnavailable: true,
      dtoSource: "published_product_journey",
    };
  }
  if (!published) {
    if (localUnpublishedJourneysEnabled() && definition.enterpriseProductCode === "PERSONAL_LOAN") {
      const transactionType = definition.transactionType === "balance_transfer" ? "balance_transfer" : "fresh";
      return projectPersonalLoanJourneyConfig({
        compassProductCode: productCode,
        enterpriseProductCode: definition.enterpriseProductCode,
        productLabel: definition.productLabel,
        transactionType,
        isSecured: definition.isSecured,
        borrowerKind: definition.borrowerKind,
        otpVerification: compassOtpEnabled() ? "on" : "off",
        otpEnabled: compassOtpEnabled(),
      });
    }
    if (localUnpublishedJourneysEnabled() && definition.enterpriseProductCode === "LAP") {
      const transactionType = definition.transactionType === "balance_transfer" ? "balance_transfer" : "fresh";
      return projectLapJourneyConfig({
        compassProductCode: productCode,
        enterpriseProductCode: definition.enterpriseProductCode,
        productLabel: definition.productLabel,
        transactionType,
        isSecured: definition.isSecured,
        borrowerKind: definition.borrowerKind,
        otpVerification: compassOtpEnabled() ? "on" : "off",
        otpEnabled: compassOtpEnabled(),
      });
    }
    if (localUnpublishedJourneysEnabled() && definition.enterpriseProductCode === "EDUCATION_LOAN") {
      return projectLocalJourneyConfig(educationLoanJourneyDraft(), {
        compassProductCode: productCode,
        enterpriseProductCode: definition.enterpriseProductCode,
        productLabel: definition.productLabel,
        isSecured: definition.isSecured,
        borrowerKind: definition.borrowerKind,
        otpVerification: compassOtpEnabled() ? "on" : "off",
        otpEnabled: compassOtpEnabled(),
        configVersion: "local-unpublished-education-loan",
      });
    }
    if (localUnpublishedJourneysEnabled() && (definition.enterpriseProductCode === "WORKING_CAPITAL_SECURED" || definition.enterpriseProductCode === "WORKING_CAPITAL_UNSECURED")) {
      return projectLocalJourneyConfig(workingCapitalJourneyDraft(), {
        compassProductCode: productCode,
        enterpriseProductCode: definition.enterpriseProductCode,
        productLabel: definition.productLabel,
        isSecured: definition.isSecured,
        borrowerKind: definition.borrowerKind,
        otpVerification: compassOtpEnabled() ? "on" : "off",
        otpEnabled: compassOtpEnabled(),
        configVersion: "local-unpublished-working-capital",
      });
    }
    if (localUnpublishedJourneysEnabled() && definition.enterpriseProductCode === "BUSINESS_LOAN_UNSECURED") {
      return projectUnsecuredBusinessLoanJourneyConfig({
        compassProductCode: productCode,
        enterpriseProductCode: definition.enterpriseProductCode,
        productLabel: definition.productLabel,
        transactionType: "fresh",
        isSecured: definition.isSecured,
        borrowerKind: definition.borrowerKind,
        otpVerification: compassOtpEnabled() ? "on" : "off",
        otpEnabled: compassOtpEnabled(),
      });
    }
    return {
      ...base,
      configVersion: partnerConfig.version || ENTERPRISE_IDC_VERSION,
      fields,
      stages: [],
      dtoSource: "enterprise_initial_data_collection",
    };
  }
  const mobileCapture = normalizeMobileCapture(published.mobileCapture);
  const otpVerification = normalizeOtpVerification(published.otpVerification);
  const orderedStages = governedPublicStages(
    [...published.stages].sort((a, b) => a.sequence - b.sequence),
    mobileCapture,
    otpVerification,
  );
  return {
    ...base,
    productLabel: published.productLabel,
    configVersion: `journey-v${published.journeyVersion}`,
    fields: published.fields.map((field) =>
      projectPublishedJourneyField(field, field.purpose || "application", definition.enterpriseProductCode),
    ),
    mobileCapture,
    otpVerification,
    otpEnabled: otpVerification === "on" && compassOtpEnabled(),
    ...compassOtpPublicFields(),
    stages: orderedStages.map((stage) => stage.stageId),
    journeyVersion: published.journeyVersion,
    journeyStages: orderedStages.map((stage) => ({
      stageId: stage.stageId,
      kind: stage.kind,
      label: stage.label,
      sequence: stage.sequence,
    })),
    advantageEnabled: published.advantageEnabled,
    consentVersion: published.consentVersion,
    confirmation: published.confirmation,
    dtoSource: "published_product_journey",
  };
}

function rendererFieldType(fieldType: string): CompassJourneyFieldType {
  if (fieldType === "mobile") return "tel";
  if (fieldType === "currency" || fieldType === "number" || fieldType === "percentage") {
    return fieldType === "currency" ? "currency" : "number";
  }
  if (fieldType === "single_select" || fieldType === "yes_no" || fieldType === "radio" || fieldType === "multi_select") {
    return "select";
  }
  if (fieldType === "location") return "city";
  if (fieldType === "repeatable_group") return "repeatable";
  return "text";
}

function rendererChildFieldType(fieldType: string): CompassJourneyFieldType | "searchable_master" {
  if (fieldType === "searchable_master") return "searchable_master";
  return rendererFieldType(fieldType);
}

function isOccupationFieldId(fieldId: string): boolean {
  return fieldId === "occupation" || fieldId === "idc:occupation";
}

/** Live Catalyst One occupation master. Published snapshots must not flatten employment parents. */
function liveOccupationOptions(): NonNullable<CompassJourneyFieldDef["options"]> {
  return buildPartnerOpportunityJourneyConfig().optionSets.occupation.map((option) => ({
    value: option.value,
    label: option.label,
    ...(option.parentId ? { parentId: option.parentId } : {}),
  }));
}

function projectSlider(slider: JourneyFieldDraft["slider"]): CompassJourneyFieldDef["slider"] {
  if (!slider) return undefined;
  return {
    unit: slider.unit,
    min: slider.min,
    max: slider.max,
    ...(slider.responsiveTo ? { responsiveTo: slider.responsiveTo } : {}),
    ...(slider.combinedWith ? { combinedWith: slider.combinedWith } : {}),
    ...(slider.notAbove ? { notAbove: slider.notAbove } : {}),
  };
}

function projectPublishedJourneyField(
  field: JourneyFieldDraft,
  purpose: CompassJourneyFieldDef["purpose"],
  enterpriseProductCode?: string,
): CompassJourneyFieldDef {
  const amountRange = getApprovedCustomerEnquiryAmountRange(enterpriseProductCode);
  const limit = field.slider?.productLimit === "enquiry_amount"
    ? amountRange
    : field.slider?.productLimit === "enquiry_tenure"
      ? getApprovedCustomerEnquiryTenureRange(enterpriseProductCode)
      : null;
  const slider = projectSlider(field.slider);
  if (slider && limit) {
    slider.min = limit.min;
    slider.max = limit.max;
  }
  if (slider?.combinedWith && amountRange) {
    slider.combinedWith = { ...slider.combinedWith, min: amountRange.min, max: amountRange.max };
  }
  return {
    fieldId: field.fieldId,
    label: field.label,
    helpText: field.helpText,
    fieldType: rendererFieldType(field.fieldType),
    required: field.required,
    options: isOccupationFieldId(field.fieldId) ? liveOccupationOptions() : field.options,
    selection: field.fieldType === "multi_select" ? "multiple" : "single",
    visibleWhen: field.visibleWhen,
    requiredWhen: field.requiredWhen,
    children: field.children?.map((child) => ({
      fieldId: child.fieldId,
      label: child.label,
      fieldType: rendererChildFieldType(child.fieldType),
      options: child.options,
      visibleWhen: child.visibleWhen,
      requiredWhen: child.requiredWhen,
      ...(child.slider ? { min: child.min, max: child.max, slider: projectSlider(child.slider) } : {}),
    })),
    min: limit?.min ?? field.min,
    max: limit?.max ?? field.max,
    ...(slider ? { slider } : {}),
    ...(field.profileVariants?.length ? { profileVariants: field.profileVariants } : {}),
    sequence: field.sequence,
    groupId: field.stageId,
    purpose,
    purposeSource: "configured",
    stageId: field.stageId,
    visibleWhenField: equalsCondition(field.visibleWhen).field,
    visibleWhenValues: equalsCondition(field.visibleWhen).values,
    requiredWhenField: equalsCondition(field.requiredWhen).field,
    requiredWhenValues: equalsCondition(field.requiredWhen).values,
    notRequiredWhenFilled: field.notRequiredWhenFilled,
  };
}

/** Public DTO for a product that exists only as a published journey. No enterprise record is read. */
export async function buildPublishedProductJourneyConfig(
  organizationId: string,
  productCode: string,
  pinnedVersion?: number | null,
): Promise<CompassJourneyConfigDto | null> {
  const published = await resolvePublishedJourney(organizationId, productCode, pinnedVersion ?? null);
  if (!published) return null;
  const mobileCapture = normalizeMobileCapture(published.mobileCapture);
  const otpVerification = normalizeOtpVerification(published.otpVerification);
  const orderedStages = governedPublicStages(
    [...published.stages].sort((a, b) => a.sequence - b.sequence),
    mobileCapture,
    otpVerification,
  );
  const productFacts = findCompassProductDefinition(published.productCode);
  if (!productFacts) {
    throw new Error("PRODUCT_CONFIGURATION_UNAVAILABLE");
  }
  return {
    productCode: published.productCode,
    enterpriseProductCode: productFacts.enterpriseProductCode,
    productLabel: productFacts.productLabel,
    transactionType: productFacts.transactionType,
    isSecured: productFacts.isSecured,
    borrowerKind: productFacts.borrowerKind,
    configVersion: `journey-v${published.journeyVersion}`,
    fields: published.fields.map((field) =>
      projectPublishedJourneyField(
        field,
        field.purpose === "" ? undefined : field.purpose,
        productFacts.enterpriseProductCode,
      ),
    ),
    mobileCapture,
    otpVerification,
    otpEnabled: otpVerification === "on" && compassOtpEnabled(),
    ...compassOtpPublicFields(),
    stages: orderedStages.map((stage) => stage.stageId),
    journeyVersion: published.journeyVersion,
    journeyStages: orderedStages.map((stage) => ({
      stageId: stage.stageId,
      kind: stage.kind,
      label: stage.label,
      sequence: stage.sequence,
    })),
    advantageEnabled: published.advantageEnabled,
    consentVersion: published.consentVersion,
    confirmation: published.confirmation,
    requestedAmountMax: null,
    requestedAmountMaxLabel: null,
    dtoSource: "published_product_journey",
  };
}

/** Explicit IDC import. Does not publish and is not called from a config read. */
function compassCodeForJourneyImport(productCode: string): CompassProductCode | null {
  const active = parseActiveCompassProductCode(productCode);
  if (active) return active;
  const canonical = canonicalizeProductCode(productCode);
  if (!canonical) return null;
  return (
    COMPASS_PRODUCT_REGISTRY.find((entry) => entry.enterpriseProductCode === canonical)?.compassCode ??
    null
  );
}

export async function buildIdcJourneyDraft(
  productCode: string,
  organizationId?: string,
): Promise<JourneyDraft> {
  const active = compassCodeForJourneyImport(productCode);
  if (!active) {
    throw new Error("IDC_PRODUCT_UNKNOWN");
  }
  void organizationId;
  const definition = getCompassProductDefinition(active);
  const partnerConfig = buildPartnerOpportunityJourneyConfig();
  const sections = resolveVisibleIdcSections(partnerConfig.detailSections, {
    primaryBorrowerKind: definition.borrowerKind,
    productCode: definition.enterpriseProductCode,
    values: {
      transactionType: definition.transactionType,
      lendingType: definition.isSecured ? "secured" : "unsecured",
    },
    deferUnknownValueGates: true,
  });
  const fields: Array<CompassJourneyFieldDef & { sectionOrder: number }> = [];
  for (const section of sections) {
    for (const field of section.fields) {
      const mapped = mapIdcField(
        field,
        partnerConfig.optionSets,
        section.sectionId,
        definition.enterpriseProductCode,
      );
      const bootstrapMatch = bootstrapProductJourneyFields(definition.enterpriseProductCode).find((row) =>
        journeyFieldMatchesIdcKey(row, field.key),
      );
      fields.push({
        ...mapped,
        label:
          definition.enterpriseProductCode === "HOME_LOAN_BT" && bootstrapMatch?.label
            ? bootstrapMatch.label
            : mapped.label,
        helpText: hlbtCustomerHelp(definition.enterpriseProductCode, field.key, mapped.helpText),
        sectionOrder: section.displayOrder,
      });
    }
  }
  fields.sort(
    (a, b) =>
      a.sectionOrder - b.sectionOrder ||
      (a.sequence ?? 0) - (b.sequence ?? 0) ||
      a.fieldId.localeCompare(b.fieldId),
  );
  fields.forEach((field, index) => {
    field.sequence = index + 1;
  });
  const projected = { fields };
  const stageIds = [
    "welcome",
    "mobile",
    "displayName",
    "recommendation",
    "analysing",
    "lenders",
    ...(definition.advantageEnabled ? ["advantage"] : []),
    "email",
    "application",
    "review",
    "documents",
    "confirmation",
  ];
  return buildJourneyDraftFromProjection({
    productCode: definition.enterpriseProductCode,
    productLabel: definition.productLabel,
    advantageEnabled: definition.advantageEnabled,
    stageIds,
    fields: projected.fields.map((field) => ({
      fieldId: field.fieldId,
      label: field.label,
      helpText: field.helpText,
      fieldType: field.fieldType,
      required: field.required,
      sequence: field.sequence ?? 0,
      options: field.options,
      purpose: field.purpose,
      visibleWhenField: field.visibleWhenField,
      visibleWhenValues: field.visibleWhenValues,
      requiredWhenField: field.requiredWhenField,
      requiredWhenValues: field.requiredWhenValues,
      notRequiredWhenFilled: field.notRequiredWhenFilled,
      min: field.min,
      max: field.max,
    })),
  });
}


export function buildCompassJourneyConfigFromRows(
  productCode: CompassProductCode,
  journeyFields?: ProductJourneyFieldRow[] | null,
): CompassJourneyConfigDto {
  const definition = getCompassProductDefinition(productCode);
  const partnerConfig = buildPartnerOpportunityJourneyConfig();
  const transactionType = definition.transactionType;
  const values = {
    transactionType,
    lendingType: definition.isSecured ? "secured" : "unsecured",
  };
  const effectiveJourney =
    journeyFields && journeyFields.length > 0
      ? [...journeyFields]
      : bootstrapProductJourneyFields(definition.enterpriseProductCode);
  const captureRows = [...effectiveJourney]
    .filter((row) => row.capture)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  const visibleSections = resolveVisibleIdcSections(partnerConfig.detailSections, {
    primaryBorrowerKind: definition.borrowerKind,
    productCode: definition.enterpriseProductCode,
    values,
    journeyFields: captureRows,
  });

  const fields: CompassJourneyFieldDef[] = [];
  for (const section of visibleSections) {
    for (const field of section.fields) {
      if (captureRows.length > 0 && !IDENTITY_KEYS.has(field.key) && !captureRows.some((row) => journeyFieldMatchesIdcKey(row, field.key))) {
        continue;
      }
      const match = captureRows.find((row) => journeyFieldMatchesIdcKey(row, field.key));
      const mapped = mapIdcField(
        field,
        partnerConfig.optionSets,
        section.sectionId,
        definition.enterpriseProductCode,
      );
      fields.push({
        ...mapped,
        label:
          definition.enterpriseProductCode === "HOME_LOAN_BT" && match?.label ? match.label : mapped.label,
        helpText: hlbtCustomerHelp(definition.enterpriseProductCode, field.key, mapped.helpText),
        required: match ? match.mandatoryForRecommendation : Boolean(field.required),
        capture: true,
        mandatoryForRecommendation: match?.mandatoryForRecommendation,
        applicability: match?.applicability,
        captureStepId: match?.captureStepId ?? null,
        sequence: match?.displayOrder ?? field.displayOrder,
      });
    }
  }

  const hasMobile = fields.some((f) => f.fieldId === "mobilePrimary" || f.fieldId === "mobile");
  if (!hasMobile) {
    const mobileCapture = partnerConfig.customerCapture.fields.find(
      (f) => f.key === "mobilePrimary" || f.inputMode === "tel",
    );
    if (mobileCapture) {
      fields.unshift({
        ...mapIdcField(
          mobileCapture,
          partnerConfig.optionSets,
          "identity",
          definition.enterpriseProductCode,
        ),
        capture: true,
        captureStepId: "mobile",
      });
    }
  }

  for (const row of captureRows) {
    const already = fields.some((field) => field.fieldId === row.fieldId || (row.idcKeys ?? []).includes(field.fieldId));
    if (already) continue;
    if (!row.captureStepId) continue;
    fields.push({
      fieldId: row.fieldId,
      label: resolveProductJourneyFieldLabel(row.fieldId, row.label),
      fieldType: "text",
      required: row.mandatoryForRecommendation,
      sequence: row.displayOrder,
      groupId: "product_journey",
      capture: true,
      mandatoryForRecommendation: row.mandatoryForRecommendation,
      applicability: row.applicability,
      captureStepId: row.captureStepId,
    });
  }

  fields.sort((a, b) => a.sequence - b.sequence);

  return {
    productCode,
    enterpriseProductCode: definition.enterpriseProductCode,
    productLabel: definition.productLabel,
    transactionType: definition.transactionType,
    isSecured: definition.isSecured,
    borrowerKind: definition.borrowerKind,
    configVersion: partnerConfig.version || ENTERPRISE_IDC_VERSION,
    fields,
    stages: [],
    otpEnabled: compassOtpEnabled(),
    ...compassOtpPublicFields(),
    requestedAmountMax: getApprovedMaxRequestedAmountRupees(definition.enterpriseProductCode),
    requestedAmountMaxLabel: getApprovedRequestedAmountMaxLabel(definition.enterpriseProductCode),
    dtoSource: "enterprise_initial_data_collection",
  };
}
