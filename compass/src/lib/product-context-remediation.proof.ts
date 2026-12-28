import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readProductCodeFromPathname } from "@/config/compass-lending-products";
import {
  readSaarathiContext,
  resolveSaarathiAttribution,
  SAARATHI_BRAND,
  SAARATHI_OPENERS,
  saarathiContextForLocation,
  saarathiHref,
} from "@/config/saarathi-entry";
import {
  buildCompassAnswersPayload,
  LENDER_PREFERENCE_ANSWER_KEYS,
  type DeclarableAnswerState,
} from "./declarable-journey-answers";
import { rememberFirstTouchAttribution } from "./digital-attribution";
import { persistDiscoveryAnswers, persistJourneyToken, restoreDiscoveryAnswers, restoreJourneyToken } from "./discovery-session";
import { preferenceAnswerFields, retainEligibleLenderPreferences } from "./lender-preferences";

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const memory = () => {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
};
const query = (href: string) => new URL(href, "http://127.0.0.1").searchParams;

// P1-01 .. P1-07 product identity follows the route
const bt = "?product=home-loan-balance-transfer";
for (let round = 0; round < 3; round += 1) {
  assert.equal(readProductCodeFromPathname("/home-loan", bt), "home-loan-balance-transfer");
  assert.equal(readProductCodeFromPathname("/home-loan", ""), "home-loan");
}
const experience = source("components/home-loan-experience/home-loan-experience.tsx");
assert.doesNotMatch(experience, /useState|useEffect/);
assert.match(experience, /const balanceTransfer = launchProduct === "home-loan-balance-transfer";/);
assert.match(experience, /key=\{context\}/);

// P1-10 / P1-11 drafts are stored per product
const drafts = memory();
persistDiscoveryAnswers(drafts, "home-loan", { city: "mumbai-mh" });
persistDiscoveryAnswers(drafts, "home-loan-balance-transfer", { city: "pune-mh" });
persistJourneyToken(drafts, "home-loan", "token-hl");
persistJourneyToken(drafts, "home-loan-balance-transfer", "token-bt");
assert.equal(restoreDiscoveryAnswers(drafts, "home-loan")?.city, "mumbai-mh");
assert.equal(restoreDiscoveryAnswers(drafts, "home-loan-balance-transfer")?.city, "pune-mh");
assert.equal(restoreJourneyToken(drafts, "home-loan"), "token-hl");
assert.equal(restoreJourneyToken(drafts, "home-loan-balance-transfer"), "token-bt");

// P1-18 / P1-20 resumed preferences follow the live selection and current recommendations
const old = { lenderRef: "lender:a", lenderName: "A Bank", programmeRef: "A1" };
const next = { lenderRef: "lender:b", lenderName: "B Bank", programmeRef: "B1" };
const payload = buildCompassAnswersPayload(
  {
    ...preferenceAnswerFields([next]),
    fieldAnswers: { selectedLenderRef: "lender:a", selectedLenderPreferences: JSON.stringify([old]) },
  } as unknown as DeclarableAnswerState,
  new Set(LENDER_PREFERENCE_ANSWER_KEYS),
);
assert.equal(payload.selectedLenderRef, "lender:b");
assert.deepEqual(JSON.parse(String(payload.selectedLenderPreferences)), [next]);
assert.deepEqual(retainEligibleLenderPreferences([old, next], [next]), [next]);
const context = source("components/home-loan-experience/discovery/discovery-context.tsx");
const submitBody = context.slice(context.indexOf("const submitApplication"), context.indexOf("const requestTalkToExpert"));
assert.ok(submitBody.indexOf("await persistCompassAnswers(") > 0);
assert.ok(submitBody.indexOf("await persistCompassAnswers(") < submitBody.indexOf("await submitCompassApplication("));

// P2-01 .. P2-07 Saarthi context
const routes: Array<[string, string, keyof typeof SAARATHI_OPENERS]> = [
  ["/home-loan", "", "home-loan"],
  ["/home-loan", bt, "home-loan-balance-transfer"],
  ["/loan-against-property", "", "loan-against-property"],
  ["/personal-loan", "", "personal-loan"],
  ["/business-loan", "", "business-loan"],
  ["/", "", "home"],
];
for (const [path, search, expected] of routes) {
  assert.equal(saarathiContextForLocation(path, search), expected, path + search);
  assert.equal(query(saarathiHref(saarathiContextForLocation(path, search), search)).get("context"), expected);
}
assert.equal(saarathiContextForLocation("/quick-compare", "?context=personal-loan"), "personal-loan");
assert.equal(readSaarathiContext("toString"), "home");
assert.match(SAARATHI_OPENERS["home-loan-balance-transfer"], /existing home loan/);
assert.equal(SAARATHI_BRAND.name, "Saarthi");
for (const file of ["components/saarathi/saarathi-launcher.tsx", "components/layout/site-header.tsx"]) {
  assert.match(source(file), /<SaarathiLink/, file);
  assert.doesNotMatch(source(file), /saarathiHref\(/, file);
}
assert.match(source("components/home-loan-experience/discovery/discovery-confirmation-step.tsx"), /readSaarathiContext\(productCode\)/);

// P2-08 attribution
const campaign = `${bt}&utm_source=partner&utm_campaign=winter&gclid=abc`;
const carried = query(saarathiHref("home-loan-balance-transfer", campaign));
assert.equal(carried.get("utm_source"), "partner");
assert.equal(carried.get("utm_campaign"), "winter");
assert.equal(carried.get("gclid"), "abc");
assert.equal(carried.get("context"), "home-loan-balance-transfer");
const attribution = memory();
rememberFirstTouchAttribution(attribution, "?utm_source=partner&utm_campaign=winter", "/");
const marker = saarathiHref("home-loan").split("?")[1]!;
assert.equal(resolveSaarathiAttribution(attribution, marker, "/quick-compare").utmCampaign, "winter");
assert.equal(resolveSaarathiAttribution(memory(), marker, "/quick-compare").utmCampaign, "quick-compare");

// P2-09 applicant details never travel in the URL
const leaky = query(saarathiHref("home-loan", "?mobile=9000000001&personalEmail=a%40example.test&loanAmount=5000000&token=secret"));
assert.deepEqual([...leaky.keys()].sort(), ["context", "utm_campaign", "utm_source"]);

console.log("product-context-remediation.proof: ok");
