import { api } from "../api/api";
import { scopeQuery, applyMeta } from "../stores/cmScope";

// ─── Worklog service layer (tasks + complaints + activity) ────────────────────
// Wires the Client Workspace surfaces to the live backend under /api/worklog/.
// All endpoints return the standard { success, message, data, meta } envelope
// (api() already unwraps errors + success:false). This layer maps snake_case ↔
// camelCase so the SolidJS pages only ever deal with camelCase.
//
// Two DIFFERENT axes — deliberately not conflated:
//   • My Work  ?view=own|all  — a PERSONAL axis (mine vs everyone's). own = items
//     assigned to / owned by ME; all = the whole team (senior roles only). This
//     is independent of the CM switch-mode scope, so my-work does NOT thread
//     scopeQuery.
//   • List views ?scope=own — the CLIENT axis, identical to the dashboard's
//     "Just me" filter everywhere else. The complaints/tasks lists thread
//     scopeQuery({ supportsOwn: true }) so the same SwitchModeDropdown narrows a
//     Tier-1 lead to their own clients (and carries as_team_member_id in the
//     admin/lead view-as combos). Admin sees all regardless.
//
// BASE_URL already ends in /api, so every path here starts at /worklog/…

// ── Normalizers (server snake_case → UI camelCase) ────────────────────────────

// My Work queue item — the pre-sorted unified task+complaint row.
// NOTE: my-work returns client_nomen as the INTEGER nomen_id and
// client_nomen_name as the display name — the workspace route + worklog
// endpoints require that integer (a name 404s activity / 500s complaints).
//
// Budget control (Step 2g) adds the B1–B4 task kinds. Those rows additionally carry
//   kind: "overspend" | "overspend_repeat" | "funds_short" | "no_allowed_budget"
//         ("" or "task" for a manual task), payload: {...} (see TASK_PAYLOADS below),
//   actions: [str], needs_reason: bool, overdue_at: iso|null, urgent: bool,
//   closed_reason: str, client_nomen may be null.
// The row type (task vs complaint) and the task kind are kept apart here: `kind`
// stays "task" | "complaint" for every filter that already reads it, and the
// budget-control kind sits in `taskKind` (read from task_kind when the server
// sends both, else from kind itself).
export const BUDGET_TASK_KINDS = new Set(["overspend", "overspend_repeat", "funds_short", "no_allowed_budget"]);
const normalizeWorkItem = (r = {}) => {
  const rawKind = r.kind ?? "task";
  const taskKind = r.task_kind ?? (rawKind !== "task" && rawKind !== "complaint" ? rawKind : "");
  return {
    kind: rawKind === "complaint" ? "complaint" : "task", // "task" | "complaint"
    taskKind: taskKind || "", // "" for a manual task; a B-kind for budget control
    id: r.id,
    title: r.title ?? "",
    clientNomen: r.client_nomen ?? null,
    clientNomenName: r.client_nomen_name ?? null,
    status: r.status ?? null,
    level: r.level ?? null, // priority (task) / severity (complaint)
    assigneeEmail: r.assignee_email ?? null,
    dueDate: r.due_date ?? null,
    overdue: !!r.overdue,
    fromComplaint: r.from_complaint ?? null, // task → complaint it resolves
    category: r.category ?? null, // complaints only
    urgency: r.urgency ?? null,
    createdAt: r.created_at ?? null,
    // Budget control (Step 2g); absent on manual tasks and complaints.
    payload: r.payload && typeof r.payload === "object" ? r.payload : null,
    actions: Array.isArray(r.actions) ? r.actions : [],
    needsReason: !!r.needs_reason,
    overdueAt: r.overdue_at ?? null,
    urgent: !!r.urgent,
    closedReason: r.closed_reason ?? "",
    description: r.description ?? "",
  };
};

