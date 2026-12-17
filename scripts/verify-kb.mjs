#!/usr/bin/env node
// verify-kb.mjs — Knowledge base coverage checks (Batch 3 item 3, 17 Dec 2026)
//
// The live article text lives in the database (apps/kb/seed/kb_articles.json in
// the backend repo); the snapshot here is only for checking structural coverage
// without reading the backend repo. Update it whenever kb_articles.json changes.
//
// Checks:
//   1. All `related` slugs exist.
//   2. All article paths match a route in App.jsx.
//   3. All Sidebar.jsx row paths are covered by at least one KB article.

import { readFileSync } from "fs";

const SNAPSHOT = "scripts/kb_articles.snapshot.json";
const SIDEBAR  = "src/components/Sidebar.jsx";
const APP      = "src/App.jsx";

const _raw = JSON.parse(readFileSync(SNAPSHOT, "utf8"));
const articles = _raw.articles ?? _raw;
const sidebarSrc = readFileSync(SIDEBAR, "utf8");
const appSrc    = readFileSync(APP, "utf8");

let passed = 0;
let failed = 0;

function pass(msg) { console.log("OK  :", msg); passed++; }
function fail(msg) { console.error("FAIL:", msg); failed++; }
function warn(msg) { console.warn("WARN:", msg); }

// ── 1. Related slug integrity ────────────────────────────────────────────────
const allSlugs = new Set(articles.map((a) => a.slug));
const badRelated = [];
for (const a of articles) {
  for (const r of a.related || []) {
    if (!allSlugs.has(r)) badRelated.push(`${a.slug} → ${r}`);
  }
}
if (badRelated.length) {
  fail(`Related slugs missing: ${badRelated.join(", ")}`);
} else {
  pass(`${articles.length} articles; all related slugs exist`);
}

// ── 2. Article paths vs App.jsx routes ───────────────────────────────────────
// Extract route path= values from App.jsx
const appPaths = [...appSrc.matchAll(/path="([^"]+)"/g)].map((m) => m[1]);

function routeMatches(routePat, articlePath) {
  // Strip query string from articlePath for route matching
  const base = articlePath.split("?")[0];
  if (routePat === base) return true;
  // Parameterised match: /help/:slug matches /help/getting-around
  const rParts = routePat.split("/");
  const pParts = base.split("/");
  if (rParts.length !== pParts.length) return false;
  return rParts.every((r, i) => r.startsWith(":") || r === pParts[i]);
}

const unmatchedPaths = [];
for (const a of articles) {
  for (const p of a.paths || []) {
    const base = p.split("?")[0];
    // Skip patterns (they are not discrete routes)
    if (base.includes(":")) continue;
    // Skip /:client which is the dynamic client dashboard route
    if (base === "/:client") continue;
    const matched = appPaths.some((r) => routeMatches(r, base));
    if (!matched && !unmatchedPaths.includes(base)) {
      unmatchedPaths.push(base);
    }
  }
}
if (unmatchedPaths.length) {
  fail(`Article paths with no matching App.jsx route:\n  ${unmatchedPaths.join("\n  ")}`);
} else {
  pass("All article paths match a route in App.jsx");
}

// ── 3. Sidebar coverage ──────────────────────────────────────────────────────
// Extract paths from sub("Name", "/path", ...) calls
const subPaths   = [...sidebarSrc.matchAll(/sub\(\s*"[^"]+"\s*,\s*"([^"?][^"]+)"/g)].map((m) => m[1]);
// Extract top-level path: "/..." items (but not hash/null)
const topPaths   = [...sidebarSrc.matchAll(/path:\s*"(\/[^"]+)"/g)].map((m) => m[1]);
const sidebarPaths = [...new Set([...subPaths, ...topPaths])];

function articleCoversPath(article, sp) {
  const [spBase, spQs] = sp.split("?");
  const spSection = spQs ? new URLSearchParams(spQs).get("section") : null;
  return (article.paths || []).some((p) => {
    const [pBase, pQs] = p.split("?");
    if (pBase !== spBase) return false;
    if (spSection) {
      const pSection = pQs ? new URLSearchParams(pQs).get("section") : null;
      return pSection === spSection;
    }
    return true;
  });
}

const uncovered = [];
for (const sp of sidebarPaths) {
  // Skip /dashboard (the home route is covered by multiple articles per role)
  if (sp === "/dashboard") continue;
  const covered = articles.some((a) => articleCoversPath(a, sp));
  if (!covered) uncovered.push(sp);
}

if (uncovered.length) {
  // These become failures once all articles are written; for now warn
  warn(`Sidebar paths not yet covered by any article:\n  ${uncovered.join("\n  ")}`);
} else {
  pass("All sidebar paths have at least one KB article");
}

// ── Summary ──────────────────────────────────────────────────────────────────
console.log(`\nverify:kb — ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
