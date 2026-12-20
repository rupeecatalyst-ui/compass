import { compareExactDecimal, parseExactPercent } from "@/lib/product-programme-operations/money";
import { parseMark } from "@/lib/commercial-intelligence/exact-marks";

/**
 * Commercial scoring configuration.
 * ROI category configuration owns interest-rate thresholds.
 * This record owns marks, conversion bands, and component weightages.
 * Home Loan and Home Loan Balance Transfer do not use this record.
 */
export const COMMERCIAL_SCORING_PROFILES = [
  { productCode: "PERSONAL_LOAN", securityProfile: "unsecured", weights: { roi: 20, ltv: 0, financial: 40, bureau: 15, conduct: 25 } },
  { productCode: "LAP", securityProfile: "secured", weights: { roi: 20, ltv: 20, financial: 20, bureau: 15, conduct: 25 } },
  { productCode: "BUSINESS_LOAN_UNSECURED", securityProfile: "unsecured", weights: { roi: 20, ltv: 0, financial: 40, bureau: 15, conduct: 25 } },
  { productCode: "EDUCATION_LOAN", securityProfile: "secured", weights: { roi: 20, ltv: 20, financial: 20, bureau: 15, conduct: 25 } },
  { productCode: "EDUCATION_LOAN", securityProfile: "unsecured", weights: { roi: 20, ltv: 0, financial: 40, bureau: 15, conduct: 25 } },
  { productCode: "WORKING_CAPITAL_SECURED", securityProfile: "secured", weights: { roi: 20, ltv: 20, financial: 20, bureau: 15, conduct: 25 } },
  { productCode: "WORKING_CAPITAL_UNSECURED", securityProfile: "unsecured", weights: { roi: 20, ltv: 0, financial: 40, bureau: 15, conduct: 25 } },
] as const;

export type CommercialScoringSecurity = "secured" | "unsecured";

export type CommercialScoringWeights = {
  roi: number;
  ltv: number;
  financial: number;
  bureau: number;
  conduct: number;
};

export type CommercialScoringContract = {
  roiMarks: { A: string; B: string; C: string };
  ltvAtLeast: readonly { floor: string; marks: string }[];
  ltvBelowAll: string;
  financialAtLeast: readonly { floor: string; secured: string; unsecured: string }[];
  financialAbove100Below110: { secured: string; unsecured: string };
  financialExactly100: { secured: string; unsecured: string };
  standardCibil: readonly { atLeast: number; marks: string }[];
  firstTimeCibil: readonly { atLeast: number; marks: string }[];
  conductOnTime: string;
  conductByDelay: { "1": string; "2": string; "3": string; more_than_3: string };
  wcConduct: {
    all_regular: string;
    interest_delays: string;
    delayed_emi: string;
    excess_utilisation: string;
    lc_devolvement: string;
    bg_invocation: string;
    irregular_overdue: string;
  };
  /** Internal Credit & Risk bureau bands. Not official CMR equivalents. */
  wcBureau?: {
    strong: string;
    satisfactory: string;
    moderate: string;
    elevated: string;
  };
  weights: CommercialScoringWeights;
};

export type CommercialScoringConfigurationRow = {
  id: string;
  productCode: string;
  securityProfile: CommercialScoringSecurity;
  contract: CommercialScoringContract;
  lineageId: string;
  versionNumber: number;
  previousVersionId: string | null;
  lifecycleStatus: "draft" | "checker_review" | "approved" | "rejected" | "active" | "superseded";
  labelledUnapproved: boolean;
  simulationOnly: boolean;
  makerUserId: string;
  checkerUserId?: string | null;
  effectiveFrom: string;
  effectiveUntil?: string | null;
  isDeleted?: boolean;
};

export type CommercialScoringResolution =
  | { status: "effective"; configurationId: string; versionNumber: number; contract: CommercialScoringContract }
  | { status: "missing" }
  | { status: "unapproved" }
  | { status: "invalid"; reason: string };

