// Checks the audience form's own rules (behaviours, the groups people must also match, places on the map; Alok,
// 24 Dec 2026): what counts as a place, the groups, a point copied from Google Maps, the words, and that every
// screen that shows an audience shows the new settings too.
// Run: node scripts/verify-audience-form.mjs
//
// Imports the real module; no copied logic. The server tidies and checks everything again
// (apps/launch/services.py clean_targeting, apps/launch/tests.py).

import { readFileSync } from "node:fs";
import { MOST_ALSO, NO_PLACE, WIDER_WARNING, addAlso, alsoGroups, blankAudience, cityText, dropAlso, groupNames, hasPlace, leftOutNames, leftOutOf, mapLink, peopleText, pinCodesIn, pinName, placesText, pointFrom, samePoint, widerText, withWider } from "../src/utils/audienceForm.js";
import { describeValue, canFill } from "../src/pages/launch/launchFixes.js";
import { sameSettings } from "../src/components/audiences/pickerLogic.js";
import { formProblem, settingsOf } from "../src/components/audiences/shared/words.js";

let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : " " + extra}`);
  if (!cond) failures++;
};
const is = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const src = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const I = (id, name = `n${id}`) => ({ id, name });

console.log("\nWhat counts as a place");
is("a city, a place or a pin; not nothing", [{ cities: [1] }, { places: [1] }, { pins: [1] }, {}, null, blankAudience()].map(hasPlace), [true, true, true, false, false, false]);
is("the words", NO_PLACE, "Add at least one city, PIN code, place or map pin.");
check("two forms never share a list", blankAudience().also !== blankAudience().also);
is("a place alone is enough for the library", formProblem({ places: [{ key: "7" }] }), "");
is("filled by itself only when there is no place at all", [{}, { places: [{ key: "7" }] }].map((t) => canFill("geo", { value: { cities: [1] } }, { targeting: t })), [true, false]);

console.log("\nThe groups people must also match");
let also = addAlso([], 0, "interests", { ...I("1"), path: "x" });
is("the first thing makes the group, with its id and name only", also, [{ interests: [I("1")] }]);
also = addAlso(also, 0, "behaviors", I("2"));
is("a behaviour in the same group", also, [{ interests: [I("1")], behaviors: [I("2")] }]);
is("not twice", addAlso(also, 0, "interests", I("1")), also);
is("the next group", addAlso(also, 1, "interests", I("3")).length, 2);
const full = [1, 2, 3].reduce((a, n) => addAlso(a, a.length, "interests", I(String(n))), []);
is("three at most", [MOST_ALSO, full.length, addAlso(full, 3, "interests", I("9")).length], [3, 3, 3]);
is("taking one out leaves the group", dropAlso(also, 0, "interests", 0), [{ interests: [], behaviors: [I("2")] }]);
is("the last one out takes the group away, and only that one", dropAlso(full, 1, "interests", 0).map((g) => g.interests[0].id), ["1", "3"]);
is("the list given is not changed", also, [{ interests: [I("1")], behaviors: [I("2")] }]);
is("an empty group is not shown", alsoGroups({ also: [{}, { interests: [] }, also[0]] }).length, 1);

console.log("\nA point from Google Maps");
const ok = { lat: 28.4595, lng: 77.0266 };
for (const [what, text] of [
  ["two numbers", "28.4595, 77.0266"], ["in brackets", "(28.4595, 77.0266)"], ["with a space", "28.4595 77.0266"], ["with N and E", "28.4595° N, 77.0266° E"],
  ["a link of the map", "https://www.google.com/maps/@28.4595,77.0266,15z"],
  ["a link with a question", "https://www.google.com/maps?q=28.4595,77.0266"],
  ["a search link", "https://www.google.com/maps/search/?api=1&query=28.4595%2C77.0266"],
  ["the place that was opened, not the middle of the map", "https://www.google.com/maps/place/X/@28.1,77.9,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d28.4595!4d77.0266!16s"],
]) is(what, pointFrom(text), ok);
const dms = pointFrom("28°27'34.2\"N 77°01'35.8\"E");
check("degrees, minutes and seconds", samePoint(dms, { lat: 28.4595, lng: 77.0266 }), JSON.stringify(dms));
check("a short link says what to do", /short link/.test(pointFrom("https://maps.app.goo.gl/abc").error));
check("words say what to do", /28\.4595/.test(pointFrom("near the metro").error));
check("a phone number or a price is not a point", !!pointFrom("9876543210").error && !!pointFrom("45, 60").error);
check("turned round, or in another country", [pointFrom("77.0266, 28.4595"), pointFrom("51.5, -0.12")].every((x) => /not in India/.test(x.error)));
is("nothing typed says nothing", pointFrom("  "), { error: "" });
is("see it on the map", [mapLink(ok), mapLink({ key: "7" })], ["https://www.google.com/maps?q=28.4595%2C77.0266", ""]);
is("a pin's name", [pinName({}, 0, 1), pinName({}, 1, 2), pinName({ name: "Site" }, 0, 2)], ["Map pin", "Map pin 2", "Site"]);

console.log("\nIn words");
const t = { cities: [{ name: "Gurugram", radius: 25 }], places: [{ name: "Sector 62", radius: 3 }], pins: [ok], interests: [I("1"), I("2")], behaviors: [I("3", "Frequent travellers")], also: [{ interests: [I("4", "Investment")] }], age_min: 30, age_max: 55 };
is("the people", peopleText(t), "2 interests or 1 behaviour, must also match 1 interest");
is("nobody chosen", peopleText({}), "");
is("the places", [placesText(t), placesText(t, false), describeValue("geo", t)], ["Gurugram +25 km, Sector 62 +3 km, 1 map pin", "Gurugram, Sector 62, 1 map pin", "Gurugram, Sector 62, 1 map pin"]);
is("one group's names", groupNames(t), ["n1", "n2", "Frequent travellers"]);
const rows = settingsOf(t);
is("the settings to read", rows.map((r) => r.label), ["Places", "Age", "Gender", "Interests", "or Behaviours", "Must also match", "Advantage+ audience"]);
is("an audience without any of it reads as before", settingsOf({ cities: t.cities }).map((r) => r.label), ["Places", "Age", "Gender", "Interests", "Advantage+ audience"]);

console.log("\nThe five settings of 26 Dec 2026");
const PUNE = { key: "5", name: "Pune", radius: 0, city_only: true }, ZIP = { key: "IN:411001", name: "411001", city: "Pune" }, OUT = { regions: [{ key: "1739", name: "Bihar" }] };
is("off and empty in a new form", [blankAudience().wider, blankAudience().zips, leftOutNames(blankAudience())], [[], [], []]);
is("a PIN code alone is a place; a place left out is not", [hasPlace({ zips: [ZIP] }), hasPlace({ left_out: OUT })], [true, false]);
is("a city without a radius", [cityText(PUNE), cityText({ name: "Pune", radius: 25 }), cityText({ name: "Pune", radius: 25 }, " · ")], ["Pune, the city only", "Pune +25 km", "Pune · 25 km"]);
is("the places in words", [placesText({ cities: [PUNE], zips: [ZIP] }), placesText({ zips: [ZIP, ZIP] })], ["Pune, the city only, PIN 411001", "2 PIN codes"]);
is("PIN codes out of a pasted text", pinCodesIn("201301, 201304\n2013 05 201301 / 411 001; 12345 near metro"), { codes: ["201301", "201304", "411001"], bad: ["2013", "05", "12345"] });
is("one written with a space after another one", pinCodesIn("201014, 999999 201 015").codes, ["201014", "999999", "201015"]);
is("nothing to find", pinCodesIn("Noida"), { codes: [], bad: [] });
is("all kinds of places left out", leftOutNames({ left_out: { ...OUT, cities: [PUNE], zips: [ZIP], places: [{ name: "Sector 62", radius: 3 }], pins: [{ radius: 4 }] } }), ["Bihar", "Pune, the city only", "PIN 411001", "Sector 62 +3 km", "Map pin +4 km"]);
is("every list is there to add to", Object.keys(leftOutOf({ left_out: OUT })), ["regions", "cities", "zips", "places", "pins"]);
is("wider, one by one", [withWider([], "geo", true), withWider(["geo"], "age", true), withWider(["age", "geo"], "age", false)], [["geo"], ["age", "geo"], ["geo"]]);
is("wider in words, and never with Advantage+", [widerText({ wider: ["geo", "age", "gender"] }), widerText({ wider: ["gender"] }), widerText({ wider: ["age"], advantage_audience: true }), widerText({})], ["age, gender and place", "gender", "", ""]);
check("the warning is plain", WIDER_WARNING === "Leads may come from outside the audience you chose.");
const five = settingsOf({ cities: [PUNE], zips: [ZIP], left_out: OUT, wider: ["age"] });
is("the settings to read", five.map((r) => r.label), ["Places", "Left out", "Age", "Gender", "Interests", "Advantage+ audience", "Meta may go wider"]);
check("with the warning", five.at(-1).items[0].includes(WIDER_WARNING));
const same = { cities: [{ key: "5", radius: 17 }], age_min: 25, age_max: 60 };
is("each of them is another audience", [{ ...same, cities: [PUNE] }, { ...same, zips: [ZIP] }, { ...same, left_out: OUT }, { ...same, wider: ["age"] }].map((x) => sameSettings(same, x)), [false, false, false, false]);
check("empty ones change nothing", sameSettings(same, { ...same, zips: [], left_out: { regions: [], cities: [] }, wider: [] }));

console.log("\nThe screens");
const parts = src("../src/pages/launch/parts.jsx");
for (const what of ["metaZips", "metaRegions", "City only", "Leave out places", "WIDER_WARNING", "withWider", "metaBehaviors", "metaPlaces", "pointFrom", "addAlso", "Must also match"]) check(`the form has ${what}`, parts.includes(what));
const used = src("../src/pages/launch/Suggestion.jsx");
check("a suggestion says places, behaviours and groups also when it has none", /places: places\(\), also: also\(\), pins: x\.pins \|\| \[\]/.test(used) && /zips: zips\(\), left_out: [^\n]*wider: \[\]/.test(used) && used.includes("behaviors: behaviors()"));
for (const f of ["CreatePage", "LaunchEditor", "LaunchChanges"]) check(`${f} starts from the shared empty form`, src(`../src/pages/launch/${f}.jsx`).includes("blankAudience()"));
for (const f of ["CreatePage", "LaunchEditor"]) check(`${f} fills PIN codes and places left out from the last launch`, /"zips", fields/.test(src(`../src/pages/launch/${f}.jsx`)) && /"left_out", leftOutOf\(fields/.test(src(`../src/pages/launch/${f}.jsx`)));
check("the chat's panel shows them", /alsoGroups\(t\(\)\)/.test(src("../src/pages/chat/DraftPanel.jsx")));

console.log(failures ? `\n${failures} check(s) FAILED.` : "\nAll audience form checks passed.");
process.exit(failures ? 1 : 0);
