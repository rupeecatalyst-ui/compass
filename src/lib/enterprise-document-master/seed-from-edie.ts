/**
 * Certified EDIE catalogue → Enterprise Document Master seed.
 * Migration source only. Runtime LOD reads the persisted master after seed.
 * Does not invent lender policies.
 */

import {
  EDIE_ADDRESS_PROOF_CHOICES,
  EDIE_ADDRESS_PROOF_GROUP,
  EDIE_CATALOG,
  EDIE_IDENTITY_PROOF_CHOICES,
  EDIE_IDENTITY_PROOF_GROUP,
  EDIE_MODULE_LABELS,
} from "@/constants/edie-certified/document-catalog";
import type {
  DocumentMasterLodRules,
  EnterpriseDocumentMasterRecord,
} from "@/types/enterprise-document-master";

const CREDIT_PRODUCTS = [
  "HOME_LOAN",
  "HOME_LOAN_BT",
  "PERSONAL_LOAN",
  "EDUCATION_LOAN",
  "VEHICLE_LOAN",
  "LAP",
];
const PROPERTY_PRODUCTS = ["HOME_LOAN", "HOME_LOAN_BT", "LAP"];
const SALARIED_INCOME_PRODUCTS = [
  "HOME_LOAN",
  "HOME_LOAN_BT",
  "PERSONAL_LOAN",
  "EDUCATION_LOAN",
  "VEHICLE_LOAN",
  "LAP",
  "GOLD_LOAN",
];
const SE_FOLDER_PRODUCTS = [
  "HOME_LOAN",
  "HOME_LOAN_BT",
  "PERSONAL_LOAN",
  "BUSINESS_LOAN_UNSECURED",
  "EDUCATION_LOAN",
  "VEHICLE_LOAN",
];
const WC_PRODUCTS = ["WORKING_CAPITAL_SECURED", "WORKING_CAPITAL_UNSECURED"];
const ASSET_PRODUCTS = ["GOLD_LOAN"];
const ADDRESS_PRODUCTS = [
  "HOME_LOAN",
  "HOME_LOAN_BT",
  "PERSONAL_LOAN",
  "EDUCATION_LOAN",
  "VEHICLE_LOAN",
  "GOLD_LOAN",
];

function categoryForModule(moduleId: string): string {
  if (moduleId === "customer_kyc" || moduleId === "address_proof") return "identity";
  if (moduleId === "financial" || moduleId === "banking") return "financial";
  if (moduleId === "business_constitution" || moduleId === "property" || moduleId === "existing_loan") {
    return "legal";
  }
  return "general";
}

function baseRecord(
  typeRef: string,
  patch: Partial<EnterpriseDocumentMasterRecord> & {
    products?: string[];
    allProducts?: boolean;
    profiles?: string[];
    allProfiles?: boolean;
    constitutions?: string[];
    allConstitutions?: boolean;
    rules?: DocumentMasterLodRules;
  },
): EnterpriseDocumentMasterRecord {
  const cat = EDIE_CATALOG[typeRef];
  return {
    code: typeRef,
    label: cat?.label ?? typeRef,
    description: cat?.label ?? typeRef,
    category: categoryForModule(cat?.moduleId ?? "customer_kyc"),
    enabled: true,
    status: "active",
    masterScope: "loan",
    mandatory: patch.mandatory ?? !(cat?.optional ?? false),
    requirementPeriod: patch.requirementPeriod ?? null,
    applicableProductCodes: patch.products ?? [],
    applicableBorrowerProfiles: patch.profiles ?? [],
    applicableConstitutions: patch.constitutions ?? [],
    applicabilityAllProducts: Boolean(patch.allProducts),
    applicabilityAllBorrowerProfiles: Boolean(patch.allProfiles),
    applicabilityAllConstitutions: Boolean(patch.allConstitutions),
    lodRules: {
      moduleId: cat?.moduleId,
      moduleLabel: cat ? EDIE_MODULE_LABELS[cat.moduleId] : undefined,
      optional: cat?.optional,
      weight: cat?.weight,
      ...patch.rules,
    },
    customMetadata: { migratedFrom: "edie-certified-catalog", typeRef },
  };
}

