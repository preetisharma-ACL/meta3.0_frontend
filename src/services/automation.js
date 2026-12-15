import { BASE_URL, api } from "../api/api";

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

// ─── Learning record (backend apps/learning, /api/automation/learning/) ──────
// Admin only (Alok, 12 Dec): every client's briefs and numbers sit side by side
// here, so a CM or a client's own staff must never see it. The backend returns
// 403 to everyone but the admin role; the tab is hidden from them as well.
export const learningRecords = (params) => api(`/automation/learning/records/${qs(params)}`);
export const learningRecord = (id) => api(`/automation/learning/records/${id}/`);
export const learningSummary = (params) => api(`/automation/learning/summary/${qs(params)}`);
// The export is a gzip stream, not JSON, and the API takes a bearer token rather
// than a cookie — so a plain <a href> would download a 401. Fetch it with the
// token, hand the browser a blob, and revoke the object URL afterwards.
// `params` are the screen's own filters (feature, action, from, to, client_id) and
// the export honours every one of them; exclude_ai_text: 1 leaves out the text the
// AI wrote and keeps what people typed, decided and edited, and the real outcomes.
export async function downloadLearningExport(params) {
  const auth = JSON.parse(localStorage.getItem("auth") || "null");
  const res = await fetch(`${BASE_URL}/automation/learning/export/${qs(params)}`, {
    headers: auth?.token ? { Authorization: `Bearer ${auth.token}` } : {},
  });
  if (!res.ok) {
    if (res.status === 403) throw new Error("The learning record is open to admins only.");
    // A filter the server could not read (a client id that is not a number) comes back as
    // 400 with a sentence saying which one. Show that, not a bare status code.
    let message = "";
    try {
      message = (await res.json())?.message || "";
    } catch {
      message = "";
    }
    throw new Error(message || `Export failed (${res.status}).`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = (res.headers.get("Content-Disposition") || "").match(/filename="([^"]+)"/)?.[1] || "learning.jsonl.gz";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return Number(res.headers.get("X-Learning-Rows") || 0);
}
