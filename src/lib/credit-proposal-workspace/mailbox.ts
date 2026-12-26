/**
 * Credit-intelligence mailbox resolution.
 * Isolated certification always uses the synthetic local mailbox.
 * A dedicated live mailbox is configured later; existing marketing/personal
 * mailboxes are never selected here.
 */

import { isIsolatedCreditIntelligenceRuntime } from "./isolation";
import { CREDIT_INTELLIGENCE_ISOLATED_MAILBOX } from "@/types/credit-proposal-workspace";

export const CREDIT_INTELLIGENCE_MAILBOX_ENV = "CREDIT_INTELLIGENCE_MAILBOX";
export const CREDIT_INTELLIGENCE_IMAP_HOST_ENV = "CREDIT_INTELLIGENCE_IMAP_HOST";
export const CREDIT_INTELLIGENCE_IMAP_USER_ENV = "CREDIT_INTELLIGENCE_IMAP_USER";
export const CREDIT_INTELLIGENCE_IMAP_PASSWORD_ENV = "CREDIT_INTELLIGENCE_IMAP_PASSWORD";
export const CREDIT_INTELLIGENCE_SMTP_PASSWORD_ENV = "CREDIT_INTELLIGENCE_SMTP_PASSWORD";

export function resolveCreditIntelligenceMailbox(): string {
  if (isIsolatedCreditIntelligenceRuntime()) {
    return CREDIT_INTELLIGENCE_ISOLATED_MAILBOX;
  }
  const configured = process.env[CREDIT_INTELLIGENCE_MAILBOX_ENV]?.trim().toLowerCase();
  return configured || CREDIT_INTELLIGENCE_ISOLATED_MAILBOX;
}

export function creditIntelligenceMailboxRequirements(): {
  isolatedMailbox: string;
  dedicatedMailboxConfigured: boolean;
  imapPasswordConfigured: boolean;
  smtpPasswordConfigured: boolean;
  liveMailboxAccessAuthorised: false;
} {
  return {
    isolatedMailbox: CREDIT_INTELLIGENCE_ISOLATED_MAILBOX,
    dedicatedMailboxConfigured: Boolean(process.env[CREDIT_INTELLIGENCE_MAILBOX_ENV]?.trim()),
    imapPasswordConfigured: Boolean(process.env[CREDIT_INTELLIGENCE_IMAP_PASSWORD_ENV]?.trim()),
    smtpPasswordConfigured: Boolean(process.env[CREDIT_INTELLIGENCE_SMTP_PASSWORD_ENV]?.trim()),
    liveMailboxAccessAuthorised: false,
  };
}
