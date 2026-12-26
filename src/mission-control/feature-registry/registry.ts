/**
 * In-memory Feature Registry — scaffold. No remote config yet.
 */

import type { MissionControlFeatureModule, FeatureRegistryPort } from "./types";

const MODULES: MissionControlFeatureModule[] = [
  {
    id: "mc-chanakya-radar",
    displayName: "CHANAKYA Radar",
    route: "/mission-control",
    icon: "Radar",
    permissions: [{ id: "mc.radar.view", resource: "mission-control.radar", action: "view" }],
    featureFlag: "enabled",
    version: "1.0.0",
    status: "scaffold",
    dependencies: [],
    description:
      "CHANAKYA Radar — certified operational intelligence (Mission Control rail + primary /chanakya-radar)",
  },
  {
    id: "mc-chanakya-intelligence",
    displayName: "CHANAKYA Intelligence",
    route: "/mission-control/chanakya-intelligence",
    icon: "Sparkles",
    permissions: [
      {
        id: "mc.chanakya-intelligence.view",
        resource: "mission-control.chanakya-intelligence",
        action: "view",
      },
    ],
    featureFlag: "enabled",
    version: "1.0.0",
    status: "active",
    dependencies: ["mc-chanakya-radar"],
    description:
      "CHANAKYA Intelligence — why the business is heading there (Galaxy · River · Heat · Pulse)",
  },
  {
    id: "mc-dashboard",
    displayName: "Dashboard",
    route: "/mission-control/dashboard",
    icon: "LayoutDashboard",
    permissions: [{ id: "mc.dashboard.view", resource: "mission-control.dashboard", action: "view" }],
    featureFlag: "preview",
    version: "0.1.0",
    status: "planned",
    dependencies: ["mc-chanakya-radar"],
    description: "Command center overview (future)",
  },
  {
    id: "mc-executive-briefing",
    displayName: "Executive Dashboard",
    route: "/mission-control/executive-briefing",
    icon: "Briefcase",
    permissions: [{ id: "mc.briefing.view", resource: "mission-control.briefing", action: "view" }],
    featureFlag: "enabled",
    version: "1.0.0",
    status: "active",
    dependencies: [],
    description: "Executive Dashboard — what are the numbers (Briefing implementation unchanged)",
  },
  {
    id: "mc-revenue-analytics",
    displayName: "Revenue Analytics",
    route: "/mission-control/revenue-analytics",
    icon: "IndianRupee",
    permissions: [
      { id: "mc.revenue-analytics.view", resource: "mission-control.revenue-analytics", action: "view" },
    ],
    featureFlag: "enabled",
    version: "1.0.0",
    status: "active",
    dependencies: ["mc-executive-briefing"],
    description:
      "Revenue Analytics — expected, invoiced, and realised revenue intelligence (Mission Control)",
  },
  {
    id: "mc-enterprise-intelligence",
    displayName: "Enterprise Intelligence",
    route: "/mission-control/enterprise-intelligence",
    icon: "BarChart3",
    permissions: [
      { id: "mc.enterprise-intelligence.view", resource: "mission-control.enterprise-intelligence", action: "view" },
    ],
    featureFlag: "enabled",
    version: "1.0.0",
    status: "active",
    dependencies: [],
    description: "Executive Intelligence visualization platform",
  },
  {
    id: "mc-digital-intelligence",
    displayName: "Digital Intelligence",
    route: "/mission-control/digital-intelligence",
    icon: "BarChart3",
    permissions: [
      { id: "mc.digital-intelligence.view", resource: "mission-control.digital-intelligence", action: "view" },
    ],
    featureFlag: "enabled",
    version: "1.0.0",
    status: "active",
    dependencies: ["mc-enterprise-intelligence"],
    description: "Digital acquisition, journey, eligibility, and live enquiry register",
  },
  {
    id: "mc-reports",
    displayName: "Reports & Analytics",
    route: "/mission-control/reports",
    icon: "BarChart3",
    permissions: [
      { id: "mc.reports.view", resource: "mission-control.reports", action: "view" },
    ],
    featureFlag: "enabled",
    version: "1.0.0",
    status: "active",
    dependencies: ["mc-enterprise-intelligence"],
    description: "Historical business, digital, and commercial reports with filters and export",
  },
  {
    id: "mc-situation-room",
    displayName: "Situation Room",
    route: "/mission-control/situation-room",
    icon: "Radar",
    permissions: [{ id: "mc.situation.view", resource: "mission-control.situation", action: "view" }],
    featureFlag: "enabled",
    version: "0.1.0",
    status: "scaffold",
    dependencies: [],
    description: "Executive Situation Room — operational awareness war room",
  },
  {
    id: "mc-alert-center",
    displayName: "Alert Center",
    route: "/mission-control/alert-center",
    icon: "Bell",
    permissions: [{ id: "mc.alerts.view", resource: "mission-control.alerts", action: "view" }],
    featureFlag: "enabled",
    version: "0.1.0",
    status: "scaffold",
    dependencies: [],
    description: "Enterprise Alert Center — centralized executive alerts",
  },
  {
    id: "mc-search",
    displayName: "Search Center",
    route: "/mission-control/search",
    icon: "Search",
    permissions: [{ id: "mc.search.view", resource: "mission-control.search", action: "view" }],
    featureFlag: "enabled",
    version: "0.1.0",
    status: "scaffold",
    dependencies: [],
    description: "Enterprise Search Center — unified Catalyst One search",
  },
  {
    id: "mc-security-operations",
    displayName: "Security Operations",
    route: "/mission-control/security-operations",
    icon: "Shield",
    permissions: [{ id: "mc.security.view", resource: "mission-control.security", action: "view" }],
    featureFlag: "enabled",
    version: "0.1.0",
    status: "scaffold",
    dependencies: [],
    description: "Security Operations Center — executive security workspace",
  },
  {
    id: "mc-observability",
    displayName: "Observability",
    route: "/mission-control/observability",
    icon: "Activity",
    permissions: [{ id: "mc.observability.view", resource: "mission-control.observability", action: "view" }],
    featureFlag: "enabled",
    version: "0.1.0",
    status: "scaffold",
    dependencies: [],
    description: "Enterprise Observability Center — platform and engine health workspace",
  },
  {
    id: "mc-operations-intelligence",
    displayName: "Operations Intelligence",
    route: "/mission-control/operations-intelligence",
    icon: "BarChart3",
    permissions: [
      { id: "mc.operations.view", resource: "mission-control.operations-intelligence", action: "view" },
    ],
    featureFlag: "enabled",
    version: "0.1.0",
    status: "scaffold",
    dependencies: [],
    description:
      "Operations Intelligence — Funnel, Treemap, Radar, and AI Insights (relocated from Loan Workspace)",
  },
  {
    id: "mc-relationship-heat-map",
    displayName: "Relationship Heat Map",
    route: "/mission-control/relationship-heat-map",
    icon: "Grid2x2",
    permissions: [
      { id: "mc.relationship-heat.view", resource: "mission-control.relationship-heat-map", action: "view" },
    ],
    featureFlag: "enabled",
    version: "0.1.0",
    status: "scaffold",
    dependencies: [],
    description:
      "Relationship Heat Map — executive engagement landscape (treemap by relationship score)",
  },
  {
    id: "mc-ai-control-tower",
    displayName: "AI Control Tower",
    route: "/mission-control/ai-control-tower",
    icon: "Bot",
    permissions: [{ id: "mc.ai.view", resource: "mission-control.ai", action: "view" }],
    featureFlag: "disabled",
    version: "0.1.0",
    status: "planned",
    dependencies: [],
  },
  {
    id: "mc-configuration",
    displayName: "Configuration",
    route: "/mission-control/configuration",
    icon: "SlidersHorizontal",
    permissions: [{ id: "mc.config.view", resource: "mission-control.config", action: "view" }],
    featureFlag: "preview",
    version: "0.1.0",
    status: "planned",
    dependencies: [],
  },
  {
    id: "mc-command-console",
    displayName: "Command Console",
    route: "/mission-control/command-console",
    icon: "Terminal",
    permissions: [{ id: "mc.command.view", resource: "mission-control.command", action: "view" }],
    featureFlag: "preview",
    version: "0.1.0",
    status: "planned",
    dependencies: [],
  },
  {
    id: "mc-mission-replay",
    displayName: "Mission Replay",
    route: "/mission-control/mission-replay",
    icon: "History",
    permissions: [{ id: "mc.replay.view", resource: "mission-control.replay", action: "view" }],
    featureFlag: "preview",
    version: "0.1.0",
    status: "planned",
    dependencies: [],
  },
  {
    id: "mc-digital-twin",
    displayName: "Digital Twin",
    route: "/mission-control/digital-twin",
    icon: "Boxes",
    permissions: [{ id: "mc.twin.view", resource: "mission-control.twin", action: "view" }],
    featureFlag: "disabled",
    version: "0.1.0",
    status: "planned",
    dependencies: [],
  },
  {
    id: "mc-audit",
    displayName: "Audit",
    route: "/mission-control/audit",
    icon: "FileSearch",
    permissions: [{ id: "mc.audit.view", resource: "mission-control.audit", action: "view" }],
    featureFlag: "preview",
    version: "0.1.0",
    status: "planned",
    dependencies: [],
  },
  {
    id: "mc-settings",
    displayName: "Settings",
    route: "/mission-control/settings",
    icon: "Settings",
    permissions: [{ id: "mc.settings.view", resource: "mission-control.settings", action: "view" }],
    featureFlag: "enabled",
    version: "0.1.0",
    status: "scaffold",
    dependencies: [],
  },
];

