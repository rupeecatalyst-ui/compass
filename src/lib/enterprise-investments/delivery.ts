export const INVESTMENT_DELIVERY_BLOCK =
  "Investment presentation email stays disabled until the sender, disclosures, and authorisation are approved.";

export type InvestmentDeliveryRequest = {
  recipientEmail: string;
  presentationVersion: number;
  senderIdentity?: string | null;
};

export type InvestmentDeliveryResult = {
  sent: false;
  deliveryStatus: "not_sent";
  blockedReason: string;
  idempotencyKey: string;
};

/** Records a blocked delivery request. This function does not call an email transport. */
export function requestInvestmentPresentationDelivery(input: InvestmentDeliveryRequest): InvestmentDeliveryResult {
  const recipient = input.recipientEmail.trim().toLowerCase();
  if (!recipient || !recipient.includes("@")) {
    throw new Error("An approved recipient email is required before delivery can be considered.");
  }
  return {
    sent: false,
    deliveryStatus: "not_sent",
    blockedReason: INVESTMENT_DELIVERY_BLOCK,
    idempotencyKey: `${input.presentationVersion}:${recipient}`,
  };
}