// Activity timeline entry — merged campaign/task/complaint feed.
const normalizeActivityEntry = (r = {}) => ({
  node: r.node, // "green" | "gold" | "clay"
  kind: r.kind, // campaign_paused | task | complaint_raised | complaint_resolved | …
  timestamp: r.timestamp ?? null,
  title: r.title ?? "",
  actor: r.actor ?? null,
  refType: r.ref_type ?? null, // "campaign" | "task" | "complaint"
  refId: r.ref_id ?? null,
  meta: r.meta ?? {},
});

// A complaint.
const normalizeComplaint = (r = {}) => ({
  id: r.id,
  clientNomen: r.client_nomen ?? null,
  clientNomenName: r.client_nomen_name ?? null,
  title: r.title ?? "",
  description: r.description ?? "",
  category: r.category ?? null, // lead_quality | delivery | billing | communication | other
  severity: r.severity ?? null, // low | medium | high | critical
  status: r.status ?? null, // open | in_progress | resolved | closed
  owner: r.owner ?? null,
  raisedBy: r.raised_by ?? null,
  project: r.project ?? null,
  slaDue: r.sla_due ?? null,
  resolvedAt: r.resolved_at ?? null,
  resolution: r.resolution ?? null,
  openTaskCount: r.open_task_count ?? 0,
  createdAt: r.created_at ?? null,
  updatedAt: r.updated_at ?? null,
});

// A task.
const normalizeTask = (r = {}) => ({
  id: r.id,
  clientNomen: r.client_nomen ?? null,
  clientNomenName: r.client_nomen_name ?? null,
  title: r.title ?? "",
  description: r.description ?? "",
  assignedTo: r.assigned_to ?? null,
  assignedBy: r.assigned_by ?? null,
  priority: r.priority ?? null, // low | medium | high | urgent
  status: r.status ?? null, // open | in_progress | done | …
  project: r.project ?? null,
  campaign: r.campaign ?? null,
  dueDate: r.due_date ?? null,
  completedAt: r.completed_at ?? null,
  sourceComplaint: r.source_complaint ?? null,
  createdAt: r.created_at ?? null,
  updatedAt: r.updated_at ?? null,
});

// Tolerate either a bare array or a paginated { results: [...] } in data.
const rowsOf = (res) =>
  Array.isArray(res?.data)
    ? res.data
    : Array.isArray(res?.data?.results)
      ? res.data.results
      : [];

// Strip undefined keys so we only send what the caller provided (the server
// owns/stamps the rest — assigned_by, raised_by, etc.).
const prune = (obj) => {
  const out = { ...obj };
  Object.keys(out).forEach((k) => out[k] === undefined && delete out[k]);
  return out;
};

// ═══════════════════════════════════════════════════════════════════════════
// 1. My Work — unified task+complaint queue (pre-sorted, most urgent first)
// ═══════════════════════════════════════════════════════════════════════════
// view: "own" (default) | "all" | "assigned_by_me". Returns:
//   { items: [...camelCase], meta: { view, total, taskCount, complaintCount,
//                                     overdueCount } }
// The backend already sorts by urgency — callers MUST NOT re-sort.
//   • own            — items assigned to / owned by me.
//   • all            — the whole team's open items (senior roles only).
//   • assigned_by_me — tasks I created for someone else (I'm assigned_by, not the
//                      assignee). REQUIRES backend support for this view value;
//                      an unknown value falls back to the backend's own default.
const MY_WORK_VIEWS = new Set(["own", "all", "assigned_by_me"]);
export const fetchMyWork = async ({ view = "own" } = {}) => {
  const v = MY_WORK_VIEWS.has(view) ? view : "own";
  const res = await api(`/worklog/my-work/?view=${v}`, { method: "GET" });
  applyMeta(res?.meta);
  const m = res?.meta ?? {};
  return {
    items: rowsOf(res).map(normalizeWorkItem),
    meta: {
      view: m.view ?? v,
      total: m.total ?? 0,
      taskCount: m.task_count ?? 0,
      complaintCount: m.complaint_count ?? 0,
      overdueCount: m.overdue_count ?? 0,
    },
  };
};

