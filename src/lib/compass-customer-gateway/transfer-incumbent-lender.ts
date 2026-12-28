import { getCompassProductDefinition, isCompassProductCode } from "@/constants/compass-customer-gateway/product-registry";

type AnswerBag = Record<string, unknown>;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function capturedIncumbentLender(answers: AnswerBag): string | null {
  return text(answers.currentLendingInstitution) || text(answers.currentLender) || null;
}

/**
 * The captured incumbent lender when this journey is a governed transfer.
 * Home Loan Balance Transfer is a transfer by product definition.
 * Loan Against Property is a transfer only for its balance-transfer funding intents.
 */
export function transferIncumbentReference(productCode: string, answers: AnswerBag): string | null {
  if (!isCompassProductCode(productCode)) return null;
  const definition = getCompassProductDefinition(productCode);
  if (definition.transactionType === "balance_transfer") return capturedIncumbentLender(answers);
  if (definition.enterpriseProductCode !== "LAP") return null;
  const intent = text(answers.fundingIntent);
  if (text(answers.existingMortgage) !== "yes") return null;
  if (intent !== "balance_transfer" && intent !== "balance_transfer_top_up") return null;
  return capturedIncumbentLender(answers);
}

export type ProgrammeLenderLink = { id: string; code: string; lenderId: string };

/**
 * True when a preference names the incumbent lender.
 * Recommendation cards identify a lender by registry id or by programme code,
 * so both the lender reference and the programme reference are resolved.
 */
export function preferenceNamesIncumbent(
  preference: { lenderRef: string; programmeRef?: string | null },
  incumbentLenderId: string,
  programmes: readonly ProgrammeLenderLink[],
): boolean {
  const lender = preference.lenderRef.trim().replace(/^lender:/i, "");
  const programme = (preference.programmeRef ?? "").trim();
  if (lender === incumbentLenderId) return true;
  return programmes.some(
    (row) =>
      row.lenderId === incumbentLenderId &&
      [lender, programme].some((ref) => ref !== "" && (ref === row.id || ref === row.code)),
  );
}
