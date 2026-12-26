/**
 * Milestone 06 — historical Reports & Analytics.
 * Projection over Opportunity, Deal, Digital Lead, Accounting, and commercial records.
 * Does not duplicate Mission Control live operational intelligence.
 */

export type ReportsFactAvailability = "actual" | "unavailable" | "restricted";

export type ReportsNamedCount = {
  name: string;
  value: number;
};

export type ReportsNamedAmount = {
  name: string;
  amount: number | null;
  availability: ReportsFactAvailability;
};

export type ReportsConversion = {
  numerator: number;
  denominator: number;
  ratePct: number | null;
  definition: string;
};

export type ReportsFinancialCategory = {
  id: string;
  label: string;
  amount: number | null;
  availability: ReportsFactAvailability;
  recognition: "projected" | "committed" | "earned" | "invoiced" | "received" | "outstanding" | "payable" | "loan_amount";
};

export type ReportsDrillRow = {
  id: string;
  label: string;
  kind: "opportunity" | "deal";
  href: string;
  productLabel: string;
  sourceLabel: string;
  status: string;
  amount: number | null;
  amountAvailability: ReportsFactAvailability;
};

export type MissionControlReportsPack = {
  asOf: string;
  recordScope: "isolated_certification" | "governed_records";
  commercialPerformanceLabel: "isolated_certification_records" | "governed_records";
  period: { from: string | null; to: string | null };
  comparisonPeriod: { from: string | null; to: string | null };
  opportunityCount: number;
  dealCount: number;
  opportunitiesWithMultipleDeals: number;
  requestedAmountTotal: number | null;
  requestedAmountAvailability: ReportsFactAvailability;
  sanctionedAmountTotal: number | null;
  sanctionedAmountAvailability: ReportsFactAvailability;
  disbursedAmountTotal: number | null;
  disbursedAmountAvailability: ReportsFactAvailability;
  sanctions: number;
  disbursements: number;
  lostOpportunities: number;
  conversion: ReportsConversion;
  comparison: {
    opportunityCount: number;
    dealCount: number;
    conversion: ReportsConversion;
  };
  sources: ReportsNamedCount[];
  products: ReportsNamedCount[];
  lenders: ReportsNamedCount[];
  employees: ReportsNamedCount[];
  partners: ReportsNamedCount[];
  geography: ReportsNamedCount[];
  stages: ReportsNamedCount[];
  lostReasons: ReportsNamedCount[];
  turnaroundDaysAverage: number | null;
  turnaroundAvailability: ReportsFactAvailability;
  digital: {
    identifiedEnquiries: number;
    unidentifiedJourneyStarts: number;
    opportunitiesCreated: number;
    assessmentsCompleted: number;
    lostOrDropped: number;
    unassigned: number;
    sources: ReportsNamedCount[];
    campaigns: ReportsNamedCount[];
    products: ReportsNamedCount[];
    geography: ReportsNamedCount[];
    eligibility: ReportsNamedCount[];
    journeyFunnel: ReportsNamedCount[];
    hourly: ReportsNamedCount[];
    daily: ReportsNamedCount[];
    conversion: ReportsConversion;
    dealsLinked: number;
    sanctions: number;
    disbursements: number;
    attributableReceivedRevenue: number | null;
    attributableReceivedAvailability: ReportsFactAvailability;
    pageVisits: ReportsFactAvailability;
    campaignSpend: ReportsFactAvailability;
    localityPin: ReportsFactAvailability;
    marketingRoi: ReportsFactAvailability;
  };
  financialsVisible: boolean;
  financialCategories: ReportsFinancialCategory[];
  collectionAgeing: ReportsNamedCount[];
  collectionAgeingAvailability: ReportsFactAvailability;
  profitability: number | null;
  profitabilityAvailability: ReportsFactAvailability;
  campaignSpendAttribution: ReportsFactAvailability;
  notes: string[];
  register: ReportsDrillRow[];
  filterOptions: {
    products: string[];
    lenders: string[];
    employees: string[];
    teams: string[];
    sources: string[];
    campaigns: string[];
    geographies: string[];
    conversion: string[];
  };
};
