#!/usr/bin/env node
// verify-pre-rera.mjs: the pre-RERA screens (marking, letters, admin settings) against the brief of
// 24 Dec 2026. Imports the real modules; nothing copied, no network.
// Run: node scripts/verify-pre-rera.mjs (part of npm run verify).
//
//  - The types' display names are never written in the website: they come from GET /pre-rera/meta/.
//  - No help text calls a type "RERA compliant", "legal" or "safe".
//  - Who gets the two pages: the marking roles, and admin alone. Never clients, sales or creative.
//  - The refusal paths: what Save, Verify, the switch and an upload refuse, and what they say.
//  - Private files are fetched with the login's token, never linked to.

import "./vite-env-shim.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import {
  ADMIN_ROLES, FILE_TYPES, LETTER_TICKS, MARK_ROLES, NOTE_MAX, MAX_FILE_MB, NUMBER_ROLES, aliasesOf, awaitedMissing, canAnswer, confirmedOf, counterPct,
  counterText, developerProblem, fileProblem, historyWord, lawyerNote, lawyerOkProblems, letterProblems, letterState, markBody, markProblem, mayAddNumber,
  mayDecide, mayMark, maySetType, missingText, nextInQueue, siteLink, switchProblem, typeClearedWarning, typeWarning, verifyProblem,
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
  check(`${role ?? "no role"} may not mark, add a number or decide`, !mayMark(role) && !mayAddNumber(role) && !mayDecide(role));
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
const full = { tick: true, searchedOn: "2026-12-24", note: "Not on the UP RERA site" };
is("a blank type comes first", markProblem({ ...row, property_type: "" }, "awaited", full, TODAY), "Set the project type first.");
is("nothing picked", markProblem(row, null, full, TODAY), "Pick one of the two.");
is('"registered" can\'t be picked by hand', markProblem(row, "registered", full, TODAY), "Pick one of the two.");
is("number missing needs nothing more", markProblem(row, "number_missing", {}, TODAY), "");
is("awaited with all three can be saved", markProblem(row, "awaited", full, TODAY), "");
is("awaited with nothing says all three", markProblem(row, "awaited", {}, TODAY), "Still needed: the tick, the date you searched and a short note.");
is("no tick", awaitedMissing({ ...full, tick: false }, TODAY), ["the tick"]);
is('a tick that is only truthy is not a tick', awaitedMissing({ ...full, tick: "yes" }, TODAY), ["the tick"]);
is("no date", awaitedMissing({ ...full, searchedOn: "" }, TODAY), ["the date you searched"]);
is("a date in the future", awaitedMissing({ ...full, searchedOn: "2026-12-25" }, TODAY), ["a date that is not in the future"]);
is("a note of spaces is no note", awaitedMissing({ ...full, note: "   " }, TODAY), ["a short note"]);
is("nothing missing says nothing", missingText([]), "");
is("what is sent for awaited", markBody("awaited", { ...full, note: " Not listed " }), { status: "awaited", searched_tick: true, searched_on: "2026-12-24", note: "Not listed" });
is("number missing never sends a search", markBody("number_missing", full), { status: "number_missing", searched_tick: false, searched_on: null, note: full.note });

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

