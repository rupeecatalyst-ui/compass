import type { Metadata } from "next";
import { PlaceholderPageContent } from "@/components/pages/placeholder-page-content";

export const metadata: Metadata = {
  title: "Resources",
  description: "Borrowing guides, articles, and specialist support from COMPASS.",
};

export default function ResourcesPage() {
  return <PlaceholderPageContent page="resources" />;
}
