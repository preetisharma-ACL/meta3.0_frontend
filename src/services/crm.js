import { api, BASE_URL } from "../api/api";

// ─── Client CRM (backend apps/crm, /api/crm/) ────────────────────────────────
// Phone and email arrive MASKED for every AAJneeti login (the server masks them;
// the full number never reaches a manager's browser). Only the client's own
// admin and sales staff get full contact details. Admin can unmask ONE lead
// with a written reason, which the server writes to the Activity Log.

const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") p.set(k, v);
  });
  const s = p.toString();
  return s ? `?${s}` : "";
};
const post = (url, body) => api(url, { method: "POST", body: JSON.stringify(body ?? {}) });
const patch = (url, body) => api(url, { method: "PATCH", body: JSON.stringify(body ?? {}) });

export const crmMeta = () => api("/crm/meta/");
export const listLeads = (params) => api(`/crm/leads/${qs(params)}`);
export const getLead = (id) => api(`/crm/leads/${id}/`);
export const saveLeadNotes = (id, notes) => patch(`/crm/leads/${id}/`, { notes });
export const setLeadStatus = (id, status, note) => post(`/crm/leads/${id}/status/`, { status, note });
export const logCall = (id, outcome, note, duration_sec) =>
  post(`/crm/leads/${id}/calls/`, { outcome, note, duration_sec });
export const addFollowUp = (id, due_at, note) => post(`/crm/leads/${id}/follow-ups/`, { due_at, note });
export const doneFollowUp = (id) => post(`/crm/follow-ups/${id}/done/`);
export const assignLead = (id, user_id) => post(`/crm/leads/${id}/assign/`, { user_id });
export const bulkAssign = (lead_ids, user_id) => post(`/crm/leads/assign/`, { lead_ids, user_id });
export const unmaskLead = (id, reason) => post(`/crm/leads/${id}/unmask/`, { reason });
export const listFollowUps = (when) => api(`/crm/follow-ups/${qs({ when })}`);
export const myCalls = (date) => api(`/crm/calls/mine/${qs({ date })}`);
export const listTeam = () => api("/crm/team/");
export const addTeamMember = (body) => post("/crm/team/", body);
export const setTeamMemberActive = (id, is_active) => patch(`/crm/team/${id}/`, { is_active });
export const leadPerformance = (params) => api(`/crm/performance/${qs(params)}`);
export const speedToCall = (params) => api(`/crm/speed-to-call/${qs(params)}`);

// ─── Growth 3: speed to lead and site visits (backend apps/growth, under /api/crm/) ──
// Speed to lead: staff see the clients they look after, a client admin their own team;
// a salesperson gets 403. Working hours: admin, the client's CM and the client admin.
export const speedReport = (params) => api(`/crm/speed/${qs(params)}`);
export const speedHours = (client) => api(`/crm/speed/settings/${qs({ client })}`);
export const saveSpeedHours = (client, body) =>
  api(`/crm/speed/settings/${qs({ client })}`, { method: "PUT", body: JSON.stringify(body ?? {}) });
// Site visits: staff read; the client admin and the salesperson whose visit it is change them.
export const listSiteVisits = (params) => api(`/crm/site-visits/${qs(params)}`);
export const getSiteVisit = (id) => api(`/crm/site-visits/${id}/`);
export const updateSiteVisit = (id, body) => patch(`/crm/site-visits/${id}/`, body);
export const siteVisitOutcome = (id, body) => post(`/crm/site-visits/${id}/outcome/`, body);
export const leadSiteVisits = (leadId) => api(`/crm/leads/${leadId}/site-visits/`);
export const scheduleSiteVisit = (leadId, body) => post(`/crm/leads/${leadId}/site-visits/`, body);
export const crmQueues = () => api("/crm/queues/");
export const clientSummary = () => api("/crm/client/summary/");
export const intakeSources = () => api("/crm/intake-sources/");
export const createIntakeSource = (body) => post("/crm/intake-sources/", body);
export const updateIntakeSource = (id, body) => patch(`/crm/intake-sources/${id}/`, body);
export const getCrmSettings = (client_id) => api(`/crm/settings/${qs({ client_id })}`);
export const saveCrmSettings = (body) => api("/crm/settings/", { method: "PUT", body: JSON.stringify(body) });
// Who downloaded leads. An admin gets every download, with whose leads were in the file, and can ask
// for one side: by = "staff" (AAJneeti) or "client" (a client's own team). A client login gets only its
// own team's downloads, and sends no `by`.
export const leadDownloads = ({ page, by } = {}) => api(`/crm/downloads/${qs({ page, by })}`);

// The server writes every download to its log (who, when, how many rows). api()
// parses JSON, so the CSV is fetched directly with the same bearer.
export const downloadLeads = async (params) => {
  const auth = JSON.parse(localStorage.getItem("auth") || "null");
  const res = await fetch(`${BASE_URL}/crm/leads/export/${qs(params)}`, {
    headers: auth?.token ? { Authorization: `Bearer ${auth.token}` } : {},
  });
  if (!res.ok) {
    let msg = "Download failed.";
    try {
      const body = await res.json();
      msg = body?.error?.message || body?.message || msg;
    } catch {}
    throw new Error(res.status === 401 ? "Session expired. Reload the page and try again." : msg);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `leads-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};
