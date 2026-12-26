export const ROUTES = {
  HOME: "/",
  LOGIN: "/login",
  FORGOT_PASSWORD: "/forgot-password",
  RESET_PASSWORD: "/reset-password",
  CHANGE_PASSWORD: "/change-password",
  /** CO-SPRINT-118 — Public organization registration */
  CREATE_ORGANIZATION: "/create-organization",
  /** CO-SPRINT-118 — Join existing organization via invitation */
  ACCEPT_INVITATION: "/accept-invitation",
  /**
   * Primary "Dashboard" nav + authenticated default landing (CO-SPRINT-114).
   * Official User Home Dashboard — operational “What should I work on today?”
   * Not Mission Control. Not Executive Briefing.
   */
  DASHBOARD: "/dashboard",
  /** Catalyst One employee/user PWA companion (not Wealth Partner). */
  EMPLOYEE_PWA: "/pwa",
  CUSTOMERS: "/customers",
  MY_DEALS: "/my-deals",
  /** CO-ARCH-003 — Enterprise Opportunity Registry (requirement queue). */
  MY_OPPORTUNITIES: "/my-opportunities",
  CHANAKYA_RADAR: "/chanakya-radar",
  /** Digital acquisition desk for Saarathi, COMPASS, and other governed digital enquiries. */
  DIGITAL_WORKBENCH: "/digital-workbench",
  /** Employee daily workspace for Opportunities and active lender Deals. */
  CASE_WORKBENCH: "/case-workbench",
  /**
   * @deprecated Prefer DEALS / buildDealWorkspaceHref / Loan Journey.
   * CO-ARCH-002 — `/loan-files` is a redirect shell only (Loan File book retired).
   */
  LOAN_FILES: "/loan-files",
  /**
   * ADR-019 — Canonical Deal Workspace identity.
   * Open as `/deals/:dealId` (Enterprise Deal id or legacy file id).
   */
  DEALS: "/deals",
  /**
   * ADR-018 Wave 3 — Execution Hub (Loan Journey roadmap / orchestration).
   * Not Deal Workspace.
   */
  LOAN_JOURNEY: "/loan-journey",
  /** Loan Journey Step 1 — full-page loan initiation workspace (legacy LoanFile). */
  LOAN_INFORMATION: "/loan-information",
  /**
   * ADR-018 Wave 2 — Opportunity-native Lead Information Workspace.
   * Captures requirement into Opportunity Registry only (not LoanFile/Deal).
   */
  LEAD_INFORMATION: "/lead-information",
  /** Future placeholder — Investments product line. */
  INVESTMENTS: "/investments",
  /** @deprecated Removed — redirects to CHANAKYA Radar. */
  PIPELINE: "/pipeline",
  LENDERS: "/lenders",
  /** CO-WP-001 — Enterprise Wealth Partner Registry (ops desk). */
  WEALTH_PARTNERS: "/wealth-partners",
  /** @deprecated Prefer DOCUMENT_WORKSPACE for left-nav; DOCUMENT_CENTER remains Opportunity journey Documents. */
  DOCUMENTS: "/documents",
  DOCUMENT_CENTER: "/document-center",
  /** Dedicated Document Workspace over Enterprise Document Registry (not journey chrome). */
  DOCUMENT_WORKSPACE: "/document-workspace",
  CREDIT_BENCH: "/credit-bench",
  CREDIT_WORKBENCH: "/credit-workbench",
  TASKS: "/tasks",
  STICKY_NOTES: "/sticky-notes",
  /** Employee-facing Activity & Dialogue desk (EAR / TransactionActivityTimeline). */
  ACTIVITY: "/activity",
  /** @deprecated Redirects to ACTIVITY — unified Activity & Dialogue. */
  DIALOGUE: "/dialogue",
  CONTACTS: "/contacts",
  CONTACT_STRATEGY: "/contact-strategy",
  OPPORTUNITY_COMPASS: "/opportunity-compass",
  OPPORTUNITY_WORKSPACE: "/opportunities",
  WORKFLOW: "/workflow",
  DECISIONS: "/decisions",
  MISSION_CONTROL: "/mission-control",
  MISSION_CONTROL_SEARCH: "/mission-control/search",
  MISSION_CONTROL_SECURITY_OPERATIONS: "/mission-control/security-operations",
  MISSION_CONTROL_OBSERVABILITY: "/mission-control/observability",
  MISSION_CONTROL_ALERT_CENTER: "/mission-control/alert-center",
  MISSION_CONTROL_SITUATION_ROOM: "/mission-control/situation-room",
  /** CO-MC-002 — CHANAKYA Intelligence (why the business is heading there). */
  MISSION_CONTROL_CHANAKYA_INTELLIGENCE: "/mission-control/chanakya-intelligence",
  /** Canonical Executive Briefing inside Mission Control (CO-SPRINT-094 / 113). */
  MISSION_CONTROL_EXECUTIVE_BRIEFING: "/mission-control/executive-briefing",
  /** Relocated from Loan Workspace — Funnel / Treemap / AI Insights. */
  MISSION_CONTROL_OPERATIONS_INTELLIGENCE: "/mission-control/operations-intelligence",
  /** CO-SPRINT-095 — Executive Relationship Heat Map */
  MISSION_CONTROL_RELATIONSHIP_HEAT_MAP: "/mission-control/relationship-heat-map",
  /** CO-REFINEMENT-004 — Enterprise Intelligence report inside Mission Control shell. */
  MISSION_CONTROL_ENTERPRISE_INTELLIGENCE: "/mission-control/enterprise-intelligence",
  /** Milestone 05 addendum — live digital acquisition intelligence within Mission Control. */
  MISSION_CONTROL_DIGITAL_INTELLIGENCE: "/mission-control/digital-intelligence",
  HORIZON: "/horizon",
  COMMUNICATION: "/communication",
  ACCOUNTING: "/accounting",
  /** CO-REFINEMENT-005 — Revenue Analytics (executive revenue intelligence). */
  MISSION_CONTROL_REVENUE_ANALYTICS: "/mission-control/revenue-analytics",
  /** Milestone 06 — historical Reports & Analytics within Mission Control. */
  MISSION_CONTROL_REPORTS: "/mission-control/reports",
  /** Redirects into Mission Control Reports & Analytics. */
  REPORTS: "/reports",
  AI_ASSISTANT: "/ai-assistant",
  /** CO-AI-111 — SARATHI Conversation Experience (text only) */
  SARATHI: "/sarathi",
  /** CO-AI-112 — SARATHI Wealth Partner Behaviour Pack desk */
  SARATHI_WEALTH_PARTNER: "/sarathi/wealth-partner",
  SETTINGS: "/settings",
  DESIGN_SYSTEM: "/design-system",
  ORGANIZATION: "/organization",
  ORGANIZATION_COMPANY_PROFILE: "/organization/company-profile",
  ORGANIZATION_DIRECTORS: "/organization/directors",
  ORGANIZATION_CORPORATE_REPOSITORY: "/organization/corporate-repository",
  ORGANIZATION_COMPLIANCE_CENTER: "/organization/compliance-center",
  ORGANIZATION_DOCUMENTS: "/organization/documents",
  ORGANIZATION_BANK_ACCOUNTS: "/organization/bank-accounts",
  ORGANIZATION_DIGITAL_SIGNATURES: "/organization/digital-signatures",
  ORGANIZATION_COMPANY_SEAL: "/organization/company-seal",
  ORGANIZATION_BUSINESS_CONFIG: "/organization/business-config",
  ORGANIZATION_PRODUCT_CONFIGURATION: "/organization/product-configuration",
  ORGANIZATION_COMPASS_ADVANTAGE: "/organization/product-configuration/compass-advantage",
  ORGANIZATION_SETTINGS: "/organization/settings",
  ORGANIZATION_SECURITY: "/organization/security",
  /** CO-C1-EMAIL-CONFIG-001 — Operational email (ECC) — not Marketing. */
  ORGANIZATION_COMMUNICATION: "/organization/communication",
  ORGANIZATION_COMMUNICATION_EMAIL: "/organization/communication/email",
  /** CO-SPRINT-111 — Administration Console hub (Enterprise Configuration Console). */
  ADMIN: "/admin",
  /** CO-C1-ADMIN-USER-MANUAL-001 — Enterprise User Manual / Knowledge Center */
  ADMIN_USER_MANUAL: "/admin/user-manual",
  ADMIN_ECG: "/admin/ecg",
  ADMIN_SYSTEM_MODES: "/admin/system-modes",
  /** CO-OPS-001 — Administrator Build Information (System). */
  ADMIN_BUILD_INFORMATION: "/admin/build-information",
  /** CO-ADMIN-004 — Production Reset & Demo Data Cleanup Wizard (Super Admin). */
  ADMIN_PRODUCTION_RESET: "/admin/production-reset",
  /** CO-PERF-001 — Enterprise Metrics Engine administration */
  ADMIN_ENTERPRISE_METRICS: "/admin/enterprise-metrics",
  /** CO-MARKETING-MKT-01 — Marketing Command Center (Enterprise Marketing Engine) */
  ADMIN_MARKETING: "/admin/marketing",
  ADMIN_MARKETING_REGISTRY: "/admin/marketing/registry",
  ADMIN_MARKETING_CAMPAIGNS: "/admin/marketing/campaigns",
  ADMIN_MARKETING_AUDIENCES: "/admin/marketing/audiences",
  ADMIN_MARKETING_DATA_SOURCES: "/admin/marketing/data-sources",
  ADMIN_MARKETING_CONTENT: "/admin/marketing/content",
  ADMIN_MARKETING_ASSETS: "/admin/marketing/assets",
  ADMIN_MARKETING_CONSENT: "/admin/marketing/consent",
  ADMIN_MARKETING_ENGAGEMENT: "/admin/marketing/engagement",
  ADMIN_MARKETING_RESPONSES: "/admin/marketing/responses",
  ADMIN_MARKETING_DELIVERABILITY: "/admin/marketing/deliverability",
  ADMIN_MARKETING_MONITORING: "/admin/marketing/monitoring",
  ADMIN_MARKETING_OPERATIONAL_HEALTH: "/admin/marketing/operational-health",
  ADMIN_MARKETING_ATTRIBUTION: "/admin/marketing/attribution",
  ADMIN_MARKETING_ANALYTICS: "/admin/marketing/analytics",
  ADMIN_MARKETING_SETTINGS: "/admin/marketing/settings",
  ADMIN_MARKETING_SENDER_INSPECT: "/admin/marketing/sender-inspect",
  /** CO-WP-ACCESS-001 — Wealth Partner Access & Entitlements */
  ADMIN_PARTNER_ENTITLEMENTS: "/admin/partner-entitlements",
  /** CO-AI-G2-W8 — Shadow Mode Dashboard (Product Owner review only) */
  ADMIN_SHADOW_MODE_DASHBOARD: "/admin/shadow-mode-dashboard",
  /** CO-ECC-001 — Enterprise Communication Center (profiles & sender identities) */
  ADMIN_ENTERPRISE_COMMUNICATION: "/admin/enterprise-communication",
  /** CO-360-001 — Universal 360° Workspace Framework (Admin demo / BAT) */
  ADMIN_ENTERPRISE_360: "/admin/enterprise-360",
  ADMIN_USERS: "/admin/users",
  ADMIN_ROLES_PERMISSIONS: "/admin/roles-permissions",
  ADMIN_CREDIT_KNOWLEDGE_FRAMEWORK: "/admin/credit-knowledge-framework",
  ADMIN_CREDIT_RISK_ENGINE: "/admin/credit-risk-engine",
  ADMIN_CREDIT_RISK_POLICY_LIBRARY: "/admin/credit-risk-engine/policy-library",
  ADMIN_CREDIT_RISK_POLICY_BUILDER: "/admin/credit-risk-engine/policy-library/builder",
  ADMIN_CREDIT_RISK_POLICY_DETAIL: "/admin/credit-risk-engine/policy-library",
  ADMIN_CREDIT_RISK_RULE_LIBRARY: "/admin/credit-risk-engine/rule-library",
  ADMIN_CREDIT_RISK_RULE_BUILDER: "/admin/credit-risk-engine/rule-library/builder",
  ADMIN_CREDIT_RISK_LENDERS: "/admin/credit-risk-engine/lenders",
  ADMIN_CREDIT_RISK_PRODUCTS: "/admin/credit-risk-engine/products",
  ADMIN_CREDIT_RISK_CUSTOMER_CATEGORIES: "/admin/credit-risk-engine/customer-categories",
  ADMIN_CREDIT_RISK_PROPERTY_CONFIGURATION: "/admin/credit-risk-engine/property-configuration",
  ADMIN_CREDIT_RISK_FINANCIAL_METRICS: "/admin/credit-risk-engine/financial-metrics",
  ADMIN_CREDIT_RISK_RISK_MODELS: "/admin/credit-risk-engine/risk-models",
  ADMIN_CREDIT_RISK_ELIGIBILITY_MODELS: "/admin/credit-risk-engine/eligibility-models",
  ADMIN_CREDIT_RISK_DECISION_MATRIX: "/admin/credit-risk-engine/decision-matrix",
  ADMIN_CREDIT_RISK_POLICY_SIMULATOR: "/admin/credit-risk-engine/policy-simulator",
  ADMIN_CREDIT_RISK_VERSION_HISTORY: "/admin/credit-risk-engine/version-history",
  ADMIN_CREDIT_RISK_AUDIT_TRAIL: "/admin/credit-risk-engine/audit-trail",
  ADMIN_CREDIT_RISK_SETTINGS: "/admin/credit-risk-engine/settings",
  ADMIN_ARCHITECTURE: "/admin/architecture",
  ADMIN_ARCHITECTURE_COMPLIANCE: "/admin/architecture/compliance",
  ADMIN_ARCHITECTURE_REGISTRY: "/admin/architecture/registry",
  ADMIN_ARCHITECTURE_PERFORMANCE: "/admin/architecture/performance",
  ADMIN_ARCHITECTURE_DOCUMENTATION: "/admin/architecture/documentation",
  ADMIN_ARCHITECTURE_HEALTH: "/admin/architecture/health",
  ADMIN_ARCHITECTURE_ATLAS: "/admin/architecture/atlas",
  ADMIN_ARCHITECTURE_ATLAS_EXPLORER: "/admin/architecture/atlas/explorer",
  ADMIN_WORKFLOW_ENGINE: "/admin/workflow-engine",
  ADMIN_WORKFLOW_REGISTRY: "/admin/workflow-engine/registry",
  ADMIN_WORKFLOW_STAGE_LIBRARY: "/admin/workflow-engine/stage-library",
  ADMIN_WORKFLOW_EVENTS: "/admin/workflow-engine/events",
  ADMIN_WORKFLOW_SETTINGS: "/admin/workflow-engine/settings",
  ADMIN_PRODUCT_LIBRARY: "/admin/product-library",
  ADMIN_PRODUCT_REGISTRY: "/admin/product-library/registry",
  /** CO-ADMIN-005 — Product Master management desk */
  ADMIN_PRODUCT_MASTER: "/admin/product-library/master",
  ADMIN_PRODUCT_CATEGORIES: "/admin/product-library/categories",
  ADMIN_PRODUCT_LIFECYCLE: "/admin/product-library/lifecycle",
  ADMIN_PRODUCT_AUDIT: "/admin/product-library/audit",
  ADMIN_PRODUCT_JOURNEY: "/admin/product-library/journey",
  ADMIN_ENTERPRISE_ASSETS: "/admin/enterprise-assets",
  ADMIN_ENTERPRISE_ASSETS_REGISTRY: "/admin/enterprise-assets/registry",
  ADMIN_ENTERPRISE_ASSETS_CATEGORIES: "/admin/enterprise-assets/categories",
  ADMIN_ENTERPRISE_ASSETS_LIFECYCLE: "/admin/enterprise-assets/lifecycle",
  ADMIN_ENTERPRISE_ASSETS_AUDIT: "/admin/enterprise-assets/audit",
  ADMIN_ENTERPRISE_DECISION_LEDGER: "/admin/enterprise-decision-ledger",
  /** Field Control Master Foundation V1 — read-only identity registry. */
  ADMIN_FIELD_CONTROL_MASTER: "/admin/field-control-master",
  /** CO-SPRINT-119 — Soft-deleted business records recovery. */
  ADMIN_ENTERPRISE_RECOVERY_CENTER: "/admin/enterprise-recovery-center",
  /** CO-ARCH-001-I7 — Tier 1 Reference Master administration. */
  ADMIN_REFERENCE_MASTERS: "/admin/reference-masters",
  /** CO-MASTER-REGION-001 — Enterprise Region Master (Geography) */
  ADMIN_GEOGRAPHY_REGIONS: "/admin/geography/regions",
  /** CO-MDM-001 — Enterprise Master Data Management hub */
  ADMIN_ENTERPRISE_MDM: "/admin/enterprise-mdm",
  /** CO-MDM-001 — Product Programs desk */
  ADMIN_PRODUCT_PROGRAMS: "/admin/product-programs",
  ADMIN_HOME_LOAN_RECOMMENDATION_MASTERS: "/admin/home-loan-recommendation-masters",
  ADMIN_ROI_CATEGORY_CONFIGURATION: "/admin/roi-category-configuration",
  ADMIN_COMMERCIAL_SCORING_CONFIGURATION: "/admin/commercial-scoring-configuration",
  /** CO-MDM-001 — Document Type Master */
  ADMIN_DOCUMENT_TYPES: "/admin/document-types",
  ADMIN_ACCOUNTING_GST_RATES: "/admin/accounting/gst-rates",
  /** GO-LIVE P0 — Enterprise Lender Registry (Administration → Masters). */
  ADMIN_LENDER_REGISTRY: "/admin/lender-registry",
  /** CO-WP-001 — Enterprise Wealth Partner Registry (Administration → Masters). */
  ADMIN_WEALTH_PARTNER_REGISTRY: "/admin/wealth-partner-registry",
  /** CO-ADMIN-005 — Product × Lender offer matrix */
  ADMIN_PRODUCT_LENDER_MATRIX: "/admin/product-lender-matrix",
  /** CO-HL-PROGRAM-001 — Home Loan eligible lenders + selection priority (PO desk) */
  ADMIN_HOME_LOAN_LENDER_PRIORITY: "/admin/home-loan-lender-priority",
  /** CO-PRODUCT-PRIORITY-004 — LAP + Commercial Purchase lender selection priority (PO desk) */
  ADMIN_PRODUCT_LENDER_PRIORITY: "/admin/product-lender-priority",
  /** CO-PERSONAL-LOAN-PRIORITY-001 — Personal Loan lender selection priority (PO desk) */
  ADMIN_PERSONAL_LOAN_LENDER_PRIORITY: "/admin/personal-loan-lender-priority",
  /** CO-UBL-PRIORITY-001 — Unsecured Business Loan lender selection priority (PO desk) */
  ADMIN_UBL_LENDER_PRIORITY: "/admin/ubl-lender-priority",
  /** CO-LEND-001 — Lender Self-Service Program Portal (admin) */
  ADMIN_LENDER_PROGRAM_PORTAL: "/admin/lender-program-portal",
  ADMIN_FOUNDATION_LIBRARIES: "/admin/foundation-libraries",
  ADMIN_FOUNDATION_LIBRARIES_REGISTRY: "/admin/foundation-libraries/registry",
  ADMIN_FOUNDATION_LIBRARIES_ENTRIES: "/admin/foundation-libraries/entries",
  ADMIN_UNIVERSAL_GUIDED_JOURNEY: "/admin/universal-guided-journey",
  ADMIN_CHANAKYA_ENTERPRISE_IDENTITY: "/admin/chanakya-enterprise-identity",
  ADMIN_CHANAKYA_PHASE5_INTELLIGENCE: "/admin/chanakya-phase5-intelligence",
} as const;

