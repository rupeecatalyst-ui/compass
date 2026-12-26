import assert from "node:assert/strict";
import {
  clearInapplicablePublishedAnswers,
  occupationOptionsForEmployment,
  occupationQuestionLabel,
  type CompassJourneyConfigField,
} from "./journey-config";

const occupation: CompassJourneyConfigField = {
  fieldId: "occupation",
  label: "Occupation",
  fieldType: "select",
  required: false,
  visibleWhenField: "employmentTypeCode",
  visibleWhenValues: ["self-employed-professional", "self-employed-business"],
  options: [
    { value: "sal-software-engineer", label: "Software Engineer", parentId: "salaried" },
    { value: "sal-sales-executive", label: "Sales Executive", parentId: "salaried" },
    { value: "seb-trader", label: "Trader", parentId: "self-employed-business" },
    { value: "seb-manufacturer", label: "Manufacturer", parentId: "self-employed-business" },
    { value: "seb-agent", label: "Agent", parentId: "self-employed-business" },
    { value: "seb-consultant", label: "Consultant", parentId: "self-employed-business" },
    { value: "sep-consultant", label: "Consultant", parentId: "self-employed-professional" },
    { value: "sep-ca", label: "Chartered Accountant", parentId: "self-employed-professional" },
    { value: "sep-engineer", label: "Engineer", parentId: "self-employed-professional" },
  ],
};

const business = occupationOptionsForEmployment(occupation.options, "self-employed-business");
assert.deepEqual(
  business.map((option) => option.label),
  ["Trader", "Manufacturer", "Agent", "Consultant"],
);
assert.equal(business.some((option) => option.label === "Software Engineer"), false);

const professional = occupationOptionsForEmployment(occupation.options, "self-employed-professional");
assert.deepEqual(
  professional.map((option) => option.label),
  ["Consultant", "Chartered Accountant", "Engineer"],
);

const grouped = occupationOptionsForEmployment(occupation.options, "self-employed");
assert.equal(grouped.some((option) => option.label === "Trader"), true);
assert.equal(grouped.some((option) => option.label === "Chartered Accountant"), true);
assert.equal(grouped.some((option) => option.label === "Engineer"), true);
assert.equal(grouped.filter((option) => option.label === "Consultant").length, 1);
assert.equal(grouped.some((option) => option.label === "Software Engineer"), false);
assert.equal(occupationQuestionLabel(occupation, "self-employed"), "Nature of Business / Profession");

assert.equal(
  occupationQuestionLabel(occupation, "self-employed-business"),
  "Nature of Business / Profession",
);
assert.equal(occupationQuestionLabel(occupation, "salaried"), "Occupation");

const cleared = clearInapplicablePublishedAnswers([occupation], {
  employmentTypeCode: "self-employed-professional",
  occupation: "seb-trader",
});
assert.equal(cleared.occupation, undefined);

const kept = clearInapplicablePublishedAnswers([occupation], {
  employmentTypeCode: "self-employed-business",
  occupation: "seb-trader",
});
assert.equal(kept.occupation, "seb-trader");

console.log("occupation-employment-filter.proof: ok");
