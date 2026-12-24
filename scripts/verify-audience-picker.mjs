// Checks "Choose an audience" (audience tracking, 24 Dec 2026): two clicks at most in every place, what is on
// screen for each state, the words, which audiences are offered, the project and campaign cards, the column and
// filter of All campaigns, and that every screen is as before while the switch is off.
// Run: node scripts/verify-audience-picker.mjs
//
// Imports the real modules; no copied logic. The server has the final say on codes, on who may pick and on what
// can be picked (apps/audiences/launch_hooks.py, picker.py); this checks what the screen does with it.

import { readFileSync, readdirSync } from "node:fs";
import {
  MUST_PICK_WORDS, NEW_WORDS, NOTHING_FOUND, NO_PROJECT, NO_SUGGESTIONS, COULD_NOT_READ, adsetNameNote, arrivedCode, audienceNow, byMeta,
  canCopy, cityWords, clicksToPick, formInOtherCity, isAssumed, lineOf, notSuggestedYet, offeredCodes, otherCity, pickParams, pickRows, projectLists,
  sameSettings, sectionView, spanWords, suggestions,
} from "../src/components/audiences/pickerLogic.js";
import { COLUMNS, CLEARED, audienceOf, audienceOptions, columnsFor, listParams, showsAudiences } from "../src/pages/admin/campaigns/allCampaignsLogic.js";

