import { redirect } from "next/navigation";
import { ROUTES } from "@/constants/routes";

/** Milestone 06 — historical Reports & Analytics live in Mission Control. */
export default function ReportsPage() {
  redirect(ROUTES.MISSION_CONTROL_REPORTS);
}
