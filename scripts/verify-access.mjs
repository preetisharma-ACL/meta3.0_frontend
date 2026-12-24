#!/usr/bin/env node
// verify-access.mjs: the menu row, the route guard and the server must agree on
// who may open a page (BUG_LOG rows 28, 29, 30, 31, 32, 38, 39; decided 17 Dec 2026).
//
// Checks the exact roles of each row's page in Sidebar.jsx and in App.jsx, the
// two redirects, and that nothing sends a role to a page that would send it back.
// The lists below are the server's answer (backend: apps/common/tests_access_matrix.py).
// Change them only when the server changes. No network.
// Run: node scripts/verify-access.mjs (part of npm run verify).

import "./vite-env-shim.mjs";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";

// Vite resolves extensionless relative imports; Node does not (as in verify-home-board.mjs).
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
const noopStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };
globalThis.localStorage ??= noopStorage;
globalThis.sessionStorage ??= noopStorage;
globalThis.window ??= { dispatchEvent: () => {}, addEventListener: () => {} };
const { tileModel } = await import("../src/pages/home/homeBoard.js");

const url = (path) => new URL(`../${path}`, import.meta.url);
const read = (path) => readFileSync(url(path), "utf8").replace(/\r\n/g, "\n");
const sidebar = read("src/components/Sidebar.jsx");
const app = read("src/App.jsx");
const hubs = read("src/pages/hub/Hubs.jsx");
const header = read("src/components/Header.jsx");
const store = read("src/stores/currentUser.js");

let passes = 0;
let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : `  ${extra}`}`);
  if (cond) passes++;
  else failures++;
};
const show = (roles) => (roles ? [...roles].sort().join(", ") || "nobody" : "not found");
const sameRoles = (name, got, want) => check(name, got != null && show(got) === show(want), `got ${show(got)}; want ${show(want)}`);

// ── reading the source ───────────────────────────────────────────────────────
// "[...ACC, "client"]" or "AC" → a list of roles; null when it cannot be read.
function rolesOf(expr, consts) {
  const text = expr.trim();
  if (/^[A-Z][A-Z_]*$/.test(text)) return consts[text] ?? null;
  const out = [];
  for (const part of text.slice(1, -1).split(",").map((s) => s.trim()).filter(Boolean)) {
    const str = part.match(/^"([^"]+)"$/);
    const spread = part.match(/^\.\.\.([A-Z][A-Z_]*)$/);
    if (str) out.push(str[1]);
    else if (spread && consts[spread[1]]) out.push(...consts[spread[1]]);
    else return null;
  }
  return [...new Set(out)];
}
function roleConstants(src) {
  const out = {};
  for (const m of src.matchAll(/const\s+([A-Z][A-Z_]*)\s*=\s*(\[[^\]]*\]);/g)) {
    const roles = rolesOf(m[2], out);
    if (roles) out[m[1]] = roles;
  }
  return out;
}
const setOf = (src, name) => {
  const m = src.match(new RegExp(`const ${name} = new Set\\((\\[[^\\]]*\\])\\)`));
  return m ? rolesOf(m[1], {}) : null;
};

// Every menu row: sub("Name", "/path", ROLES, ...)
const menuConsts = roleConstants(sidebar);
const menu = [...sidebar.matchAll(/sub\(\s*"([^"]+)"\s*,\s*"([^"]+)"\s*,\s*(\[[^\]]*\]|[A-Z][A-Z_]*)([^\n]*)/g)].map((m) => ({
  name: m[1], path: m[2], roles: rolesOf(m[3], menuConsts), rest: m[4],
}));
// Who the menu shows this exact address to, over every row that has it.
const menuRoles = (path) => {
  const rows = menu.filter((r) => r.path === path);
  if (rows.some((r) => !r.roles)) return null;
  return [...new Set(rows.flatMap((r) => r.roles))];
};

// One <Route path="..."> from App.jsx, up to the next one.
const routeOf = (path) => {
  const at = [...app.matchAll(/<Route\s+path="([^"]+)"/g)].filter((m) => m[1] === path);
  if (at.length !== 1) return null;
  const rest = app.slice(at[0].index + 1);
  const end = rest.search(/<Route[\s>]|<\/Route>/);
  return end < 0 ? rest : rest.slice(0, end);
};
// { roles, page } from <AdminRoute roles={[...]}> <Page />.
const guardOf = (path) => {
  const m = routeOf(path)?.match(/<AdminRoute\s+roles=\{(\[[^\]]*\])\}\s*>\s*<(\w+)\s*\/>\s*<\/AdminRoute>/);
  return m ? { roles: rolesOf(m[1], {}), page: m[2] } : { roles: null, page: null };
};

check("the menu was read (at least 50 rows)", menu.length >= 50, `only ${menu.length} rows: the menu's shape changed, update this script`);
check("every row's roles could be read", menu.every((r) => r.roles), menu.filter((r) => !r.roles).map((r) => r.name).join(", "));

