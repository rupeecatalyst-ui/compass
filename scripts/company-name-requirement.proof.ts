import assert from "node:assert/strict";
import {
  acceptableEnterpriseCompanyName,
  compassCompanyIdentificationRemainsPending,
  compassPublicSubmitRequiresCompanyName,
  compassSubmitMissingCompany,
} from "@/constants/enterprise-opportunity/company-borrower-create";
import { answersToSnapshotFields } from "@server/services/compass-customer-gateway/compass-opportunity-projection";

assert.equal(
  compassSubmitMissingCompany({ primaryBorrowerKind: "company", companyId: null }),
  true,
);
assert.equal(
  compassPublicSubmitRequiresCompanyName({
    enterpriseProductCode: "BUSINESS_LOAN_UNSECURED",
    primaryBorrowerKind: "company",
    companyId: null,
  }),
  false,
);
assert.equal(
  compassCompanyIdentificationRemainsPending({
    enterpriseProductCode: "BUSINESS_LOAN_UNSECURED",
    primaryBorrowerKind: "company",
    companyId: null,
  }),
  true,
);
assert.equal(
  compassCompanyIdentificationRemainsPending({
    enterpriseProductCode: "BUSINESS_LOAN_UNSECURED",
    primaryBorrowerKind: "company",
    companyId: "company-real",
  }),
  false,
);
assert.equal(
  compassPublicSubmitRequiresCompanyName({
    enterpriseProductCode: "WORKING_CAPITAL_SECURED",
    primaryBorrowerKind: "company",
    companyId: null,
  }),
  true,
);
assert.equal(
  compassPublicSubmitRequiresCompanyName({
    enterpriseProductCode: "WORKING_CAPITAL_UNSECURED",
    primaryBorrowerKind: "company",
    companyId: " ",
  }),
  true,
);
assert.equal(
  compassPublicSubmitRequiresCompanyName({
    enterpriseProductCode: "WORKING_CAPITAL_SECURED",
    primaryBorrowerKind: "company",
    companyId: "company-real",
  }),
  false,
);
assert.equal(
  compassPublicSubmitRequiresCompanyName({
    enterpriseProductCode: "PERSONAL_LOAN",
    primaryBorrowerKind: "individual",
    companyId: null,
  }),
  false,
);
assert.equal(acceptableEnterpriseCompanyName(" A "), null);
assert.equal(acceptableEnterpriseCompanyName("  Harbour   Components  "), "Harbour Components");
assert.equal(acceptableEnterpriseCompanyName("x".repeat(161)), null);

const mapped = answersToSnapshotFields({
  businessConstitution: "proprietorship",
  displayName: "Meera Iyer",
});
assert.equal(mapped.borrowerFields.constitution, "proprietorship");
assert.equal(mapped.borrowerFields.businessConstitution, "proprietorship");
assert.notEqual(mapped.borrowerFields.companyName, "Meera Iyer");

console.log("COMPANY_NAME_REQUIREMENT: PASS");
