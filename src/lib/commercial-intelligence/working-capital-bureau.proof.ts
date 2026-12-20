import assert from "node:assert/strict";
import { workingCapitalBureauMarks, workingCapitalConductMarks } from "@/lib/commercial-intelligence/bands";
import { approvedCommercialScoringContract } from "@/lib/commercial-intelligence/scoring-configuration";

const contract = approvedCommercialScoringContract("WORKING_CAPITAL_SECURED", "secured");
if (!contract) throw new Error("missing contract");
assert.equal(contract.wcBureau?.strong, "15");
assert.equal(contract.wcBureau?.satisfactory, "12");
assert.equal(contract.wcBureau?.moderate, "8");
assert.equal(contract.wcBureau?.elevated, "4");
assert.equal(workingCapitalBureauMarks(null, contract).status, "pending");
assert.equal((workingCapitalBureauMarks("strong", contract) as { marks: string }).marks, "15.000000");
assert.equal((workingCapitalConductMarks(["all_regular"], contract) as { marks: string }).marks, "25.000000");
assert.equal(workingCapitalBureauMarks("strong", { ...contract, wcBureau: undefined }).status, "pending");

console.log("WORKING_CAPITAL_BUREAU: PASS");
