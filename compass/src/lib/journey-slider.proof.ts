import assert from "node:assert/strict";
import { previousAnsweredFieldId } from "./configured-stage-questions";
import { clearInapplicablePublishedAnswers, presentProfileField, type CompassJourneyConfigField } from "./journey-config";
import {
  formatIndianAmount,
  nearestStopIndex,
  parseExactInteger,
  resolveSliderBounds,
  reviewValueFor,
  serialiseSliderValue,
  sliderStops,
  sliderValueError,
} from "./journey-slider";

const income = resolveSliderBounds({ min: 1, slider: { unit: "currency", min: 10_000, max: 20_00_000 } }, {});
assert.equal(income.max, null);
assert.equal(sliderValueError(income, 35_00_000), null);
assert.equal(serialiseSliderValue("currency", 35_00_001), "3500001");

const loan = resolveSliderBounds({ min: 10_00_000, max: 25_00_00_000, slider: { unit: "currency", min: 10_00_000, max: 25_00_00_000 } }, {});
assert.ok(sliderValueError(loan, 9_99_999));
assert.equal(sliderValueError(loan, 10_00_000), null);
assert.equal(sliderValueError(loan, 25_00_00_000), null);
assert.ok(sliderValueError(loan, 25_00_00_001));
assert.equal(serialiseSliderValue("currency", 45_67_891), "4567891");

const stops = sliderStops("currency", 10_00_000, 25_00_00_000);
assert.equal(stops[0], 10_00_000);
assert.equal(stops[stops.length - 1], 25_00_00_000);
assert.ok(stops.every((stop, index) => index === 0 || stop > stops[index - 1]));
assert.ok(stops[1] - stops[0] < stops[stops.length - 1] - stops[stops.length - 2]);
assert.equal(stops[nearestStopIndex(stops, 50_00_000)], 50_00_000);

const tenure = sliderStops("months", 36, 360);
assert.equal(tenure[tenure.length - 1], 360);
assert.equal(serialiseSliderValue("years_months", 14 / 12), "1.1667");
assert.equal(parseExactInteger("₹1,25,000"), 125000);
assert.equal(formatIndianAmount(1_50_00_000), "₹1.5 Crore");
assert.equal(formatIndianAmount(25_00_000), "₹25 Lakh");

const topUp = resolveSliderBounds(
  { min: 1, max: 25_00_00_000, slider: { unit: "currency", min: 1_00_000, max: 25_00_00_000, combinedWith: { fieldId: "outstandingLoanAmount", min: 10_00_000, max: 25_00_00_000 } } },
  { outstandingLoanAmount: "600000" },
);
assert.equal(topUp.min, 4_00_000);
assert.equal(topUp.max, 25_00_00_000 - 6_00_000);

const field = (patch: Partial<CompassJourneyConfigField>): CompassJourneyConfigField => ({
  fieldId: "x",
  label: "X",
  fieldType: "text",
  required: true,
  ...patch,
}) as CompassJourneyConfigField;

const turnover = field({
  fieldId: "annualTurnover",
  label: "Business turnover",
  profileVariants: [{ when: { op: "equals", fieldId: "employmentTypeCode", value: "self-employed-professional" }, label: "Professional receipts" }],
});
assert.equal(presentProfileField(turnover, { employmentTypeCode: "self-employed-professional" }).label, "Professional receipts");
assert.equal(presentProfileField(turnover, { employmentTypeCode: "self-employed-business" }).label, "Business turnover");

const current = field({
  fieldId: "current",
  fieldType: "number",
  slider: { unit: "years_months", min: 0, max: 20, notAbove: { fieldId: "total", message: "Too high" } },
});
assert.equal(clearInapplicablePublishedAnswers([current], { total: "2", current: "3" }).current, undefined);

const ordered = [field({ fieldId: "a" }), field({ fieldId: "b" }), field({ fieldId: "c" })];
assert.equal(previousAnsweredFieldId(ordered, { a: "1", b: "2" }, "c"), "b");
assert.equal(previousAnsweredFieldId(ordered, { a: "1", b: "2" }, "a"), null);
assert.equal(reviewValueFor({ slider: { unit: "currency" } }, "0"), "₹0");

console.log("journey-slider.proof: pass");
