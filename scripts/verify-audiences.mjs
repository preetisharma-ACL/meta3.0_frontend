#!/usr/bin/env node
// verify-audiences.mjs: the audience library, the audience page and New audience (audience tracking, 24 Dec 2026).
// Run: node scripts/verify-audiences.mjs (part of npm run verify). No network: the server is answered here.
//
//  - A number that is not known never reads 0, and "Too early" is never good or bad.
//  - A name the server masked stays masked: no link, no other name.
//  - Roles the server refuses have no menu row and no page, and nothing is asked for them. Off: no row for anybody.
//  - Nothing is saved without the check first; a pasted line that was not found stops the saving.
// Imports the real modules; no copied logic. The picker has its own script, verify-audience-picker.mjs.

import "./vite-env-shim.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { registerHooks } from "node:module";

// Vite resolves extensionless relative imports; Node does not (as in verify-access.mjs).
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".js", context);
      throw err;
    }
  },
});
let auth = null;
const store = { getItem: (k) => (k === "auth" && auth ? JSON.stringify(auth) : null), setItem() {}, removeItem() {}, clear() {} };
globalThis.localStorage = store;
globalThis.sessionStorage = store;
globalThis.window = { dispatchEvent() {}, addEventListener() {}, removeEventListener() {}, location: { pathname: "/", href: "http://localhost/" } };
const signIn = (role, id = 1) => { auth = { isAuthenticated: true, token: "T", role, user: { id }, tokenExpiresAt: Date.now() + 9e6 }; };
let answer = () => ({}), asked = [];
globalThis.fetch = async (url, o = {}) => {
  const path = String(url).replace(/^.*?\/audiences/, "/audiences");
  asked.push({ path, body: o.body ? JSON.parse(o.body) : null });
  const a = await answer(path);
  const body = JSON.stringify(a.error ? { success: false, message: a.error, error: { code: "x", fields: {} }, data: null } : { success: true, message: "", data: a });
  return new Response(body, { status: a.error ? 403 : 200, headers: { "Content-Type": "application/json" } });
};

const W = await import("../src/components/audiences/shared/words.js");
const L = await import("../src/pages/audiences/audienceLogic.js");
const F = await import("../src/components/audiences/shared/feature.js");
const C = await import("../src/pages/audiences/claudeWork.js");