// ── the pages: menu = guard = server ─────────────────────────────────────────
const PAGES = [
  { row: 28, name: "Approvals", path: "/inbox/approvals", page: "InboxApprovals", roles: ["admin", "campaign_manager", "accounts", "coordination"] },
  { row: 29, name: "My work", path: "/my-work", page: "MyWorkTasks", roles: ["admin", "campaign_manager"] },
  { row: 30, name: "Lead quality", path: "/leads/quality", page: "LeadQualityPage", roles: ["admin", "coordination", "campaign_manager"] },
  { row: 31, name: "Alerts", path: "/inbox/alerts", page: "InboxAlerts", roles: ["admin", "campaign_manager", "coordination", "accounts", "client"] },
  { row: 32, name: "Additional services", path: "/billing/additional-services", page: "AdditionalServices", roles: ["admin", "accounts", "campaign_manager"] },
];
for (const p of PAGES) {
  console.log(`\nRow ${p.row}: ${p.name} (${p.path})`);
  const inMenu = menuRoles(p.path);
  const guard = guardOf(p.path);
  sameRoles("menu roles", inMenu, p.roles);
  sameRoles("route guard roles", guard.roles, p.roles);
  check("menu and guard agree", inMenu != null && guard.roles != null && show(inMenu) === show(guard.roles), `menu ${show(inMenu)}; guard ${show(guard.roles)}`);
  check(`the route opens ${p.page}`, guard.page === p.page, `opens ${guard.page}`);
}

// ── pre-RERA: the server's answer is apps/prerera/views.py and project_views.py ──
// Clients, sales and creative never see any of it; accounts only sees the types' names.
const PRE_RERA = [
  { name: "RERA status", path: "/rera-status", page: "MarkRera", roles: ["admin", "coordination", "campaign_manager"] },
  { name: "Pre-RERA settings", path: "/pre-rera-settings", page: "PreReraSettings", roles: ["admin"] },
];
for (const p of PRE_RERA) {
  console.log(`\nPre-RERA: ${p.name} (${p.path})`);
  const inMenu = menuRoles(p.path);
  const guard = guardOf(p.path);
  sameRoles("menu roles", inMenu, p.roles);
  sameRoles("route guard roles", guard.roles, p.roles);
  check(`the route opens ${p.page}`, guard.page === p.page, `opens ${guard.page}`);
  for (const role of ["client", "client_staff", "sales", "creative", "accounts"]) {
    check(`${role} gets neither the row nor the page`, !!inMenu && !!guard.roles && !inMenu.includes(role) && !guard.roles.includes(role));
  }
}

