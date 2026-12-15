import { api } from "../api/api";

// ─── Ideal CPL setup (backend apps/cplsetup, /api/automation/cpl-setup/) ─────
// Automation skips every campaign whose client + project has no ideal CPL, and
// on 9 Dec 2026 that was 145 of 146 pairs. This is the screen that clears that,
// one project at a time. Admin, coordination and the CMs listed in
// CPL_SETUP_USERS; everyone else gets 403 and never sees the menu item.

const post = (url, body) => api(url, { method: "POST", body: JSON.stringify(body ?? {}) });
const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v != null && v !== "" && p.set(k, v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const nextCard = () => api("/automation/cpl-setup/next/");
// The counter alone, for the menu badge. Unlike next/ it takes no card away from anybody.
export const cplProgress = () => api("/automation/cpl-setup/progress/");
export const getCard = (clientId, projectId) =>
  api(`/automation/cpl-setup/card/${qs({ client_id: clientId, project_id: projectId })}`);
export const saveIdealCpl = (body) => post("/automation/cpl-setup/save/", body);
export const skipPair = (body) => post("/automation/cpl-setup/skip/", body);
export const listPairs = (params) => api(`/automation/cpl-setup/list/${qs(params)}`);
export const pairHistory = (clientId, projectId) =>
  api(`/automation/cpl-setup/history/${qs({ client_id: clientId, project_id: projectId })}`);
