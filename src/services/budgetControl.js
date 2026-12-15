import { api } from "../api/api";

// ─── Budget control (Step 2g; backend apps/automation budget_control) ─────────
// The hourly job keeps every client inside its allowed daily budget (Pass B),
// stretches an ad account's prepaid balance until the next top-up (Pass C) and
// puts budgets back once money lands (Pass A). This file is the website's only
// door to it: the log, Undo, Apply, Run now, Put cut budgets back, and the two
// per-ad-account settings (auto-adjust, top-up time). Paths start at /api, which
// BASE_URL already ends in.
//
// api() returns the { success, data, meta } envelope, or undefined on an auth
// bail (it soft-logs out). Every reader here hands back res.data.

const unwrap = (res) => {
  if (!res) throw new Error("Session expired — please sign in again.");
  return res?.data ?? res;
};

const qs = (params) => {
  const parts = Object.entries(params)
    .filter(([, v]) => v != null && v !== "" && v !== "all")
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
  return parts.length ? `?${parts.join("&")}` : "";
};

// 1. The log.
// GET /automation/budget-control/?page=&page_size=&kind=&cm=&client_id=
//   admin, coordination, accounts: every client; a campaign manager: own clients.
// data = {
//   mode: "off" | "dry_run" | "live", last_run_at: iso|null, next_run_at: iso|null,
//   writes_enabled: bool, rows: [Row], total, page, page_size }
// Row = {
//   id, run_id, at: iso, kind: "overspend"|"funds"|"restore"|"undo"|"apply",
//   client, client_id|null, account, account_id|null, campaign_id|null, campaign_name,
//   before_budget: "1234.00"|null, after_budget: "900.00"|null,
//   before_status: "active"|"paused"|null, after_status: ...,
//   adsets: [{ id, before, after }] (ABO) | [],
//   why: str (plain English), who: "Budget control" | a person's name,
//   result: "done"|"dry_run"|"blocked"|"failed"|"skipped", error: str|null,
//   can_undo: bool, can_apply: bool, undone_at: iso|null, restored_at: iso|null }
export const fetchBudgetControlLog = async ({ page = 1, pageSize = 25, kind, cm, clientId } = {}) => {
  const res = await api(
    `/automation/budget-control/${qs({ page, page_size: pageSize, kind, cm, client_id: clientId })}`,
    { method: "GET" },
  );
  return unwrap(res);
};

// 2. Undo one change (admin; 24 h). POST /automation/budget-control/<id>/undo/ → { row }
//   409 too_late after 24 h, 409 already_undone.
export const undoAdjustment = async (adjustmentId) => {
  const res = await api(`/automation/budget-control/${adjustmentId}/undo/`, { method: "POST", body: "{}" });
  return unwrap(res);
};

// 3. Apply a suggested change by hand (admin, or the CM of that client): rows of a
//   switched-off account, or today's dry-run rows. POST .../<id>/apply/ → { row }
export const applyAdjustment = async (adjustmentId) => {
  const res = await api(`/automation/budget-control/${adjustmentId}/apply/`, { method: "POST", body: "{}" });
  return unwrap(res);
};

// 4. Run the hourly job once now (admin; it respects the mode).
// POST /automation/budget-control/run/ →
//   { run_id, mode,
//     overspend: { clients, campaigns, rupees_cut, paused, could_not },
//     funds: { accounts, campaigns, rupees_topup, paused },
//     restore: { campaigns }, skipped: [{ what, why }], rows: [Row] }
export const runBudgetControl = async () => {
  const res = await api(`/automation/budget-control/run/`, { method: "POST", body: "{}" });
  return unwrap(res);
};

// 5. Put cut budgets back after an approved budget request (admin, or that
//   client's CM). POST /automation/budget-control/put-back/ { client_id } →
//   { restored: [Row], left_cut: [{ campaign_id, name, budget }] }
export const putBackBudgets = async (clientId) => {
  const res = await api(`/automation/budget-control/put-back/`, {
    method: "POST",
    body: JSON.stringify({ client_id: clientId }),
  });
  return unwrap(res);
};

