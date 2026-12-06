import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { unsupportedRequiredFieldDiagnostic } from "./published-field-diagnostic";

const date = unsupportedRequiredFieldDiagnostic({
  fieldId: "governed.propertyDate",
  fieldType: "date",
  required: true,
});
assert.equal(
  date?.message,
  "This required question uses “date”, which cannot be captured on this journey.",
);
assert.equal(
  date?.detail,
  "governed.propertyDate remains unanswered. The journey will not skip a required question.",
);

assert.equal(
  unsupportedRequiredFieldDiagnostic({
    fieldId: "customerReferenceNote",
    fieldType: "text",
    required: true,
  }),
  null,
);
assert.equal(
  unsupportedRequiredFieldDiagnostic({
    fieldId: "optional.date",
    fieldType: "date",
    required: false,
  }),
  null,
);
assert.equal(
  unsupportedRequiredFieldDiagnostic({
    fieldId: "governed.choice",
    fieldType: "date",
    required: true,
    options: [{ value: "known", label: "Known" }],
  }),
  null,
);

const source = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../components/home-loan-experience/discovery/discovery-configured-question.tsx"),
  "utf8",
);
assert.match(source, /unsupportedRequiredFieldDiagnostic\(field\)/);
assert.match(source, /if \(field\) return;/);
assert.doesNotMatch(source, /setProductCode\(\(/);

const launch = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../components/home-loan-experience/discovery/discovery-context.tsx"),
  "utf8",
);
assert.match(launch, /shouldClearJourneyDefinitionOnLaunch/);
assert.doesNotMatch(launch, /setProductCode\(\(/);
assert.match(launch, /setProductCode\(resolved\)/);

console.log("published-field-diagnostic.proof: ok");
