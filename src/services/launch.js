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
// mine: only the launches I started (B14.4 "My campaigns"). Live rows carry their last 7 days in `results`.
export const listLaunches = (status, mine = false) => api(`${B}/${qs({ status, mine: mine ? 1 : undefined })}`);
export const getLaunch = (id) => api(`${B}/${id}/`);
export const startLaunch = (clientId, quick = false) => post(`${B}/`, { client_id: clientId, ...(quick ? { quick: true } : {}) });
export const saveLaunch = (id, body) => api(`${B}/${id}/`, { method: "PATCH", body: JSON.stringify(body) });
export const copyFrom = (id, campaignId, source) =>
  post(`${B}/${id}/copy-from/`, { campaign_id: campaignId, ...(source ? { _source: source } : {}) });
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
  project: "the project's ideal CPL",
};

// ─── Create new campaign (backend apps/launch/create.py, B14) ────────────────
// One page: the form on the left and Claude on the right, both editing the same draft. Each section is
// typed, described in words (Claude fills it) or left to Claude. Only while campaign chat is on.
export const startCreatePage = (clientId) => post(`${B}/create-page/`, { client_id: clientId });
export const setSectionMode = (id, section, mode, text) =>
  post(`${B}/${id}/modes/`, { section, mode, ...(text != null ? { text } : {}) });
export const removeChip = (id, chip) => post(`${B}/${id}/chips/`, chip);   // { section, kind, key }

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
export const metaPages = (acct, clientId) => api(`${B}/meta/pages/${qs({ ad_account_id: acct, client_id: clientId })}`);
export const metaInstagram = (acct, page) => api(`${B}/meta/instagram/${qs({ ad_account_id: acct, page_id: page })}`);
export const metaForms = (acct, page, clientId) => api(`${B}/meta/forms/${qs({ ad_account_id: acct, page_id: page, client_id: clientId })}`);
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

// ─── The safety checklist, before Create (backend apps/launch/checks.py) ─────
// Every launch is read by the safety checks. Every line that is not fine (a block,
// a warning, a "can't tell") needs a named person's answer before anything goes to
// Meta. Some blocks can only be answered by an admin or a Tier 1 manager, with a reason.
export const launchChecks = (id) => api(`${B}/${id}/checks/`);
export const runChecks = (id) => post(`${B}/${id}/checks/`);
export const answerCheck = (id, key, body) => post(`${B}/${id}/checks/${key}/`, body);
export const launchHistory = (id) => api(`${B}/${id}/history/`);
export const runCreativeCheck = (id) => post(`${B}/${id}/creative-check/`);

// The same checklist for a change to a campaign that is already in Meta.
export const changeChecks = (cid) => api(`${B}/changes/${cid}/checks/`);
export const runChangeChecks = (cid) => post(`${B}/changes/${cid}/checks/`);
export const answerChangeCheck = (cid, key, body) => post(`${B}/changes/${cid}/checks/${key}/`, body);
export const runChangeCreativeCheck = (cid) => post(`${B}/changes/${cid}/creative-check/`);

export const CHECK_TONE = { ok: "green", warn: "gold", block: "crimson", unknown: "slate" };
export const CHECK_LABEL = {
  ok: "Fine", warn: "Worth a look", block: "Must be answered", unknown: "Can't tell",
};

// ─── Two AAJneeti clients on one project (backend apps/launch/split.py) ──────
// The card shows where the other client runs and the ways to keep the two apart.
// Saving a split changes no campaign; it is used to start later launches and by check 20.
export const launchSplit = (id) => api(`${B}/${id}/split/`);
export const agreeSplit = (id, body) => post(`${B}/${id}/split/`, body);
export const proposeSplit = (id) => post(`${B}/${id}/split/propose/`);

// ─── The approved Meta assets of a client (backend apps/launch/assets.py) ────
// A client's Page, ad account, lead form and Instagram are typed once by an
// admin or a Tier 1 CM. After that nobody can pick anything else by accident.
export const clientAssets = (cid) => api(`${B}/assets/${cid}/`);
export const addClientAsset = (cid, body) => post(`${B}/assets/${cid}/`, body);
export const removeClientAsset = (cid, kind, metaId) =>
  api(`${B}/assets/${cid}/${qs({ kind, meta_id: metaId })}`, { method: "DELETE" });
export const assetRequests = (state) => api(`${B}/asset-requests/${qs({ state })}`);
export const requestAsset = (body) => post(`${B}/asset-requests/`, body);
export const decideAssetRequest = (rid, body) => post(`${B}/asset-requests/${rid}/decide/`, body);
// "Find this client's Pages": reads what the client's campaigns use (GET only) and
// lists each as a request. Nothing is approved until a person presses Approve.
export const proposeClientAssets = (cid) => post(`${B}/assets/${cid}/propose/`);
export const approveAllClientAssets = (cid) => post(`${B}/assets/${cid}/approve-all/`);

// What the checks compare every ad with: the client's own phone numbers and websites,
// and the area each project may be advertised in.
const put = (url, body) => api(url, { method: "PUT", body: JSON.stringify(body ?? {}) });
export const clientSafety = (cid) => api(`${B}/assets/${cid}/safety/`);
export const saveClientSafety = (cid, body) => put(`${B}/assets/${cid}/safety/`, body);
export const clientProjects = (cid) => api(`${B}/assets/${cid}/projects/`);
export const projectArea = (pid) => api(`${B}/project-area/${pid}/`);
export const saveProjectArea = (pid, body) => put(`${B}/project-area/${pid}/`, body);

export const ASSET_KIND_LABEL = {
  page: "Facebook Page", ad_account: "Ad account", lead_form: "Lead form", instagram: "Instagram",
};

// ─── Ads Meta turned down (backend apps/launch/watch.py §4b) ─────────────────
// The CM decides whether the client hears about it. "Tell the client" writes a
// plain-language alert; "I'm fixing it" keeps it inside the team.
export const rejections = (pending) => api(`${B}/rejections/${qs({ pending: pending ? 1 : "" })}`);
export const decideRejection = (rid, tell) => post(`${B}/rejections/${rid}/decide/`, { tell });
