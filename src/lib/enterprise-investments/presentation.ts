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
}): PresentationOutline {
  return {
    title: `Investment discussion ${input.caseReference}`,
    slides: [
      { heading: "Prepared for", body: input.customerName || "Customer" },
      { heading: "Requirement", body: input.requirement || "Not captured" },
      {
        heading: "Status",
        body: "Draft outline. Scheme advice and email delivery are not enabled.",
      },
    ],
    deliveryStatus: "not_sent",
    blockedReason: PRESENTATION_DELIVERY_BLOCK,
  };
}
