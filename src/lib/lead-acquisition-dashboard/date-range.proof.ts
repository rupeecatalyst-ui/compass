import { classifyOpportunityAcquisition } from "./classify";
import { resolveLeadAcquisitionDateRange } from "./date-range";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const now = new Date(2026, 11, 24, 15, 0, 0); // Thursday 24 Dec 2026

const today = resolveLeadAcquisitionDateRange({ preset: "date", now });
assert(today.from === "2026-12-24" && today.to === "2026-12-24", "Date preset must default to today");

const week = resolveLeadAcquisitionDateRange({ preset: "week", now });
assert(week.from === "2026-12-21" && week.to === "2026-12-24", "Week preset must start Monday");

const month = resolveLeadAcquisitionDateRange({ preset: "month", now });
assert(month.from === "2026-12-01" && month.to === "2026-12-24", "Month preset must start on the 1st");

const custom = resolveLeadAcquisitionDateRange({
  preset: "custom",
  customFrom: "2026-12-20",
  customTo: "2026-12-10",
  now,
});
assert(custom.from === "2026-12-10" && custom.to === "2026-12-20", "Custom range must order dates");

assert(classifyOpportunityAcquisition("website_compass") === "digital", "COMPASS website is digital");
assert(classifyOpportunityAcquisition("digital_marketing") === "digital", "Digital marketing is digital");
assert(classifyOpportunityAcquisition("marketing_email") === "digital", "Email campaign COMPASS starts are digital");
assert(classifyOpportunityAcquisition("campaign") === "digital", "Campaign-token COMPASS starts are digital");
assert(classifyOpportunityAcquisition("walk_in") === "offline", "Walk-in is offline");
assert(classifyOpportunityAcquisition("direct") === "offline", "Direct banker capture is offline");
assert(classifyOpportunityAcquisition("marketing") === "offline", "Attributed marketing source is offline");
assert(classifyOpportunityAcquisition("other") === "offline", "Attributed Other is offline");
assert(classifyOpportunityAcquisition("digital_marketing") === "digital", "digital_marketing remains digital, not offline");
assert(classifyOpportunityAcquisition("no_cost_referral") === "offline", "Referral is offline");
assert(classifyOpportunityAcquisition("employee_referral") === "offline", "Employee referral is offline");
assert(classifyOpportunityAcquisition(null) === "unclassified", "Unattributed source is unclassified");
assert(classifyOpportunityAcquisition("") === "unclassified", "Empty source is unclassified");
assert(classifyOpportunityAcquisition("unattributed_unknown") === "unclassified", "Unknown source is unclassified");

console.log("lead-acquisition-dashboard proof passed");
