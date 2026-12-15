import { api, BASE_URL } from "../api/api";

// ─── LeadsGate (backend apps/crm) ────────────────────────────────────────────
// Three features that ship switched off, so every call here can come back 404
// and that is not an error: it means AAJneeti has not turned that part on yet.
// Use switchedOff(err) rather than showing a red box.
//
//   1. Leads straight from Meta, with no Zapier in between (admin only).
//   2. The "possible broker" flag, which a person confirms or rejects.
//   3. Clients who work in their own CRM: where their leads go, and how the
//      statuses come back.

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
const put = (url, body) => api(url, { method: "PUT", body: JSON.stringify(body ?? {}) });

// A feature that is off answers 404 on purpose: the screen hides the section
// instead of telling somebody something is broken.
export const switchedOff = (err) => err?.status === 404;

// ─── the Meta gate ───────────────────────────────────────────────────────────
export const gateStatus = () => api("/crm/intake/meta/status/");
export const setGatePage = (id, body) => patch(`/crm/intake/meta/pages/${id}/`, body);
export const retryGateEvent = (id) => post(`/crm/intake/meta/events/${id}/retry/`);
// "Connect" beside a Page we hear from and do not know. A check only: the Page arrives switched
// off and is never subscribed from here.
export const connectGatePage = (page_id) => post("/crm/intake/meta/pages/connect/", { page_id });
// Leads from a shared Page that could not be given to a client yet. Ids and counts only.
export const heldLeads = () => api("/crm/intake/meta/held/");
export const placeHeldLeads = (body) => post("/crm/intake/meta/held/", body);

// The clients this login may act for, by CLIENT id (the id every /crm/ route takes).
export const crmClients = () => api("/crm/clients/");

// ─── the broker flag ─────────────────────────────────────────────────────────
export const brokerVerdict = (leadId, verdict) => post(`/crm/leads/${leadId}/broker/`, { verdict });
export const brokerAdmin = () => api("/crm/brokers/");

// ─── clients on their own CRM ────────────────────────────────────────────────
export const saveCrmEndpoint = (body) => put("/crm/feedback/endpoint/", body);
export const removeCrmEndpoint = (client_id) =>
  api(`/crm/feedback/endpoint/${qs({ client_id })}`, { method: "DELETE" });
export const newFeedbackKey = (client_id) => post("/crm/feedback/key/", { client_id });
export const feedbackBatches = (client_id) => api(`/crm/feedback/upload/${qs({ client_id })}`);
// The server reads the client from the upload itself, so staff send nothing with an undo.
export const undoFeedbackBatch = (id) => post(`/crm/feedback/batches/${id}/undo/`);
// "Send test lead": one made-up lead to the client's address. Refused (409) while sending
// leads to client CRMs is switched off on the server.
export const sendTestLead = (client_id) => post("/crm/feedback/endpoint/test/", { client_id });
// The client's own words for each stage ("Visit Done" means our "Site Visit Done").
export const stageMap = (client_id) => api(`/crm/feedback/stage-map/${qs({ client_id })}`);
export const saveStageMap = (body) => put("/crm/feedback/stage-map/", body);
export const removeStageMap = (client_id, id) =>
  api(`/crm/feedback/stage-map/${qs({ client_id, id })}`, { method: "DELETE" });
// Admin only: leads on their way to clients' own CRMs, and "Resend".
export const leadDeliveries = (params) => api(`/crm/deliveries/${qs(params)}`);
export const resendDelivery = (id) => post(`/crm/deliveries/${id}/resend/`);

// What each row of a status file or API call came to, in words for the person who sent it.
export const FEEDBACK_RESULTS = {
  applied: ["Changed", "green"],
  history: ["Kept as history", "slate"],
  unmatched: ["No such lead", "gold"],
  unknown_stage: ["Stage not recognised", "gold"],
  bad_row: ["Could not be applied", "crimson"],
};