const SHARED_MARKS = {
  roiMarks: { A: "20", B: "15", C: "10" },
  ltvAtLeast: [
    { floor: "70", marks: "20" },
    { floor: "60", marks: "17" },
    { floor: "50", marks: "14" },
    { floor: "40", marks: "10" },
  ],
  ltvBelowAll: "5",
  financialAtLeast: [
    { floor: "150", secured: "20", unsecured: "40" },
    { floor: "125", secured: "17", unsecured: "34" },
    { floor: "110", secured: "14", unsecured: "28" },
  ],
  financialAbove100Below110: { secured: "10", unsecured: "20" },
  financialExactly100: { secured: "5", unsecured: "10" },
  standardCibil: [
    { atLeast: 750, marks: "15" },
    { atLeast: 700, marks: "12" },
    { atLeast: 650, marks: "8" },
    { atLeast: 0, marks: "4" },
  ],
  firstTimeCibil: [
    { atLeast: 750, marks: "40" },
    { atLeast: 700, marks: "32" },
    { atLeast: 650, marks: "21.33" },
    { atLeast: 0, marks: "10.67" },
  ],
  conductOnTime: "25",
  conductByDelay: { "1": "20", "2": "15", "3": "10", more_than_3: "5" },
  wcConduct: {
    all_regular: "25",
    interest_delays: "20",
    delayed_emi: "20",
    excess_utilisation: "15",
    lc_devolvement: "10",
    bg_invocation: "10",
    irregular_overdue: "5",
  },
  wcBureau: {
    strong: "15",
    satisfactory: "12",
    moderate: "8",
    elevated: "4",
  },
} as const;

export function isCommercialScoringProfile(productCode: string, securityProfile: string): boolean {
  return COMMERCIAL_SCORING_PROFILES.some(
    (profile) => profile.productCode === productCode && profile.securityProfile === securityProfile,
  );
}

export function approvedCommercialScoringContract(productCode: string, securityProfile: string): CommercialScoringContract | null {
  const profile = COMMERCIAL_SCORING_PROFILES.find(
    (item) => item.productCode === productCode && item.securityProfile === securityProfile,
  );
  if (!profile) return null;
  return {
    ...SHARED_MARKS,
    ltvAtLeast: SHARED_MARKS.ltvAtLeast.map((band) => ({ ...band })),
    financialAtLeast: SHARED_MARKS.financialAtLeast.map((band) => ({ ...band })),
    standardCibil: SHARED_MARKS.standardCibil.map((band) => ({ ...band })),
    firstTimeCibil: SHARED_MARKS.firstTimeCibil.map((band) => ({ ...band })),
    conductByDelay: { ...SHARED_MARKS.conductByDelay },
    wcConduct: { ...SHARED_MARKS.wcConduct },
    wcBureau: { ...SHARED_MARKS.wcBureau },
    financialAbove100Below110: { ...SHARED_MARKS.financialAbove100Below110 },
    financialExactly100: { ...SHARED_MARKS.financialExactly100 },
    roiMarks: { ...SHARED_MARKS.roiMarks },
    weights: { ...profile.weights },
  };
}

function readableMark(value: string): string | null {
  return parseMark(value, "marks");
}

function withinWeight(mark: string, weight: number): boolean {
  const exact = readableMark(mark);
  const ceiling = parseExactPercent(String(weight), "weight");
  if (!exact || !ceiling || exact.startsWith("-")) return false;
  return compareExactDecimal(exact, ceiling) <= 0;
}

export function transferredWeights(contract: CommercialScoringContract, firstTimeBorrower: boolean): CommercialScoringWeights {
  if (!firstTimeBorrower) return { ...contract.weights };
  return {
    ...contract.weights,
    bureau: contract.weights.bureau + contract.weights.conduct,
    conduct: 0,
  };
}

