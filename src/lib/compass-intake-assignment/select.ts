/**
 * COMPASS intake assignment.
 * Eligibility is the existing user role that may own customer work (Analyst or
 * Manager), an active linked employee, a designation, city coverage, and
 * authorised product codes. Department is organisational placement. It is not
 * team membership and does not make an employee eligible. Administrative,
 * view-only, and inactive accounts are excluded. This is not a second
 * assignment engine and does not rank workload.
 */

export const COMPASS_INTAKE_HANDLER_ROLES = ["ANALYST", "MANAGER"] as const;

export type IntakeAssignmentCandidate = {
  userId: string;
  name: string;
  active: boolean;
  role: string;
  designation: string;
  department: string;
  city: string;
  authorisedProductCodes: readonly string[];
};

export type IntakeAssignmentSelection =
  | { status: "assigned"; userId: string; name: string; team: null }
  | { status: "unassigned"; reason: "NO_ELIGIBLE_INVESTMENT_BANKER" };

function norm(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function cityToken(value: string): string {
  return norm(value).split(",")[0]?.replace(/[^a-z]/g, "") ?? "";
}

function sameCoverageCity(candidateCity: string, applicationCity: string): boolean {
  const covered = cityToken(candidateCity);
  const wanted = cityToken(applicationCity);
  if (!covered || !wanted) return false;
  return covered === wanted || norm(applicationCity).startsWith(`${covered}-`);
}

export function parseAuthorisedProductCodes(value: string | null | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function selectCompassIntakeAssignee(input: {
  candidates: readonly IntakeAssignmentCandidate[];
  productCode: string | null;
  city: string | null;
  lastAssignedUserId?: string | null;
}): IntakeAssignmentSelection {
  const product = (input.productCode ?? "").trim();
  const city = norm(input.city);
  const eligible = input.candidates
    .filter((candidate) => {
      if (!candidate.active) return false;
      if (!COMPASS_INTAKE_HANDLER_ROLES.includes(candidate.role as (typeof COMPASS_INTAKE_HANDLER_ROLES)[number])) return false;
      if (!candidate.userId.trim() || !candidate.designation.trim()) return false;
      if (!sameCoverageCity(candidate.city, city)) return false;
      if (!product || !candidate.authorisedProductCodes.includes(product)) return false;
      return true;
    })
    .sort((left, right) => left.userId.localeCompare(right.userId));
  if (eligible.length === 0) return { status: "unassigned", reason: "NO_ELIGIBLE_INVESTMENT_BANKER" };
  const last = input.lastAssignedUserId?.trim() || "";
  const lastIndex = eligible.findIndex((candidate) => candidate.userId === last);
  const next = eligible[(lastIndex + 1) % eligible.length]!;
  return { status: "assigned", userId: next.userId, name: next.name, team: null };
}
