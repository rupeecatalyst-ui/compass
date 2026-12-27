import assert from "node:assert/strict";
import { isSyntheticCertificationProgramme } from "../src/lib/enterprise-lender-registry/program-architecture";

assert.equal(isSyntheticCertificationProgramme({ code: "M02-HL-001" }), true);
assert.equal(isSyntheticCertificationProgramme({ code: "JC-PL-001" }), true);
assert.equal(isSyntheticCertificationProgramme({ lenderCode: "M02LND001" }), true);
assert.equal(isSyntheticCertificationProgramme({ code: "BASE_AXIS_HOME_LOAN" }), false);
assert.equal(isSyntheticCertificationProgramme({ code: "CBI_HL_SAL_001", lenderCode: "BF_CENTRAL" }), false);
console.log("SYNTHETIC_EXCLUSION_PROOF: PASS");
