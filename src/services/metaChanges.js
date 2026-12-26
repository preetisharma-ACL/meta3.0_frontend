import { api } from "../api/api";

// ─── Changes to Meta: the stop button and the record of approved changes ─────
// (backend apps/campaigns/meta_change_views.py, admin only; Alok, 26 Dec 2026)

const unwrap = (res) => {
  if (!res) throw new Error("Session expired — please sign in again.");
  return res?.data ?? res;
};

// GET /campaigns/admin/meta-changes/ →
//   { on, server_on, stopped, stopped_text, every_account,
//     accounts: [{ id, meta_account_id, name, people_only }],
//     history: [{ stopped, by, at, reason }] }
export const fetchMetaChanges = async () => unwrap(await api("/campaigns/admin/meta-changes/", { method: "GET" }));

// stop: true needs nothing else. stop: false needs a reason of five characters.
export const setMetaStop = async (stop, reason) =>
  unwrap(await api("/campaigns/admin/meta-changes/", { method: "POST", body: JSON.stringify(reason ? { stop, reason } : { stop }) }));

// GET /campaigns/admin/ad-accounts/<id>/approved-changes/?page= →
//   { rows: [{ id, at, approved_by, what, object_id, added, before, after, state, state_text, error }], total, page, page_size }
export const fetchApprovedChanges = async (accountId, page = 1) =>
  unwrap(await api(`/campaigns/admin/ad-accounts/${accountId}/approved-changes/?page=${page}`, { method: "GET" }));

const KEY_WORDS = {
  status: "Status", daily_budget: "Daily budget", lifetime_budget: "Lifetime budget", bid_amount: "Bid", name: "Name",
  targeting: "Audience", creative: "Ad text or creative", start_time: "Start", end_time: "End", bid_strategy: "Bid strategy",
  objective: "Objective", optimization_goal: "Goal",
};
const ADDED_WORDS = {
  campaigns: "New campaign", adsets: "New ad set", ads: "New ad", adcreatives: "New creative", adimages: "Image uploaded",
  advideos: "Video uploaded", leadgen_forms: "New lead form", subscribed_apps: "Page connected for leads",
};
const MONEY = ["daily_budget", "lifetime_budget", "bid_amount"];

const valueText = (key, v) => {
  if (v === undefined || v === null || v === "") return "none";
  if (MONEY.includes(key)) return `₹${Number(v).toLocaleString("en-IN")}`;
  if (key === "status") return String(v) === "ACTIVE" ? "On" : String(v) === "PAUSED" ? "Paused" : String(v).toLowerCase();
  if (typeof v === "object") return key === "targeting" ? "changed (open to compare)" : "changed";
  return String(v);
};

// One line per changed value: [{ label, from, to, open }]. A new item has no "from".
export const changeLines = (row) => {
  const added = !!row?.added;
  return Object.keys(row?.after || {})
    .filter((k) => KEY_WORDS[k] && !(added && k === "name"))
    .map((k) => {
      const before = row.before?.[k];
      const after = row.after[k];
      const big = typeof after === "object" && after !== null;
      return {
        label: KEY_WORDS[k],
        from: added ? null : valueText(k, before),
        to: valueText(k, after),
        detail: big ? { before: before ?? null, after } : null,
      };
    });
};
export const addedWord = (row) => (row?.added ? ADDED_WORDS[row.added] || `Added: ${row.added}` : "");
