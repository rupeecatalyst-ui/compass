import type { Metadata } from "next";
import { ToolsHubContent } from "@/components/pages/tools-hub-content";

export const metadata: Metadata = {
  title: "Financial Intelligence Tools",
  description:
    "COMPASS financial intelligence tools powered by Rupee Catalyst intelligence.",
};

export default function ToolsPage() {
  return <ToolsHubContent />;
}
