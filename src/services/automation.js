import { api } from "../api/api";

// ─── Automation (backend apps/brain, /api/automation/) ───────────────────────
// The section Alok named "Automation" (5 Dec 2026). Every Meta write the system
// makes goes through the same meta_writes path and CampaignActionLog as a
// person's write, so undo works the same way.

const post = (url, body) => api(url, { method: "POST", body: JSON.stringify(body ?? {}) });
const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v != null && v !== "" && p.set(k, v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const automationSummary = () => api("/automation/summary/");
export const listApprovals = () => api("/automation/approvals/");
export const decideAction = (id, approve, note) => post(`/automation/actions/${id}/decide/`, { approve, note });
export const undoAction = (id) => post(`/automation/actions/${id}/undo/`);
export const automationLog = (params) => api(`/automation/log/${qs(params)}`);
export const automationRuns = () => api("/automation/runs/");
export const listRules = () => api("/automation/rules/");
export const createRule = (body) => post("/automation/rules/", body);
export const updateRule = (id, body) => api(`/automation/rules/${id}/`, { method: "PATCH", body: JSON.stringify(body) });
export const deleteRule = (id) => api(`/automation/rules/${id}/`, { method: "DELETE" });
export const simulateRule = (body) => post("/automation/rules/simulate/", body);
export const listSuggestions = (status = "pending") => api(`/automation/suggestions/${qs({ status })}`);
export const decideSuggestion = (id, approve) => post(`/automation/suggestions/${id}/decide/`, { approve });
export const getSwitches = () => api("/automation/switches/");
export const setGlobalSwitches = (body) => api("/automation/switches/", { method: "PUT", body: JSON.stringify(body) });
export const setOverride = (body) => post("/automation/switches/", body);
export const deleteOverride = (id) => api(`/automation/switches/${id}/`, { method: "DELETE" });
