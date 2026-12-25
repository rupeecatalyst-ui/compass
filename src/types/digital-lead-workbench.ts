import type {
  DigitalLeadChannel,
  DigitalLeadEntryPoint,
  DigitalLeadStatus,
} from "@/constants/digital-lead-workbench";
import type { EnterpriseActivityEvent } from "@/types/enterprise-activity-registry";

export type DigitalLeadListItem = {
  id: string;
  leadKey: string;
  contactId: string | null;
  customerName: string;
  receivedAt: string;
  productLabel: string;
  entryPoint: DigitalLeadEntryPoint;
  entryPointLabel: string;
  acquisitionChannel: DigitalLeadChannel;
  acquisitionChannelLabel: string;
  campaignId: string | null;
  campaignLabel: string | null;
  status: DigitalLeadStatus;
  statusLabel: string;
  assignedUserId: string | null;
  assignedLabel: string;
  opportunityId: string | null;
  opportunityNumber: string | null;
  opportunityHref: string | null;
  quickCompareSessionId: string | null;
  assistanceStatus: string | null;
  unattended: boolean;
  priorityLabel: string | null;
  newlyReceived: boolean;
};

export type DigitalLeadConversationMessage = {
  id: string;
  role: string;
  body: string;
  createdAt: string;
};

export type DigitalLeadAssessmentLoan = {
  lender: string | null;
  monthlyEmi: number | null;
  roiPercent: number | null;
  outstanding: number | null;
  remainingTenureMonths: number | null;
};

export type DigitalLeadAssessmentCard = {
  issuingBank: string | null;
  monthlyEmi: number | null;
};

export type DigitalLeadAssessmentProfile = {
  objective: string | null;
  employmentType: string | null;
  monthlyIncome: number | null;
  monthlyExpenses: number | null;
  additionalFunding: number | null;
  hasProperty: boolean | null;
  hasExistingLoans: boolean | null;
  requestedLaunchProduct: string | null;
  nextStep: string | null;
  loans: DigitalLeadAssessmentLoan[];
  cards: DigitalLeadAssessmentCard[];
};

export type DigitalLeadDetail = DigitalLeadListItem & {
  mobile: string | null;
  email: string | null;
  loanAmount: number | null;
  objective: string | null;
  employmentType: string | null;
  customer360Href: string | null;
  dropReason: string | null;
  dropRemarks: string | null;
  conversation: DigitalLeadConversationMessage[];
  fitnessReport: Record<string, unknown> | null;
  assessmentProfile: DigitalLeadAssessmentProfile | null;
  journeyAnswers: Record<string, unknown> | null;
  journeyProgress: string | null;
  recommendations: unknown;
  enquiryNotes: string | null;
  hasSaarathiConversation: boolean;
  hasCompassJourney: boolean;
  activity: EnterpriseActivityEvent[];
  pendingFollowUp: {
    dueOn: string | null;
    remarks: string | null;
    overdue: boolean;
  } | null;
};

export type DigitalLeadCounts = {
  all: number;
  saarathi: number;
  compassDirect: number;
  campaign: number;
  other: number;
  new: number;
  inProgress: number;
  followUp: number;
  onHold: number;
  converted: number;
  dropped: number;
  unattendedActionable: number;
};

export type DigitalLeadListResponse = {
  items: DigitalLeadListItem[];
  counts: DigitalLeadCounts;
};
