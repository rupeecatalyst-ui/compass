/**
 * Enterprise Document Master — one loan-document definition SSOT.
 * Runtime LOD, COMPASS, Document Center and Chanakya consume this shape.
 */

export type DocumentMasterScope = "organization" | "loan";

export type DocumentMasterLodRules = {
  moduleId?: string;
  moduleLabel?: string;
  choiceGroupId?: string;
  optional?: boolean;
  critical?: boolean;
  criticalFromStage?: string;
  stageMin?: string;
  securedOnly?: boolean;
  unsecuredOnly?: boolean;
  requiresExistingFacility?: boolean;
  requiresGstApplicable?: boolean;
  mandatoryWhenGst?: boolean;
  transactionTypes?: Array<"fresh" | "balance_transfer">;
  uploadMode?: "individual" | "folder" | "choice_one";
  folderId?: string;
  folderLabel?: string;
  weight?: number;
  exceptionalCombinations?: Array<{
    products?: string[];
    borrowerProfiles?: string[];
    constitutions?: string[];
    allProducts?: boolean;
    allBorrowerProfiles?: boolean;
    allConstitutions?: boolean;
  }>;
};

export type EnterpriseDocumentMasterRecord = {
  id?: string;
  code: string;
  label: string;
  description?: string | null;
  category: string;
  enabled: boolean;
  status?: string;
  masterScope: DocumentMasterScope;
  mandatory: boolean;
  requirementPeriod?: string | null;
  applicableProductCodes: string[];
  applicableBorrowerProfiles: string[];
  applicableConstitutions: string[];
  applicabilityAllProducts: boolean;
  applicabilityAllBorrowerProfiles: boolean;
  applicabilityAllConstitutions: boolean;
  lodRules?: DocumentMasterLodRules | null;
  customMetadata?: Record<string, unknown> | null;
};

export type DocumentMasterResolveContext = {
  productCode: string;
  productSecured?: boolean;
  borrowerProfile: string;
  constitution?: string | null;
  transactionType?: "fresh" | "balance_transfer" | null;
  workflowStage?: string;
  gstApplicable?: boolean;
  existingFacility?: boolean;
  securedFacility?: boolean;
  identityProofSelection?: string;
  addressProofSelection?: string;
};
