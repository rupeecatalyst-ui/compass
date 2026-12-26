/**
 * Milestone 05 addendum — Mission Control digital acquisition intelligence.
 * Projection over Digital Lead Workbench, Opportunity, Deal, COMPASS, and Marketing records.
 * Never invents geography, spend, or attribution.
 */

export type DigitalFactAvailability = "actual" | "unavailable" | "unattributed" | "estimated";

export type MissionControlDigitalRegisterRow = {
  leadKey: string;
  receivedAt: string;
  customerOrJourneyRef: string;
  productLabel: string;
  requestedAmount: number | null;
  requestedAmountAvailability: DigitalFactAvailability;
  geographyLabel: string;
  geographyAvailability: DigitalFactAvailability;
  sourceLabel: string;
  campaignLabel: string;
  campaignAvailability: DigitalFactAvailability;
  journeyOrOpportunityStatus: string;
  eligibilityStatus: string;
  eligibilityAvailability: DigitalFactAvailability;
  assignedLabel: string;
  assignedUserId: string | null;
  lastActivityAt: string | null;
  opportunityId: string | null;
  opportunityNumber: string | null;
  opportunityHref: string | null;
  dealRefs: Array<{ dealId: string; dealNumber: string; href: string }>;
  workbenchHref: string;
  conversionStatus: "converted" | "open" | "lost";
  employmentLabel: string;
  customerKind: "new" | "returning" | "unidentified";
};

export type MissionControlDigitalNamedCount = {
  name: string;
  value: number;
};

export type MissionControlDigitalAvailabilityMap = {
  pageVisits: DigitalFactAvailability;
  localityPin: DigitalFactAvailability;
  campaignSpend: DigitalFactAvailability;
  marketingRoi: DigitalFactAvailability;
  eligibleAmount: DigitalFactAvailability;
  incomeBands: DigitalFactAvailability;
  advertisementCreative: DigitalFactAvailability;
  landingPage: DigitalFactAvailability;
};

export type MissionControlDigitalIntelligencePack = {
  asOf: string;
  recordScope: "isolated_certification" | "governed_records";
  commercialPerformanceLabel: "isolated_certification_records" | "governed_records";
  unidentifiedJourneyStarts: number;
  identifiedEnquiries: number;
  opportunitiesCreated: number;
  assessmentsCompleted: number;
  lenderMatchAssessments: number;
  documentsUploaded: number;
  advantageCommitments: number;
  dealsLinked: number;
  logins: number;
  sanctions: number;
  disbursements: number;
  lostOrDropped: number;
  unattended: number;
  unassigned: number;
  availability: MissionControlDigitalAvailabilityMap;
  hourly: MissionControlDigitalNamedCount[];
  daily: MissionControlDigitalNamedCount[];
  weekly: MissionControlDigitalNamedCount[];
  monthly: MissionControlDigitalNamedCount[];
  peakHourLabel: string;
  sources: MissionControlDigitalNamedCount[];
  campaigns: MissionControlDigitalNamedCount[];
  products: MissionControlDigitalNamedCount[];
  geography: MissionControlDigitalNamedCount[];
  employment: MissionControlDigitalNamedCount[];
  customerKinds: MissionControlDigitalNamedCount[];
  eligibility: MissionControlDigitalNamedCount[];
  journeyFunnel: MissionControlDigitalNamedCount[];
  conversionFunnel: MissionControlDigitalNamedCount[];
  commercialNotes: string[];
  register: MissionControlDigitalRegisterRow[];
};

export type MissionControlDigitalIntelligenceResponse = MissionControlDigitalIntelligencePack & {
  live: true;
  filteredCount: number;
  filterOptions: {
    products: string[];
    geographies: string[];
    sources: string[];
    campaigns: string[];
    employees: Array<{ id: string; label: string }>;
    eligibility: string[];
    conversion: string[];
  };
};
