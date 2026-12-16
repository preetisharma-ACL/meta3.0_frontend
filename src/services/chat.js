import { BASE_URL, api } from "../api/api";

// ─── Campaign chat (backend apps/chat, /api/automation/chat/) ────────────────
// A campaign manager talks to Claude to build a new campaign, to ask why a live
// one is doing badly, or to teach it how the team works. In these chats Claude
// never changes Meta: it fills the same draft the launch form edits and offers
// buttons, and a person presses them. Everything here answers 404 while the
// server's CAMPAIGN_CHAT_ENABLED switch is off.
//
// A live campaign also has its own shared chat (B13, at the end of this file),
// where, if an admin or a Tier 1 manager allows it, Claude makes small changes
// itself and shows each one with an Undo button. Several live campaigns can be
// analysed together in one person's chat (B13.7b, the very end of this file).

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
// Batch 2 item 2 (Fix 11): `summary.launch` = { chats, cost_per_launch_inr, cache_hit_pct } for the period,
// the "Per chat launch" tile. Absent on an older server: no tile.
export const aiCosts = (period) => api(`${B}/costs/${qs({ period })}`);

export const PROPOSAL_TONE = {
  open: "gold", running: "navy", done: "green", declined: "slate", failed: "crimson", stale: "slate", undone: "slate",
};
export const PURPOSE_LABEL = {
  campaign_chat: "Campaign chat",
  launch_suggest: "Quick launch suggestion",
  launch_creative_check: "Check of videos and images",
  brain_review: "Automation's daily review",
  lead_rating: "Lead rating",
  transcribe: "Call transcripts",
  cpl_setup: "Ideal CPL setup",
  launch_copy: "Launch: ad copy",
  launch_review: "Launch: final review",
  approval_reasons: "Launch: approval reasons",
  extract: "Proposals: reading the brief",
  write: "Proposals: writing",
  chat_edit: "Proposals: edits",
  shorten: "Proposals: shortening",
  search: "Proposals: web search",
};

// Launch media sits on the API's own address (/media/...), not on this site's.
export const mediaUrl = (u) => (u && u.startsWith("/") ? BASE_URL.replace(/\/api\/?$/, "") + u : u);

// ─── A campaign's own chat (B13) ─────────────────────────────────────────────
// One chat per live campaign, shared by everyone who manages its client, opened from
// the campaign's page ("Chat with Claude"). Claude reads the numbers and suggests
// changes. Who makes them is a setting: Claude proposes and a person presses (the
// default), or Claude makes small changes itself, or small changes and budget
// increases. A change Claude made itself shows as a "Done" line with an Undo button.
// All of it answers 404 while the server's CHAT_CAMPAIGN_ENABLED switch is off.

// The campaign's chat, made the first time anyone opens it. Same state as getChat.
export const openCampaignChat = (campaignId) => post(`${B}/campaigns/${campaignId}/thread/`);
// The AI Insight this person just generated on the page, posted as a line in the chat so they
// can reply to it. The server posts its own copy of the words for the same dates (none sent =
// the page's default 14 days), never text from the browser. 409 "no_insight" if there is none.
export const postInsightToChat = (campaignId, { startDate, endDate } = {}) =>
  post(`${B}/campaigns/${campaignId}/insight/`, { start_date: startDate, end_date: endDate });
// Who makes the changes: { mode, set_on, campaign, client, server, can_set, choices }.
export const getApplyMode = (threadId) => api(`${B}/threads/${threadId}/apply-mode/`);
// mode "propose" | "small" | "all", or "" to follow the level above. scope "campaign" | "client".
// Admin and Tier 1 only (403 for anyone else).
export const setApplyMode = (threadId, mode, scope = "campaign") =>
  post(`${B}/threads/${threadId}/apply-mode/`, { mode, scope });
// Put back a change Claude made itself. 409 with a plain sentence when it can't be undone.
// threadId: the chat the Undo was pressed in (a change made from a chat about several campaigns
// shows in each campaign's own chat too); the answer is that chat's state.
export const undoChange = (proposalId, after, threadId) =>
  post(`${B}/proposals/${proposalId}/undo/`, { after, thread_id: threadId });

export const APPLY_MODE_LABEL = {
  propose: "Claude proposes, a person presses",
  small: "Claude makes small changes itself",
  all: "Claude makes small changes and budget increases itself",
};

// ─── Several campaigns at once (B13.7b) ──────────────────────────────────────
// Tick live campaigns on the Campaigns page and press "Analyse with Claude": one chat, this
// person's own, about all of them. Its first message is a table of the campaigns side by side;
// Claude ranks them, says what the good ones share and lists changes for each. A change follows
// its own campaign's setting and limits, as in that campaign's chat, and is written there too.
// "Move budget from A to B" is one card with two lines: A comes down only once B has gone up.
// The server decides who may: at least 2 and at most 20 campaigns (CHAT_GROUP_MAX_CAMPAIGNS), every
// one of them a campaign this person can change. Refused with a plain sentence: 400 (too few, too
// many, gone), 403 (one is not theirs, unnamed), 429 (a cost limit). 404 while CHAT_CAMPAIGN_ENABLED
// is off. Answers 201 with the new chat's state, Claude already reading.
export const analyseCampaigns = (campaignIds) => post(`${B}/groups/`, { campaign_ids: campaignIds });
