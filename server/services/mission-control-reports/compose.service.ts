/**
 * Milestone 06 — historical Reports & Analytics compose.
 * Reads Opportunity Registry, Deal Registry, Digital Intelligence, invoices, payments,
 * and commercial management metrics. Does not create a parallel reporting store.
 */

import { prisma } from "@server/lib/prisma";
import { DIGITAL_COMPASS_SOURCE_CODES, digitalLeadDropReasonLabel } from "@/constants/digital-lead-workbench";
import { opportunityBusinessSourceLabel } from "@/constants/opportunity-business-source";
import { ROUTES } from "@/constants/routes";
import { hasOrgWideCaseVisibility } from "@/lib/enterprise-case-visibility";
import {
  ageingBucket,
  conversionRate,
  countBy,
  inPeriod,
  money,
  previousPeriod,
  sumKnown,
  toCsv,
} from "@/lib/mission-control-reports";
import { composeMissionControlDigitalIntelligence } from "@server/services/mission-control-digital-intelligence/compose.service";
import { enterpriseCommercialAccountingService } from "@server/services/enterprise-commercial-accounting/enterprise-commercial-accounting.service";
import type { MissionControlDigitalRegisterRow } from "@/types/mission-control-digital-intelligence";
import type { MissionControlReportsPack, ReportsDrillRow } from "@/types/mission-control-reports";

const SANCTION_STAGES = new Set(["final_approved", "closure_wip", "sanctioned", "approved", "won", "disbursed"]);
const DISBURSED_STAGES = new Set(["disbursed", "disbursement", "partially_disbursed", "fully_disbursed", "won"]);
const LOST_STAGES = new Set(["lost", "rejected", "cancelled"]);

