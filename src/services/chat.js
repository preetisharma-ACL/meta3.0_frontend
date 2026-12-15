import { BASE_URL, api } from "../api/api";

// ─── Campaign chat (backend apps/chat, /api/automation/chat/) ────────────────
// A campaign manager talks to Claude to build a new campaign, to ask why a live
// one is doing badly, or to teach it how the team works. Claude never changes
// Meta: it fills the same draft the launch form edits and offers buttons, and a
// person presses them. Everything here answers 404 while the server's
// CAMPAIGN_CHAT_ENABLED switch is off.

const B = "/automation/chat";

// For createResource: a resource whose load failed throws when it is read, which would take the
// page down. So a failed load comes back as { failed: Error } and the page shows the sentence.
export const safe = (promise) => promise.catch((e) => ({ failed: e }));
const post = (url, body) => api(url, { method: "POST", body: JSON.stringify(body ?? {}) });
const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v != null && v !== "" && p.set(k, v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

// Chats. A chat's state is { thread, messages, last_id, proposals, draft, limit }.
export const listChats = (params) => api(`${B}/threads/${qs(params)}`);
export const startChat = (body) => post(`${B}/threads/`, body); // { kind: "launch" | "help", client_id?, campaign_id?, text? }
export const getChat = (id) => api(`${B}/threads/${id}/`);
// Only what is new since message `after`, and whether Claude is still working.
export const pollChat = (id, after) => api(`${B}/threads/${id}/messages/${qs({ after })}`);
// 409 (code "busy") while Claude is still answering; 429 with a plain sentence at a cost limit.
export const sendChatMessage = (id, text, uploadIds = []) =>
  post(`${B}/threads/${id}/messages/`, { text, upload_ids: uploadIds });

// Videos and images. They are kept in a private folder on the server, never under /media/.
export const attachToChat = (id, files) => {
  const fd = new FormData();
  [...files].forEach((f) => fd.append("file", f));
  return api(`${B}/threads/${id}/uploads/`, { method: "POST", body: fd });
};
// An attached file needs the login token, so a plain link would get a 401.
// Fetch it with the token and open the blob in a new tab.
export async function openChatUpload(uploadId) {
  const auth = JSON.parse(localStorage.getItem("auth") || "null");
  const res = await fetch(`${BASE_URL}${B}/uploads/${uploadId}/file/`, {
    headers: auth?.token ? { Authorization: `Bearer ${auth.token}` } : {},
  });
  if (!res.ok) throw new Error("This file can't be opened any more.");
  const url = URL.createObjectURL(await res.blob());
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// The buttons Claude offers. Pressing one runs the same code as the screens do.
export const pressProposal = (proposalId, after) => post(`${B}/proposals/${proposalId}/run/`, { after });
export const declineProposal = (proposalId, after) => post(`${B}/proposals/${proposalId}/decline/`, { after });

// Guidance: what the team has told Claude to remember.
export const listGuidance = (status) => api(`${B}/guidance/${qs({ status })}`);
export const addGuidance = (body) => post(`${B}/guidance/`, body); // { scope: "client" | "global", client_id?, text }
export const activateGuidance = (id) => post(`${B}/guidance/${id}/activate/`);
export const retireGuidance = (id) => post(`${B}/guidance/${id}/retire/`);

// What AI costs: period is "today", "7d" or "month". Admins and Tier 1 only.
export const aiCosts = (period) => api(`${B}/costs/${qs({ period })}`);

export const PROPOSAL_TONE = {
  open: "gold", running: "navy", done: "green", declined: "slate", failed: "crimson", stale: "slate",
};
export const PURPOSE_LABEL = {
  campaign_chat: "Campaign chat",
  launch_suggest: "Quick launch suggestion",
  launch_creative_check: "Check of videos and images",
  brain_review: "Automation's daily review",
  lead_rating: "Lead rating",
  transcribe: "Call transcripts",
  cpl_setup: "Ideal CPL setup",
  extract: "Proposals: reading the brief",
  write: "Proposals: writing",
  chat_edit: "Proposals: edits",
  shorten: "Proposals: shortening",
  search: "Proposals: web search",
};

// Launch media sits on the API's own address (/media/...), not on this site's.
export const mediaUrl = (u) => (u && u.startsWith("/") ? BASE_URL.replace(/\/api\/?$/, "") + u : u);
