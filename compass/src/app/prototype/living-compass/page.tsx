import type { Metadata } from "next";
import { LivingCompassDemo } from "@/components/prototype/living-compass-demo";

export const metadata: Metadata = {
  title: "Sarthi Guidance Prototype",
  description: "Living Compass with Progress Narrative — Sarthi guidance exploration prototype.",
  robots: { index: false, follow: false },
};

export default function LivingCompassPrototypePage() {
  return <LivingCompassDemo />;
}
