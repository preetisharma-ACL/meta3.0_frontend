#!/usr/bin/env node
// verify-my-work.mjs — Batch 3 item 2: My Work Tasks
// Checks that the new MyWorkTasks page and its supporting files are present and
// correctly wired. Exits 1 if any check fails.

import { readFileSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

let failures = 0;
let passes = 0;

function check(label, ok) {
  if (ok) {
    console.log(`PASS  ${label}`);
    passes++;
  } else {
    console.log(`FAIL  ${label}`);
    failures++;
  }
}

function read(rel) {
  const full = resolve(root, rel);
  if (!existsSync(full)) return null;
  return readFileSync(full, "utf8");
}

// ── 1. MyWorkTasks.jsx exists and exports default ────────────────────────────
const jsx = read("src/pages/worklog/MyWorkTasks.jsx");
check("MyWorkTasks.jsx exists", jsx !== null);
check("MyWorkTasks.jsx exports default", jsx !== null && /export default function MyWorkTasks/.test(jsx));

// ── 2. myWorkTasks.js exports required functions ─────────────────────────────
const js = read("src/pages/worklog/myWorkTasks.js");
check("myWorkTasks.js exists", js !== null);
check("myWorkTasks.js exports formatDueLabel", js !== null && /export function formatDueLabel/.test(js));
check("myWorkTasks.js exports getDotColor", js !== null && /export function getDotColor/.test(js));
check("myWorkTasks.js exports getGroupLabel", js !== null && /export function getGroupLabel/.test(js));

// ── 3. services/worklog.js exports fetchMyWorkTasks ──────────────────────────
const svc = read("src/services/worklog.js");
check("services/worklog.js exports fetchMyWorkTasks", svc !== null && /export const fetchMyWorkTasks/.test(svc));
check("services/worklog.js exports setTaskStatus", svc !== null && /export const setTaskStatus/.test(svc));
check("services/worklog.js exports approveTask", svc !== null && /export const approveTask/.test(svc));
check("services/worklog.js exports undoTask", svc !== null && /export const undoTask/.test(svc));
check("services/worklog.js exports addNote", svc !== null && /export const addNote/.test(svc));
check("services/worklog.js exports reassignTask", svc !== null && /export const reassignTask/.test(svc));
check("services/worklog.js exports fetchTaskDetail", svc !== null && /export const fetchTaskDetail/.test(svc));

// ── 4. App.jsx imports MyWorkTasks ───────────────────────────────────────────
const app = read("src/App.jsx");
check("App.jsx imports MyWorkTasks", app !== null && /import MyWorkTasks from/.test(app));
check("App.jsx route uses MyWorkTasks component",
  app !== null && /path="\/my-work"\s+component=\{\(\) => \(\s*<AdminRoute roles=\{\["admin", "campaign_manager"\]\}>\s*<MyWorkTasks \/>/.test(app));

// ── 5. Sidebar.jsx references /my-work ───────────────────────────────────────
const sidebar = read("src/components/Sidebar.jsx");
check("Sidebar.jsx references /my-work", sidebar !== null && /\/my-work/.test(sidebar));
check("Sidebar.jsx routes staff Alerts to /my-work?filter=alerts",
  sidebar !== null && /my-work\?filter=alerts/.test(sidebar));

// ── 6. verify-my-work.mjs registered in package.json verify chain ───────────
const pkg = read("package.json");
check("package.json has verify:my-work script", pkg !== null && /verify:my-work/.test(pkg));
check("package.json verify chain includes verify:my-work",
  pkg !== null && /"verify":\s*"[^"]*verify:my-work/.test(pkg));

// ── 7. No --forest/--clay/--slate CSS vars in MyWorkTasks.jsx ───────────────
check("MyWorkTasks.jsx has no --forest/--clay/--slate vars",
  jsx !== null && !/--forest|--clay|--slate/.test(jsx));

// ── 8. violet-600 or violet-700 appears in MyWorkTasks.jsx ──────────────────
check("MyWorkTasks.jsx uses violet-600 or violet-700 for AI colour",
  jsx !== null && /violet-600|violet-700/.test(jsx));

// ── Summary ──────────────────────────────────────────────────────────────────
console.log(`\n${passes} passed, ${failures} failed.`);
if (failures > 0) process.exit(1);
