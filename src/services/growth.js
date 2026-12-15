import { api } from "../api/api";
import { queryFor } from "../utils/scorecard";

// ─── Growth (backend apps/growth) ────────────────────────────────────────────
// Sections 1-3 are for AAJneeti admins only: a campaign manager or a client gets
// 403. Every Growth switch ships off, so most of what comes back says "off" until
// Prashant turns something on. Section 4 (the creative scorecard) is on and is for
// staff: admin, campaign manager and coordination; its tags also the video team.
//
//   1. Meta feedback: what META 3.0 has told Meta about each client's leads, and
//      whether the client is ready for Meta's "Conversion leads".
//   2. Buyer audiences: a Meta audience of each client's own buyers, and the
//      lookalike made from it.
//   3. A client's Growth features: which of these are switched on for them.
//   4. The creative scorecard: cost per lead and per qualified lead by creative,
//      hook, format and language; tags; "Wearing out" flags.

const post = (url, body) => api(url, { method: "POST", body: JSON.stringify(body ?? {}) });
const put = (url, body) => api(url, { method: "PUT", body: JSON.stringify(body ?? {}) });

// ─── Meta feedback ───────────────────────────────────────────────────────────
// One row per client for the last 28 days; with a client id, that client only.
export const capiHealth = (clientId) =>
  api(`/growth/capi/health/${clientId ? `?client_id=${encodeURIComponent(clientId)}` : ""}`);
// "Send test batch": the client's last few stages go to Meta marked with the test
// code from Events Manager, so they show under Test events and nowhere else.
export const sendCapiTest = (client_id, test_event_code) =>
  post("/growth/capi/test/", { client_id, test_event_code });

// ─── Buyer audiences ─────────────────────────────────────────────────────────
export const buyerAudiences = () => api("/growth/buyer-audiences/");
// dry_run true is "Check": it counts and sends nothing. false is "Sync now",
// which goes to a background job.
export const syncBuyerAudience = (client_id, ad_account, dry_run) =>
  post("/growth/buyer-audiences/", { client_id, ad_account, dry_run: !!dry_run });

// ─── A client's Growth features ──────────────────────────────────────────────
// clientId is the Client's own id (the same one the client edit drawer has).
export const growthFeatures = (clientId) => api(`/growth/clients/${clientId}/features/`);
export const saveGrowthFeatures = (clientId, body) => put(`/growth/clients/${clientId}/features/`, body);

// ─── Creative scorecard (Growth 2) ───────────────────────────────────────────
// Staff only: admin, campaign manager and coordination. A campaign manager gets
// their own clients' rows (api() adds the "Viewing" switch to every GET). Spend
// and costs here are internal and never shown to a client.
//
// `filters` keys: from, to, client, project, property_type, city, city_band, kind,
// hook_type, format, language, group_by (creative | hook_type | format | language |
// property_type), refresh. queryFor() sends `format` as creative_format.

export const scorecard = (filters) => api(`/growth/scorecard/${queryFor(filters)}`);
// "What to make next" for one property type. brief: 1 asks Claude for the five-line
// brief (only while the server has the AI summary on; once a day per panel).
export const scorecardNext = (filters) => api(`/growth/scorecard/next/${queryFor(filters)}`);
// Open "Wearing out" flags the viewer may see: { flags: [{ campaign_id, meta_ad_id, reason, ... }] }.
export const scorecardFlags = (filters) => api(`/growth/scorecard/flags/${queryFor(filters)}`);

// A library creative's tags. Reading: the scorecard staff and the video team. Saving
// (which confirms them): admin, coordination and the video team.
const tagsUrl = (code) => `/growth/creatives/${encodeURIComponent(code)}/tags/`;
export const creativeTags = (code) => api(tagsUrl(code));
export const saveCreativeTags = (code, body) => put(tagsUrl(code), body);
export const dismissTagSuggestion = (code, reason) => put(tagsUrl(code), { action: "dismiss", reason: reason ?? "" });
// Claude suggests tags (only while the server has AI tags on). A person confirms by saving.
export const suggestCreativeTags = (code) => post(`${tagsUrl(code)}suggest/`, {});

// ─── Growth 3: every message the system sent or would have sent (admin only) ──
// Automation > Messages. The last 500, newest first; `to` comes masked from the server.
export const listMessages = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") p.set(k, v);
  });
  const s = p.toString();
  return api(`/growth/messages/${s ? `?${s}` : ""}`);
};
