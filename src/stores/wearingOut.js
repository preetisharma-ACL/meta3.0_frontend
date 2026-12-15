import { createSignal } from "solid-js";
import { scorecardFlags } from "../services/growth";
import { flagsByCampaign, flaggedAds } from "../utils/scorecard";
import { scopeKey } from "./cmScope";

// ─── "Wearing out" flags (Growth 2) ───────────────────────────────────────────
// The open flags of the ads this login may see, read once and kept for ten
// minutes (per "Viewing" scope), for the small chip on campaign and ad rows.
// Staff only (admin, campaign manager, coordination). For anyone else, or when
// the server says no, there are simply no chips: never an error on the page.
const ROLES = ["admin", "campaign_manager", "coordination"];
const TTL = 10 * 60 * 1000;

const [byCampaign, setByCampaign] = createSignal({});
const [ads, setAds] = createSignal(new Set());
let loadedKey = null;
let loadedAt = 0;
let loading = null;

const role = () => {
  try {
    return JSON.parse(localStorage.getItem("auth") || "null")?.role ?? null;
  } catch {
    return null;
  }
};

export function loadWearingOut(force = false) {
  if (!ROLES.includes(role())) return Promise.resolve();
  const key = scopeKey();
  if (!force && loadedKey === key && Date.now() - loadedAt < TTL) return Promise.resolve();
  if (loading) return loading;
  loading = scorecardFlags()
    .then((r) => {
      const list = r?.data?.flags ?? [];
      setByCampaign(flagsByCampaign(list));
      setAds(flaggedAds(list));
    })
    .catch(() => {
      setByCampaign({});
      setAds(new Set());
    })
    .finally(() => {
      loadedKey = key;
      loadedAt = Date.now();
      loading = null;
    });
  return loading;
}

export const wearingOutCampaign = (campaignId) => byCampaign()[campaignId] ?? 0;
export const wearingOutAd = (metaAdId) => ads().has(String(metaAdId ?? ""));
