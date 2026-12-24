#!/usr/bin/env node
// verify-pre-rera-screens.mjs: draws the real pre-RERA screens in Node, one login at a time, and reads what
// is on them. The server is answered here with stand-in rows; nothing is sent anywhere.
// Run: node scripts/verify-pre-rera-screens.mjs (part of npm run verify:pre-rera).
//
//  - Who may approve is the server's answer: an admin who is not on the list has no Approve button, and a
//    coordination login that is on it has one.
//  - A coordination login gets the approvals tab only when the server says it is on the list, and nothing else.
//  - A client login is shown nothing: no note on a lead, no panel, no approver's card.
//  - No screen asks for a letter, a file, a lawyer's OK or a tick.

import { createServer } from "vite";
import solid from "vite-plugin-solid";
import { fileURLToPath } from "node:url";

let passes = 0;
let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : `  ${extra}`}`);
  if (cond) passes++;
  else failures++;
};

// ── the browser that is not there ────────────────────────────────────────────
let role = "admin";
const store = { getItem: (k) => (k === "auth" ? JSON.stringify({ isAuthenticated: true, token: "T", role, tokenExpiresAt: Date.now() + 9e6 }) : null), setItem() {}, removeItem() {}, clear() {} };
globalThis.localStorage = store;
globalThis.sessionStorage = store;
globalThis.document = { addEventListener() {}, removeEventListener() {}, body: {}, title: "" };
globalThis.window = { dispatchEvent() {}, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), location: { pathname: "/", search: "", href: "http://localhost/" }, localStorage: store, sessionStorage: store, innerHeight: 900 };

const EOI = "pre_rera_eoi", LAUNCH = "developer_prelaunch";
const TYPES = [
  { key: EOI, name: "TYPE ONE", what_for: "What it is for.", rules: ["RULE ONE"], is_on: true, why_not: "" },
  { key: LAUNCH, name: "TYPE TWO", what_for: "What it is for.", rules: ["RULE TWO"], is_on: true, why_not: "" },
];
const META = { types: TYPES, statuses: [{ key: "unmarked", label: "Not marked" }, { key: "awaited", label: "RERA awaited" }], filters: [{ key: "all", label: "All" }], line_en: "LINE", line_hi: "LINE" };
const project = (x = {}) => ({ id: 7, name: "Green Park", property_type: "residential", rera_status: "awaited", rera_status_label: "RERA awaited", rera_number: "", developer_name: "BUILDER NAME", note: "", searched_on: null, can_mark: true, can_add_number: false, ...x });
const NAMES = ["Alok", "Rishabh", "Gaurav"];
const state = (x = {}) => ({
  applies: true, project: project(), type: LAUNCH, type_name: "TYPE TWO", types: TYPES, public_source: null, developer_needed: false, line: "LINE",
  details: [{ kind: "price", label: "Price", found: [{ text: "₹85 L", where: "Headline" }] }], look_at: ["WATCH THE VIDEO"],
  blockers: [], issues: [], needs_approver: true, approvers: NAMES, can_approve: false, decision: null, can_edit: true, ...x,
});
const row = (mine, x = {}) => ({
  id: 1, kind: "launch", campaign_name: "PRE-RERA ROW", client_name: "Client", project_name: "Green Park", launch_id: 5, change_id: null, created_at: "2026-12-24T05:00:00Z",
  can_decide: mine, pre_rera: { key: LAUNCH, label: "TYPE TWO" },
  pre_rera_card: { ...state({ can_approve: mine }), launch_id: 5, change_id: null, page_name: "Page", ads: [{ name: "Ad 1", primary_text: "AD TEXT", headline: "H", description: "", video: null }], lead_form: null, error: "", ...x },
});
const BUDGET = { id: 2, kind: "budget", campaign_name: "BUDGET ROW", client_name: "Client", project_name: "Other", can_decide: false, created_at: "2026-12-24T05:00:00Z", metrics: {}, previous_budget: 1, proposed_budget: 2 };

let answers = {};
let asked = [];
globalThis.fetch = async (url) => {
  const path = String(url).replace(/^.*\/api/, "");
  asked.push(path);
  const key = Object.keys(answers).find((k) => path.startsWith(k));
  const data = path.startsWith("/pre-rera/meta/") ? META : key ? answers[key] : {};
  return new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { "Content-Type": "application/json" } });
};

// These need a real browser the moment they are read. No screen drawn here uses them.
const NO_BROWSER = ["sweetalert2", "apexcharts", "jspdf", "jspdf-autotable", "chart.js/auto"];
const server = await createServer({
  configFile: false, root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", appType: "custom",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true },
  plugins: [{ name: "no-browser", enforce: "pre", resolveId: (id) => (NO_BROWSER.includes(id) ? "\0no-browser" : null), load: (id) => (id === "\0no-browser" ? "export default {}" : null) }, solid({ ssr: true })], ssr: { noExternal: ["@solidjs/router", ...NO_BROWSER] },
});
const load = (p) => server.ssrLoadModule(p);
const quiet = console.warn;
const say = console.log;
// The script solid adds at the end holds the server's answer, so it must go first or every word would be "on" the page.
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const buttons = (html) => [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => ({ label: text(m[1]), off: /\sdisabled(=|\s|>)/.test(m[0].replace(/class="[^"]*"/, "").replace(/>[\s\S]*/, ">")) }));
const has = (html, label) => buttons(html).some((b) => b.label === label);

try {
  console.log = (...a) => (String(a[0]).startsWith("[api]") ? undefined : say(...a));
  const { createComponent, renderToString, renderToStringAsync, Suspense } = await load("solid-js/web");
  const { Router } = await load("@solidjs/router");
  const draw = (Comp, props, as) => {
    role = as;
    asked = [];
    return renderToStringAsync(() => createComponent(Router, { url: "/", root: () => createComponent(Suspense, { get children() { return createComponent(Comp, props); } }) }));
  };

  console.log("\nInbox, Approvals: the list decides, not the role");
  const { default: ApprovalsPage } = await load("/src/pages/automation/ApprovalsPage.jsx");
  const approvals = (as, mine, x) => { answers = { "/automation/approvals/": [row(mine, x), BUDGET] }; return draw(ApprovalsPage, {}, as); };

  const adminOff = await approvals("admin", false);
  check("an admin who is not on the list has no Approve and no Reject", !has(adminOff, "Approve") && !has(adminOff, "Reject"), JSON.stringify(buttons(adminOff)));
  check("...and reads who can", text(adminOff).includes("Alok, Rishabh or Gaurav can approve this."));
  const tierOne = await approvals("campaign_manager", false);
  check("a campaign manager who is not on it has none either", !has(tierOne, "Approve") && text(tierOne).includes("Alok, Rishabh or Gaurav can approve this."));
  const adminOn = await approvals("admin", true);
  check("an admin who is on the list has one Approve, and it can be pressed at once", buttons(adminOn).filter((b) => b.label === "Approve").length === 1 && !buttons(adminOn).find((b) => b.label === "Approve").off);
  check("...and Reject, which waits for a reason", buttons(adminOn).find((b) => b.label === "Reject")?.off === true);
  const coordOn = await approvals("coordination", true);
  check("a coordination login on the list has Approve and Reject", !buttons(coordOn).find((b) => b.label === "Approve")?.off && has(coordOn, "Approve") && has(coordOn, "Reject"));
  check("...and sees the pre-RERA rows and no others", text(coordOn).includes("PRE-RERA ROW") && !text(coordOn).includes("BUDGET ROW") && asked.some((p) => p === "/automation/approvals/?pre_rera=any"), asked.join());
  check("an admin sees the others too", text(adminOn).includes("BUDGET ROW"));
  const coordOff = await approvals("coordination", false);
  check("a coordination login that is not on the list has neither", !has(coordOff, "Approve") && !has(coordOff, "Reject"));
  const held = await approvals("admin", true, { blockers: [{ key: "pre_rera_switch", title: "Switch", message: "TYPE TWO is switched off, so ask Alok to switch it on.", action: null }] });
  check("while something stands in the way Approve is off, with the server's sentence", buttons(held).find((b) => b.label === "Approve").off && text(held).includes("This can't be approved yet. TYPE TWO is switched off, so ask Alok to switch it on."));
  const unread = await approvals("admin", true, { error: "Could not be read.", blockers: undefined });
  check("details that could not be read keep it off too", buttons(unread).find((b) => b.label === "Approve").off);

  console.log("\nThe approver's card");
  for (const w of ["TYPE TWO", "Green Park", "BUILDER NAME", "Details in this ad", "₹85 L", "Headline", "Look at this before you approve", "WATCH THE VIDEO", "AD TEXT"])
    check(`it shows: ${w}`, text(adminOn).includes(w));
  check("no letter, lawyer, question to the developer, file or tick is on it", !/letter|lawyer|developer ask|upload|\btick/i.test(text(adminOn)) && !/type="(file|checkbox)"/.test(adminOn), text(adminOn).match(/.{20}(letter|lawyer|developer ask|upload|\btick).{20}/i)?.[0]);
  const { default: Approval } = await load("/src/pages/launch/PreReraApproval.jsx");
  for (const as of ["client", "client_staff"]) {
    const html = await draw(Approval, { d: row(true).pre_rera_card }, as);
    check(`${as}: the card shows nothing at all`, text(html) === "", text(html).slice(0, 80));
  }

  console.log("\nThe one approval card on a launch");
  const { default: ApprovalCard } = await load("/src/pages/launch/ApprovalCard.jsx");
  const line = { key: "budget", title: "Budget", message: "High.", level: "block", needs_admin: true, needs_note: true, reason_draft: "Agreed.", answered: null, source: "check" };
  const oneCard = (as, x) => { answers = { "/automation/launch/5/approval-card/": { lines: [line], version: "v", stale: false, waits_for_admin: false, can_approve: true, approver_only: true, may_allow: false, pre_rera: state(), ...x } }; return draw(ApprovalCard, { id: 5, canAnswer: true }, as); };
  const cardOff = await oneCard("admin", { can_approve: false });
  check("an admin who is not on the list can't press it, and reads who can", !has(cardOff, "Approve") && text(cardOff).includes("Alok, Rishabh or Gaurav can approve this."));
  const cardOld = await oneCard("admin", { can_approve: false, stale: true });
  check("...also when the card has to be read again", !has(cardOld, "Approve"));
  const cardOn = await oneCard("coordination", { may_allow: true });
  check("a coordination login on the list can", buttons(cardOn).find((b) => b.label === "Approve")?.off === false && !text(cardOn).includes("can approve this."));
  const normal = await oneCard("admin", { approver_only: false, may_allow: undefined, pre_rera: null });
  check("on a normal launch an admin still answers every line", buttons(normal).find((b) => b.label === "Approve")?.off === false);
  const normalCm = await oneCard("campaign_manager", { approver_only: false, may_allow: undefined, pre_rera: null });
  check("...and a campaign manager's line that needs an admin still waits for one", text(normalCm).includes("Only an admin can allow this line."));

  console.log("\nInbox, Approvals: the tab");
  const { InboxApprovals } = await load("/src/pages/hub/Hubs.jsx");
  const { refreshAutomationPending, automationPending } = await load("/src/stores/automationPending.js");
  const tab = async (as, summary) => {
    role = as;
    answers = { "/automation/summary/": summary, "/automation/approvals/": [row(true)] };
    await refreshAutomationPending();
    const html = await draw(InboxApprovals, {}, as);
    return { on: has(html, "AI actions") || text(html).includes("Pre-RERA campaigns waiting"), html, count: automationPending() };
  };
  const none = await tab("coordination", { approvals_waiting: 0, can_approve_pre_rera: false });
  check("a coordination login that is not on the list has no such tab, and no count", !none.on && none.count === 0);
  check("...nor when the server does not say", !(await tab("coordination", { approvals_waiting: 1 })).on);
  const one = await tab("coordination", { approvals_waiting: 1, can_approve_pre_rera: true });
  check("on the list: a tab, with the count", one.on && one.count === 1);
  check("...and what opens is the pre-RERA list", text(one.html).includes("PRE-RERA ROW"));
  check("...also with nothing waiting", (await tab("coordination", { approvals_waiting: 0, can_approve_pre_rera: true })).on);
  check("an admin has the tab in any case", (await tab("admin", { approvals_waiting: 0, can_approve_pre_rera: false })).on);

  console.log("\nPre-RERA settings, the RERA status and a client login");
  const { default: LeadNote } = await load("/src/components/prerera/LeadNote.jsx");
  const note = { text: "Take no booking.", developer: "BUILDER NAME" };
  for (const as of ["client", "client_staff", undefined]) {
    role = as;
    check(`${as ?? "no role"}: no note on a lead, even if one were sent`, renderToString(() => createComponent(LeadNote, { note })) === "" && renderToString(() => createComponent(LeadNote, { note, compact: true })) === "");
  }
  for (const as of ["admin", "coordination", "campaign_manager", "sales"]) {
    role = as;
    check(`${as}: the note is there`, text(renderToString(() => createComponent(LeadNote, { note }))).includes("Take no booking. Developer: BUILDER NAME."));
  }
  const { default: LaunchPanel } = await load("/src/components/prerera/LaunchPanel.jsx");
  const { default: ProjectRera, AwaitedButton } = await load("/src/pages/prerera/ProjectRera.jsx");
  answers = { "/pre-rera/projects/7/": { ...project({ rera_status: "unmarked" }), is_real_estate: true, clients: [] }, "/pre-rera/launches/5/": state() };
  for (const as of ["client", "client_staff"]) {
    const both = `${await draw(LaunchPanel, { id: 5, editable: true }, as)}${await draw(ProjectRera, { projectId: 7 }, as)}`;
    check(`${as}: neither the launch panel nor the project panel, and nothing is asked`, text(both) === "" && !asked.some((p) => p.startsWith("/pre-rera/")), asked.join());
  }
  check("the project panel has the one-click button for staff", has(await draw(ProjectRera, { projectId: 7 }, "campaign_manager"), "RERA awaited"));
  const marked = await draw(AwaitedButton, { row: project(), onMarked() {} }, "admin");
  const notMine = await draw(AwaitedButton, { row: project({ rera_status: "unmarked", can_mark: false }), onMarked() {} }, "admin");
  const noType = await draw(AwaitedButton, { row: project({ rera_status: "unmarked", property_type: "" }), onMarked() {} }, "admin");
  check("no button on a project that is marked, that this person may not mark, or that has no type", [marked, notMine, noType].every((h) => text(h) === ""));
} finally {
  await server.close();
  console.log = say;
  console.warn = quiet;
}
console.log(`\n${passes} passed, ${failures} failed.`);
process.exit(failures ? 1 : 0);
