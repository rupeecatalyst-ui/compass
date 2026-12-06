import { scoreProgrammes, type ScoreableProgramme } from "@/lib/product-recommendation/score";
import type { CriterionEvaluatorRegistry } from "@/lib/product-recommendation/registry";
import type { ActiveRecommendationRuleSet } from "@/lib/product-recommendation/types";
import type { FoundationProgrammeAssessment } from "@/lib/lender-policy-evaluation/evaluate";

export type FoundationScoreResult =
  | { status: "not_scored"; reason: "NO_FULLY_ASSESSED_PROGRAMME" | "RULE_SET_REQUIRED"; matchPercentByProgramme: Record<string, never> }
  | { status: "scored"; matchPercentByProgramme: Record<string, number>; ruleSetId: string }
  | { status: "rejected"; code: string; detail?: string; matchPercentByProgramme: Record<string, never> };

/**
 * Match % is produced only for fully assessed programmes, and only by the existing scoreProgrammes engine.
 * Incomplete weights are not rewritten to 100. Preliminary programmes are not given a score.
 */
export function scoreFoundationProgrammes(input: {
  ruleSet: ActiveRecommendationRuleSet | null;
  assessments: FoundationProgrammeAssessment[];
  contexts: Readonly<Record<string, ScoreableProgramme["context"]>>;
  registry: CriterionEvaluatorRegistry;
}): FoundationScoreResult {
  const ready = input.assessments.filter((row) => row.outcome === "fully_assessed_eligible");
  if (ready.length === 0) return { status: "not_scored", reason: "NO_FULLY_ASSESSED_PROGRAMME", matchPercentByProgramme: {} };
  if (!input.ruleSet) return { status: "not_scored", reason: "RULE_SET_REQUIRED", matchPercentByProgramme: {} };
  const scored = scoreProgrammes({
    ruleSet: input.ruleSet,
    registry: input.registry,
    programmes: ready.map((row) => ({
      programmeId: row.programmeId,
      context: input.contexts[row.programmeId] ?? {},
    })),
  });
  if (!scored.ok) return { status: "rejected", code: scored.code, detail: "detail" in scored ? scored.detail : undefined, matchPercentByProgramme: {} };
  return {
    status: "scored",
    ruleSetId: scored.ruleSet.id,
    matchPercentByProgramme: Object.fromEntries(scored.scores.map((row) => [row.programmeId, row.matchPercent])),
  };
}