export function validateCommercialScoringContract(
  contract: CommercialScoringContract,
  securityProfile: CommercialScoringSecurity,
): { ok: true; contract: CommercialScoringContract } | { ok: false; reason: string } {
  const weights = contract.weights;
  const weightValues = [weights.roi, weights.ltv, weights.financial, weights.bureau, weights.conduct];
  if (weightValues.some((value) => !Number.isInteger(value) || value < 0)) {
    return { ok: false, reason: "SCORING_WEIGHT_INVALID" };
  }
  if (weightValues.reduce((sum, value) => sum + value, 0) !== 100) {
    return { ok: false, reason: "SCORING_WEIGHTS_NOT_100" };
  }
  const roiMarks = [contract.roiMarks.A, contract.roiMarks.B, contract.roiMarks.C];
  if (roiMarks.some((mark) => !withinWeight(mark, weights.roi))) return { ok: false, reason: "SCORING_MARK_EXCEEDS_WEIGHT" };
  if (weights.ltv > 0) {
    const ltvMarks = [...contract.ltvAtLeast.map((band) => band.marks), contract.ltvBelowAll];
    if (ltvMarks.some((mark) => !withinWeight(mark, weights.ltv))) return { ok: false, reason: "SCORING_MARK_EXCEEDS_WEIGHT" };
  }
  const financialMarks = securityProfile === "secured"
    ? [
      ...contract.financialAtLeast.map((band) => band.secured),
      contract.financialAbove100Below110.secured,
      contract.financialExactly100.secured,
    ]
    : [
      ...contract.financialAtLeast.map((band) => band.unsecured),
      contract.financialAbove100Below110.unsecured,
      contract.financialExactly100.unsecured,
    ];
  if (financialMarks.some((mark) => !withinWeight(mark, weights.financial))) {
    return { ok: false, reason: "SCORING_MARK_EXCEEDS_WEIGHT" };
  }
  if (contract.standardCibil.some((band) => !withinWeight(band.marks, weights.bureau))) {
    return { ok: false, reason: "SCORING_MARK_EXCEEDS_WEIGHT" };
  }
  const transferredBureau = weights.bureau + weights.conduct;
  if (contract.firstTimeCibil.some((band) => !withinWeight(band.marks, transferredBureau))) {
    return { ok: false, reason: "SCORING_MARK_EXCEEDS_WEIGHT" };
  }
  const conductMarks = [contract.conductOnTime, ...Object.values(contract.conductByDelay), ...Object.values(contract.wcConduct)];
  if (weights.conduct > 0 && conductMarks.some((mark) => !withinWeight(mark, weights.conduct))) {
    return { ok: false, reason: "SCORING_MARK_EXCEEDS_WEIGHT" };
  }
  if (contract.wcBureau) {
    const bureauMarks = Object.values(contract.wcBureau);
    if (bureauMarks.some((mark) => !withinWeight(mark, weights.bureau))) {
      return { ok: false, reason: "SCORING_MARK_EXCEEDS_WEIGHT" };
    }
  }
  const ltvFloors = contract.ltvAtLeast.map((band) => band.floor);
  if (new Set(ltvFloors).size !== ltvFloors.length) return { ok: false, reason: "SCORING_BAND_OVERLAP" };
  for (let index = 1; index < contract.ltvAtLeast.length; index += 1) {
    const higher = parseExactPercent(contract.ltvAtLeast[index - 1]!.floor, "ltv");
    const lower = parseExactPercent(contract.ltvAtLeast[index]!.floor, "ltv");
    if (!higher || !lower || compareExactDecimal(higher, lower) <= 0) return { ok: false, reason: "SCORING_BAND_OVERLAP" };
  }
  const cibilFloors = contract.standardCibil.map((band) => band.atLeast);
  if (new Set(cibilFloors).size !== cibilFloors.length) return { ok: false, reason: "SCORING_BAND_OVERLAP" };
  for (let index = 1; index < contract.standardCibil.length; index += 1) {
    if (contract.standardCibil[index - 1]!.atLeast <= contract.standardCibil[index]!.atLeast) {
      return { ok: false, reason: "SCORING_BAND_OVERLAP" };
    }
  }
  if (contract.financialAtLeast.length === 0 || contract.standardCibil.length === 0 || contract.firstTimeCibil.length === 0) {
    return { ok: false, reason: "SCORING_CONFIGURATION_INCOMPLETE" };
  }
  return { ok: true, contract };
}

export function approvedScoringRows(productCode: string, securityProfile: CommercialScoringSecurity): CommercialScoringConfigurationRow[] {
  const contract = approvedCommercialScoringContract(productCode, securityProfile);
  if (!contract) return [];
  return [{
    id: `approved-${productCode}-${securityProfile}`,
    productCode,
    securityProfile,
    contract,
    lineageId: `${productCode}:${securityProfile}`,
    versionNumber: 1,
    previousVersionId: null,
    lifecycleStatus: "active",
    labelledUnapproved: false,
    simulationOnly: false,
    makerUserId: "scoring-maker",
    checkerUserId: "scoring-checker",
    effectiveFrom: "2026-01-01T00:00:00.000Z",
    effectiveUntil: null,
  }];
}

