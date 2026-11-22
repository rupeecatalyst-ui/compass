/**
 * Distributor identity for Mutual Fund investment presentations only.
 *
 * No organisation profile, Corporate Compliance legal-entity record, or
 * communication brand currently stores an AMFI ARN. The communication brand
 * uses a different legal name and tagline and remains the email identity.
 * Invoice copy uses a different legal-name spelling and is not this source.
 *
 * The ARN below is the business-supplied distributor number. Verification
 * status stays unverified until a separate compliance check records it.
 * EUIN, validity dates, and empanelment are not invented.
 */
export const INVESTMENT_DISTRIBUTOR_PROFILE = {
  brandName: "Rupee Catalyst",
  tagline: "Financial Fitness Champion",
  legalEntityName: "PEAKPROFITS CAPITAL SERVICES PRIVATE LIMITED",
  legalEntityFooterName: "Peakprofits Capital Services Private Limited",
  amfiArn: "ARN-146135",
  arnVerificationStatus: "unverified" as const,
  arnValidFrom: null,
  arnValidUntil: null,
  euin: null,
  logoFile: "compass/src/assets/brand/rupee-catalyst-logo-official-source.png",
  footer: "Rupee Catalyst | A brand of Peakprofits Capital Services Private Limited | ARN-146135",
} as const;
