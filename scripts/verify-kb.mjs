#!/usr/bin/env node
// verify-kb.mjs: keeps the knowledge base in step with the portal (brief section 5).
//
// The live article text is in the database (backend apps/kb, seeded from
// apps/kb/seed/kb_articles.json). scripts/kb_articles.snapshot.json is a copy
// kept here ONLY so this check can run without the backend repo. A prompt that
// adds or renames a page updates both copies.
//
// Checks (each one fails the run and names what is wrong):
//   1. Every `related` slug exists; slugs are unique; sections and roles are real.
//   2. Every article path matches a route in App.jsx.
//   3. Every row of the menu (Sidebar.jsx) resolves to an article for every role
//      that row is shown to.
//   4. Every tab of every hub page (pages/hub/Hubs.jsx), as path?section=key,
//      resolves to an article for every role the tab is shown to.
// It runs the same resolveArticle() the chip uses (src/services/kbResolve.js).

import { readFileSync } from "node:fs";
import { resolveArticle } from "../src/services/kbResolve.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const raw = JSON.parse(read("scripts/kb_articles.snapshot.json"));
const articles = (raw.articles ?? raw).map((a) => ({ is_published: true, ...a }));
const sidebar = read("src/components/Sidebar.jsx");
const app = read("src/App.jsx");
const hubs = read("src/pages/hub/Hubs.jsx");

const SECTIONS = ["Start here", "Home", "Inbox", "Performance", "Leads", "Campaigns", "Automation", "Clients", "Money", "Team", "Setup"];
const ROLES = ["admin", "campaign_manager", "coordination", "accounts", "sales", "creative", "client", "client_staff"];

let passed = 0;
let failed = 0;
const pass = (msg) => { passed += 1; console.log("  PASS ", msg); };
const fail = (msg, lines = []) => { failed += 1; console.log("  FAIL ", msg); lines.forEach((l) => console.log("        " + l)); };
const check = (msg, problems) => (problems.length ? fail(msg, problems) : pass(msg));

// ── Role lists written as constants in a source file ─────────────────────────
// const AC = ["admin", "campaign_manager"];  const X = [...AC, "coordination"];
function roleConstants(src) {
  const out = {};
  for (const m of src.matchAll(/const\s+([A-Z][A-Z_]*)\s*=\s*(\[[^\]]*\]);/g)) {
    const roles = rolesOf(m[2], out);
    if (roles) out[m[1]] = roles;
  }
  return out;
}
// "[...ACC, "client"]" or "AC" → a list of roles; null when it names something this file does not define.
function rolesOf(expr, consts) {
  const text = expr.trim();
  if (/^[A-Z][A-Z_]*$/.test(text)) return consts[text] ?? null;
  if (!text.startsWith("[")) return null;
  const out = [];
  for (const part of text.slice(1, -1).split(",").map((s) => s.trim()).filter(Boolean)) {
    const str = part.match(/^"([^"]+)"$/);
    if (str) { out.push(str[1]); continue; }
    const spread = part.match(/^\.\.\.([A-Z][A-Z_]*)$/);
    if (spread && consts[spread[1]]) { out.push(...consts[spread[1]]); continue; }
    return null;
  }
  return [...new Set(out)];
}

// ── 1. The articles themselves ───────────────────────────────────────────────
console.log("\nthe articles");
{
  const slugs = articles.map((a) => a.slug);
  const known = new Set(slugs);
  check(`${articles.length} articles, every slug used once`, slugs.filter((s, i) => slugs.indexOf(s) !== i));
  check("every related slug exists", articles.flatMap((a) => (a.related || []).filter((r) => !known.has(r)).map((r) => `${a.slug} → ${r}`)));
  check("every section is one of the eleven", articles.filter((a) => !SECTIONS.includes(a.section)).map((a) => `${a.slug}: "${a.section}"`));
  check("every role is a real role", articles.flatMap((a) => (a.roles || []).filter((r) => !ROLES.includes(r)).map((r) => `${a.slug}: "${r}"`)));
  check("every article has a short note of 1 to 600 characters", articles.filter((a) => !a.short || a.short.length > 600).map((a) => a.slug));
  check("every path starts with /", articles.flatMap((a) => (a.paths || []).filter((p) => !p.startsWith("/")).map((p) => `${a.slug}: ${p}`)));
}

// ── 2. Article paths against the routes in App.jsx ───────────────────────────
console.log("\narticle paths against App.jsx");
{
  const routes = [...new Set([...app.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]))];
  const matches = (route, path) => {
    const r = route.split("/");
    const p = path.split("/");
    if (r.length !== p.length) return false;
    return r.every((seg, i) => (seg.startsWith(":") ? true : !p[i].startsWith(":") && seg === p[i]));
  };
  const orphans = [];
  for (const a of articles) {
    for (const full of a.paths || []) {
      const path = full.split("?")[0];
      if (!routes.some((r) => matches(r, path))) orphans.push(`${a.slug}: ${full}`);
    }
  }
  check(`every article path matches a route (${routes.length} routes read)`, orphans);
}