export const PUBLIC_ROUTES = [
  ROUTES.LOGIN,
  ROUTES.FORGOT_PASSWORD,
  ROUTES.RESET_PASSWORD,
  ROUTES.CREATE_ORGANIZATION,
  ROUTES.ACCEPT_INVITATION,
] as const;

export const AUTH_ROUTES = [
  ROUTES.LOGIN,
  ROUTES.FORGOT_PASSWORD,
  ROUTES.RESET_PASSWORD,
  ROUTES.CREATE_ORGANIZATION,
  ROUTES.ACCEPT_INVITATION,
] as const;

/** Accessible while authenticated — first-login password change gate */
export const PASSWORD_GATE_ROUTES = [ROUTES.CHANGE_PASSWORD] as const;

export const PROTECTED_ROUTES = [
  ROUTES.CHANGE_PASSWORD,
  ROUTES.DASHBOARD,
  ROUTES.DIGITAL_WORKBENCH,
  ROUTES.CUSTOMERS,
  ROUTES.MY_OPPORTUNITIES,
  ROUTES.MY_DEALS,
  ROUTES.CHANAKYA_RADAR,
  ROUTES.CASE_WORKBENCH,
  ROUTES.LOAN_FILES,
  ROUTES.DEALS,
  ROUTES.LOAN_JOURNEY,
  ROUTES.LOAN_INFORMATION,
  ROUTES.LEAD_INFORMATION,
  ROUTES.INVESTMENTS,
  ROUTES.PIPELINE,
  ROUTES.LENDERS,
  ROUTES.WEALTH_PARTNERS,
  ROUTES.DOCUMENTS,
  ROUTES.DOCUMENT_CENTER,
  ROUTES.DOCUMENT_WORKSPACE,
  ROUTES.CREDIT_BENCH,
  ROUTES.CREDIT_WORKBENCH,
  ROUTES.TASKS,
  ROUTES.STICKY_NOTES,
  ROUTES.ACTIVITY,
  ROUTES.DIALOGUE,
  ROUTES.CONTACTS,
  ROUTES.CONTACT_STRATEGY,
  ROUTES.OPPORTUNITY_COMPASS,
  ROUTES.OPPORTUNITY_WORKSPACE,
  ROUTES.WORKFLOW,
  ROUTES.DECISIONS,
  ROUTES.MISSION_CONTROL,
  ROUTES.HORIZON,
  ROUTES.COMMUNICATION,
  ROUTES.ACCOUNTING,
  ROUTES.REPORTS,
  ROUTES.AI_ASSISTANT,
  ROUTES.SARATHI,
  ROUTES.SARATHI_WEALTH_PARTNER,
  ROUTES.SETTINGS,
  ROUTES.DESIGN_SYSTEM,
  ROUTES.ORGANIZATION,
  ROUTES.ADMIN,
  ROUTES.ORGANIZATION_COMPANY_PROFILE,
  ROUTES.ORGANIZATION_DIRECTORS,
  ROUTES.ORGANIZATION_CORPORATE_REPOSITORY,
  ROUTES.ORGANIZATION_COMPLIANCE_CENTER,
  ROUTES.ORGANIZATION_DOCUMENTS,
  ROUTES.ORGANIZATION_BANK_ACCOUNTS,
  ROUTES.ORGANIZATION_DIGITAL_SIGNATURES,
  ROUTES.ORGANIZATION_COMPANY_SEAL,
  ROUTES.ORGANIZATION_BUSINESS_CONFIG,
  ROUTES.ORGANIZATION_PRODUCT_CONFIGURATION,
  ROUTES.ORGANIZATION_COMPASS_ADVANTAGE,
  ROUTES.ORGANIZATION_SETTINGS,
  ROUTES.ORGANIZATION_SECURITY,
  ROUTES.ORGANIZATION_COMMUNICATION,
  ROUTES.ORGANIZATION_COMMUNICATION_EMAIL,
  ROUTES.ADMIN_ECG,
  ROUTES.ADMIN_SYSTEM_MODES,
  ROUTES.ADMIN_BUILD_INFORMATION,
  ROUTES.ADMIN_PRODUCTION_RESET,
  ROUTES.ADMIN_ENTERPRISE_METRICS,
  ROUTES.ADMIN_MARKETING,
  ROUTES.ADMIN_MARKETING_REGISTRY,
  ROUTES.ADMIN_MARKETING_CAMPAIGNS,
  ROUTES.ADMIN_MARKETING_AUDIENCES,
  ROUTES.ADMIN_MARKETING_DATA_SOURCES,
  ROUTES.ADMIN_MARKETING_CONTENT,
  ROUTES.ADMIN_MARKETING_ASSETS,
  ROUTES.ADMIN_MARKETING_CONSENT,
  ROUTES.ADMIN_MARKETING_ENGAGEMENT,
  ROUTES.ADMIN_MARKETING_RESPONSES,
  ROUTES.ADMIN_MARKETING_DELIVERABILITY,
  ROUTES.ADMIN_MARKETING_MONITORING,
  ROUTES.ADMIN_MARKETING_OPERATIONAL_HEALTH,
  ROUTES.ADMIN_MARKETING_ATTRIBUTION,
  ROUTES.ADMIN_MARKETING_ANALYTICS,
  ROUTES.ADMIN_MARKETING_SETTINGS,
  ROUTES.ADMIN_MARKETING_SENDER_INSPECT,
  ROUTES.ADMIN_PARTNER_ENTITLEMENTS,
  ROUTES.ADMIN_SHADOW_MODE_DASHBOARD,
  ROUTES.ADMIN_ENTERPRISE_COMMUNICATION,
  ROUTES.ADMIN_USERS,
  ROUTES.ADMIN_ROLES_PERMISSIONS,
  ROUTES.ADMIN_CREDIT_KNOWLEDGE_FRAMEWORK,
  ROUTES.ADMIN_CREDIT_RISK_ENGINE,
  ROUTES.ADMIN_CREDIT_RISK_POLICY_LIBRARY,
  ROUTES.ADMIN_CREDIT_RISK_POLICY_BUILDER,
  ROUTES.ADMIN_CREDIT_RISK_RULE_LIBRARY,
  ROUTES.ADMIN_CREDIT_RISK_RULE_BUILDER,
  ROUTES.ADMIN_CREDIT_RISK_LENDERS,
  ROUTES.ADMIN_CREDIT_RISK_PRODUCTS,
  ROUTES.ADMIN_CREDIT_RISK_CUSTOMER_CATEGORIES,
  ROUTES.ADMIN_CREDIT_RISK_PROPERTY_CONFIGURATION,
  ROUTES.ADMIN_CREDIT_RISK_FINANCIAL_METRICS,
  ROUTES.ADMIN_CREDIT_RISK_RISK_MODELS,
  ROUTES.ADMIN_CREDIT_RISK_ELIGIBILITY_MODELS,
  ROUTES.ADMIN_CREDIT_RISK_DECISION_MATRIX,
  ROUTES.ADMIN_CREDIT_RISK_POLICY_SIMULATOR,
  ROUTES.ADMIN_CREDIT_RISK_VERSION_HISTORY,
  ROUTES.ADMIN_CREDIT_RISK_AUDIT_TRAIL,
  ROUTES.ADMIN_CREDIT_RISK_SETTINGS,
  ROUTES.ADMIN_ARCHITECTURE,
  ROUTES.ADMIN_ARCHITECTURE_COMPLIANCE,
  ROUTES.ADMIN_ARCHITECTURE_REGISTRY,
  ROUTES.ADMIN_ARCHITECTURE_PERFORMANCE,
  ROUTES.ADMIN_ARCHITECTURE_DOCUMENTATION,
  ROUTES.ADMIN_ARCHITECTURE_HEALTH,
  ROUTES.ADMIN_ARCHITECTURE_ATLAS,
  ROUTES.ADMIN_ARCHITECTURE_ATLAS_EXPLORER,
  ROUTES.ADMIN_WORKFLOW_ENGINE,
  ROUTES.ADMIN_WORKFLOW_REGISTRY,
  ROUTES.ADMIN_WORKFLOW_STAGE_LIBRARY,
  ROUTES.ADMIN_WORKFLOW_EVENTS,
  ROUTES.ADMIN_WORKFLOW_SETTINGS,
  ROUTES.ADMIN_PRODUCT_LIBRARY,
  ROUTES.ADMIN_PRODUCT_REGISTRY,
  ROUTES.ADMIN_PRODUCT_MASTER,
  ROUTES.ADMIN_PRODUCT_CATEGORIES,
  ROUTES.ADMIN_PRODUCT_LIFECYCLE,
  ROUTES.ADMIN_PRODUCT_AUDIT,
  ROUTES.ADMIN_PRODUCT_JOURNEY,
  ROUTES.ADMIN_PRODUCT_LENDER_MATRIX,
  ROUTES.ADMIN_HOME_LOAN_LENDER_PRIORITY,
  ROUTES.ADMIN_PRODUCT_LENDER_PRIORITY,
  ROUTES.ADMIN_PERSONAL_LOAN_LENDER_PRIORITY,
  ROUTES.ADMIN_UBL_LENDER_PRIORITY,
  ROUTES.ADMIN_LENDER_PROGRAM_PORTAL,
  ROUTES.ADMIN_ENTERPRISE_MDM,
  ROUTES.ADMIN_PRODUCT_PROGRAMS,
  ROUTES.ADMIN_HOME_LOAN_RECOMMENDATION_MASTERS,
  ROUTES.ADMIN_ROI_CATEGORY_CONFIGURATION,
  ROUTES.ADMIN_DOCUMENT_TYPES,
  ROUTES.ADMIN_ACCOUNTING_GST_RATES,
  ROUTES.ADMIN_ENTERPRISE_ASSETS,
  ROUTES.ADMIN_ENTERPRISE_ASSETS_REGISTRY,
  ROUTES.ADMIN_ENTERPRISE_ASSETS_CATEGORIES,
  ROUTES.ADMIN_ENTERPRISE_ASSETS_LIFECYCLE,
  ROUTES.ADMIN_ENTERPRISE_ASSETS_AUDIT,
  ROUTES.ADMIN_ENTERPRISE_DECISION_LEDGER,
  ROUTES.ADMIN_FIELD_CONTROL_MASTER,
  ROUTES.ADMIN_ENTERPRISE_RECOVERY_CENTER,
  ROUTES.ADMIN_REFERENCE_MASTERS,
  ROUTES.ADMIN_LENDER_REGISTRY,
  ROUTES.ADMIN_WEALTH_PARTNER_REGISTRY,
  ROUTES.ADMIN_FOUNDATION_LIBRARIES,
  ROUTES.ADMIN_FOUNDATION_LIBRARIES_REGISTRY,
  ROUTES.ADMIN_FOUNDATION_LIBRARIES_ENTRIES,
  ROUTES.ADMIN_UNIVERSAL_GUIDED_JOURNEY,
  ROUTES.ADMIN_CHANAKYA_ENTERPRISE_IDENTITY,
  ROUTES.ADMIN_CHANAKYA_PHASE5_INTELLIGENCE,
] as const;
