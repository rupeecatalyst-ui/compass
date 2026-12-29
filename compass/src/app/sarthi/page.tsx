import type { Metadata } from "next";
import { SarthiChatExperience } from "@/components/sarthi/sarthi-chat-experience";
import { SARTHI_UNIVERSAL_BRAND } from "@/config/sarthi-universal";

export const metadata: Metadata = {
  title: `${SARTHI_UNIVERSAL_BRAND.name} — ${SARTHI_UNIVERSAL_BRAND.title}`,
  description: `${SARTHI_UNIVERSAL_BRAND.line}. ${SARTHI_UNIVERSAL_BRAND.poweredBy}.`,
};

export default function SarthiPage() {
  return <SarthiChatExperience />;
}
