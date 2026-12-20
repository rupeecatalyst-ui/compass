import { knownFact, type FoundationCustomerFacts } from "@/lib/lender-policy-evaluation/facts";

/**
 * Initial public programme scope is Resident Indian.
 * Journeys that do not ask residency still evaluate against that approved scope.
 * Existing NRI and PIO programme rows remain stored; they are not inferred here.
 */
export function applyInitialResidentScope(
  facts: FoundationCustomerFacts,
  constitution?: string | null,
): void {
  if (facts.residency.state === "missing") facts.residency = knownFact("resident");
  if (constitution && facts.legalConstitution.state === "missing") {
    facts.legalConstitution = knownFact(constitution);
  }
}