// ═══════════════════════════════════════════════════════════════════════════
// 1b. Budget control task buttons (Step 2g)
// ═══════════════════════════════════════════════════════════════════════════
// POST /worklog/tasks/<id>/action/  body { action, reason?, note? } → { task: row }
//   action: "okay" (B1; a reason of 20+ characters when the row's needs_reason is
//   set), "reviewed" (B2; optional note), "undo" (admin; B1/B3), "apply" (a
//   switched-off account's suggested change), "put_back" (B1 after an approved
//   budget request). 422 reason_required when the reason is too short; 403 when
//   the caller is neither the owner nor an admin. The row comes back normalized.
//   "request_budget" and "pay" are not sent here: they open the request modal and
//   the Fund requests checkout on the website.
//
// Payloads the cards read (TASK_PAYLOADS):
//   overspend        { client_id, client, allowed, allocated, over,
//                      changes: [{ campaign_id, name, before, after, paused, adjustment_id }],
//                      could_not: str|null, events_today, request_prefill: { client_id,
//                      budget_kind: "daily", requested_value }, put_back_available }
//   overspend_repeat { cm_id, cm, window_days, events: [{ at, client, over, cut, reason }] }
//   funds_short      { account_id, account, meta_account_id, balance, need, until: iso,
//                      topup_amount, factor, changes: [...], fund_request_id, urgent, paying_now }
//   no_allowed_budget{ clients: [{ client_id, client, live_campaigns, allocated }] }   the admin's list
//                    { cm_id, cm, clients: [{ client_id, client, client_nomen_id, live_campaigns,
//                      allocated, requested }] }   a campaign manager's own list (16 Dec); actions
//                      ["request_budget"]: the card asks an admin per client through the request flow
export const taskAction = async (id, { action, reason, note } = {}) => {
  const res = await api(`/worklog/tasks/${id}/action/`, {
    method: "POST",
    body: JSON.stringify(prune({ action, reason, note })),
  });
  if (!res) throw new Error("Session expired — please sign in again.");
  const row = res?.data?.task ?? res?.data ?? null;
  return row ? normalizeWorkItem(row) : null;
};

// ═══════════════════════════════════════════════════════════════════════════
// 2a. Per-client Activity timeline (newest-first merged feed)
// ═══════════════════════════════════════════════════════════════════════════
//   { entries: [...camelCase], meta: { greenCount, goldCount, clayCount, total } }
export const fetchClientActivity = async (nomenId, { limit = 100 } = {}) => {
  const res = await api(
    `/worklog/clients/${nomenId}/activity/?limit=${limit}`,
    { method: "GET" },
  );
  applyMeta(res?.meta);
  const m = res?.meta ?? {};
  return {
    entries: rowsOf(res).map(normalizeActivityEntry),
    meta: {
      greenCount: m.green_count ?? 0,
      goldCount: m.gold_count ?? 0,
      clayCount: m.clay_count ?? 0,
      total: m.total ?? 0,
    },
  };
};

// ═══════════════════════════════════════════════════════════════════════════
// 2b. Complaints
// ═══════════════════════════════════════════════════════════════════════════

// List (scoped + paginated). Pass clientNomen for the per-client tab; omit it
// for a global list. status filter optional. scope=own + as_team_member_id are
// threaded via the shared switch-mode store.
export const fetchComplaints = async ({
  clientNomen,
  status,
  page,
  pageSize,
} = {}) => {
  let url = `/worklog/complaints/?1=1`;
  if (clientNomen != null) url += `&client_nomen=${encodeURIComponent(clientNomen)}`;
  if (status && status !== "all") url += `&status=${encodeURIComponent(status)}`;
  if (page) url += `&page=${page}`;
  if (pageSize) url += `&page_size=${pageSize}`;
  url += scopeQuery({ supportsOwn: true });

  const res = await api(url, { method: "GET" });
  applyMeta(res?.meta);
  return {
    complaints: rowsOf(res).map(normalizeComplaint),
    pagination: res?.meta?.pagination ?? null,
  };
};

