import { api } from "../api/api";

// ─── Ideal CPL setup (backend apps/cplsetup, /api/automation/cpl-setup/) ─────
// Automation skips every campaign whose project has no ideal CPL. Since Batch 2
// item 1 (16 Dec 2026) the ideal CPL is set ONCE PER PROJECT and applies to every
// client selling it, unless a client has its own exception. The screen that sets
// them is Automation ▸ Set ideal CPLs; admin, coordination, the CMs in
// CPL_SETUP_USERS and everyone in CPL_REQUEST_ASSIGNEES may use it (the server's
// can_use_cpl_setup); everyone else gets 403 and never sees the menu item.
//
// Every answer comes in the usual envelope: { success, message, data, meta }.

const post = (url, body) => api(url, { method: "POST", body: JSON.stringify(body ?? {}) });
const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v != null && v !== "" && p.set(k, v));
  const s = p.toString();
  return s ? `?${s}` : "";
};
const B = "/automation/cpl-setup";

// ─── The card and the queue ───────────────────────────────────────────────────
// Card = {
//   project: { id, name, city, property_type, property_type_label, possession,
//              starting_price_lakh, unit_sizes, configurations },
//   ideal_cpl: { value, set_by, set_at } | null,                 // the project value
//   clients: [{ client_id, client_name, cm, live_campaigns, spend_30d, leads_30d,
//               meta_cpl, qualified_pct | null,
//               exception: { value, reason, set_by, set_at } | null, is_live }],   // live first
//   project_actual_cpl: { value, leads, spend, days } | null,
//   suggestion: { low, likely, high, source, reason, peers, level_text } (as 2b; peers leave out
//                this project's own campaigns), likely_suggestion, ai_details,
//   request: { id, asked_by, asked_at, note, also_asked_by: [names] } | null,   // open ask
//   progress: { done, total, left }, has_next, skipped_before,
//   version: iso of ideal_cpl.updated_at, or null                 // sent back with save/
// }
// GET next/ hands this person the next project in the queue (asked-about first) and holds it
// for them for a while; GET card/ opens one project without taking it from anybody.
export const nextCard = () => api(`${B}/next/`);
export const getCard = (projectId) => api(`${B}/card/${qs({ project_id: projectId })}`);
// The counter alone, for the menu badge: { done, total, left } in projects.
export const cplProgress = () => api(`${B}/progress/`);

// POST save/ { project_id, ideal_cpl, picked, details?, note?, version? }
//   → { saved: {...}, updated_clients: N, kept_exceptions: M, card: next Card | null }
//   409 { error: "changed", message } when somebody set this project's value since the card
//   was opened (version is stale). The page shows the message and reads the card again.
export const saveIdealCpl = (body) => post(`${B}/save/`, body);
// POST skip/ { project_id } → the next Card. A skipped project comes back after the others.
export const skipProject = (body) => post(`${B}/skip/`, body);

// ─── Per-client exception (rare) ──────────────────────────────────────────────
// POST exception/ { client_id, project_id, ideal_cpl, reason } → the Card for that project.
//   422 when the project has no value yet, or the reason is empty.
// POST exception/remove/ { client_id, project_id } → the Card; the client is back on the
//   project value.
export const addException = (body) => post(`${B}/exception/`, body);
export const removeException = (body) => post(`${B}/exception/remove/`, body);

// ─── The list and the history ─────────────────────────────────────────────────
// GET list/?filter=missing|set|asked|all&page=&page_size=
//   → { rows: [{ project_id, name, property_type_label, city, ideal_cpl, set_by, set_at,
//               clients, exceptions, asked: bool, in_scope: bool }],
//       pagination: { page, pages, total, has_prev, has_next, ... },
//       counts: { missing, set, asked, all } }
export const listProjects = (params) => api(`${B}/list/${qs(params)}`);
// GET history/?project_id= → { rows: [{ at, by, action, scope, client_name | null,
//   previous_cpl, ideal_cpl, note, reason }] }   action: set | changed | skipped |
//   exception_added | exception_removed; scope: project | client
export const projectHistory = (projectId) => api(`${B}/history/${qs({ project_id: projectId })}`);

// ─── "Ask for ideal CPL" ──────────────────────────────────────────────────────
// Roles admin, campaign_manager, coordination; others 403.
// POST request/ { project_id, client_id?, campaign_id?, launch_id?, note? } →
//   { request: { id, project_id, project_name, asked_by, asked_at, also_asked_by: [names], status },
//     already: bool,                      // somebody had asked; this person was added to the ask
//     message: "Request sent to <names>." | "Already asked by Anurag at 3:10 pm. We'll tell you too.",
//     assignees: [names],                 // who gets the task
//     can_set: bool,                      // this person can set it themselves
//     ideal_cpl: { value, ... } | null }  // the project already has one: nothing was created
export const askIdealCpl = (body) => post(`${B}/request/`, body);
// GET requests/?status=open|done|all → { rows: [{ id, project_id, project_name, client_name,
//   asked_by, asked_at, note, status, also_asked_by }] }
export const listRequests = (status = "open") => api(`${B}/requests/${qs({ status })}`);

// GET status/?project_id=&client_id= (any staff role) →
//   { ideal_cpl: { value, source: "project" | "client_exception" } | null,
//     request: { id, asked_by, asked_at } | null,
//     can_ask: bool, can_set: bool, assignees: [first names] }
// The one call the Campaigns page, CPL alert rules, the Launch forms and Campaign detail make
// to decide whether to show the "Ask for ideal CPL" button. Pages with many rows go through
// stores/idealCplStatus.js, which asks once per project and shares the answer.
export const idealCplStatus = (projectId, clientId) =>
  api(`${B}/status/${qs({ project_id: projectId, client_id: clientId })}`);