// ── 3. The menu ──────────────────────────────────────────────────────────────
// Where a row sends a role somewhere else, the article is checked for the page
// that role lands on (App.jsx, RoleHome: these two never see /dashboard itself).
const LANDS_ON = {
  "/dashboard": { creative: "/creatives", client_staff: "/leads/all" },
};
console.log("\nthe menu (Sidebar.jsx)");
const missingFor = (pathname, search, roles) =>
  roles.filter((role) => !resolveArticle(LANDS_ON[pathname]?.[role] ?? pathname, search, role, articles));
{
  const consts = roleConstants(sidebar);
  const rows = [];
  // sub("Name", "/path", ROLES, { ...extra })
  for (const m of sidebar.matchAll(/sub\(\s*"([^"]+)"\s*,\s*"([^"]+)"\s*,\s*(\[[^\]]*\]|[A-Z][A-Z_]*)\s*([,)])([^\n]*)/g)) {
    rows.push({ name: m[1], path: m[2], roles: rolesOf(m[3], consts), rest: m[5] });
  }
  // The top rows: { name: "Home", roles: [...], ..., path: "/dashboard" }
  for (const m of sidebar.matchAll(/\{\s*name:\s*"([^"]+)",\s*roles:\s*(\[[^\]]*\]),[\s\S]*?path:\s*"(\/[^"]*)"/g)) {
    rows.push({ name: m[1], path: m[3], roles: rolesOf(m[2], consts), rest: "" });
  }
  check("the menu was read (at least 60 rows)", rows.length >= 60 ? [] : [`only ${rows.length} rows found: the menu's shape changed, update this script`]);
  check("every row's roles could be read", rows.filter((r) => !r.roles).map((r) => `${r.name} (${r.path})`));
  const gaps = [];
  for (const row of rows) {
    if (!row.roles) continue;
    // A superuser-only row is read as admin: a superuser counts as admin.
    const roles = /when:\s*isSuperuser/.test(row.rest) ? ["admin"] : row.roles;
    const [pathname, search = ""] = row.path.split("?");
    const none = missingFor(pathname, search, roles);
    if (none.length) gaps.push(`${row.name} (${row.path}): no article for ${none.join(", ")}`);
  }
  check(`every menu row has an article for every role it is shown to (${rows.length} rows)`, gaps);
}

// ── 4. The tabs of the hub pages ─────────────────────────────────────────────
console.log("\nthe tabs (pages/hub/Hubs.jsx)");
{
  const consts = roleConstants(hubs);
  const gaps = [];
  const unread = [];
  let tabs = 0;
  let pages = 0;
  const keysOf = new Map(); // hub route -> its tab keys
  for (const block of hubs.split(/\nexport const /).slice(1)) {
    const name = block.match(/^(\w+)/)[1];
    if (!block.includes("<TabbedPage")) continue;
    // Where the hub is routed: the nearest path="..." before <Name /> in App.jsx.
    const at = app.indexOf(`<${name} />`);
    const before = at < 0 ? "" : app.slice(0, at);
    const route = [...before.matchAll(/<Route\s+path="([^"]+)"/g)].pop()?.[1];
    if (!route) { unread.push(`${name}: its route was not found in App.jsx`); continue; }
    pages += 1;
    keysOf.set(route, new Set());
    for (const t of block.matchAll(/\{\s*key:\s*"([^"]+)",\s*label:\s*"([^"]+)"(?:,\s*roles:\s*(\[[^\]]*\]|[A-Z][A-Z_]*))?/g)) {
      tabs += 1;
      keysOf.get(route).add(t[1]);
      // No roles on the tab, or roles from another file: the route's own guard decides. Check admin.
      const roles = (t[3] && rolesOf(t[3], consts)) || ["admin"];
      const none = missingFor(route, `section=${t[1]}`, roles);
      if (none.length) gaps.push(`${route}?section=${t[1]} (${t[2]}): no article for ${none.join(", ")}`);
    }
  }
  check("every hub's route was found", unread);
  check("the hubs were read (at least 10 pages, 30 tabs)", pages >= 10 && tabs >= 30 ? [] : [`${pages} pages, ${tabs} tabs: the hubs' shape changed, update this script`]);
  check(`every tab has an article for every role it is shown to (${tabs} tabs on ${pages} pages)`, gaps);
  // An article that names a tab that is not there would never be shown for it.
  const dead = [];
  for (const a of articles) {
    for (const p of a.paths ?? []) {
      const [route, search = ""] = p.split("?");
      const key = new URLSearchParams(search).get("section");
      if (key && keysOf.has(route) && !keysOf.get(route).has(key)) dead.push(`${a.slug}: ${p} (the tabs are ${[...keysOf.get(route)].join(", ")})`);
    }
  }
  check("every article's ?section= names a real tab of that page", dead);
}

console.log(`\n${passed} passed, ${failed} failed.`);
if (failed) {
  console.log("Knowledge base check FAILED: add or fix the article in both JSON copies (see CLAUDE.md).");
  process.exit(1);
}
console.log("All knowledge base checks passed.");
