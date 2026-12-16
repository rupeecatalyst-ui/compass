import assert from "node:assert/strict";
import { ROLES } from "@/constants/roles";
import { canReadEnterpriseTask } from "./task-access";

const banker = "banker-alpha";
const other = "analyst-other";
const manager = "manager-one";

assert.equal(
  canReadEnterpriseTask({
    assigneeRef: `user:${banker}`,
    actorUserId: banker,
    actorRole: ROLES.ANALYST,
    downlineUserIds: [banker],
    orgWide: false,
  }),
  true,
);
assert.equal(
  canReadEnterpriseTask({
    assigneeRef: `user:${banker}`,
    actorUserId: other,
    actorRole: ROLES.ANALYST,
    downlineUserIds: [other],
    orgWide: false,
  }),
  false,
);
assert.equal(
  canReadEnterpriseTask({
    assigneeRef: `user:${banker}`,
    actorUserId: manager,
    actorRole: ROLES.MANAGER,
    downlineUserIds: [manager, banker],
    orgWide: false,
  }),
  true,
);
assert.equal(
  canReadEnterpriseTask({
    assigneeRef: "system:compass-intake",
    actorUserId: manager,
    actorRole: ROLES.MANAGER,
    downlineUserIds: [manager],
    orgWide: false,
  }),
  true,
);
assert.equal(
  canReadEnterpriseTask({
    assigneeRef: "system:compass-intake",
    actorUserId: other,
    actorRole: ROLES.ANALYST,
    downlineUserIds: [other],
    orgWide: false,
  }),
  false,
);
assert.equal(
  canReadEnterpriseTask({
    assigneeRef: `user:${banker}`,
    actorUserId: "admin-one",
    actorRole: ROLES.ADMIN,
    downlineUserIds: [],
    orgWide: true,
  }),
  true,
);

console.log("task-access-proof: ok");