function identityChoice(typeRef: string): EnterpriseDocumentMasterRecord {
  return baseRecord(typeRef, {
    products: [...CREDIT_PRODUCTS.filter((code) => code !== "LAP"), ...ASSET_PRODUCTS],
    allProfiles: true,
    allConstitutions: true,
    mandatory: typeRef === "doc:pan",
    rules: {
      choiceGroupId: EDIE_IDENTITY_PROOF_GROUP,
      optional: typeRef !== "doc:pan",
      uploadMode: "choice_one",
    },
  });
}

function addressChoice(typeRef: string): EnterpriseDocumentMasterRecord {
  return baseRecord(typeRef, {
    products: ADDRESS_PRODUCTS,
    allProfiles: true,
    allConstitutions: true,
    mandatory: typeRef === "doc:address-electricity",
    rules: {
      choiceGroupId: EDIE_ADDRESS_PROOF_GROUP,
      optional: typeRef !== "doc:address-electricity",
      uploadMode: "choice_one",
    },
  });
}

const EXPLICIT: Record<string, EnterpriseDocumentMasterRecord> = {};

function put(record: EnterpriseDocumentMasterRecord) {
  EXPLICIT[record.code] = record;
}

put(
  baseRecord("doc:pan", {
    allProducts: true,
    allProfiles: true,
    allConstitutions: true,
    mandatory: true,
    rules: { optional: false },
  }),
);

put(
  baseRecord("doc:bank-statement", {
    products: [
      "HOME_LOAN",
      "HOME_LOAN_BT",
      "PERSONAL_LOAN",
      "BUSINESS_LOAN_UNSECURED",
      "EDUCATION_LOAN",
      "VEHICLE_LOAN",
      "GOLD_LOAN",
      "DOCTOR_LOAN",
      "PROFESSIONAL_LOAN",
    ],
    allProfiles: true,
    allConstitutions: true,
    mandatory: true,
    requirementPeriod: "Primary operating account",
    rules: { optional: false },
  }),
);

put(
  baseRecord("doc:bank-statement-12m", {
    products: ["LAP", ...WC_PRODUCTS],
    allProfiles: true,
    allConstitutions: true,
    mandatory: true,
    requirementPeriod: "Latest 12 months",
    rules: { optional: false },
  }),
);

for (const ref of EDIE_IDENTITY_PROOF_CHOICES) {
  if (ref === "doc:pan") continue;
  if (ref === "doc:aadhaar") {
    put(
      baseRecord("doc:aadhaar", {
        products: ["LAP", ...CREDIT_PRODUCTS.filter((code) => code !== "LAP"), ...ASSET_PRODUCTS],
        allProfiles: true,
        allConstitutions: true,
        mandatory: false,
        rules: {
          choiceGroupId: EDIE_IDENTITY_PROOF_GROUP,
          optional: true,
          uploadMode: "choice_one",
        },
      }),
    );
    continue;
  }
  put(identityChoice(ref));
}

put(
  baseRecord("doc:aadhaar-applicable-persons", {
    products: WC_PRODUCTS,
    profiles: ["self-employed-professional", "self-employed-business", "company"],
    allConstitutions: true,
    mandatory: true,
  }),
);

for (const ref of EDIE_ADDRESS_PROOF_CHOICES) {
  put(addressChoice(ref));
}

put(
  baseRecord("doc:photograph", {
    products: CREDIT_PRODUCTS.filter((code) => code !== "LAP"),
    allProfiles: true,
    allConstitutions: true,
    mandatory: false,
    rules: { optional: true },
  }),
);
put(
  baseRecord("doc:signature", {
    products: CREDIT_PRODUCTS.filter((code) => code !== "LAP"),
    allProfiles: true,
    allConstitutions: true,
    mandatory: false,
    rules: { optional: true },
  }),
);