export type CommercialScoringTransitionAction = "submit_review" | "approve" | "reject" | "activate";

export function createCommercialScoringDraftRow(input: {
  id: string;
  makerUserId: string;
  productCode: string;
  securityProfile: string;
  contract: CommercialScoringContract;
  effectiveFrom: string;
  existing: CommercialScoringConfigurationRow[];
}): { ok: true; row: CommercialScoringConfigurationRow } | { ok: false; reason: string } {
  if (!isCommercialScoringProfile(input.productCode, input.securityProfile)) {
    return { ok: false, reason: "SCORING_PROFILE_NOT_CONFIGURABLE" };
  }
  const securityProfile = input.securityProfile as CommercialScoringSecurity;
  const validated = validateCommercialScoringContract(input.contract, securityProfile);
  if (!validated.ok) return validated;
  if (!input.effectiveFrom || Number.isNaN(Date.parse(input.effectiveFrom))) {
    return { ok: false, reason: "SCORING_EFFECTIVE_DATE_INVALID" };
  }
  const rows = input.existing.filter(
    (row) => row.productCode === input.productCode && row.securityProfile === securityProfile && row.isDeleted !== true,
  );
  const inFlight = rows.find((row) => row.lifecycleStatus === "draft" || row.lifecycleStatus === "checker_review" || row.lifecycleStatus === "approved");
  if (inFlight) return { ok: false, reason: "SCORING_VERSION_IN_FLIGHT" };
  const latest = [...rows].sort((left, right) => right.versionNumber - left.versionNumber)[0];
  return {
    ok: true,
    row: {
      id: input.id,
      productCode: input.productCode,
      securityProfile,
      contract: validated.contract,
      lineageId: latest?.lineageId ?? `${input.productCode}:${securityProfile}`,
      versionNumber: latest ? latest.versionNumber + 1 : 1,
      previousVersionId: latest?.id ?? null,
      lifecycleStatus: "draft",
      labelledUnapproved: true,
      simulationOnly: true,
      makerUserId: input.makerUserId,
      checkerUserId: null,
      effectiveFrom: new Date(input.effectiveFrom).toISOString(),
      effectiveUntil: null,
    },
  };
}

export function transitionCommercialScoringConfiguration(input: {
  rows: CommercialScoringConfigurationRow[];
  rowId: string;
  action: CommercialScoringTransitionAction;
  actorUserId: string;
  asOf?: string;
}): { ok: true; rows: CommercialScoringConfigurationRow[] } | { ok: false; reason: string } {
  const row = input.rows.find((item) => item.id === input.rowId && item.isDeleted !== true);
  if (!row) return { ok: false, reason: "SCORING_VERSION_MISSING" };
  if (input.action === "submit_review" && row.lifecycleStatus !== "draft") return { ok: false, reason: "SCORING_TRANSITION_INVALID" };
  if ((input.action === "approve" || input.action === "reject") && row.lifecycleStatus !== "checker_review") {
    return { ok: false, reason: "SCORING_TRANSITION_INVALID" };
  }
  if ((input.action === "approve" || input.action === "activate") && row.makerUserId === input.actorUserId) {
    return { ok: false, reason: "SCORING_MAKER_CHECKER" };
  }
  if (input.action === "activate") return activateCommercialScoringConfiguration({ rows: input.rows, rowId: input.rowId, checkerUserId: input.actorUserId });
  return {
    ok: true,
    rows: input.rows.map((item) => {
      if (item.id !== row.id) return item;
      if (input.action === "submit_review") return { ...item, lifecycleStatus: "checker_review" };
      if (input.action === "reject") return { ...item, lifecycleStatus: "rejected", checkerUserId: input.actorUserId };
      return { ...item, lifecycleStatus: "approved", checkerUserId: input.actorUserId, labelledUnapproved: false, simulationOnly: false };
    }),
  };
}

