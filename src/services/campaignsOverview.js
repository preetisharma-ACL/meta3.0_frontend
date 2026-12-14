import { api } from "../api/api";

// ─── Campaigns dashboard (backend apps/campaigns, /api/campaigns/overview/) ──
// Alok, 14 Dec 2026: show campaigns client-wise and project-wise with the last 30 days loaded,
// instead of a flat list of 18,679. Every number here is worked out in the database; the page
// never downloads campaigns to add them up, which is what made the old one slow.
//
// Every call 404s while CAMPAIGNS_OVERVIEW_ENABLED is off in /etc/meta3/.env. The page reads
// that 404 as "not switched on yet" and shows the old flat list instead, so there is no second
// switch to keep in step on this side.

const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v != null && v !== "" && p.set(k, v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

const get = (path, params) => api(`/campaigns/overview/${path}${qs(params)}`);

export const overviewSummary = (params) => get("summary/", params);
export const overviewClients = (params) => get("clients/", params);
export const overviewClient = (nomenId, params) => get(`clients/${nomenId}/`, params);
export const overviewProjects = (params) => get("projects/", params);
export const overviewProjectCampaigns = (projectId, params) =>
  get(`projects/${projectId}/campaigns/`, params);
export const overviewManagers = (params) => get("managers/", params);
export const overviewHighlights = (params) => get("highlights/", params);

// Its own call because it is the one slow block: each balance walks back through the client's
// payment months, so the rows arrive first and this column fills in when it lands.
export const overviewBalances = (clientNomenIds, params) =>
  get("balances/", { ...params, clients: clientNomenIds.join(",") });

// A 404 from any of these means the dashboard is switched off, not that something is broken.
export const isSwitchedOff = (err) =>
  err?.status === 404 || /switched off/i.test(String(err?.message ?? ""));
