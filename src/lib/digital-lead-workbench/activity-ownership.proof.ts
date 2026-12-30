import assert from "node:assert/strict";
import { digitalLeadEventBelongsToLead } from "@/lib/digital-lead-workbench/activity-ownership";

type MatrixRow = { id: string; pass: boolean; detail: string };
const rows: MatrixRow[] = [];

function record(id: string, pass: boolean, detail: string) {
  rows.push({ id, pass, detail });
}

const openLead = {
  leadKey: "opp:opp-1",
  contactId: "contact-1",
  opportunityId: "opp-1",
  quickCompareSessionId: "session-1",
};

const otherLeadSameContact = {
  leadKey: "opp:opp-2",
  contactId: "contact-1",
  opportunityId: "opp-2",
  quickCompareSessionId: "session-2",
};

const compassUpload = {
  payload: { channel: "website_compass", uploadSource: "customer_portal" },
  sourceEventId: "compass-doc:doc-1:uploaded",
  opportunityId: "opp-1",
  contactId: "contact-1",
};

const digitalLeadNote = {
  payload: { leadKey: "opp:opp-1" },
  sourceEventId: "digital-lead:opp:opp-1:1710000000000",
  opportunityId: "opp-1",
  contactId: "contact-1",
};

const otherOpportunityEvent = {
  payload: { channel: "website_compass" },
  sourceEventId: "compass-doc:doc-2:uploaded",
  opportunityId: "opp-2",
  contactId: "contact-1",
};

const mismatchingLeadKey = {
  payload: { leadKey: "opp:opp-2" },
  sourceEventId: "digital-lead:opp:opp-2:1710000000001",
  opportunityId: "opp-1",
  contactId: "contact-1",
};

const contactOnlySessionLead = {
  leadKey: "qc:session-1",
  contactId: "contact-1",
  opportunityId: null,
  quickCompareSessionId: "session-1",
};

const contactOnlyEvent = {
  payload: {},
  sourceEventId: "contact-note-1",
  opportunityId: null,
  contactId: "contact-1",
};

record(
  "compass-upload-on-matching-opportunity",
  digitalLeadEventBelongsToLead(compassUpload, openLead),
  "COMPASS upload with matching opportunityId is included",
);
record(
  "existing-digital-lead-activity",
  digitalLeadEventBelongsToLead(digitalLeadNote, openLead),
  "payload.leadKey matching the open lead remains included",
);
record(
  "unrelated-opportunity-excluded",
  !digitalLeadEventBelongsToLead(otherOpportunityEvent, openLead),
  "another opportunity of the same contact stays excluded",
);
record(
  "no-cross-opportunity-leak",
  digitalLeadEventBelongsToLead(compassUpload, openLead) &&
    !digitalLeadEventBelongsToLead(compassUpload, otherLeadSameContact),
  "the same upload is visible only on the owning opportunity lead",
);
record(
  "mismatching-leadKey-excluded",
  !digitalLeadEventBelongsToLead(mismatchingLeadKey, openLead),
  "explicit mismatching leadKey remains excluded even if opportunityId matches",
);
record(
  "session-lead-contact-only",
  digitalLeadEventBelongsToLead(contactOnlyEvent, contactOnlySessionLead),
  "contact-only events are allowed only for a lead that has no opportunity yet",
);
record(
  "opportunity-lead-rejects-contact-only",
  !digitalLeadEventBelongsToLead(contactOnlyEvent, openLead),
  "contact-only events are not copied onto every opportunity of the contact",
);

for (const row of rows) {
  console.log(`${row.pass ? "PASS" : "FAIL"} ${row.id} · ${row.detail}`);
}
assert.equal(rows.every((row) => row.pass), true, rows.filter((row) => !row.pass).map((row) => row.id).join(", "));
console.log("DIGITAL_LEAD_ACTIVITY_OWNERSHIP_PROOF: PASS");