export function activateCommercialScoringConfiguration(input: {
  rows: CommercialScoringConfigurationRow[];
  rowId: string;
  checkerUserId: string;
}): { ok: true; rows: CommercialScoringConfigurationRow[] } | { ok: false; reason: string } {
  const row = input.rows.find((item) => item.id === input.rowId && item.isDeleted !== true);
  if (!row) return { ok: false, reason: "SCORING_VERSION_MISSING" };
  if (row.lifecycleStatus !== "approved") return { ok: false, reason: "SCORING_NOT_APPROVED" };
  if (row.labelledUnapproved || row.simulationOnly) return { ok: false, reason: "SCORING_UNAPPROVED" };
  if (row.makerUserId === input.checkerUserId) return { ok: false, reason: "SCORING_MAKER_CHECKER" };
  const validated = validateCommercialScoringContract(row.contract, row.securityProfile);
  if (!validated.ok) return validated;
  return {
    ok: true,
    rows: input.rows.map((item) => {
      if (item.id === row.id) {
        return { ...item, lifecycleStatus: "active", checkerUserId: input.checkerUserId, contract: validated.contract };
      }
      if (item.productCode === row.productCode && item.securityProfile === row.securityProfile && item.lifecycleStatus === "active") {
        return { ...item, lifecycleStatus: "superseded", effectiveUntil: row.effectiveFrom };
      }
      return item;
    }),
  };
}

export function resolveEffectiveCommercialScoring(input: {
  rows: readonly CommercialScoringConfigurationRow[];
  productCode: string;
  securityProfile: CommercialScoringSecurity;
  asOf?: string;
}): CommercialScoringResolution {
  const asOf = Date.parse(input.asOf ?? new Date().toISOString());
  const profileRows = input.rows.filter(
    (row) => row.productCode === input.productCode && row.securityProfile === input.securityProfile && row.isDeleted !== true,
  );
  if (profileRows.length === 0) return { status: "missing" };
  const active = profileRows.filter((row) => row.lifecycleStatus === "active" && !row.labelledUnapproved && !row.simulationOnly);
  if (active.length > 1) return { status: "invalid", reason: "SCORING_AMBIGUOUS_ACTIVE_VERSION" };
  if (active.length === 0) return { status: "unapproved" };
  const row = active[0]!;
  if (row.makerUserId && row.checkerUserId && row.makerUserId === row.checkerUserId) {
    return { status: "invalid", reason: "SCORING_MAKER_CHECKER" };
  }
  const starts = Date.parse(row.effectiveFrom);
  const ends = row.effectiveUntil ? Date.parse(row.effectiveUntil) : null;
  if (Number.isNaN(starts) || starts > asOf || (ends != null && ends <= asOf)) {
    return { status: "invalid", reason: "SCORING_NOT_EFFECTIVE" };
  }
  const validated = validateCommercialScoringContract(row.contract, row.securityProfile);
  if (!validated.ok) return { status: "invalid", reason: validated.reason };
  return {
    status: "effective",
    configurationId: row.id,
    versionNumber: row.versionNumber,
    contract: validated.contract,
  };
}

export function resolveHistoricalCommercialScoring(
  rows: readonly CommercialScoringConfigurationRow[],
  configurationId: string,
): CommercialScoringResolution {
  const row = rows.find((item) => item.id === configurationId && item.isDeleted !== true);
  if (!row) return { status: "missing" };
  if (row.lifecycleStatus === "draft" || row.lifecycleStatus === "checker_review" || row.lifecycleStatus === "rejected") {
    return { status: "unapproved" };
  }
  const validated = validateCommercialScoringContract(row.contract, row.securityProfile);
  if (!validated.ok) return { status: "invalid", reason: validated.reason };
  return { status: "effective", configurationId: row.id, versionNumber: row.versionNumber, contract: validated.contract };
}

export function commercialScoringAuthorityStatement(resolution: CommercialScoringResolution): string {
  if (resolution.status === "effective") return `Commercial scoring configuration version ${resolution.versionNumber} is in effect.`;
  if (resolution.status === "unapproved") return "Commercial scoring configuration is not approved.";
  if (resolution.status === "invalid") return "Commercial scoring configuration is invalid.";
  return "Commercial scoring configuration is not published.";
}
