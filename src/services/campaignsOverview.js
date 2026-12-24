import { api } from "../api/api";
import { preReraOf } from "../components/prerera/preReraLogic.js";

// ─── Campaigns dashboard (backend apps/campaigns, /api/campaigns/overview/) ──
// Alok, 14 Dec 2026: show campaigns client-wise and project-wise with the last 30 days loaded,
// instead of a flat list of 18,679. Every number here is worked out in the database; the page
// never downloads campaigns to add them up, which is what made the old one slow.
//
// While CAMPAIGNS_OVERVIEW_ENABLED is off in /etc/meta3/.env every call answers 404 with the
// code "feature_off". The page reads that as "not switched on yet" and shows the old flat list
// instead, so there is no second switch to keep in step on this side.
//
// "Just me" and "view as a team member" need nothing here: api() adds the switcher's params to
// every GET a campaign manager makes.

const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v != null && v !== "" && p.set(k, v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

// After a pause, resume, budget change or move, the next read of each distinct request (the
// same endpoint, range, page and filters) asks the server to rebuild its ten-minute numbers
// (?refresh=1) instead of showing the page as it was before the action. Each asks once per
// action; after ten minutes the server's copy has expired on its own and nothing needs asking.
// `stale` goes with it: a token that stands for that action, the same on every request it
// causes. The server uses it to rebuild a list's Premium order once for the action, not once
// for every page of the list that is opened afterwards.
const TEN_MINUTES = 10 * 60 * 1000;
let staleAt = 0;
const askedAt = new Map();
export const markStale = () => { staleAt = Date.now(); };
const fresh = (path, params = {}) => {
  if (!staleAt || Date.now() - staleAt > TEN_MINUTES) return params;
  const key = path + qs(params);
  if ((askedAt.get(key) ?? 0) >= staleAt) return params;
  if (askedAt.size > 500) askedAt.clear();
  askedAt.set(key, Date.now());
  return { ...params, refresh: 1, stale: staleAt.toString(36) };
};

const get = (path, params) => api(`/campaigns/overview/${path}${qs(fresh(path, params))}`);

export const overviewSummary = (params) => get("summary/", params);
export const overviewClients = (params) => get("clients/", params);
export const overviewClient = (nomenId, params) => get(`clients/${nomenId}/`, params);
export const overviewProjects = (params) => get("projects/", params);
export const overviewProjectCampaigns = (projectId, params) =>
  get(`projects/${projectId}/campaigns/`, params);
export const overviewManagers = (params) => get("managers/", params);
export const overviewHighlights = (params) => get("highlights/", params);

// Balances are the one slow block (about 0.2 s a client, from our own billing tables), so the
// rows arrive first and this column fills in. Twelve clients a call.
export const overviewBalances = (clientNomenIds) =>
  api(`/campaigns/overview/balances/${qs({ clients: clientNomenIds.join(",") })}`);
// The next twelve clients whose balance is not known yet; meta.remaining says how many are left.
export const overviewBalancesMissing = () => api(`/campaigns/overview/balances/?missing=1`);

// The All campaigns tab: one server-side page of the flat list, for the dashboard's range.
// `q` searches campaign name and Meta id, project and client. `started` (today … lastMonth),
// `ad_account` and `client_nomen_id` are its three filters. `sort` is spend | leads | cpl |
// premium_spend | premium_cpl | name | client | project | account | status | start | stop | id,
// with a leading "-" to turn it round. pages/admin/campaigns/allCampaignsLogic.js builds these.
export const fetchCampaignPage = (params) => api(`/campaigns/${qs(fresh("list", params))}`);

// What the tab's Client and Ad account drop-downs offer: the ones with a campaign in the range,
// among the campaigns this login can see (a campaign manager gets their own clients only).
export const overviewFilterOptions = (params) => get("filters/", params);

// Only the switch itself. Any other 404 (a client outside your list, a project that is gone)
// is a real "not found" and must not send the whole page back to the old list.
export const isSwitchedOff = (err) => err?.code === "feature_off";

// The range part of the URL, so a link into or out of a drill-down keeps the dates (and, with
// rangeQuery, the pre-RERA filter: the drill-down's own list has the same one).
export const rangeOf = (sp) =>
  sp.from || sp.to ? { from: sp.from, to: sp.to } : { range: sp.range || undefined };
export const rangeQuery = (sp, extra = {}) => qs({ ...rangeOf(sp), pre_rera: preReraOf(sp), ...extra });

const DAY = { day: "numeric", month: "short" };
export const dayLabel = (iso) => {
  if (!iso) return "";
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00`);
  return isNaN(d) ? "" : d.toLocaleDateString("en-IN", DAY);
};
export const timeLabel = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const sameDay = d.toDateString() === new Date().toDateString();
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  return sameDay ? time : `${d.toLocaleDateString("en-IN", DAY)}, ${time}`;
};