let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : " " + extra}`);
  if (!cond) failures++;
};
const is = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const src = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

const gurugram = { key: "1021", name: "Gurugram", radius: 17 };
const form = { cities: [gurugram], pins: [], age_min: 35, age_max: 60, genders: [1], interests: [{ id: "1", name: "Investment" }, { id: "2", name: "Real estate" }], advantage_audience: false };
const empty = { cities: [], pins: [], age_min: 25, age_max: 65, genders: [], interests: [] };
const picked = { code: "AUD-PLOT-014", name: "Investors, Gurugram", line: "Gurugram · ages 35 to 60 · men", state: "picked" };
const staff = { canPick: true, canType: true };

console.log("\nTwo clicks at most");
const places = {
  "Create new campaign, nothing chosen": { state: "none", ...staff },
  "the full form, settings typed already": { state: "new", places: true, ...staff },
  "a picked audience is changed": { state: "picked", places: true, ...staff },
  "settings edited after picking": { state: "changed", places: true, ...staff },
  "the chat's panel": { state: "none", closed: true, ...staff },
  "a live ad set gets another audience": { state: "picked", places: true, replacing: true, ...staff },
  "a campaign manager who must pick": { state: "none", canPick: true, canType: false },
};
for (const [name, v] of Object.entries(places)) check(`${name}: ${clicksToPick(sectionView(v))}`, clicksToPick(sectionView(v)) <= 2);
is("the first audience of a new launch is one click", clicksToPick(sectionView({ state: "none", ...staff })), 1);

console.log("\nPicked: one line, with Change and Edit settings");
const one = sectionView({ state: "picked", places: true, ...staff });
is("the form and the list are folded away", [one.codeRow, one.form, one.picker], [true, false, false]);
is("its two buttons", [one.openLabel, one.settingsLabel], ["Change", "Edit settings"]);
is("Edit settings opens the form, and the code stays", [sectionView({ state: "picked", editing: true, places: true, ...staff })].map((v) => [v.codeRow, v.form, v.settingsLabel])[0], [true, true, "Hide settings"]);
is("a launch that is already sent offers no change", [sectionView({ state: "picked", places: true, canPick: false, canType: true })].map((v) => [v.openLabel, v.settingsLabel, v.picker])[0], ["", "See settings", false]);
is("the picker can be closed again", sectionView({ state: "none", ...staff, choosing: true }).canHide, true);

console.log("\nEdited, typed and undone");
is("as saved, the server's answer shows", audienceNow(picked, form, form).code, "AUD-PLOT-014");
const edited = audienceNow(picked, form, { ...form, age_max: 55 });
is("an edit is a new audience", [edited.state, edited.code, edited.words], ["changed", "", NEW_WORDS]);
is("the words", NEW_WORDS, "This will be saved as a new audience");
is("undone, the code is back", audienceNow(picked, form, { ...form, age_max: 60 }).code, "AUD-PLOT-014");
is("typed by hand", audienceNow(null, empty, form).state, "new");
is("no city yet says nothing", audienceNow(null, empty, { ...empty, age_min: 30 }).words, "");
is("the server's own words win", audienceNow({ ...picked, words: "It needs attention." }, form, form).words, "It needs attention.");
is("a row without an audience", audienceNow(undefined, undefined, undefined).state, "none");
check("order and names make no difference", sameSettings(form, { ...form, interests: [...form.interests].reverse().map((i) => ({ id: i.id })), cities: [{ ...gurugram, name: "Gurgaon" }] }));
for (const [what, y] of [["the radius", { cities: [{ ...gurugram, radius: 25 }] }], ["the age", { age_min: 30 }], ["men or women", { genders: [] }], ["an interest", { interests: [] }], ["Advantage+", { advantage_audience: true }], ["a behaviour", { behaviors: [{ id: "9" }] }], ["a second group", { also: [{ interests: [{ id: "3" }] }] }], ["a place on the map", { places: [{ key: "77", radius: 3 }] }], ["a map pin", { pins: [{ lat: 28.4, lng: 77.1, radius: 5 }] }]])
  check(`${what} makes another audience`, !sameSettings(form, { ...form, ...y }));

const groups = (a, b) => ({ ...form, interests: a.map((id) => ({ id })), also: [{ behaviors: [], interests: b.map((id) => ({ id })) }] });
check("which group comes first makes no difference", sameSettings(groups(["1", "2"], ["3"]), groups(["3"], ["2", "1"])) && !sameSettings(groups(["1", "2"], ["3"]), groups(["1"], ["2", "3"])));
check("an empty second group is no change", sameSettings(form, { ...form, also: [{}], behaviors: [], places: [] }));

console.log("\n\"Campaign managers must pick\"");
const must = sectionView({ state: "none", canPick: true, canType: false });
is("the picker is open, no empty form, and a sentence says why", [must.picker, must.form, must.mustPick], [true, false, true]);
is("settings that are there can be read, not typed", [sectionView({ state: "new", places: true, canPick: true, canType: false })].map((v) => [v.form, v.readOnly])[0], [true, true]);
is("the sentence goes once one is picked, and is back with the settings open", [false, true].map((editing) => sectionView({ state: "picked", places: true, canPick: true, canType: false, editing }).mustPick), [false, true]);
check("the sentence is plain", /library/.test(MUST_PICK_WORDS) && !/target|spec|null/i.test(MUST_PICK_WORDS));

console.log("\nWhat is offered");
const L = (code, y = {}) => ({ code, name: code, city: "Gurugram", pickable: true, is_active: true, ...y });
is("never one that can't be picked, none twice", pickRows([L("AUD-PLOT-001"), L("AUD-PLOT-002", { pickable: false }), L("AUD-PLOT-003", { is_active: false }), L("AUD-PLOT-004", { needs_attention: "An interest is gone." }), L("AUD-PLOT-001"), null]).map((r) => r.code), ["AUD-PLOT-001"]);
is("three suggestions at most", pickRows([1, 2, 3, 4, 5].map((i) => L(`AUD-PLOT-00${i}`)), 3).length, 3);
is("the chosen one is not suggested again", suggestions([L("AUD-PLOT-001"), L("AUD-PLOT-002")], "AUD-PLOT-001").map((r) => r.code), ["AUD-PLOT-002"]);
is("nothing sent is nothing shown", pickRows(undefined), []);
is("the offered codes go along with a pick", offeredCodes([L("AUD-PLOT-001"), L("AUD-GEN-002")], undefined), ["AUD-PLOT-001", "AUD-GEN-002"]);
is("a linked project is asked by its number", pickParams({ project: 7, projectName: "Sky", propertyType: "plot", city: "Noida", client: 3, launch: 21 }, " inv "), { project: 7, client: 3, launch: 21, q: "inv" });
is("one that is not linked by what is known", pickParams({ projectName: "Sky", propertyType: "plot", city: "Noida" }), { project_name: "Sky", property_type: "plot", city: "Noida" });

console.log("\nThe same people in the project's city");
const noida = { key: "1030", name: "Noida", region: "Uttar Pradesh" };
check("offered for another city", otherCity(L("AUD-PLOT-001"), noida));
check("not for the same one", !otherCity(L("AUD-PLOT-001", { city: "noida" }), noida));
check("not when a city is not known", !otherCity(L("AUD-PLOT-001", { city: "" }), noida) && !otherCity(L("AUD-PLOT-001"), null));
check("the form's own city counts by Meta's key", formInOtherCity(form, noida) && !formInOtherCity({ ...form, cities: [{ key: 1030, name: "New Okhla" }] }, noida));
check("map pins are left alone", !formInOtherCity({ ...empty, pins: [{ lat: 1, lng: 2 }] }, noida));
is("the button", cityWords(noida), "Use these people with Noida");
is("both shapes of the answer", [lineOf({ data: { audience: L("AUD-PLOT-009") } }).code, lineOf({ data: L("AUD-PLOT-010") }).code, lineOf(undefined)], ["AUD-PLOT-009", "AUD-PLOT-010", null]);

console.log("\n?audience= in the address");
is("a code", arrivedCode(" aud-plot-014 "), "AUD-PLOT-014");
is("every type's code, also the five letters of a villa", [arrivedCode("AUD-VILLA-002"), audienceOf({ audience: "aud-apt-1" })], ["AUD-VILLA-002", "AUD-APT-1"]);
is("anything else is ignored", [arrivedCode("<b>"), arrivedCode("AUD-PLOT"), arrivedCode(undefined)], ["", "", ""]);

console.log("\nThe campaign and the project page");
check("assumed and changed by Meta are marked", isAssumed({ sure_label: "Assumed: Meta shows only today's audience" }) && !isAssumed({ sure_label: "Known" }) && byMeta({ how_label: "Changed by Meta" }) && !byMeta({ how_label: "Seen in Ads Manager" }));
is("dates of an earlier audience", spanWords("2026-11-03", "2026-11-28"), "3 Nov 2026 to 28 Nov 2026");
is("...of one that runs", spanWords("2026-11-03", null), "since 3 Nov 2026");
is("copied: only what is not in the library, and never a lookalike or unknown settings", [
  { kind: "plain", audience: null }, { kind: "ads_manager", audience: null }, { kind: "plain", audience: { code: "AUD-PLOT-014", kind: "plain" } }, { kind: "lookalike", audience: null }, { kind: "plain", audience: null, sure_label: "Not known: it was changed later" },
].map(canCopy), [true, true, false, false, false]);
const p = projectLists({ used: [L("AUD-PLOT-001"), L("AUD-PLOT-002")], suggested: [L("AUD-PLOT-002"), L("AUD-PLOT-003")] });
is("best first as sent, a suggested one marked and not listed twice", [p.used.map((x) => [x.code, x.team]), p.suggested.map((x) => x.code)], [[["AUD-PLOT-001", false], ["AUD-PLOT-002", true]], ["AUD-PLOT-003"]]);
is("one more to suggest: not those the team suggests already", notSuggestedYet([{ code: "A", reason: "team" }, { code: "B", reason: "project" }]).map((x) => x.code), ["B"]);

console.log("\nAll campaigns");
is("the column is there only while the server sends it", [columnsFor(true).some((c) => c.key === "audience"), columnsFor(false).length], [true, COLUMNS.length - 1]);
check("a list without the key has no column and no filter", !showsAudiences([{ id: 1 }], {}) && showsAudiences([{ id: 1, audiences: [] }], {}) && showsAudiences([], { audiences: [] }));
is("the filter goes to the server and is cleared with the others", [listParams({ audience: "aud-plot-014" }).audience, listParams({ audience: "x" }).audience, "audience" in CLEARED], ["AUD-PLOT-014", undefined, true]);
is("a picked code stays in the list", audienceOptions([], audienceOf({ audience: "AUD-PLOT-014" })).map((o) => o.id), ["AUD-PLOT-014"]);

console.log("\nThe words on screen");
const words = [NEW_WORDS, MUST_PICK_WORDS, NOTHING_FOUND, NO_PROJECT, NO_SUGGESTIONS, COULD_NOT_READ, adsetNameNote("picked"), adsetNameNote("new")];
check("no long dash, no arrow, no jargon", words.every((w) => !/[—→]|targeting|spec\b|payload|\bid\b/i.test(w)));
const dir = "../src/components/audiences/";
const files = readdirSync(new URL(dir, import.meta.url)).filter((f) => f.endsWith(".jsx"));
const noComments = (s) => s.replace(/\/\*[^]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
check("nor in the components", files.every((f) => !/[—→]/.test(noComments(src(dir + f)))));
check("nothing smaller than 13 px", files.every((f) => !/text-xs|text-\[(?:\d|1[0-2])(?:\.\d+)?px\]/.test(src(dir + f))));

console.log("\nEvery place has it, and the old screen is what shows while it is off");
const at = (f) => src(`../src/pages/${f}`);
const editor = at("launch/LaunchEditor.jsx"), create = at("launch/CreatePage.jsx"), change = at("launch/LaunchChanges.jsx"), chat = at("chat/DraftPanel.jsx");
for (const [name, s] of [["Create new campaign", create], ["the full form and Quick launch", editor], ["a change to a live campaign", change]])
  check(`${name}: goes by the server's audiences_on`, /audiences_on === true/.test(s) && /<AudiencePicker on=\{audiencesOn\(\)\}/.test(s));