// ── row 28: the page has a tab for everyone it lets in ───────────────────────
const hubConsts = roleConstants(hubs);
const tabsOf = (name) => {
  const block = hubs.split(/\nexport const /).find((b) => b.startsWith(`${name} `)) ?? "";
  return [...block.matchAll(/\{\s*key:\s*"([^"]+)",\s*label:\s*"([^"]+)",(?:\s*roles:\s*(\[[^\]]*\]|[A-Z][A-Z_]*),)?\s*component:\s*(\w+)(?:,\s*when:\s*([^{}]+?))?\s*\}/g)].map((m) => ({
    key: m[1], label: m[2], roles: m[3] ? rolesOf(m[3], hubConsts) : null, component: m[4], when: m[5] ?? null,
  }));
};
const sees = (tab, role) => !tab.roles || tab.roles.includes(role);
const approvals = tabsOf("InboxApprovals");
console.log("\nRow 28: the tabs");
for (const role of PAGES[0].roles) check(`${role} has at least one Approvals tab`, approvals.some((t) => !t.when && sees(t, role)) || (role !== "coordination" && approvals.some((t) => sees(t, role))));
{
  // Coordination approves nothing, unless it is on the pre-RERA approval list (24 Dec 2026). What it then sees
  // is drawn in verify-pre-rera-screens.mjs.
  const ai = approvals.find((t) => t.key === "ai");
  check("coordination has AI actions only when the server says it is on the approval list",
    ai?.when === "() => !onlyIfListed() || approvesPreRera()" && /const onlyIfListed = \(\) => currentRole\(\) === "coordination";/.test(hubs), ai?.when);
  sameRoles("AI actions is for nobody else than before, and coordination", ai?.roles, ["admin", "campaign_manager", "coordination"]);
}

// ── row 29: nothing sends anyone else to My work ─────────────────────────────
console.log("\nRow 29: other ways into My work");
const MY_WORK = PAGES[1].roles;
check("every menu row that opens /my-work is for those roles only",
  menu.filter((r) => r.path.split("?")[0] === "/my-work").every((r) => r.roles?.every((x) => MY_WORK.includes(x))));