export const fetchComplaint = async (id) => {
  const res = await api(`/worklog/complaints/${id}/`, { method: "GET" });
  applyMeta(res?.meta);
  return res?.data ? normalizeComplaint(res.data) : null;
};

// Create — the "Log complaint" modal. raised_by is stamped server-side; do NOT
// send it. body = { clientNomen, title, description, category, severity,
//                   project?, slaDue? }
export const createComplaint = async (body = {}) => {
  const payload = prune({
    client_nomen: body.clientNomen,
    title: body.title,
    description: body.description,
    category: body.category,
    severity: body.severity,
    project: body.project,
    sla_due: body.slaDue,
  });
  const res = await api(`/worklog/complaints/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return res?.data ? normalizeComplaint(res.data) : null;
};

// Partial update — status / owner / severity / category / slaDue.
export const updateComplaint = async (id, changes = {}) => {
  const payload = prune({
    status: changes.status,
    owner: changes.owner,
    severity: changes.severity,
    category: changes.category,
    sla_due: changes.slaDue,
    title: changes.title,
    description: changes.description,
  });
  const res = await api(`/worklog/complaints/${id}/`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  return res?.data ? normalizeComplaint(res.data) : null;
};

// Resolve action — body { resolution }.
export const resolveComplaint = async (id, resolution) => {
  const res = await api(`/worklog/complaints/${id}/resolve/`, {
    method: "POST",
    body: JSON.stringify({ resolution }),
  });
  return res?.data ? normalizeComplaint(res.data) : null;
};

// ═══════════════════════════════════════════════════════════════════════════
// 2d. Assignable users (Assign-task "Assign to" dropdown)
// ═══════════════════════════════════════════════════════════════════════════
// GET /worklog/assignable-users/ → all active campaign managers plus the
// requesting user (is_self:true, so "assign to me" always works). The value the
// task submit needs is user_id (Task.assigned_to expects the integer FK); name
// falls back to email when no display name is set.
export const fetchAssignableUsers = async () => {
  const res = await api(`/worklog/assignable-users/`, { method: "GET" });
  const rows = Array.isArray(res?.data) ? res.data : [];
  return rows
    .map((u) => ({
      userId: u.user_id ?? null,
      email: u.email ?? "",
      name: u.name || u.email || (u.user_id != null ? `User #${u.user_id}` : ""),
      role: u.role ?? null,
      isSelf: !!u.is_self,
    }))
    .filter((u) => u.userId != null);
};

// ═══════════════════════════════════════════════════════════════════════════
// 2c. Tasks
// ═══════════════════════════════════════════════════════════════════════════

export const fetchTasks = async ({
  clientNomen,
  status,
  priority,
  assignedTo,
  page,
  pageSize,
} = {}) => {
  let url = `/worklog/tasks/?1=1`;
  if (clientNomen != null) url += `&client_nomen=${encodeURIComponent(clientNomen)}`;
  if (status && status !== "all") url += `&status=${encodeURIComponent(status)}`;
  if (priority && priority !== "all") url += `&priority=${encodeURIComponent(priority)}`;
  if (assignedTo) url += `&assigned_to=${encodeURIComponent(assignedTo)}`;
  if (page) url += `&page=${page}`;
  if (pageSize) url += `&page_size=${pageSize}`;
  url += scopeQuery({ supportsOwn: true });

  const res = await api(url, { method: "GET" });
  applyMeta(res?.meta);
  return {
    tasks: rowsOf(res).map(normalizeTask),
    pagination: res?.meta?.pagination ?? null,
  };
};

export const fetchTask = async (id) => {
  const res = await api(`/worklog/tasks/${id}/`, { method: "GET" });
  applyMeta(res?.meta);
  return res?.data ? normalizeTask(res.data) : null;
};