let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : " " + extra}`);
  if (!cond) failures++;
};
const is = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

console.log("\nNot known is never 0");
const ran = { spend: 5000, leads: 12, cpl: 416, crm_leads: 10, qualified: 0, qualified_pct: 0, cpql: 0, cpql_state: "not_available", visits: null, cost_per_visit: null, cost_per_visit_state: "not_available", too_early: false, label: "" };
is("qualified share, too little feedback", W.qualifiedPctText(ran), "Not available");
is("qualified leads, too little feedback", W.qualifiedText(ran), "Not available");
is("a few already qualified", W.qualifiedText({ ...ran, qualified: 3 }), "3 so far");
is("cost per qualified lead", W.cpqlText(ran), "Not available");
is("enough feedback, none qualified", [W.qualifiedText({ ...ran, cpql_state: "none_yet" }), W.cpqlText({ ...ran, cpql: null, cpql_state: "none_yet" })], ["0", "None yet"]);
is("no value at all", [W.money(null), W.howMany(undefined), W.shareText(null), W.cplText({}), W.qualifiedPctText(null), W.qualifiedText(null)], Array(6).fill("Not available"));
is("spend and no lead", W.cplText({ spend: 900, leads: 0, cpl: null }), "No leads yet");
is("a share nobody worked out", L.coverageText({}).includes("%"), false);
is("coverage in one line", L.coverageText({ spend_pct: 82.4, leads_pct: 76.1 }), "These numbers cover 82% of the spend and 76% of the leads in this period. For the rest, the audience is not known.");
is("a real 0% of the spend is said", L.coverageText({ spend_pct: 0, leads_pct: null }).startsWith("These numbers cover 0% of the spend in"), true);
is("nothing ran yet", [W.noResults({ label: "new" }), W.resultLine({ numbers: null })], ["New, not tested yet", "New, not tested yet"]);
is("not used in these dates", W.noResults({ label: "", spend: 0, leads: 0, crm_leads: 0 }), "Not used in these dates");

console.log("\nToo early is never good or bad");
const early = { ...ran, leads: 3, too_early: true, label: "too_early", compare: { fair: true, metric: "cpl", pct: -60, words: "60% cheaper" } };
is("no comparison", [W.compareShort(early), W.compareTone(early), W.compareLine(early)], ["", "slate", "Too early to compare with other audiences."]);
is("its chip", W.chipsOf({ numbers: early }).map((c) => c.text), ["Too early"]);
is("cheaper is green, dearer is gold", [-18, 12.4].map((pct) => { const n = { ...ran, compare: { fair: true, metric: "cpl", pct } }; return [W.compareShort(n), W.compareTone(n)]; }), [["18% cheaper than others", "green"], ["12% more expensive than others", "gold"]]);
is("not beside the other cost", W.compareShort({ ...ran, compare: { fair: true, metric: "cpl", pct: -18 } }, "cpql"), "");
is("not fair: nothing", W.compareShort({ ...ran, compare: { fair: false, pct: -18 } }), "");

console.log("\nA masked name stays masked");
const masked = { project: "Another client's project", project_id: null, client: "Another client", campaign: "Another client's campaign", campaign_id: null, launch_id: null };
is("as the server sent it, without a link", L.historyNames(masked), { project: { text: "Another client's project", href: null }, client: "Another client", campaign: { text: "Another client's campaign", href: null } });
is("an own one has its link", L.historyNames({ project: "Green Park", project_id: 12, client: "Sample", campaign: "C", campaign_id: 5 }).campaign, { text: "C", href: "/campaign/5" });
is("hidden projects are only counted", W.projectsText({ project_names: ["Green Park"], more_projects: 2 }), "Green Park and 2 more");
is("all hidden", W.projectsText({ project_names: [], more_projects: 1 }), "1 project");
const page = read("src/pages/audiences/AudiencePage.jsx");
check("the history draws those names and nothing else", !/\br\.(project|client|campaign|project_id|campaign_id|launch_id)\b/.test(page) && page.includes("historyNames(r).client"));
check("no id is put on the screen or in a hint", !/title=\{[^}]*_id/.test(page));

console.log("\nWho may come in");
const app = read("src/App.jsx"), sidebar = read("src/components/Sidebar.jsx");
for (const path of ["/campaigns/audiences", "/campaigns/audiences/new", "/campaigns/audiences/:code"]) {
  const m = app.match(new RegExp(`path="${path}"\\s+component=\\{\\(\\) => \\(\\s*<AdminRoute roles=\\{\\[([^\\]]*)\\]\\}>`));
  is(`${path}: staff only`, m?.[1].match(/\w+/g).sort(), [...W.AUDIENCE_ROLES].sort());
}
check("/new comes before /:code", app.indexOf('"/campaigns/audiences/new"') < app.indexOf('"/campaigns/audiences/:code"'));
check("the menu row waits for the server", /sub\("Audiences", "\/campaigns\/audiences", ACC, \{ when: audiencesOn \}\)/.test(sidebar));
is("...and is for the same three roles", sidebar.match(/const ACC = \[([^\]]*)\]/)?.[1].match(/\w+/g).sort(), [...W.AUDIENCE_ROLES].sort());
for (const f of ["AudienceLibrary", "AudiencePage", "NewAudience"]) check(`${f}: behind the gate`, /export default \(\) => (?:\{[^]*?)?<Gate>/.test(read(`src/pages/audiences/${f}.jsx`)));
const on = { enabled: true, must_pick: false, may_change_setting: true, ai_on: true, rules: {}, property_types: [] };
answer = () => on;
for (const role of ["client", "client_staff", "sales", "creative", "accounts"]) {
  signIn(role); asked = [];
  await F.loadAudienceFeature(true);
  is(`${role}: nothing is asked, no row`, [asked.length, F.audiencesOn()], [0, false]);
}
for (const role of W.AUDIENCE_ROLES) { signIn(role); await F.loadAudienceFeature(true); is(`${role}: open when the server says so`, F.audiencesOn(), true); }
answer = () => ({ enabled: false });
await F.loadAudienceFeature(true); is("switched off: shut for admin too", F.audiencesOn(), false);
answer = () => ({ error: "No." });
await F.loadAudienceFeature(true); is("could not ask: shut", [F.audiencesOn(), !!F.audienceFailed()], [false, true]);
answer = () => on; await F.loadAudienceFeature(true);
auth = null; await F.loadAudienceFeature(true); is("signed out: nothing stays", F.audienceInfo(), null);

console.log("\nThe list");
is("nothing chosen", L.listParams({}), { page: 1, page_size: 25 });
is("filters, page, sort, past", L.listParams({ q: "plot", city: "Noida", client: "3", page: "2", sort: "-leads", past: "1" }), { page: 2, page_size: 25, sort: "-leads", past: 1, q: "plot", city: "Noida", client: "3" });
is("last 30 days", L.rangeOf({ period: "30" }, new Date(2026, 11, 24, 12)), { from: "2026-11-25", to: "2026-12-24" });
is("half a period is not asked", L.rangeOf({ period: "dates", from: "2026-12-01" }), {});
is("dates the wrong way round are not asked", L.rangeOf({ period: "dates", from: "2026-12-09", to: "2026-12-01" }), {});
is("cheapest first, then turned", [L.nextSort(undefined, "cpl"), L.nextSort("cpl", "cpl")], ["cpl", "-cpl"]);
is("most leads first, then turned", [L.nextSort("cpl", "leads"), L.nextSort("-leads", "leads")], ["-leads", "leads"]);
is("pages", [L.pagesOf(0), L.pagesOf(25), L.pagesOf(26)], [1, 1, 2]);

console.log("\nNothing is saved without the check");
const body = { targeting: { cities: [1] }, projects: [] }, line = { code: "AUD-PLOT-014" };
const run = async (checked, made, sure = false, b = body) => {
  const calls = [];
  const r = await L.saveSteps(b, sure, async () => { calls.push("check"); return { data: checked }; }, async (x) => { calls.push(x.even_if_similar ? "save anyway" : "save"); if (made instanceof Error) throw made; return { data: made }; });
  return [r.step, calls.join(", ")];
};
is("a new one", await run({}, { audience: line, made: true }), ["saved", "check, save"]);
is("refused: not saved", await run({ refusal: "Not allowed." }), ["refused", "check"]);
is("refused also when sure", await run({ refusal: "Not allowed." }, null, true), ["refused", "check"]);
is("already there: not saved again", await run({ existing: line }), ["existing", "check"]);
is("already there, for a project: the server suggests that one", await run({ existing: line }, { audience: line, made: false }, false, { ...body, projects: [12] }), ["existing", "check, save"]);
is("nearly the same: ask first", await run({ similar: [line] }), ["similar", "check"]);
is("nearly the same, and sure", await run({ similar: [line] }, { audience: line, made: true }, true), ["saved", "check, save anyway"]);
is("the server found one meanwhile", await run({}, Object.assign(new Error("x"), { status: 409, code: "similar", fields: { similar: [line] } })), ["similar", "check, save"]);
is("no answer is not called saved", await run({}, null), ["error", "check, save"]);
is("the server's own sentence", L.afterError(new Error("Take out \"X\".")).message, "Take out \"X\".");

console.log("\nA pasted text");
const lines = L.pasteLines({ lines: [{ text: "Gurugram", kind: "place", status: "found" }, { text: "99 akers", kind: "interest", status: "not_found", options: [{ id: "12", name: "99acres" }] }, { text: "Feed", kind: "other", status: "not_used" }] });
is("every line is kept", lines.map((l) => l.text), ["Gurugram", "99 akers", "Feed"]);
is("the one not found stops the saving", L.unsettled(lines), 1);
is("chosen or removed: it may go on", ["chosen", "removed"].map((done) => L.unsettled(lines.map((l) => (l.done ? l : { ...l, done })))), [0, 0]);
const chosen = L.withOption(W.emptyForm(), lines[1], lines[1].options[0]);
is("the match goes in, once", [chosen.interests, L.withOption(chosen, lines[1], lines[1].options[0]).interests.length], [[{ id: "12", name: "99acres" }], 1]);
is("another place of that name takes its place", L.withOption({ ...W.emptyForm(), cities: [{ key: "1", radius: 25 }] }, { kind: "place", status: "found", radius: 25, options: [{ key: "1" }, { key: "2" }] }, { key: "2", name: "B" }).cities.map((c) => [c.key, c.radius]), [["2", 25]]);
is("no city, wrong ages", [W.formProblem(W.emptyForm()), W.formProblem({ ...W.emptyForm(), cities: [{}], age_min: 60, age_max: 30 })], ["Add at least one city, PIN code, place or map pin.", "Ages must be between 18 and 65, youngest first."]);

const back = { ...W.emptyForm(), also: [{}] };
is("a behaviour, and one of a list they must also match", [L.withOption(back, { kind: "behaviour", status: "not_found" }, { id: "9", name: "Frequent travellers", path: "x" }).behaviors, L.withOption(back, { kind: "interest", status: "not_found", also: 0 }, { id: "3", name: "Investment" }).also], [[{ id: "9", name: "Frequent travellers" }], [{ interests: [{ id: "3", name: "Investment" }] }]]);
const spot = { key: "77", name: "Sector 62", region: "Uttar Pradesh", radius: 3 };
is("a place on the map goes in whole, once", L.withOption(L.withOption(W.emptyForm(), { kind: "place", status: "not_found" }, { key: "77", spot }), { kind: "place", status: "not_found" }, { key: "77", spot }).places, [spot]);

console.log("\nWith Claude");
is("a project is enough", L.askBody({ project: { id: 12, city: "Gurugram" }, city: "", price: " ", notes: "" }), { project_id: 12 });
is("a project without a city needs one", [L.mayAsk({ project: { id: 12 }, city: "" }), L.mayAsk({ project: { id: 12 }, city: "Noida" })], [false, true]);
is("or a product type and a city", [L.mayAsk({ property_type: "plot", city: "" }), L.askBody({ property_type: "plot", city: " Noida ", price: "1 crore" })], [false, { property_type: "plot", city: "Noida", price: "1 crore" }]);
signIn("campaign_manager", 7); C.openWork(); C.setWork("project", { id: 12, name: "Green Park", city: "Gurugram" });
asked = []; answer = () => new Promise((r) => setTimeout(() => r({ session: "S", ai: true, options: [] }), 30));
await Promise.all([C.askClaude(), C.askClaude()]);
is("pressed twice, asked once", asked.length, 1);
is("the answer is kept outside the page", [C.work.session, C.work.busy, C.work.about.project.id], ["S", false, 12]);
const late = C.askClaude("Drop Delhi"); signIn("campaign_manager", 8); await late; C.openWork();
is("another login finds nothing of it", [C.work.result, C.work.project, C.work.session], [null, null, ""]);

console.log("\nWords");
const dirs = ["src/pages/audiences/", "src/components/audiences/shared/"];
const files = dirs.flatMap((d) => readdirSync(new URL(`../${d}`, import.meta.url)).filter((f) => /\.jsx?$/.test(f)).map((f) => d + f));
const code = (f) => read(f).replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[^]*?\*\//g, "").replace(/ \/\/ .*$/gm, "");
is("no long dash and no arrow in a sentence", files.filter((f) => /[—→]/.test(code(f))), []);
is("no \"targeting\" on the screen", files.filter((f) => />[^<>{}]*targeting[^<>{}]*</i.test(code(f)) || /label="[^"]*targeting/i.test(code(f))), []);
is("nothing smaller than 13 px", files.filter((f) => /text-xs|text-\[(?:\d|1[0-2])(?:\.\d+)?px\]/.test(read(f))), []);
is("where the buttons lead", [W.useInLaunchPath("AUD-PLOT-014"), W.newAudiencePath({ way: "hand", from: "AUD-PLOT-014" }), W.newAudiencePath()], ["/campaigns/launch?audience=AUD-PLOT-014", "/campaigns/audiences/new?way=hand&from=AUD-PLOT-014", "/campaigns/audiences/new"]);

console.log(failures ? `\n${failures} check(s) FAILED.` : "\nAll audience library checks passed.");
process.exit(failures ? 1 : 0);