export function createInMemoryFeatureRegistry(
  seed: MissionControlFeatureModule[] = MODULES,
): FeatureRegistryPort {
  const store = new Map<string, MissionControlFeatureModule>(seed.map((m) => [m.id, m]));

  return {
    register(module) {
      store.set(module.id, module);
    },
    unregister(id) {
      store.delete(id);
    },
    get(id) {
      return store.get(id);
    },
    list() {
      return [...store.values()];
    },
    listActive() {
      return [...store.values()].filter(
        (m) => m.featureFlag !== "disabled" && m.status !== "deprecated",
      );
    },
  };
}

export const defaultMissionControlFeatureRegistry = createInMemoryFeatureRegistry();

export function listMissionControlNavModules(): MissionControlFeatureModule[] {
  const modules = defaultMissionControlFeatureRegistry
    .list()
    .filter((m) => !m.id.endsWith("-alias") && m.featureFlag === "enabled");

  /**
   * CO-MC-002 — Three primary executive tabs first:
   * CHANAKYA Radar · CHANAKYA Intelligence · Executive Dashboard
   */
  const primaryOrder = [
    "mc-chanakya-radar",
    "mc-chanakya-intelligence",
    "mc-executive-briefing",
  ] as const;
  const primary: MissionControlFeatureModule[] = [];
  for (const id of primaryOrder) {
    const mod = modules.find((m) => m.id === id);
    if (mod) primary.push(mod);
  }
  const rest = modules.filter((m) => !(primaryOrder as readonly string[]).includes(m.id));
  return [...primary, ...rest];
}

export function getMissionControlFeatureByRoute(
  route: string,
): MissionControlFeatureModule | undefined {
  const modules = defaultMissionControlFeatureRegistry.list();
  const exact = modules.find((m) => m.route === route);
  if (exact) return exact;

  const prefixMatches = modules
    .filter((m) => route.startsWith(`${m.route}/`))
    .sort((a, b) => b.route.length - a.route.length);
  return prefixMatches[0];
}
