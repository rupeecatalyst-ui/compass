import assert from "node:assert/strict";
import { selectCompassIntakeAssignee, type IntakeAssignmentCandidate } from "@/lib/compass-intake-assignment/select";
import { resolveCreateDealRcEmployee } from "@/lib/enterprise-deal/rc-employee-assignment";

function banker(patch: Partial<IntakeAssignmentCandidate> & Pick<IntakeAssignmentCandidate, "userId">): IntakeAssignmentCandidate {
  return {
    name: patch.userId,
    active: true,
    designation: "Investment Banker",
    department: "Home Loan Team",
    city: "Mumbai",
    authorisedProductCodes: ["PERSONAL_LOAN"],
    ...patch,
  };
}

const alpha = banker({ userId: "user-alpha" });
const beta = banker({ userId: "user-beta" });
const first = selectCompassIntakeAssignee({ candidates: [beta, alpha], productCode: "PERSONAL_LOAN", city: "Mumbai" });
assert.equal(first.status, "assigned");
if (first.status === "assigned") assert.equal(first.userId, "user-alpha");
const second = selectCompassIntakeAssignee({
  candidates: [beta, alpha],
  productCode: "PERSONAL_LOAN",
  city: "Mumbai",
  lastAssignedUserId: "user-alpha",
});
if (second.status === "assigned") assert.equal(second.userId, "user-beta");
const third = selectCompassIntakeAssignee({
  candidates: [beta, alpha],
  productCode: "PERSONAL_LOAN",
  city: "Mumbai",
  lastAssignedUserId: "user-beta",
});
if (third.status === "assigned") assert.equal(third.userId, "user-alpha");

const inactive = selectCompassIntakeAssignee({
  candidates: [banker({ userId: "user-alpha", active: false }), beta],
  productCode: "PERSONAL_LOAN",
  city: "Mumbai",
});
if (inactive.status === "assigned") assert.equal(inactive.userId, "user-beta");

const wrongProduct = selectCompassIntakeAssignee({
  candidates: [banker({ userId: "user-alpha", authorisedProductCodes: ["HOME_LOAN"] }), beta],
  productCode: "PERSONAL_LOAN",
  city: "Mumbai",
});
if (wrongProduct.status === "assigned") assert.equal(wrongProduct.userId, "user-beta");

const wrongCity = selectCompassIntakeAssignee({
  candidates: [banker({ userId: "user-alpha", city: "Delhi" }), beta],
  productCode: "PERSONAL_LOAN",
  city: "Mumbai",
});
if (wrongCity.status === "assigned") assert.equal(wrongCity.userId, "user-beta");

const wrongTeam = selectCompassIntakeAssignee({
  candidates: [banker({ userId: "user-alpha", department: "" }), beta],
  productCode: "PERSONAL_LOAN",
  city: "Mumbai",
});
if (wrongTeam.status === "assigned") assert.equal(wrongTeam.userId, "user-beta");

const cityId = selectCompassIntakeAssignee({
  candidates: [alpha],
  productCode: "PERSONAL_LOAN",
  city: "mumbai-mh",
});
if (cityId.status === "assigned") assert.equal(cityId.userId, "user-alpha");

const none = selectCompassIntakeAssignee({
  candidates: [banker({ userId: "user-alpha", active: false })],
  productCode: "PERSONAL_LOAN",
  city: "Mumbai",
});
assert.equal(none.status, "unassigned");

const inherited = resolveCreateDealRcEmployee({
  opportunity: { primaryOwnerUserId: "user-alpha", relationshipManagerUserId: "user-alpha", relationshipManagerName: "Alpha" },
  actorUserId: "actor",
});
assert.equal(inherited.userId, "user-alpha");
assert.equal(inherited.source, "inherited");

console.log("COMPASS_INTAKE_ASSIGNMENT: PASS");