// 6. The two per-account settings (admin).
// PATCH /campaigns/admin/ad-accounts/<id>/budget-control/
//   body { auto_adjust_budgets?: bool, reason?: str, next_topup_time?: "HH:MM"|null }
//   422 reason_required when switching auto-adjust OFF without a reason (≥ 5 chars).
//   → the ad-account row, with auto_adjust_budgets, next_topup_time, available_balance,
//     is_prepay_account, balance_synced_at, live_daily_budget.
export const patchAdAccountBudgetControl = async (accountId, body) => {
  const res = await api(`/campaigns/admin/ad-accounts/${accountId}/budget-control/`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  return unwrap(res);
};

// ─── "Stop it at the door": reading the 422 ──────────────────────────────────
// The budget write, its preview, the bulk budget endpoint and the launch checks
// refuse a change that takes a client over its allowed daily budget with
//   HTTP 422 { error: "over_allowed_budget", message: "This takes <client> to
//   ₹X/day, over its allowed ₹Y/day. Lower another campaign first, or request
//   more budget.", allowed, would_be, request_prefill: { client_id,
//   budget_kind: "daily", requested_value } }
// The body may sit at the top level or inside the usual envelope (data / error /
// detail), so this looks in each place. Returns null when the error is anything
// else, so callers fall through to their usual handling.
const OVER_CODE = "over_allowed_budget";
export const overAllowedBudget = (err) => {
  if (!err) return null;
  const candidates = [err.data, err.data?.error, err.data?.data, err.data?.detail, err.fields, err];
  const hit = candidates.find(
    (o) => o && typeof o === "object" && (o.error === OVER_CODE || o.code === OVER_CODE),
  );
  const coded = err.code === OVER_CODE || err.data?.error === OVER_CODE;
  if (!hit && !coded) return null;
  const o = hit || err.data || {};
  const prefill =
    o.request_prefill ?? err.data?.request_prefill ?? err.data?.error?.request_prefill ?? err.fields?.request_prefill ?? null;
  const message =
    (typeof o.message === "string" && o.message) ||
    (typeof o.detail === "string" && o.detail) ||
    (typeof err.data?.message === "string" && err.data.message) ||
    err.message ||
    "This change takes the client over its allowed daily budget.";
  return {
    message,
    allowed: o.allowed ?? err.data?.allowed ?? null,
    would_be: o.would_be ?? err.data?.would_be ?? null,
    request_prefill: prefill,
    // The message names the client ("This takes <client> to ₹X/day …"); the
    // request modal shows it as a subtitle when nothing better is to hand.
    client_name: (message.match(/^This takes (.+?) to ₹/) || [])[1] || null,
  };
};

// A reason long enough for the admin override (the server wants ≥ 5 characters).
export const OVERRIDE_MIN = 5;
// A reason long enough to close B1 while a B2 is open for the CM (≥ 20 characters).
export const OKAY_REASON_MIN = 20;

// ─── Words and formatting shared by the screens ───────────────────────────────
export const KIND_LABEL = {
  overspend: "Overspend",
  funds: "Funds stretch",
  restore: "Restore",
  undo: "Undo",
  apply: "Apply",
};
export const RESULT_LABEL = {
  done: "Done",
  dry_run: "Test run",
  blocked: "Blocked",
  failed: "Failed",
  skipped: "Skipped",
};
export const MODE_LABEL = { off: "off", dry_run: "dry_run", live: "live" };

export const isNum = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
// "₹1,234" (whole rupees; the log reads better without paise).
export const rupees = (v) => (isNum(v) ? `₹${Math.round(Number(v)).toLocaleString("en-IN")}` : "—");
// "14:05" from an ISO time in the browser's clock (24 h, as the headline wants).
export const clock24 = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
};
// "16 Dec, 14:05" for a row.
export const whenText = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
};
// "10:00" | "" from "HH:MM" or "HH:MM:SS".
export const hhmm = (v) => (typeof v === "string" && /^\d{1,2}:\d{2}/.test(v) ? v.slice(0, 5).padStart(5, "0") : "");
export const validHHMM = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
