import { api } from "../api/api";

// ─── Launch campaign (backend apps/launch, /api/automation/launch/) ──────────
// New Meta lead campaigns made from META 3.0. They are created PAUSED in Meta and
// go live only when a Tier 1 CM or an admin approves in Inbox ▸ Approvals.

const B = "/automation/launch";
const post = (url, body) => api(url, { method: "POST", body: JSON.stringify(body ?? {}) });
const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v != null && v !== "" && p.set(k, v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const launchOptions = (clientId) => api(`${B}/options/${qs({ client_id: clientId })}`);
export const listLaunches = (status) => api(`${B}/${qs({ status })}`);
export const getLaunch = (id) => api(`${B}/${id}/`);
export const startLaunch = (clientId, quick = false) => post(`${B}/`, { client_id: clientId, ...(quick ? { quick: true } : {}) });
export const saveLaunch = (id, body) => api(`${B}/${id}/`, { method: "PATCH", body: JSON.stringify(body) });
export const copyFrom = (id, campaignId) => post(`${B}/${id}/copy-from/`, { campaign_id: campaignId });
export const createInMeta = (id) => post(`${B}/${id}/create/`);
export const retryLaunch = (id) => post(`${B}/${id}/retry/`);
export const discardLaunch = (id) => post(`${B}/${id}/discard/`);

export const uploadCreative = (id, slot, file, extra = {}) => {
  const fd = new FormData();
  fd.append("file", file);
  Object.entries(extra).forEach(([k, v]) => v != null && fd.append(k, v));
  return api(`${B}/${id}/creatives/${slot}/`, { method: "POST", body: fd });
};
export const setCreative = (id, slot, body) => post(`${B}/${id}/creatives/${slot}/`, body);
export const removeCreative = (id, slot) => api(`${B}/${id}/creatives/${slot}/`, { method: "DELETE" });

// ─── Quick launch (backend apps/launch/suggest.py) ───────────────────────────
// The audience and the CPL are suggested from the best past campaigns (and from Claude
// reading the ad text when that is switched on). The suggestion only reads; nothing is
// used until the CM presses "Use this". The person who approves confirms the ideal CPL.
export const suggest = (id, body) => post(`${B}/${id}/suggest/`, body);
export const confirmCpl = (id, idealCpl) => post(`${B}/${id}/confirm-cpl/`, { ideal_cpl: idealCpl });
export const CPL_SOURCE_LABEL = {
  history: "from past campaigns", ai: "AI estimate", both: "past campaigns and AI", manual: "typed by the CM",
};

// ─── Editing a campaign that is already in Meta (backend apps/launch/changes.py) ───
// Four kinds of change: add_ad, edit_audience, edit_text, add_adset. A new ad set is
// created paused and goes live after a Tier 1 CM or an admin approves it.
export const launchStructure = (id) => api(`${B}/${id}/structure/`);
export const listChanges = (id) => api(`${B}/${id}/changes/`);
export const startChange = (id, body) => post(`${B}/${id}/changes/`, body);
export const getChange = (cid) => api(`${B}/changes/${cid}/`);
export const saveChange = (cid, body) => api(`${B}/changes/${cid}/`, { method: "PATCH", body: JSON.stringify(body) });
export const uploadChangeCreative = (cid, n, file) => {
  const fd = new FormData();
  fd.append("file", file);
  return api(`${B}/changes/${cid}/creatives/${n}/`, { method: "POST", body: fd });
};
export const setChangeCreative = (cid, n, body) => post(`${B}/changes/${cid}/creatives/${n}/`, body);
export const removeChangeCreative = (cid, n) => api(`${B}/changes/${cid}/creatives/${n}/`, { method: "DELETE" });
export const applyChange = (cid) => post(`${B}/changes/${cid}/apply/`);
export const retryChange = (cid) => post(`${B}/changes/${cid}/retry/`);
export const discardChange = (cid) => post(`${B}/changes/${cid}/discard/`);
export const undoChange = (cid) => post(`${B}/changes/${cid}/undo/`);

export const CHANGE_TONE = {
  draft: "slate", building: "navy", waiting_approval: "gold", applied: "green",
  failed: "crimson", rejected: "crimson", discarded: "slate",
};
export const CHANGE_BADGE = {
  add_adset: "New ad set", add_ad: "New ad", edit_audience: "Audience change", edit_text: "Text change",
};

// Lookups in Meta (reads only; they work on the preview server too)
export const metaPages = (acct) => api(`${B}/meta/pages/${qs({ ad_account_id: acct })}`);
export const metaInstagram = (acct, page) => api(`${B}/meta/instagram/${qs({ ad_account_id: acct, page_id: page })}`);
export const metaForms = (acct, page) => api(`${B}/meta/forms/${qs({ ad_account_id: acct, page_id: page })}`);
export const metaCities = (acct, q) => api(`${B}/meta/cities/${qs({ ad_account_id: acct, q })}`);
export const metaInterests = (acct, q) => api(`${B}/meta/interests/${qs({ ad_account_id: acct, q })}`);
export const metaLibrary = (acct, kind) => api(`${B}/meta/library/${qs({ ad_account_id: acct, kind })}`);

export const STATUS_TONE = {
  draft: "slate", building: "navy", waiting_approval: "gold", live: "green",
  failed: "crimson", rejected: "crimson", discarded: "slate",
};
export const CTA_LABEL = {
  LEARN_MORE: "Learn more", SIGN_UP: "Sign up", APPLY_NOW: "Apply now",
  GET_QUOTE: "Get quote", SUBSCRIBE: "Subscribe", DOWNLOAD: "Download",
};
