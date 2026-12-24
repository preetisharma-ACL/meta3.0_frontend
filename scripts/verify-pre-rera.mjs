#!/usr/bin/env node
// verify-pre-rera.mjs: the pre-RERA screens (marking, admin settings) against the brief "Pre-RERA made
// simple" of 24 Dec 2026. Imports the real modules; nothing copied, no network.
// Run: node scripts/verify-pre-rera.mjs (part of npm run verify:pre-rera; the screens themselves are drawn by
// verify-pre-rera-screens.mjs).
//
//  - The types' display names are never written in the website: they come from GET /pre-rera/meta/.
//  - No help text calls a type "RERA compliant", "legal" or "safe".
//  - Who gets the two pages: the marking roles, and admin alone. Never clients, sales or creative.
//  - "RERA awaited" is one click: nothing else has to be given, and nothing that was not given is sent.
//  - Who may switch a type or change the list of approvers is the server's answer, never the role.
//  - The letter, the lawyer's OK, the uploads and the ticks are gone from every screen.

import "./vite-env-shim.mjs";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import {
  ADMIN_ROLES, AWAITED, MARK_ROLES, NOTE_MAX, NUMBER_ROLES, aliasesOf, canAnswer, canBeSwitcher, counterPct, counterText, developerProblem, historyWord,
  markBody, markProblem, mayAddNumber, mayMark, maySetType, namesOf, nextInQueue, siteLink, switchLocked, typeClearedWarning, typeWarning,
} from "../src/pages/prerera/preReraLogic.js";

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

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
const filesIn = (dir) => readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && /\.(jsx?|mjs)$/.test(f.name))
  .map((f) => relative(root, join(f.parentPath ?? f.path, f.name)).replaceAll("\\", "/"));

let passes = 0;
let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : `  ${extra}`}`);
  if (cond) passes++;
  else failures++;
};
const is = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}; want ${JSON.stringify(want)}`);

// The code without its comments: what a person can read on a screen is in what is left.
const noComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");