put(
  baseRecord("doc:salary-slip", {
    products: SALARIED_INCOME_PRODUCTS,
    profiles: ["salaried"],
    constitutions: ["individual"],
    allConstitutions: false,
    mandatory: true,
    requirementPeriod: "Last 3 months",
    rules: { optional: false, criticalFromStage: "before_lender_login" },
  }),
);
put(
  baseRecord("doc:form-16", {
    products: SALARIED_INCOME_PRODUCTS.filter((code) => code !== "LAP"),
    profiles: ["salaried"],
    allConstitutions: true,
    mandatory: false,
    rules: { optional: true },
  }),
);

put(
  baseRecord("doc:financial-folder", {
    products: SE_FOLDER_PRODUCTS,
    profiles: ["self-employed-professional", "self-employed-business", "company"],
    allConstitutions: true,
    mandatory: true,
    rules: { optional: false, uploadMode: "folder", folderId: "folder:financial", folderLabel: "Financial Documents Folder" },
  }),
);
put(
  baseRecord("doc:itr-computation-2y", {
    products: ["LAP"],
    profiles: ["self-employed-professional", "self-employed-business", "company"],
    allConstitutions: true,
    mandatory: true,
    requirementPeriod: "Latest two years",
  }),
);
put(
  baseRecord("doc:financials-2y", {
    products: ["LAP"],
    profiles: ["self-employed-professional", "self-employed-business", "company"],
    allConstitutions: true,
    mandatory: true,
    requirementPeriod: "Latest two years",
  }),
);
put(
  baseRecord("doc:itr-computation-3y", {
    products: WC_PRODUCTS,
    profiles: ["self-employed-professional", "self-employed-business", "company"],
    allConstitutions: true,
    mandatory: true,
    requirementPeriod: "Latest three years",
  }),
);
put(
  baseRecord("doc:financials-3y", {
    products: WC_PRODUCTS,
    profiles: ["self-employed-professional", "self-employed-business", "company"],
    allConstitutions: true,
    mandatory: true,
    requirementPeriod: "Latest three years",
  }),
);
put(
  baseRecord("doc:gst-returns-12m", {
    products: ["BUSINESS_LOAN_UNSECURED", ...WC_PRODUCTS],
    profiles: ["self-employed-professional", "self-employed-business", "company"],
    allConstitutions: true,
    mandatory: false,
    requirementPeriod: "Latest 12 months",
    rules: { optional: true, mandatoryWhenGst: true },
  }),
);
put(
  baseRecord("doc:itr-optional", {
    products: ASSET_PRODUCTS,
    allProfiles: true,
    allConstitutions: true,
    mandatory: false,
    rules: { optional: true },
  }),
);

put(
  baseRecord("doc:shop-act", {
    products: [...SE_FOLDER_PRODUCTS, "LAP", "BUSINESS_LOAN_UNSECURED"],
    profiles: ["self-employed-professional", "self-employed-business", "company"],
    constitutions: ["proprietorship", "partnership"],
    mandatory: true,
  }),
);
put(
  baseRecord("doc:partnership-deed", {
    allProducts: true,
    profiles: ["self-employed-professional", "self-employed-business", "company"],
    constitutions: ["partnership"],
    mandatory: true,
  }),
);
put(
  baseRecord("doc:llp-agreement", {
    allProducts: true,
    profiles: ["self-employed-professional", "self-employed-business", "company"],
    constitutions: ["llp"],
    mandatory: true,
  }),
);
put(
  baseRecord("doc:coi", {
    allProducts: true,
    profiles: ["self-employed-professional", "self-employed-business", "company"],
    constitutions: ["llp", "private_limited", "public_limited", "opc"],
    mandatory: true,
  }),
);
put(
  baseRecord("doc:moa", {
    allProducts: true,
    profiles: ["self-employed-professional", "self-employed-business", "company"],
    constitutions: ["private_limited", "public_limited"],
    mandatory: true,
  }),
);
put(
  baseRecord("doc:board-resolution", {
    allProducts: true,
    profiles: ["self-employed-professional", "self-employed-business", "company"],
    constitutions: ["private_limited", "public_limited", "llp"],
    mandatory: true,
  }),
);
put(
  baseRecord("doc:business-constitution", {
    products: WC_PRODUCTS,
    profiles: ["self-employed-professional", "self-employed-business", "company"],
    allConstitutions: true,
    mandatory: true,
  }),
);