function isolatedScope(): "isolated_certification" | "governed_records" {
  const url = process.env.DATABASE_URL ?? "";
  return url.includes("127.0.0.1") || url.includes("localhost") ? "isolated_certification" : "governed_records";
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function sourceLabel(code: string | null | undefined): string {
  const label = opportunityBusinessSourceLabel(code);
  if (!label || label === "—") return text(code) || "Not Specified";
  return label;
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function ownsRecord(
  actor: { userId: string; role: string },
  ownerId?: string | null,
  rmId?: string | null,
): boolean {
  if (hasOrgWideCaseVisibility(actor.role)) return true;
  return ownerId === actor.userId || rmId === actor.userId;
}

function applyFilters<T extends {
  productLabel: string;
  sourceLabel: string;
  campaignLabel: string;
  geographyLabel: string;
  employeeLabel: string;
  teamLabel: string;
  lenderLabel?: string;
  conversionStatus: string;
}>(rows: T[], query: URLSearchParams): T[] {
  const product = text(query.get("product")).toLowerCase();
  const lender = text(query.get("lender")).toLowerCase();
  const employee = text(query.get("employee")).toLowerCase();
  const team = text(query.get("team")).toLowerCase();
  const source = text(query.get("source")).toLowerCase();
  const campaign = text(query.get("campaign")).toLowerCase();
  const geography = text(query.get("geography")).toLowerCase();
  const conversion = text(query.get("conversion")).toLowerCase();
  return rows.filter((row) => {
    if (product && !row.productLabel.toLowerCase().includes(product)) return false;
    if (lender && !(row.lenderLabel ?? "").toLowerCase().includes(lender)) return false;
    if (employee && !row.employeeLabel.toLowerCase().includes(employee)) return false;
    if (team && !row.teamLabel.toLowerCase().includes(team)) return false;
    if (source && !row.sourceLabel.toLowerCase().includes(source)) return false;
    if (campaign && !row.campaignLabel.toLowerCase().includes(campaign)) return false;
    if (geography && !row.geographyLabel.toLowerCase().includes(geography)) return false;
    if (conversion && row.conversionStatus !== conversion) return false;
    return true;
  });
}

function reachedSanction(stage: string, approvedAmount: unknown, disbursedAt: Date | null): boolean {
  return SANCTION_STAGES.has(stage) || money(approvedAmount) != null || Boolean(disbursedAt);
}

function reachedDisbursement(stage: string, disbursedAt: Date | null): boolean {
  return Boolean(disbursedAt) || DISBURSED_STAGES.has(stage);
}

function digitalOwned(
  rows: MissionControlDigitalRegisterRow[],
  actor: { userId: string; role: string },
  visibleOpportunityIds: Set<string>,
): MissionControlDigitalRegisterRow[] {
  if (hasOrgWideCaseVisibility(actor.role)) return rows;
  return rows.filter(
    (row) =>
      row.assignedUserId === actor.userId ||
      Boolean(row.opportunityId && visibleOpportunityIds.has(row.opportunityId)),
  );
}

export async function composeMissionControlReports(input: {
  organizationId: string;
  actor: { userId: string; role: string };
  query?: URLSearchParams;
}): Promise<MissionControlReportsPack> {
  const query = input.query ?? new URLSearchParams();
  const from = text(query.get("from")) || null;
  const to = text(query.get("to")) || null;
  const comparison = previousPeriod(from, to);
  const financialsVisible = hasOrgWideCaseVisibility(input.actor.role);
  const orgWide = financialsVisible;

  const [opportunities, deals, desk, accountingCases, invoices, payments] = await Promise.all([
    prisma.enterpriseOpportunity.findMany({
      where: { organizationId: input.organizationId, isDeleted: false, archived: false },
      select: {
        id: true,
        opportunityNumber: true,
        lifecycleStatus: true,
        productLabel: true,
        requestedAmount: true,
        cityLabel: true,
        stateLabel: true,
        sourceCode: true,
        sourceContactName: true,
        sourceWealthPartnerId: true,
        sourceCampaignLabel: true,
        primaryOwnerUserId: true,
        relationshipManagerUserId: true,
        relationshipManagerName: true,
        teamId: true,
        createdAt: true,
        closedAt: true,
      },
    }),
    prisma.enterpriseDeal.findMany({
      where: { organizationId: input.organizationId, isDeleted: false, archived: false },
      select: {
        id: true,
        dealNumber: true,
        opportunityId: true,
        grossStage: true,
        lifecycleStatus: true,
        productLabel: true,
        requestedAmount: true,
        approvedAmount: true,
        expectedRevenue: true,
        disbursedAt: true,
        primaryCounterpartyName: true,
        lenderId: true,
        primaryOwnerUserId: true,
        relationshipManagerUserId: true,
        relationshipManagerName: true,
        teamId: true,
        cityLabel: true,
        stateLabel: true,
        sourceCode: true,
        createdAt: true,
      },
    }),
    prisma.digitalLeadDeskState.findMany({
      where: { organizationId: input.organizationId },
      select: { leadKey: true, dropReason: true, assignedUserId: true, firstRespondedAt: true },
    }),
    prisma.enterpriseAccountingCase.findMany({
      where: { organizationId: input.organizationId },
      select: {
        dealId: true,
        finalAmount: true,
        disbursedAmount: true,
        disbursementSnapshotAmount: true,
      },
    }),
    financialsVisible
      ? prisma.enterpriseAccountingInvoice.findMany({
          where: { organizationId: input.organizationId },
          select: {
            id: true,
            invoiceDate: true,
            dueDate: true,
            netReceivable: true,
            documentStatus: true,
            opportunityId: true,
            dealId: true,
          },
        })
      : Promise.resolve([]),
    financialsVisible
      ? prisma.enterpriseAccountingPayment.findMany({
          where: { organizationId: input.organizationId, status: "posted" },
          select: { invoiceId: true, amount: true, paymentDate: true },
        })
      : Promise.resolve([]),
  ]);

  const visibleOpps = opportunities.filter((row) =>
    ownsRecord(input.actor, row.primaryOwnerUserId, row.relationshipManagerUserId),
  );
  const visibleDeals = deals.filter((row) =>
    ownsRecord(input.actor, row.primaryOwnerUserId, row.relationshipManagerUserId),
  );
  const visibleOppIds = new Set(visibleOpps.map((row) => row.id));
  const opportunityById = new Map(visibleOpps.map((row) => [row.id, row]));
  const dealsByOpp = new Map<string, typeof visibleDeals>();
  for (const deal of visibleDeals) {
    if (!deal.opportunityId) continue;
    const list = dealsByOpp.get(deal.opportunityId) ?? [];
    list.push(deal);
    dealsByOpp.set(deal.opportunityId, list);
  }
  const dropByLead = new Map(desk.map((row) => [row.leadKey, row.dropReason]));
  const accountingByDeal = new Map(accountingCases.map((row) => [row.dealId, row]));

  const opportunityRows = visibleOpps.map((row) => {
    const linked = dealsByOpp.get(row.id) ?? [];
    const converted =
      row.lifecycleStatus === "converted_to_deal" ||
      row.lifecycleStatus === "completed" ||
      row.lifecycleStatus === "won" ||
      linked.length > 0;
    const lost = row.lifecycleStatus === "lost" || row.lifecycleStatus === "cancelled";
    return {
      ...row,
      productLabel: text(row.productLabel) || "Not Specified",
      sourceLabel: sourceLabel(row.sourceCode),
      campaignLabel: text(row.sourceCampaignLabel) || "Unattributed",
      geographyLabel: [text(row.cityLabel), text(row.stateLabel)].filter(Boolean).join(", ") || "Not captured",
      employeeLabel: text(row.relationshipManagerName) || text(row.primaryOwnerUserId) || "Unassigned",
      teamLabel: text(row.teamId) || "Unassigned",
      lenderLabel: uniqueSorted(linked.map((deal) => text(deal.primaryCounterpartyName) || text(deal.lenderId))).join(" "),
      partnerLabel: text(row.sourceContactName) || text(row.sourceWealthPartnerId) || "",
      conversionStatus: lost ? "lost" : converted ? "converted" : "open",
      linked,
    };
  });

  const dealRows = visibleDeals.map((row) => {
    const opportunity = row.opportunityId ? opportunityById.get(row.opportunityId) : undefined;
    const lost =
      LOST_STAGES.has(text(row.grossStage).toLowerCase()) ||
      row.lifecycleStatus === "lost" ||
      row.lifecycleStatus === "cancelled";
    return {
      ...row,
      productLabel: text(row.productLabel) || text(opportunity?.productLabel) || "Not Specified",
      sourceLabel: sourceLabel(row.sourceCode || opportunity?.sourceCode),
      campaignLabel: text(opportunity?.sourceCampaignLabel) || "Unattributed",
      geographyLabel:
        [text(row.cityLabel) || text(opportunity?.cityLabel), text(row.stateLabel) || text(opportunity?.stateLabel)]
          .filter(Boolean)
          .join(", ") || "Not captured",
      employeeLabel:
        text(row.relationshipManagerName) ||
        text(opportunity?.relationshipManagerName) ||
        text(row.primaryOwnerUserId) ||
        "Unassigned",
      teamLabel: text(row.teamId) || text(opportunity?.teamId) || "Unassigned",
      lenderLabel: text(row.primaryCounterpartyName) || text(row.lenderId) || "Unassigned Lender",
      conversionStatus: lost ? "lost" : "open",
    };
  });

  const periodOpps = applyFilters(
    opportunityRows.filter((row) => inPeriod(row.createdAt, from, to)),
    query,
  );
  const dealQuery = new URLSearchParams(query);
  dealQuery.delete("conversion");
  const conversionFilter = text(query.get("conversion")).toLowerCase();
  const opportunityConversion = new Map(opportunityRows.map((row) => [row.id, row.conversionStatus]));
  const periodDeals = applyFilters(
    dealRows.filter((row) => inPeriod(row.createdAt, from, to)),
    dealQuery,
  ).filter((row) => {
    if (!conversionFilter) return true;
    if (conversionFilter === "lost") return row.conversionStatus === "lost";
    const parent = row.opportunityId ? opportunityConversion.get(row.opportunityId) : undefined;
    return parent === conversionFilter;
  });
  const compareOpps = comparison.from
    ? applyFilters(opportunityRows.filter((row) => inPeriod(row.createdAt, comparison.from, comparison.to)), query)
    : [];
  const compareDeals = comparison.from
    ? applyFilters(dealRows.filter((row) => inPeriod(row.createdAt, comparison.from, comparison.to)), dealQuery).filter((row) => {
        if (!conversionFilter) return true;
        if (conversionFilter === "lost") return row.conversionStatus === "lost";
        const parent = row.opportunityId ? opportunityConversion.get(row.opportunityId) : undefined;
        return parent === conversionFilter;
      })
    : [];

  const convertedOpps = periodOpps.filter((row) => row.conversionStatus === "converted").length;
  const requested = sumKnown(periodOpps.map((row) => money(row.requestedAmount)));
  const sanctioned = sumKnown(
    periodDeals
      .filter((row) => reachedSanction(text(row.grossStage).toLowerCase(), row.approvedAmount, row.disbursedAt))
      .map((row) => money(row.approvedAmount) ?? money(accountingByDeal.get(row.id)?.finalAmount)),
  );
  const disbursed = sumKnown(
    periodDeals
      .filter((row) => reachedDisbursement(text(row.grossStage).toLowerCase(), row.disbursedAt))
      .map((row) => {
        const accounting = accountingByDeal.get(row.id);
        return money(accounting?.disbursedAmount) ?? money(accounting?.disbursementSnapshotAmount);
      }),
  );

  const turnaroundSamples = periodOpps
    .map((row) => {
      const firstDeal = [...row.linked].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0];
      if (!firstDeal) return null;
      return (firstDeal.createdAt.getTime() - row.createdAt.getTime()) / 86_400_000;
    })
    .filter((value): value is number => value != null && Number.isFinite(value) && value >= 0);

  const digitalQuery = new URLSearchParams();
  if (from) digitalQuery.set("from", from);
  if (to) digitalQuery.set("to", to);
  if (query.get("product")) digitalQuery.set("product", query.get("product") ?? "");
  if (query.get("source")) digitalQuery.set("source", query.get("source") ?? "");
  if (query.get("campaign")) digitalQuery.set("campaign", query.get("campaign") ?? "");
  if (query.get("geography")) digitalQuery.set("geography", query.get("geography") ?? "");
  if (query.get("conversion")) digitalQuery.set("conversion", query.get("conversion") ?? "");
  const digitalLive = await composeMissionControlDigitalIntelligence({
    organizationId: input.organizationId,
    query: digitalQuery,
  });
  const employeeFilter = text(query.get("employee")).toLowerCase();
  const digitalRegister = digitalOwned(digitalLive.register, input.actor, visibleOppIds).filter((row) => {
    if (!employeeFilter) return true;
    return row.assignedLabel.toLowerCase().includes(employeeFilter);
  });
  const digitalIdentified = digitalRegister.length;
  const digitalUnidentified = orgWide ? digitalLive.unidentifiedJourneyStarts : 0;
  const digitalConverted = digitalRegister.filter((row) => row.dealRefs.length > 0).length;
  const digitalOppIds = new Set(
    periodOpps
      .filter((row) => DIGITAL_COMPASS_SOURCE_CODES.includes((row.sourceCode ?? "") as (typeof DIGITAL_COMPASS_SOURCE_CODES)[number]))
      .map((row) => row.id),
  );
  const digitalDealIds = new Set(
    periodDeals.filter((row) => row.opportunityId && digitalOppIds.has(row.opportunityId)).map((row) => row.id),
  );

  let commercial: Awaited<ReturnType<typeof enterpriseCommercialAccountingService.metrics>> | null = null;
  if (financialsVisible) {
    try {
      commercial = await enterpriseCommercialAccountingService.metrics(
        {
          product: query.get("product"),
          lender: query.get("lender"),
        },
        { userId: input.actor.userId, role: input.actor.role },
      );
    } catch {
      commercial = null;
    }
  }

  const activeInvoices = invoices.filter(
    (row) => row.documentStatus !== "cancelled" && inPeriod(row.invoiceDate, from, to),
  );
  const invoiced = financialsVisible ? sumKnown(activeInvoices.map((row) => money(row.netReceivable))) : { total: null, captured: 0 };
  const receivedInPeriod = financialsVisible
    ? sumKnown(payments.filter((row) => inPeriod(row.paymentDate, from, to)).map((row) => money(row.amount)))
    : { total: null, captured: 0 };
  const outstandingInvoices = invoices.filter((row) => row.documentStatus !== "cancelled");
  const outstanding = financialsVisible
    ? outstandingInvoices.reduce((sum, invoice) => {
        const received = payments
          .filter((payment) => payment.invoiceId === invoice.id)
          .reduce((inner, payment) => inner + Number(payment.amount), 0);
        return sum + Math.max(0, Number(invoice.netReceivable) - received);
      }, 0)
    : null;

  const projectedCaptured = periodDeals
    .map((row) => money(row.expectedRevenue))
    .filter((value): value is number => value != null && value > 0);
  const projectedExpected = sumKnown(projectedCaptured);
  const asOf = new Date();
  const ageing = financialsVisible
    ? countBy(
        outstandingInvoices
          .map((invoice) => {
            const received = payments
              .filter((payment) => payment.invoiceId === invoice.id)
              .reduce((inner, payment) => inner + Number(payment.amount), 0);
            return {
              outstanding: Math.max(0, Number(invoice.netReceivable) - received),
              bucket: ageingBucket(invoice.dueDate, asOf, Math.max(0, Number(invoice.netReceivable) - received)),
            };
          })
          .filter((row) => row.outstanding > 0)
          .map((row) => row.bucket),
      )
    : [];

  const digitalReceived = financialsVisible
    ? sumKnown(
        payments
          .filter((payment) => {
            const invoice = invoices.find((row) => row.id === payment.invoiceId);
            return Boolean(invoice?.dealId && digitalDealIds.has(invoice.dealId) && inPeriod(payment.paymentDate, from, to));
          })
          .map((row) => money(row.amount)),
      )
    : { total: null, captured: 0 };

  const register: ReportsDrillRow[] = [
    ...periodOpps.slice(0, 100).map((row) => ({
      id: row.id,
      label: row.opportunityNumber,
      kind: "opportunity" as const,
      href: `${ROUTES.OPPORTUNITY_WORKSPACE}?opportunityId=${encodeURIComponent(row.id)}`,
      productLabel: row.productLabel,
      sourceLabel: row.sourceLabel,
      status: row.lifecycleStatus,
      amount: money(row.requestedAmount),
      amountAvailability: money(row.requestedAmount) == null ? "unavailable" as const : "actual" as const,
    })),
    ...periodDeals.slice(0, 100).map((row) => ({
      id: row.id,
      label: row.dealNumber,
      kind: "deal" as const,
      href: `${ROUTES.DEALS}/${row.id}`,
      productLabel: row.productLabel,
      sourceLabel: row.lenderLabel,
      status: row.grossStage,
      amount: money(row.requestedAmount),
      amountAvailability: money(row.requestedAmount) == null ? "unavailable" as const : "actual" as const,
    })),
  ];

  const commercialMetrics = commercial?.organisation ?? commercial?.period ?? null;
  const earned = financialsVisible ? money(commercialMetrics?.grossCommercialRevenue) : null;
  const committedPartner = financialsVisible ? money(commercialMetrics?.partnerPayoutCommitments) : null;
  const committedAdvantage = financialsVisible ? money(commercialMetrics?.advantageCommitments) : null;
  const committed =
    committedPartner == null && committedAdvantage == null
      ? null
      : (committedPartner ?? 0) + (committedAdvantage ?? 0);
  const payable = financialsVisible ? money(commercialMetrics?.partnerPayoutsOutstanding) : null;
  const net = financialsVisible ? money(commercialMetrics?.netCommercialRevenue) : null;

  return {
    asOf: new Date().toISOString(),
    recordScope: isolatedScope(),
    commercialPerformanceLabel:
      isolatedScope() === "isolated_certification" ? "isolated_certification_records" : "governed_records",
    period: { from, to },
    comparisonPeriod: comparison,
    opportunityCount: periodOpps.length,
    dealCount: periodDeals.length,
    opportunitiesWithMultipleDeals: periodOpps.filter((row) => row.linked.length > 1).length,
    requestedAmountTotal: requested.total,
    requestedAmountAvailability: requested.total == null ? "unavailable" : "actual",
    sanctionedAmountTotal: sanctioned.total,
    sanctionedAmountAvailability: sanctioned.total == null ? "unavailable" : "actual",
    disbursedAmountTotal: disbursed.total,
    disbursedAmountAvailability: disbursed.total == null ? "unavailable" : "actual",
    sanctions: periodDeals.filter((row) =>
      reachedSanction(text(row.grossStage).toLowerCase(), row.approvedAmount, row.disbursedAt),
    ).length,
    disbursements: periodDeals.filter((row) =>
      reachedDisbursement(text(row.grossStage).toLowerCase(), row.disbursedAt),
    ).length,
    lostOpportunities: periodOpps.filter((row) => row.conversionStatus === "lost").length,
    conversion: conversionRate({
      numerator: convertedOpps,
      denominator: periodOpps.length,
      definition:
        "Opportunities with at least one linked Deal or converted/completed lifecycle, divided by Opportunities in the selected period.",
    }),
    comparison: {
      opportunityCount: compareOpps.length,
      dealCount: compareDeals.length,
      conversion: conversionRate({
        numerator: compareOpps.filter((row) => row.conversionStatus === "converted").length,
        denominator: compareOpps.length,
        definition: "Same Opportunity-to-Deal conversion definition for the previous equal-length period.",
      }),
    },
    sources: countBy(periodOpps.map((row) => row.sourceLabel)),
    products: countBy(periodOpps.map((row) => row.productLabel)),
    lenders: countBy(periodDeals.map((row) => row.lenderLabel)),
    employees: countBy(periodOpps.map((row) => row.employeeLabel)),
    partners: countBy(
      periodOpps
        .filter(
          (row) =>
            row.sourceCode === "wealth_partner" ||
            row.sourceCode === "no_cost_referral" ||
            row.sourceCode === "employee_referral",
        )
        .map((row) => row.partnerLabel || row.sourceLabel),
    ),
    geography: countBy(periodOpps.map((row) => row.geographyLabel)),
    stages: countBy(periodDeals.map((row) => text(row.grossStage) || "Not Specified")),
    lostReasons: countBy(
      periodOpps
        .filter((row) => row.conversionStatus === "lost")
        .map((row) => {
          const reason = dropByLead.get(`opp:${row.id}`) || dropByLead.get(row.id);
          return reason ? digitalLeadDropReasonLabel(reason) : "Not Specified";
        }),
    ),
    turnaroundDaysAverage:
      turnaroundSamples.length === 0
        ? null
        : Math.round((turnaroundSamples.reduce((sum, value) => sum + value, 0) / turnaroundSamples.length) * 10) / 10,
    turnaroundAvailability: turnaroundSamples.length === 0 ? "unavailable" : "actual",
    digital: {
      identifiedEnquiries: digitalIdentified,
      unidentifiedJourneyStarts: digitalUnidentified,
      opportunitiesCreated: digitalRegister.filter((row) => Boolean(row.opportunityId)).length,
      assessmentsCompleted: orgWide ? digitalLive.assessmentsCompleted : digitalRegister.filter((row) => row.eligibilityStatus !== "Unavailable" && row.eligibilityStatus !== "Not Specified").length,
      lostOrDropped: digitalRegister.filter((row) => row.conversionStatus === "lost").length,
      unassigned: digitalRegister.filter((row) => !row.assignedUserId).length,
      sources: countBy(digitalRegister.map((row) => row.sourceLabel)),
      campaigns: countBy(digitalRegister.map((row) => row.campaignLabel)),
      products: countBy(digitalRegister.map((row) => row.productLabel)),
      geography: countBy(digitalRegister.map((row) => row.geographyLabel)),
      eligibility: countBy(digitalRegister.map((row) => row.eligibilityStatus || "Not Specified")),
      journeyFunnel: orgWide ? digitalLive.journeyFunnel : countBy(digitalRegister.map((row) => row.journeyOrOpportunityStatus || "Not Specified")),
      hourly: countBy(digitalRegister.map((row) => String(new Date(row.receivedAt).getHours()).padStart(2, "0"))),
      daily: countBy(digitalRegister.map((row) => row.receivedAt.slice(0, 10))),
      conversion: conversionRate({
        numerator: digitalConverted,
        denominator: digitalIdentified,
        definition:
          "Identified digital enquiries with at least one linked Deal, divided by identified digital enquiries. Opportunity creation is not Deal conversion.",
      }),
      dealsLinked: digitalRegister.reduce((sum, row) => sum + row.dealRefs.length, 0),
      sanctions: orgWide ? digitalLive.sanctions : 0,
      disbursements: orgWide ? digitalLive.disbursements : 0,
      attributableReceivedRevenue: digitalReceived.total,
      attributableReceivedAvailability: !financialsVisible ? "restricted" : digitalReceived.total == null ? "unavailable" : "actual",
      pageVisits: "unavailable",
      campaignSpend: "unavailable",
      localityPin: "unavailable",
      marketingRoi: "unavailable",
    },
    financialsVisible,
    financialCategories: [
      {
        id: "projected",
        label: "Projected revenue",
        amount: financialsVisible ? projectedExpected.total : null,
        availability: !financialsVisible ? "restricted" : projectedExpected.total == null ? "unavailable" : "actual",
        recognition: "projected",
      },
      {
        id: "committed",
        label: "Committed revenue",
        amount: committed,
        availability: !financialsVisible ? "restricted" : committed == null ? "unavailable" : "actual",
        recognition: "committed",
      },
      {
        id: "earned",
        label: "Earned revenue",
        amount: earned,
        availability: !financialsVisible ? "restricted" : earned == null ? "unavailable" : "actual",
        recognition: "earned",
      },
      {
        id: "invoiced",
        label: "Invoiced revenue",
        amount: invoiced.total,
        availability: !financialsVisible ? "restricted" : invoiced.total == null ? "unavailable" : "actual",
        recognition: "invoiced",
      },
      {
        id: "received",
        label: "Received revenue",
        amount: receivedInPeriod.total,
        availability: !financialsVisible ? "restricted" : receivedInPeriod.total == null ? "unavailable" : "actual",
        recognition: "received",
      },
      {
        id: "outstanding",
        label: "Outstanding receivables",
        amount: outstanding,
        availability: !financialsVisible ? "restricted" : outstanding == null ? "unavailable" : "actual",
        recognition: "outstanding",
      },
      {
        id: "payable",
        label: "Partner payable obligations",
        amount: payable,
        availability: !financialsVisible ? "restricted" : payable == null ? "unavailable" : "actual",
        recognition: "payable",
      },
      {
        id: "requested-loan",
        label: "Requested loan amount",
        amount: requested.total,
        availability: requested.total == null ? "unavailable" : "actual",
        recognition: "loan_amount",
      },
      {
        id: "sanctioned-loan",
        label: "Sanctioned loan amount",
        amount: sanctioned.total,
        availability: sanctioned.total == null ? "unavailable" : "actual",
        recognition: "loan_amount",
      },
      {
        id: "disbursed-loan",
        label: "Disbursed loan amount",
        amount: disbursed.total,
        availability: disbursed.total == null ? "unavailable" : "actual",
        recognition: "loan_amount",
      },
    ],
    collectionAgeing: ageing,
    collectionAgeingAvailability: !financialsVisible ? "restricted" : ageing.length === 0 ? "unavailable" : "actual",
    profitability: net,
    profitabilityAvailability: !financialsVisible ? "restricted" : net == null ? "unavailable" : "actual",
    campaignSpendAttribution: "unavailable",
    notes: [
      isolatedScope() === "isolated_certification"
        ? "Isolated certification records are not commercial performance."
        : "Figures are composed from governed Opportunity, Deal, Accounting, and commercial records.",
      "Opportunity requested amounts are counted once. Deal sanctions and disbursements are Deal-level.",
      "Projected, committed, earned, invoiced, and received revenue remain distinct. Loan amounts are not company revenue.",
      "Deal expected revenue defaulting to zero is treated as uncaptured unless a positive projected amount is recorded.",
      "Commercial earned, committed, and payable figures reuse commercial management metrics as of the commercial calendar, not a second ledger.",
      "Campaign expenditure and marketing ROI remain unavailable. Marketing Engine live costs are empty and no parallel spend ledger was created.",
      "Page visits, locality, and PIN remain unavailable.",
      "Live operational intelligence remains on Mission Control Digital Intelligence. This workspace is historical reporting.",
    ],
    register,
    filterOptions: {
      products: uniqueSorted(opportunityRows.map((row) => row.productLabel)),
      lenders: uniqueSorted(dealRows.map((row) => row.lenderLabel)),
      employees: uniqueSorted(opportunityRows.map((row) => row.employeeLabel)),
      teams: uniqueSorted(opportunityRows.map((row) => row.teamLabel)),
      sources: uniqueSorted(opportunityRows.map((row) => row.sourceLabel)),
      campaigns: uniqueSorted(opportunityRows.map((row) => row.campaignLabel)),
      geographies: uniqueSorted(opportunityRows.map((row) => row.geographyLabel)),
      conversion: ["open", "converted", "lost"],
    },
  };
}

export function buildMissionControlReportsCsv(pack: MissionControlReportsPack): {
  filename: string;
  contentType: string;
  body: string;
} {
  return {
    filename: `reports-analytics-${pack.asOf.slice(0, 10)}.csv`,
    contentType: "text/csv;charset=utf-8",
    body: toCsv(
      ["Section", "Name", "Value"],
      [
        ["Scope", "Record scope", pack.recordScope],
        ["Business", "Opportunities", pack.opportunityCount],
        ["Business", "Deals", pack.dealCount],
        ["Business", "Conversion %", pack.conversion.ratePct ?? "Unavailable"],
        ["Business", "Requested loan amount", pack.requestedAmountTotal ?? "Unavailable"],
        ["Business", "Sanctioned loan amount", pack.sanctionedAmountTotal ?? "Unavailable"],
        ["Business", "Disbursed loan amount", pack.disbursedAmountTotal ?? "Unavailable"],
        ...pack.financialCategories.map((row) => ["Financial", row.label, row.amount ?? row.availability]),
        ["Digital", "Identified enquiries", pack.digital.identifiedEnquiries],
        ["Digital", "Campaign spend", "Unavailable"],
        ["Digital", "Marketing ROI", "Unavailable"],
      ],
    ),
  };
}
