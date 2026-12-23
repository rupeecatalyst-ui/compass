import { assertDropPayload } from "./lifecycle";
import { isDigitalLeadDropReason } from "@/constants/digital-lead-workbench";

function expectThrow(reason: unknown, remarks: unknown, code: string) {
  try {
    assertDropPayload(reason, remarks);
    throw new Error(`Expected ${code}`);
  } catch (error) {
    const next = error as { code?: string };
    if (next.code !== code) throw error;
  }
}

expectThrow("", "Customer declined", "DROP_REASON_REQUIRED");
expectThrow("customer_not_interested", "   ", "DROP_REMARKS_REQUIRED");
expectThrow("customer_not_interested", "", "DROP_REMARKS_REQUIRED");
const ok = assertDropPayload("customer_not_interested", "Customer asked us to close the enquiry.");
if (ok.reason !== "customer_not_interested") throw new Error("reason");
if (!isDigitalLeadDropReason("duplicate_enquiry")) throw new Error("master");
console.log("digital-lead drop validation proof: pass");
