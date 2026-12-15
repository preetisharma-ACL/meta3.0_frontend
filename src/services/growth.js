import { api } from "../api/api";

// ─── Growth (backend apps/growth) ────────────────────────────────────────────
// Every call here is for AAJneeti admins only: a campaign manager or a client
// gets 403. Every Growth switch ships off, so most of what comes back says "off"
// until Prashant turns something on.
//
//   1. Meta feedback: what META 3.0 has told Meta about each client's leads, and
//      whether the client is ready for Meta's "Conversion leads".
//   2. Buyer audiences: a Meta audience of each client's own buyers, and the
//      lookalike made from it.
//   3. A client's Growth features: which of these are switched on for them.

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