// The file is sent as multipart, so this one does not go through api()'s JSON body.
export const uploadFeedback = async (file, { client_id, apply } = {}) => {
  const auth = JSON.parse(localStorage.getItem("auth") || "null");
  const form = new FormData();
  form.append("file", file);
  if (client_id) form.append("client_id", client_id);
  form.append("apply", apply ? "1" : "0");
  const res = await fetch(`${BASE_URL}/crm/feedback/upload/`, {
    method: "POST",
    headers: auth?.token ? { Authorization: `Bearer ${auth.token}` } : {},
    body: form,
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const e = new Error(body?.message || "Upload failed.");
    e.status = res.status;
    e.data = body?.data;
    throw e;
  }
  return body;
};

// The columns the upload understands, as a file somebody can open and fill in.
export const FEEDBACK_TEMPLATE_COLUMNS = [
  "meta_lead_id", "phone", "status", "status_date", "site_visit_date", "booking_date", "notes",
];

export const downloadFeedbackTemplate = () => {
  const example = [
    "", "9812345678", "site_visit_done", "2026-12-10", "2026-12-10", "", "came on Thursday",
  ];
  const csv = `${FEEDBACK_TEMPLATE_COLUMNS.join(",")}\n${example.join(",")}\n`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "lead-feedback-template.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

// ---------------------------------------------------------------- AI lead rating
// Claude's reading of the form answers (apps.crm.ai_rating). Advice beside the quality score,
// never a status. One definition of the four intents, shared by the list and the drawer.
export const AI_INTENTS = [
  ["hot", "Hot", "green"],
  ["warm", "Warm", "navy"],
  ["cold", "Cold", "slate"],
  ["suspect", "Check", "gold"],
];
export const AI_TONE = Object.fromEntries(AI_INTENTS.map(([k, , tone]) => [k, tone]));

// Admin only: what the rating costs and how often each intent ended up qualified.
export const aiRatingAdmin = () => api("/crm/ai-rating/");

// ---------------------------------------------------------------- broker exclusion audience
// Admin only. The status per ad account, and "Sync now", which queues the same job the monthly
// run uses and honours the same four locks (so on the preview it is a dry run, answered at once).
// A queued sync answers { queued: true, message } in data; a refusal or a dry run answers in message.
export const brokerExclusion = () => api("/crm/brokers/exclusion/");
export const syncBrokerExclusion = (ad_account, dry_run = false) =>
  post("/crm/brokers/exclusion/", { ad_account, dry_run });

// The internal reason codes the broker flag uses, in words a person reads. One definition.
export const BROKER_REASONS = {
  known_broker: "On the list already",
  own_client_broker: "This client marked them before",
  many_projects: "Several projects in 30 days",
  many_clients: "Several clients in 30 days",
  many_enquiries: "Several enquiries this week",
  ai_broker: "The answers sound like a broker",
};

// ─── Meta vs CRM lead check (Step 2e, Leads ▸ Lead check) ────────────────────
// GET /api/leads/lead-check/ (admin, coordination, campaign managers; the same
// client scoping as Home). Response (data):
//   {
//     date: "YYYY-MM-DD", missing_today: int, switched_on: bool,
//     rule: "list" | "live_intake",          // which clients are checked, and why
//     leads_retrieval: bool, can_fetch: bool, // admin may pull missing leads from Meta
//     clients: [{ client_id, client, gap, since: iso|null,
//                 projects: [{ project_id, project, meta_count, crm_count, gap,
//                              campaigns: [{ campaign_id, name, meta_count, crm_count, gap,
//                                            missing_meta_ids: [str], since: iso|null,
//                                            ignored_today: bool }] }] }],
//     crm_higher: [{ client, campaign_id, name, meta_count, crm_count }],  // never alerted
//     strip: [{ client_id, client, days: [{ date, status: "match"|"gap"|"none", gap }] }], // 7 days
//     yesterday: { status: "match"|"gap"|"unknown", gap }
//   }
// A 404 means the check is not deployed or switched off (switchedOff()).
export const leadCheck = () => api("/leads/lead-check/");
// Admin only. Pulls the missing leads of one campaign from Meta and ingests them (a GET
// from Meta, so META_WRITES_ENABLED does not block it). → { fetched, ingested, note }.
// 422 { error: "needs_leads_retrieval", message } when the token lacks leads_retrieval:
// the message is shown as it is.
export const fetchMissingLeads = (campaignId) => post(`/leads/lead-check/${campaignId}/fetch/`);
// Admin only. Hides the campaign's gap for the rest of the day; the reason is required
// (422 when empty) and goes to the learning record. → { ignored_until }.
export const ignoreLeadGap = (campaignId, reason) => post(`/leads/lead-check/${campaignId}/ignore/`, { reason });

// ─── Deliveries: "Failing now" (Step 2e, Part C) ─────────────────────────────
// GET /crm/deliveries/?failing=1 keeps the usual rows and adds the ones failing now:
// 3+ failed attempts and not sent, or the endpoint's last_ok_at older than 2 h while
// new leads exist for that client. Every row additionally carries
//   endpoint_name: str, client: str, failing_since: iso|null
export const failingDeliveries = (params) => leadDeliveries({ ...params, failing: 1 });