// ── names and words ──────────────────────────────────────────────────────────
console.log("\nNames and words");
const MINE = [...filesIn("src/pages/prerera"), "src/services/preRera.js"];
const PRE_RERA_FILES = [...MINE, ...filesIn("src/components/prerera"), "src/pages/launch/preReraRules.js"];
{
  // What the server calls the two types today. Written in no source file, so a rename there is enough.
  const NAMES = [/Pre-RERA EOI/i, /Developer-?\s?Requested\s+Pre-?\s?Launch/i];
  const hits = filesIn("src").filter((f) => NAMES.some((n) => n.test(noComments(read(f)))));
  is("no screen writes a type's display name", hits, []);
}
{
  const BANNED = /RERA[- ]compliant|\blegal(ly|ity)?\b|\bsafe(ly|r|st)?\b/i;
  const hits = PRE_RERA_FILES.filter((f) => BANNED.test(noComments(read(f)))).map((f) => `${f}: ${noComments(read(f)).match(BANNED)[0]}`);
  is('nothing says "RERA compliant", "legal" or "safe"', hits, []);
}
is("no em dash in what a person reads", PRE_RERA_FILES.filter((f) => noComments(read(f)).includes("—")), []);
is("nothing smaller than 13px", MINE.filter((f) => /text-xs\b|text-\[(\d|1[0-2])(\.\d+)?px\]/.test(read(f))), []);
{
  const hits = filesIn("src").filter((f) => /(===?|!==?)\s*["'](Pre-RERA|RERA awaited|Registered, number|Developer-Req)/i.test(read(f)));
  is("types and statuses are compared by key, never by name", hits, []);
}

// ── who gets the pages ───────────────────────────────────────────────────────
console.log("\nRoles");
const app = read("src/App.jsx");
const sidebar = read("src/components/Sidebar.jsx");
const guard = (path) => {
  const m = app.match(new RegExp(`<Route\\s+path="${path}"\\s+component=\\{\\(\\) => \\(\\s*<AdminRoute roles=\\{(\\[[^\\]]*\\])\\}>`));
  return m ? JSON.parse(m[1]) : null;
};
is("/rera-status is for the roles that may mark", guard("/rera-status"), MARK_ROLES);
is("/pre-rera-settings is for admin alone", guard("/pre-rera-settings"), ADMIN_ROLES);
is("both have one menu row", ["/rera-status", "/pre-rera-settings"].map((p) => sidebar.split(`"${p}"`).length - 1), [1, 1]);
for (const role of ["client", "client_staff", "sales", "creative", "accounts", undefined]) {
  check(`${role ?? "no role"} may not mark or add a number`, !mayMark(role) && !mayAddNumber(role));
}
is("the RERA number stays with admin and coordination", [NUMBER_ROLES, mayAddNumber("campaign_manager")], [["admin", "coordination"], false]);
check("the panel on a project's page is drawn for the marking roles only",
  /return \(\s*<Show when=\{mayMark\(role\)\}>/.test(read("src/pages/prerera/ProjectRera.jsx")));
check("the project page leaves it out of the client's view",
  /<Show when=\{!isClientLogin\(\)\}>\s*<ProjectRera /.test(read("src/pages/ProjectDetails.jsx")));

// ── marking ──────────────────────────────────────────────────────────────────
console.log("\nMarking a project");
const TODAY = "2026-12-24";
const row = { id: 1, property_type: "residential", can_mark: true };
is('"RERA awaited" alone is enough', [markProblem(row, {}, TODAY), markProblem(row, undefined, TODAY), markBody(AWAITED)], ["", "", { status: "awaited" }]);
is("a blank type comes first", markProblem({ ...row, property_type: "" }, {}, TODAY), "Set the project type first.");
is("a date in the future is refused, today is not", [markProblem(row, { searchedOn: "2026-12-25" }, TODAY), markProblem(row, { searchedOn: TODAY }, TODAY)], ["The date can't be in the future.", ""]);
is("a date and a note go along when they were given", markBody(AWAITED, { searchedOn: "2026-12-24", note: " Not listed " }), { status: "awaited", searched_on: "2026-12-24", note: "Not listed" });
is("what was left empty is not sent, so it can't empty what is there", markBody(AWAITED, { searchedOn: "", note: "   " }), { status: "awaited" });
is("number missing never sends a search", markBody("number_missing", { searchedOn: "2026-12-24", note: "A" }), { status: "number_missing", note: "A" });

console.log("\nThe counter and the queue");
is("37 of 402 marked", counterText({ total: 402, marked: 37 }), "37 of 402 marked");
is("no count yet says nothing", [counterText(null), counterText({}), counterPct(null)], ["", "", 0]);
is("the bar", [counterPct({ total: 402, marked: 37 }), counterPct({ total: 0, marked: 0 }), counterPct({ total: 4, marked: 4 })], [9, 0, 100]);
is("the server's order is kept, skipped ones and other people's are passed over",
  nextInQueue([{ id: 5, can_mark: true }, { id: 9, can_mark: false }, { id: 2, can_mark: true }].map((r) => ({ ...r, property_type: "plot" })), new Set([5]))?.id, 2);
is("a project with no type is in the queue for whoever may set its type, though it can't be marked yet",
  [{ property_type: "", can_mark: false, can_set_type: true }, { property_type: "", can_mark: false, can_set_type: false }, { property_type: "plot", can_mark: false, can_set_type: true }].map(canAnswer),
  [true, false, false]);
is("who may change a type is the server's answer", [maySetType({ can_mark: true, can_set_type: false }), maySetType({ can_mark: true }), maySetType(null)], [false, true, false]);
is("the note is as long as the server keeps", NOTE_MAX, 400);
is("none left", nextInQueue([{ id: 5, property_type: "plot" }], new Set([5])), null);

console.log("\nThe state RERA website");
is("only an https address from the server is a link",
  [{ url: "https://up-rera.in" }, { url: "http://up-rera.in" }, { url: "javascript:alert(1)" }, { url: "" }, null].map(siteLink),
  ["https://up-rera.in", "", "", "", ""]);

// ── type and developer ───────────────────────────────────────────────────────
console.log("\nProject type and developer");
const TYPES = [
  { value: "residential", label: "Residential", industry: "Real estate" },
  { value: "plot", label: "Plot", industry: "Real estate" },
  { value: "clinic", label: "Clinic", industry: "Healthcare" },
  { value: "hospital", label: "Hospital", industry: "Healthcare" },
];
check("leaving real estate warns that the RERA rule stops", /out of real estate.*RERA rule stops/.test(typeWarning(TYPES, "residential", "clinic")));
check("a blank type set to something else says it too", /RERA rule will not apply/.test(typeWarning(TYPES, "", "clinic")));
is("inside real estate, or between two others: no warning",
  [typeWarning(TYPES, "residential", "plot"), typeWarning(TYPES, "clinic", "hospital"), typeWarning(TYPES, "", "plot"), typeWarning(TYPES, "plot", "plot")], ["", "", "", ""]);
check("emptying the type says launches stop", /can't be launched/.test(typeClearedWarning("plot", "")));
is("nothing to empty", typeClearedWarning("", ""), "");
is("a developer needs a name, and it can't be emptied", [developerProblem(" "), developerProblem("A"), developerProblem("ABC Infra")], ["Type the developer's name.", "Type the developer's name.", ""]);
is("other names: once each, no blanks", aliasesOf("ABC Infra, abc infra ,, ABC Group\n"), ["ABC Infra", "ABC Group"]);

// ── the switches and the list ────────────────────────────────────────────────
console.log("\nWho may switch a type and who can approve");
const person = (name, x = {}) => ({ name, role: "admin", is_active: true, can_switch: true, can_manage: false, ...x });
const PEOPLE = [person("Alok", { can_manage: true }), person("Rishabh"), person("Gaurav"), person("Vinisha", { role: "coordination", can_switch: false }), person("Gone", { is_active: false })];
is("whoever may switch sees no lock", switchLocked({ can_switch: true, people: PEOPLE }), "");
is("anybody else reads who can: those with the right and a working login", switchLocked({ can_switch: false, people: PEOPLE }), "Only Alok, Rishabh and Gaurav can switch this.");
is("only the server's own yes opens it", [switchLocked({ people: PEOPLE }), switchLocked({ can_switch: "yes", people: PEOPLE })], Array(2).fill("Only Alok, Rishabh and Gaurav can switch this."));
is("nobody has the right yet", switchLocked({ can_switch: false, people: [] }), "Nobody on the list below can switch this yet.");
is("names in one sentence", [namesOf([]), namesOf(null), namesOf(["A"]), namesOf(["A", " ", "B"]), namesOf(["A", "B", "C"], "or")], ["", "", "A", "A and B", "A, B or C"]);
is("the right to switch is offered for an admin login only", PEOPLE.map(canBeSwitcher), [true, true, true, false, true]);
{
  const settings = read("src/pages/prerera/PreReraSettings.jsx");
  check("the switch is locked by that sentence, and opens a box first", /disabled=\{!!props\.locked \|\| props\.busy\} onClick=\{\(\) => props\.onAsk\(/.test(settings) && /const locked = \(\) => switchLocked\(data\(\)\);/.test(settings) && /locked=\{locked\(\)\}/.test(settings));
  check("only the box's Yes sends it", (settings.match(/setTypeSwitch\(/g) ?? []).length === 1 && /kind="primary" disabled=\{busy\(\)\} onClick=\{flip\}/.test(settings));
  check("adding and removing wait for the server's can_manage", /canManage=\{data\(\)\.can_manage === true\}/.test(settings) && !/currentRole|isAdmin/.test(settings));
}

// ── what is gone ─────────────────────────────────────────────────────────────
console.log("\nWhat is gone");
{
  const SCREENS = [...PRE_RERA_FILES, "src/pages/launch/PreReraApproval.jsx", "src/pages/launch/ApprovalCard.jsx", "src/pages/launch/launchFixes.js", "src/pages/automation/ApprovalsPage.jsx"];
  const left = (re) => SCREENS.filter((f) => re.test(noComments(read(f)))).map((f) => `${f}: ${noComments(read(f)).match(re)[0]}`);
  is("no lawyer and no letter in any pre-RERA screen", left(/lawyer|\bletters?\b|letterhead|no_letter/i), []);
  is("no upload box and no file", left(/type="file"|FormData|FileBox|source-file|\/file\//), []);
  // "To tick" on the approvals page is the ordinary checklist of every launch, not a pre-RERA one.
  is("no question about the developer asking, and no ticks", left(/developer_asked|did the developer|\bticks?\b/i).filter((x) => !x.startsWith("src/pages/automation/")), []);
  is("no right is read from the old names", filesIn("src").filter((f) => /needs_admin|admin_only/.test(noComments(read(f))) && /preReraRules|components\/prerera|PreReraApproval|pages\/prerera/.test(f)), []);
  is("the letter's own screen is deleted", existsSync(join(root, "src/pages/prerera/LetterBox.jsx")), false);
}
is("history: a key becomes its word, plain words stay", [historyWord("awaited", (k) => (k === "awaited" ? "RERA awaited" : "")), historyWord("P123", () => ""), historyWord(null, () => "")], ["RERA awaited", "P123", ""]);

// ── the service ──────────────────────────────────────────────────────────────
console.log("\nThe service (requests answered here, nothing sent)");
{
  const seen = [];
  const answer = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  let reply = () => answer({ success: true, data: {} });
  globalThis.localStorage = { getItem: (k) => (k === "auth" ? JSON.stringify({ token: "T", role: "admin", tokenExpiresAt: Date.now() + 9e6 }) : null), setItem() {}, removeItem() {}, clear() {} };
  globalThis.sessionStorage ??= globalThis.localStorage;
  globalThis.window ??= { dispatchEvent() {}, addEventListener() {}, location: { pathname: "/" } };
  globalThis.fetch = async (url, opts = {}) => {
    seen.push({ path: String(url).replace(/^.*\/api/, ""), method: opts.method ?? "GET", headers: opts.headers, body: opts.body });
    return reply(String(url));
  };
  const S = await import("../src/services/preRera.js");
  const last = () => seen.at(-1);

  await S.setTypeSwitch("pre_rera_eoi", true);
  is("the switch sends the key and the confirmation", [last().path, JSON.parse(last().body)], ["/pre-rera/settings/switch/", { type: "pre_rera_eoi", on: true, confirm: true }]);
  const sent = () => [last().method, last().path, last().body ? JSON.parse(last().body) : null];
  await S.markProject(7, markBody(AWAITED));
  is("one click marks a project", sent(), ["POST", "/pre-rera/projects/7/mark/", { status: "awaited" }]);
  await S.saveLaunchPreRera(5, { type: "developer_prelaunch" });
  is("the type of a launch", sent(), ["POST", "/pre-rera/launches/5/", { type: "developer_prelaunch" }]);
  await S.saveLaunchPreRera(5, { public_source_url: "" });
  is("an empty link takes the link away", sent()[2], { public_source_url: "" });
  await S.saveDeveloper(7, "ABC Infra");
  is("the builder's name goes to the project", sent(), ["POST", "/pre-rera/projects/7/developer/", { developer_name: "ABC Infra", developer_aliases: [] }]);
  await S.peopleCandidates("vi ni");
  is("people who can be added are searched for", sent(), ["GET", "/pre-rera/settings/people/candidates/?q=vi+ni", null]);
  await S.addPerson(9);
  is("adding a person gives no right to switch", sent(), ["POST", "/pre-rera/settings/people/", { user_id: 9 }]);
  await S.setPersonSwitch(9, true);
  is("the right to switch", sent(), ["PATCH", "/pre-rera/settings/people/9/", { can_switch: true }]);
  await S.removePerson(9);
  is("removing a person", sent(), ["DELETE", "/pre-rera/settings/people/9/", null]);
  is("nothing is left of the letters, the lawyer's OK, the files and the ticks", Object.keys(S).filter((k) => /letter|lawyer|file|tick|upload/i.test(k)), []);

  reply = () => answer({ success: false, error: { message: "Could not." } }, 500);
  let failed = false;
  await S.getMeta().catch(() => { failed = true; });
  reply = () => answer({ success: true, data: { types: [{ key: "pre_rera_eoi", name: "Renamed" }], statuses: [] } });
  await S.getMeta();
  is("a failed read of the words is asked again, and a rename needs no change here", [failed, S.typeName("pre_rera_eoi")], [true, "Renamed"]);

  const one = { id: 7, name: "Green Park", property_type: "residential", is_real_estate: true };
  reply = () => answer({ success: true, data: one });
  is("one project is asked for by its id", [(await S.findReraProject(7))?.name, last().path], ["Green Park", "/pre-rera/projects/7/"]);
  reply = () => answer({ success: true, data: { ...one, property_type: "event", is_real_estate: false } });
  const event = await S.findReraProject(7);
  reply = () => answer({ success: true, data: { ...one, property_type: "", is_real_estate: false } });
  is("no row for another industry, a row for a project with no type yet", [event, (await S.findReraProject(7))?.id], [null, 7]);
  reply = () => answer({ success: false, error: { message: "Not found." } }, 404);
  is("no row for a project of somebody else", await S.findReraProject(8), null);
}

console.log(`\n${passes} passed, ${failures} failed.`);
if (failures > 0) process.exit(1);