// ── the lawyer's OK and the switches ─────────────────────────────────────────
console.log("\nThe lawyer's OK and the switches");
const a = { key: "pre_rera_eoi", name: "Type A", is_on: false, can_turn_on: false, why_not: "", lawyer_ok: null };
const b = { ...a, key: "developer_prelaunch", name: "Type B" };
check("no OK: the switch is off and says why", /lawyer's written OK/.test(switchProblem(a)));
is("the server's own reason is shown when it sends one", switchProblem({ ...a, why_not: "No lawyer's OK is on file." }), "No lawyer's OK is on file.");
check("an answer that contradicts itself stays shut", switchProblem({ ...a, can_turn_on: true }) !== "");
is("with an OK on file it can be turned on", switchProblem({ ...a, can_turn_on: true, lawyer_ok: { id: 1 } }), "");
is("what is on can always be turned off", switchProblem({ ...a, is_on: true }), "");
check("neither confirmed: said plainly", /^No lawyer has confirmed either type\./.test(lawyerNote([a, b])));
check("one confirmed: only the other is named", /^No lawyer has confirmed Type B\./.test(lawyerNote([{ ...a, lawyer_ok: { id: 1 } }, b])));
is("both confirmed: nothing to say", lawyerNote([{ ...a, lawyer_ok: { id: 1 } }, { ...b, lawyer_ok: { id: 2 } }]), "");
is("an OK needs a name, a date and the file", Object.keys(lawyerOkProblems({}, null, TODAY)).sort(), ["file", "given_on", "lawyer_name"]);
is("a date in the future is refused", lawyerOkProblems({ lawyer_name: "A", given_on: "2026-12-25" }, { name: "ok.pdf", size: 9 }, TODAY), { given_on: "The date can't be in the future." });
{
  const settings = read("src/pages/prerera/PreReraSettings.jsx");
  check("the switch is locked by that reason, and opens a box first", /disabled=\{!!why\(\) \|\| props\.busy\} onClick=\{\(\) => props\.onAsk\(/.test(settings));
  check("only the box's Yes sends it", (settings.match(/setTypeSwitch\(/g) ?? []).length === 1 && /onClick=\{flip\}/.test(settings));
}

// ── letters ──────────────────────────────────────────────────────────────────
console.log("\nLetters");
const all = Object.fromEntries(LETTER_TICKS.map((t) => [t.key, true]));
is("the three things the letter must say", LETTER_TICKS.map((t) => t.key), ["says_asked", "says_rera_status", "says_penalty"]);
is("verifying before opening it", verifyProblem(false, all), "Open the letter first.");
is("one tick missing", verifyProblem(true, { ...all, says_penalty: false }), "Tick all three. 1 is left.");
is("opened, with all three", verifyProblem(true, all), "");
is("a withdrawn letter is never shown as verified", letterState({ verified_at: "2026-12-20", withdrawn_at: "2026-12-21" }).key, "withdrawn");
is("waiting until an admin verifies it", letterState({}).key, "waiting");
is("every box is needed", Object.keys(letterProblems({}, null, TODAY)).sort(), ["developer_company", "file", "signatory_designation", "signatory_name", "signed_on"]);
is("only the details somebody typed are sent", confirmedOf({ size: " 200 sq yd ", price: "  ", amenities: "" }), { size: "200 sq yd" });
is("the server's kinds of file", FILE_TYPES, [".pdf", ".jpg", ".jpeg", ".png", ".webp", ".heic", ".doc", ".docx"]);
is("the size limit", [fileProblem({ name: "a.pdf", size: MAX_FILE_MB * 1024 * 1024 }, "x"), fileProblem({ name: "a.pdf", size: MAX_FILE_MB * 1024 * 1024 + 1 }, "x")], ["", "The file is larger than 20 MB."]);
check("a web page is not a letter", fileProblem({ name: "letter.html", size: 9 }, "x") !== "" && fileProblem({ name: "x.svg", size: 9 }, "x") !== "");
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
  await S.addLetter({ project_id: 7, confirmed_details: { size: "200 sq yd" } }, new Blob(["x"]));
  is("a letter goes as a form, its details as JSON", [last().path, last().body.get("confirmed_details"), last().body.has("file")], ["/pre-rera/letters/", '{"size":"200 sq yd"}', true]);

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

  reply = () => answer({ success: false, error: { message: "Only an admin can open the lawyer's OK." } }, 403);
  let said = "";
  await S.openLawyerOk({ id: 3, file_name: "ok.pdf" }).catch((e) => { said = e.message; });
  is("a private file is asked for with the login's token", [last().path, last().headers?.Authorization], ["/pre-rera/lawyer-ok/3/file/", "Bearer T"]);
  is("and a refusal is shown in the server's words", said, "Only an admin can open the lawyer's OK.");
}
{
  const linked = PRE_RERA_FILES.filter((f) => /(href|src)=\{?[^\n>]*(\/file\/|source-file|file_url)/.test(noComments(read(f))));
  is("no screen links to a private file", linked, []);
}

console.log(`\n${passes} passed, ${failures} failed.`);
if (failures > 0) process.exit(1);