check("the chat's draft: only when it is on", /<Show when=\{audiencesOn\(\)\}>\s*<div[^>]*>\s*<AudiencePicker on closed/.test(chat));
for (const [name, s] of [["Create new campaign", create], ["the full form and Quick launch", editor], ["a change", change], ["the chat", chat]])
  check(`${name}: a pick sends the code and what was offered`, /audience_code/.test(s) && /audience_offered/.test(s));
check("off, the picker shows the form and nothing else", src(dir + "AudiencePicker.jsx").includes("<Show when={props.on} fallback={props.children}>"));
check("the name of an added ad set can be typed only while it is off", change.includes('!audiencesOn()) body.adset_name = f.adset_name'));
check("the approval names the audience", at("automation/ApprovalsPage.jsx").includes("<AudienceTag audience={a.metrics?.audience}"));
const camp = src(dir + "CampaignAudience.jsx");
check("a client login keeps the old card and asks nothing", camp.includes("mayOpenAudiences() && loadAudienceFeature()") && camp.includes("audiencesOn() ? props.campaignId : null") && camp.includes("fallback={props.children}"));
check("...and has no project card", /!isClientLogin\(\)[^]{0,1500}<ProjectAudiences/.test(at("ProjectDetails.jsx")));

console.log(failures ? `\n${failures} check(s) FAILED.` : "\nAll audience picker checks passed.");
process.exit(failures ? 1 : 0);