sameRoles("canOpenMyWork() roles", setOf(store, "MY_WORK_ROLES"), MY_WORK);
{
  const at = [...header.matchAll(/navigate\(`\/my-work/g)];
  check("the bell opens a task only through canOpenMyWork()",
    at.length === 1 && /if \(notif\.task_id && canOpenMyWork\(\)\) \{\s*setShowNotifications\(false\);\s*$/.test(header.slice(0, at[0].index)));
}
{
  const brief = { fix_now: [], do_today: [], tiles: { inbox: { open_tasks: 4, unread_alerts: 3, alerts_link: "/inbox/alerts", tasks_link: "/my-work" } } };
  const links = (role) => tileModel(brief, role).flatMap((t) => [t.link, t.big?.link, ...t.lines.map((l) => l.link)]).filter(Boolean);
  for (const role of ["admin", "campaign_manager"]) check(`Home links ${role} to My work`, links(role).includes("/my-work"));
  for (const role of ["coordination", "accounts"]) check(`Home never links ${role} to My work`, !links(role).some((l) => l.startsWith("/my-work")));
}

// ── row 31: nothing asks /alerts/ for a role it refuses ──────────────────────
console.log("\nRow 31: sales and creative and the alerts endpoint");
const NO_ALERTS = ["sales", "creative"];
sameRoles("canHaveAlerts() keeps out", setOf(store, "NO_ALERTS_ROLES"), NO_ALERTS);
for (const path of ["/inbox/alerts", "/cm-alerts", "/notifications"]) {
  const { roles } = guardOf(path);
  check(`${path} is guarded, without sales and creative`, roles != null && !NO_ALERTS.some((r) => roles.includes(r)), `guard: ${show(roles)}`);
}
check("the bell's fetch stops first for them", /const loadAlerts = async \(\) => \{\s*if \(!canHaveAlerts\(\)\) return;/.test(header));
check("the bell is not drawn for them", /<Show when=\{canHaveAlerts\(\)\}>\s*<div class="relative header-notifications">/.test(header));
check("the suspended-accounts banner is not mounted for them",
  /<Show when=\{canHaveAlerts\(\)\}>\s*<SuspendedAccountsBanner \/>\s*<\/Show>/.test(app) && (app.match(/<SuspendedAccountsBanner/g) ?? []).length === 1);

// ── row 32: the button on Client payments follows the same roles ─────────────
console.log("\nRow 32: the Additional services gates");
sameRoles("canSeeAdditionalServices() roles", setOf(store, "ADDL_SERVICE_READ_ROLES"), PAGES[4].roles);
sameRoles("canWriteAdditionalServices() roles (senior CMs come on top)", setOf(store, "ADDL_SERVICE_WRITE_ROLES"), ["admin", "accounts"]);

// ── row 38 ───────────────────────────────────────────────────────────────────
console.log("\nRow 38: Performing projects");
check("no menu row", !menu.some((r) => r.path.startsWith("/performing-projects")) && !sidebar.includes("/performing-projects"));
check("the address goes to /dashboard", /component=\{\(\) => <Navigate href="\/dashboard" \/>\}/.test(routeOf("/performing-projects") ?? ""),
  "without its own route it opens /:client-nomen-name");
check("App.jsx does not load the sample page", !/PerformingProjects"/.test(app));
check("the page file is kept", existsSync(url("src/pages/PerformingProjects.jsx")));

// ── row 39 ───────────────────────────────────────────────────────────────────
console.log("\nRow 39: one fund requests screen");
const FUNDS = ["admin", "accounts", "campaign_manager"];
const old = guardOf("/fund-requests");
sameRoles("/fund-requests guard roles", old.roles, FUNDS);
check("/fund-requests redirects", old.page === "FundRequestsRedirect", `opens ${old.page}`);
{
  const body = hubs.match(/export const FundRequestsRedirect = \(\) => \{([\s\S]*?)\n\};/)?.[1] ?? "";
  check("the redirect goes to Approvals ▸ Fund requests",
    /q\.set\("section", "funds"\)/.test(body) && /<Navigate href=\{`\/inbox\/approvals\?\$\{q\}`\} \/>/.test(body));
  check("the redirect keeps the other query params", /const q = new URLSearchParams\(useLocation\(\)\.search\);/.test(body));
}
const funding = tabsOf("FundingHub");
const requests = funding.find((t) => t.key === "requests");
check("the Funding tab uses the same redirect", requests?.component === "FundRequestsRedirect", `opens ${requests?.component}`);
sameRoles("the Funding tab's roles", requests?.roles, FUNDS);
{
  const visitors = guardOf("/hub/funding").roles ?? [];
  check("the Funding page's guard was read", visitors.length > 0);
  for (const role of visitors) {
    const first = funding.find((t) => sees(t, role))?.key;
    check(`Money ▸ Funding with no section stays put for ${role}`, first != null && first !== "requests", `first tab is ${first}`);
  }
}
{
  const target = approvals.find((t) => t.key === "funds");
  check("everyone redirected can open the page and the tab",
    FUNDS.every((r) => guardOf("/inbox/approvals").roles?.includes(r) && target && sees(target, r)));
  check("FundRequests.jsx is still the fallback there",
    target?.component === "FundsTab" && /const FundsTab = withFallback\(FundRequestsCheckout, FundRequests,/.test(hubs) && existsSync(url("src/pages/funding/FundRequests.jsx")));
}

// ── one lit row ──────────────────────────────────────────────────────────────
// Two rows with one address both light up when both are on screen.
console.log("\nThe menu");
{
  const twice = [];
  for (const [i, a] of menu.entries()) {
    for (const b of menu.slice(i + 1)) {
      if (a.path === b.path && a.roles?.some((r) => b.roles?.includes(r))) twice.push(`${a.name} and ${b.name} (${a.path})`);
    }
  }
  check("no role sees the same address on two rows", twice.length === 0, twice.join("; "));
}

console.log(`\n${passes} passed, ${failures} failed.`);
if (failures > 0) process.exit(1);
