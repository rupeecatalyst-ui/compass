import { NextResponse } from "next/server";
import { requireAccessToken } from "@/lib/api/auth-route-utils";
import { resolvePilotOrganizationId } from "@server/repositories/ecm/organization.repository";
import { prisma } from "@server/lib/prisma";
import { projectExpertSla } from "@server/services/compass-customer-gateway/compass-expert-sla.service";
import { borrowerSlaCopy } from "@/lib/home-loan-recommendation/working-hour-sla";

export async function GET(
  request: Request,
  context: { params: Promise<{ opportunityId: string }> },
) {
  try {
    requireAccessToken(request);
    const { opportunityId } = await context.params;
    const organizationId = await resolvePilotOrganizationId();
    const assessment = await prisma.compassHomeLoanAssessment.findFirst({
      where: { organizationId, opportunityId },
      include: { slaEvents: { orderBy: { createdAt: "desc" }, take: 40 } },
    });
    if (!assessment) {
      return NextResponse.json({ assessment: null });
    }
    const opportunity = await prisma.enterpriseOpportunity.findFirst({
      where: { id: opportunityId, organizationId },
      select: { snapshot: true },
    });
    const snapshot =
      opportunity?.snapshot && typeof opportunity.snapshot === "object" && !Array.isArray(opportunity.snapshot)
        ? (opportunity.snapshot as Record<string, unknown>)
        : {};
    const mobileVerifiedAt =
      assessment.mobileVerifiedAt ??
      (snapshot.compassMobileVerified === true ? assessment.assessedAt : null);
    const rawAnswers =
      assessment.rawAnswersJson && typeof assessment.rawAnswersJson === "object" && !Array.isArray(assessment.rawAnswersJson)
        ? { ...(assessment.rawAnswersJson as Record<string, unknown>) }
        : {};
    const lenderId =
      typeof rawAnswers.currentLendingInstitution === "string"
        ? rawAnswers.currentLendingInstitution
        : typeof rawAnswers.currentLender === "string"
          ? rawAnswers.currentLender
          : null;
    if (lenderId && /^c[a-z0-9]{20,}$/i.test(lenderId)) {
      const lender = await prisma.enterpriseLender.findFirst({
        where: { id: lenderId, organizationId },
        select: { displayName: true, label: true },
      });
      const lenderName = lender?.displayName || lender?.label || null;
      if (lenderName) rawAnswers.currentLender = lenderName;
    }
    const sla = await projectExpertSla(opportunityId);
    return NextResponse.json({
      assessment: {
        ...assessment,
        rawAnswersJson: rawAnswers,
        mobileVerifiedAt,
        expertSla: sla,
        borrowerCopy: sla ? borrowerSlaCopy(sla.state, sla.queuedUntilOpen) : null,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to load COMPASS assessment." },
      { status: 400 },
    );
  }
}