put(
  baseRecord("doc:property-ownership", {
    products: ["LAP"],
    allProfiles: true,
    allConstitutions: true,
    mandatory: true,
    rules: {
      securedOnly: true,
      exceptionalCombinations: [
        {
          products: ["WORKING_CAPITAL_SECURED"],
          allBorrowerProfiles: true,
          allConstitutions: true,
        },
      ],
    },
  }),
);
put(
  baseRecord("doc:property-folder", {
    products: PROPERTY_PRODUCTS.filter((code) => code !== "LAP"),
    allProfiles: true,
    allConstitutions: true,
    mandatory: true,
    rules: {
      securedOnly: true,
      stageMin: "soft_approval",
      uploadMode: "folder",
      folderId: "folder:property",
      folderLabel: "Property Documents Folder",
    },
  }),
);

put(
  baseRecord("doc:bt-sanction-letter", {
    products: ["HOME_LOAN_BT"],
    allProfiles: true,
    allConstitutions: true,
    mandatory: true,
    rules: { transactionTypes: ["balance_transfer"] },
  }),
);
put(
  baseRecord("doc:bt-loan-statement", {
    products: ["HOME_LOAN_BT"],
    allProfiles: true,
    allConstitutions: true,
    mandatory: true,
    rules: { transactionTypes: ["balance_transfer"] },
  }),
);
put(
  baseRecord("doc:bt-foreclosure", {
    products: ["HOME_LOAN_BT"],
    allProfiles: true,
    allConstitutions: true,
    mandatory: true,
    rules: { transactionTypes: ["balance_transfer"] },
  }),
);
put(
  baseRecord("doc:bt-rtr", {
    products: ["HOME_LOAN_BT"],
    allProfiles: true,
    allConstitutions: true,
    mandatory: true,
    rules: { transactionTypes: ["balance_transfer"] },
  }),
);
put(
  baseRecord("doc:existing-loan-statement", {
    products: ["LAP"],
    allProfiles: true,
    allConstitutions: true,
    mandatory: true,
    rules: { requiresExistingFacility: true },
  }),
);
put(
  baseRecord("doc:facility-sanction-letter", {
    products: WC_PRODUCTS,
    allProfiles: true,
    allConstitutions: true,
    mandatory: true,
    rules: { requiresExistingFacility: true },
  }),
);
put(
  baseRecord("doc:cc-od-statement-12m", {
    products: WC_PRODUCTS,
    allProfiles: true,
    allConstitutions: true,
    mandatory: true,
    rules: { requiresExistingFacility: true },
  }),
);
put(
  baseRecord("doc:other-bank-statement", {
    products: CREDIT_PRODUCTS.filter((code) => code !== "LAP"),
    allProfiles: true,
    allConstitutions: true,
    mandatory: false,
    rules: { optional: true },
  }),
);

export function buildCertifiedDocumentMasterSeed(): EnterpriseDocumentMasterRecord[] {
  const byCode = new Map<string, EnterpriseDocumentMasterRecord>();
  for (const record of Object.values(EXPLICIT)) byCode.set(record.code, record);
  for (const cat of Object.values(EDIE_CATALOG)) {
    if (byCode.has(cat.typeRef)) continue;
    byCode.set(
      cat.typeRef,
      baseRecord(cat.typeRef, {
        allProducts: false,
        products: [],
        allProfiles: false,
        allConstitutions: false,
        mandatory: false,
      }),
    );
  }
  return [...byCode.values()];
}
