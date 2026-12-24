import { api } from "../api/api";

// ─── Audience tracking (backend apps/audiences, /api/audiences/) ─────────────
// One audience = one code (AUD-PLOT-014) = one exact set of settings, for ever. Staff only: admin,
// coordination, campaign managers. Shapes: meta3-integration/audiences/AUDIENCE_CONTRACT.md.

const B = "/audiences";
const send = (method) => (url, body) => api(url, { method, body: JSON.stringify(body ?? {}) });
const post = send("POST");
const patch = send("PATCH");
const put = send("PUT");
const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v != null && v !== "" && v !== false && p.set(k, v === true ? 1 : v));
  const s = p.toString();
  return s ? `?${s}` : "";
};
const one = (code) => `${B}/${encodeURIComponent(code)}/`;

// The switch and who may do what. Answers for staff also while the feature is off: {enabled: false}.
export const audienceSettings = () => api(`${B}/settings/`);
export const saveAudienceSettings = (body) => put(`${B}/settings/`, body);

// The library
export const listAudiences = (params) => api(`${B}/${qs(params)}`);
export const getAudience = (code, params) => api(`${one(code)}${qs(params)}`);
export const createAudience = (body) => post(`${B}/`, body);
export const checkAudience = (targeting) => post(`${B}/check/`, { targeting });
export const editAudience = (code, body) => patch(one(code), body);
export const stopAudience = (code) => post(`${one(code)}stop/`);
export const restartAudience = (code) => post(`${one(code)}restart/`);
export const suggestAudience = (code, projects, add = false) => post(`${one(code)}suggest/`, { projects, add });
export const audienceInCity = (code, city, projectId) => post(`${one(code)}city/`, { city, project_id: projectId });
export const copyUsableParts = (code) => post(`${one(code)}copy/`);
export const listUncoded = (params) => api(`${B}/uncoded/${qs(params)}`);
export const addToLibrary = (fingerprint) => post(`${B}/add/`, { fingerprint });

// Cards on the project and campaign pages
export const projectAudiences = (projectId) => api(`${B}/project/${projectId}/`);
export const campaignAudiences = (campaignId) => api(`${B}/campaign/${campaignId}/`);

// Choosing one in a launch
export const pickAudiences = (params) => api(`${B}/pick/${qs(params)}`);

// Three ways to make one: with Claude, by pasting, by copying from Meta
export const aiSuggestAudiences = (body) => post(`${B}/ai/suggest/`, body);
export const readPastedAudience = (body) => post(`${B}/paste/`, body);
export const metaCampaigns = (params) => api(`${B}/meta/campaigns/${qs(params)}`);
export const metaAccounts = () => api(`${B}/meta/accounts/`);
export const metaSavedAudiences = (adAccount) => api(`${B}/meta/saved/${qs({ ad_account: adAccount })}`);
export const copyFromMeta = (body) => post(`${B}/meta/copy/`, body);
export const metaReading = () => api(`${B}/meta/reading/`);
