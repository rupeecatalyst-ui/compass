import { PRESENTATION_DELIVERY_BLOCK } from "./case-rules";

export type PresentationOutline = {
  title: string;
  slides: Array<{ heading: string; body: string }>;
  deliveryStatus: "not_sent";
  blockedReason: string;
};

/** Structured outline only. No PowerPoint file and no customer email. */
export function buildDraftPresentationOutline(input: {
  customerName: string;
  caseReference: string;
  requirement: string;
  horizon?: string | null;
  amount?: string | null;
  lines?: Array<{ schemeLabel: string; allocationAmount: string; allocationPercent?: string | null }>;
}): PresentationOutline {
  const proposals = (input.lines ?? [])
    .map((line) => `${line.schemeLabel}: ${line.allocationAmount}${line.allocationPercent ? ` (${line.allocationPercent}%)` : ""}`)
    .join("; ");
  return {
    title: `Investment discussion ${input.caseReference}`,
    slides: [
      { heading: "Prepared for", body: input.customerName || "Customer" },
      { heading: "Requirement", body: input.requirement || "Not captured" },
      { heading: "Amount and horizon", body: [input.amount, input.horizon].filter(Boolean).join(" · ") || "Not captured" },
      { heading: "Proposed allocation", body: proposals || "No draft lines recorded." },
      {
        heading: "Status",
        body: "Draft outline for an authorised user. This is not approved investment advice, and it has not been emailed.",
      },
    ],
    deliveryStatus: "not_sent",
    blockedReason: PRESENTATION_DELIVERY_BLOCK,
  };
}