// Create — the "assign task" modal. assigned_by is stamped server-side; do NOT
// send it. Set sourceComplaint when the task resolves a complaint. body =
//   { clientNomen, title, description, assignedTo, priority, project?,
//     campaign?, dueDate?, sourceComplaint? }
export const createTask = async (body = {}) => {
  const payload = prune({
    client_nomen: body.clientNomen,
    title: body.title,
    description: body.description,
    assigned_to: body.assignedTo,
    priority: body.priority,
    project: body.project,
    campaign: body.campaign,
    due_date: body.dueDate,
    source_complaint: body.sourceComplaint,
  });
  const res = await api(`/worklog/tasks/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return res?.data ? normalizeTask(res.data) : null;
};

// Partial update — status → done auto-stamps completed_at server-side.
export const updateTask = async (id, changes = {}) => {
  const payload = prune({
    status: changes.status,
    priority: changes.priority,
    assigned_to: changes.assignedTo,
    due_date: changes.dueDate,
    title: changes.title,
    description: changes.description,
  });
  const res = await api(`/worklog/tasks/${id}/`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  return res?.data ? normalizeTask(res.data) : null;
};

// ═══════════════════════════════════════════════════════════════════════════
// 3. My Work Tasks (Batch 3 item 2 — MY_WORK_TASKS_ENABLED)
// ═══════════════════════════════════════════════════════════════════════════

// GET /worklog/my-work/?filter=open|overdue|mine|ai|resolved|not_required
//   &cm=<id>&group_limit=5|all&q=
// Returns { enabled, scope, headline, chips, groups, footer, team?, noisy? }
export const fetchMyWorkTasks = async (params = {}) => {
  let url = `/worklog/my-work/?1=1`;
  if (params.filter) url += `&filter=${encodeURIComponent(params.filter)}`;
  if (params.cm) url += `&cm=${encodeURIComponent(params.cm)}`;
  if (params.group_limit) url += `&group_limit=${encodeURIComponent(params.group_limit)}`;
  if (params.q) url += `&q=${encodeURIComponent(params.q)}`;
  const res = await api(url, { method: "GET" });
  applyMeta(res?.meta);
  return res?.data ?? res ?? null;
};

// PATCH /worklog/tasks/<id>/status/  { status, reason?, note? }
export const setTaskStatus = async (id, status, reason, note) => {
  const res = await api(`/worklog/tasks/${id}/status/`, {
    method: "PATCH",
    body: JSON.stringify(prune({ status, reason, note })),
  });
  return res?.data ?? null;
};

// POST /worklog/tasks/<id>/approve/  { params? }
export const approveTask = async (id, params) => {
  const res = await api(`/worklog/tasks/${id}/approve/`, {
    method: "POST",
    body: JSON.stringify(params ? { params } : {}),
  });
  return res?.data ?? null;
};

// POST /worklog/tasks/<id>/undo/
export const undoTask = async (id) => {
  const res = await api(`/worklog/tasks/${id}/undo/`, { method: "POST", body: JSON.stringify({}) });
  return res?.data ?? null;
};

// POST /worklog/tasks/<id>/note/  { text }
export const addNote = async (id, text) => {
  const res = await api(`/worklog/tasks/${id}/note/`, {
    method: "POST",
    body: JSON.stringify({ text }),
  });
  return res?.data ?? null;
};

// POST /worklog/tasks/<id>/reassign/  { user_id }
export const reassignTask = async (id, userId) => {
  const res = await api(`/worklog/tasks/${id}/reassign/`, {
    method: "POST",
    body: JSON.stringify({ user_id: userId }),
  });
  return res?.data ?? null;
};

// GET /worklog/tasks/<id>/  — full detail with events, suggestion, ai_fix, history
export const fetchTaskDetail = async (id) => {
  const res = await api(`/worklog/tasks/${id}/`, { method: "GET" });
  applyMeta(res?.meta);
  return res?.data ?? null;
};
