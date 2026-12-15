// ─── Creative scorecard (Growth 2): what a cell says ──────────────────────────
// Plain functions, so scripts/verify-scorecard.mjs can check them. The one import,
// ./safeCell.js, has no imports of its own and keeps its .js so plain Node finds it.
//
// The server (GET /api/growth/scorecard/) does every sum and every rule; these only turn
// its answer into words. Three rules a reader must never get wrong:
//   * "Too early": under the spend or lead floor a row is never ranked.
//   * "Not available": CPQL and cost per site visit are null (never 0) while too few of
//     the leads have feedback; "None yet" when there is feedback but no qualified lead
//     (or no visit) so far.
//   * A rank is only ever within one property type and city band, by CPQL when the whole
//     band has one, otherwise by CPL — the rank text says which.

import { safeCell } from "./safeCell.js";

const given = (v) => v != null && v !== "";

export function rupees(v) {
  if (!given(v)) return "—";
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return "₹" + Math.round(n).toLocaleString("en-IN");
}

export function count(v) {
  if (!given(v)) return "—";
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("en-IN") : "—";
}

export function percent(v, digits = 1) {
  if (!given(v)) return "—";
  const n = Number(v);
  return Number.isFinite(n) ? `${n.toFixed(digits)}%` : "—";
}

// A gated cost (CPQL, cost per site visit): the server sends the value and its state.
export function gatedCost(value, state) {
  if (state === "not_available") return "Not available";
  if (state === "none_yet") return "None yet";
  if (!given(value)) return "Not available";
  return rupees(value);
}

export const cpqlText = (row) => gatedCost(row?.cpql, row?.cpql_state);
export const costPerVisitText = (row) => gatedCost(row?.cost_per_visit, row?.cost_per_visit_state);

// Why a gated cost is missing, for the cell's tooltip.
export function gateNote(row, minCoveragePct = 60) {
  if (!row) return "";
  if (row.cpql_state === "not_available") {
    return row.crm_leads
      ? `Only ${percent(row.feedback_pct, 0)} of these leads have feedback; ${minCoveragePct}% is needed.`
      : "No lead from this creative has reached the CRM yet.";
  }
  if (row.cpql_state === "none_yet") return "Enough feedback, but no qualified lead yet.";
  return "";
}

// "#1 of 3 by CPQL", "Too early", or "—" (not ranked: untagged, or a property-type row).
export function rankText(row) {
  if (!row) return "—";
  if (row.too_early) return "Too early";
  if (!given(row.rank)) return "—";
  const by = row.rank_by === "cpql" ? "CPQL" : "CPL";
  return `#${row.rank} of ${row.rank_of} by ${by}`;
}

// The band a row is ranked in: "Apartment · Metro".
export function bandText(row) {
  if (!row) return "";
  const pt = row.property_type_label || (row.property_type ? row.property_type : "Not set");
  return row.city_band_label && row.city_band ? `${pt} · ${row.city_band_label}` : pt;
}

// Small chips on a row: [{ text, tone }]. Tones are the Badge tones of the UI kit.
export function chips(row) {
  const out = [];
  if (!row) return out;
  if (row.too_early) out.push({ text: "Too early", tone: "gold" });
  if (Number(row.wearing_out) > 0) {
    out.push({ text: Number(row.wearing_out) > 1 ? `Wearing out (${row.wearing_out} ads)` : "Wearing out", tone: "crimson" });
  }
  if (row.in_library === false) out.push({ text: "Not in the library", tone: "slate" });
  if (row.tags?.status === "suggested") out.push({ text: "Tags suggested", tone: "navy" });
  return out;
}

// "Price offer · Talking head · Hindi" from a row's tags and the lists' words.
export function tagLine(tags, choices) {
  if (!tags || tags.status === "none") return "Not tagged";
  const word = (field, value) =>
    (choices?.[field] ?? []).find((c) => c.value === value)?.label ?? (value ? String(value).replace(/_/g, " ") : "");
  const parts = [
    word("hook_types", tags.hook_type),
    word("formats", tags.format),
    word("languages", tags.language),
  ].filter(Boolean);
  if (!parts.length) return "Not tagged";
  return parts.join(" · ") + (tags.status === "suggested" ? " (suggested)" : "");
}

// ─── The query string ────────────────────────────────────────────────────────
// `format` is taken by the API framework itself, so the tag filter goes as creative_format.
const PARAM = { format: "creative_format" };

export function queryFor(filters) {
  const parts = [];
  for (const [k, v] of Object.entries(filters ?? {})) {
    if (!given(v)) continue;
    parts.push(`${encodeURIComponent(PARAM[k] ?? k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join("&")}` : "";
}

// ─── "What to make next" ─────────────────────────────────────────────────────
// One line for a top hook or format: "Lifestyle — ₹800 per qualified lead (5 qualified, 1 creative)".
export function topLine(item, metric) {
  if (!item) return "";
  const per = metric === "cpql" ? "per qualified lead" : "per lead";
  const sample = metric === "cpql"
    ? `${count(item.qualified)} qualified of ${count(item.crm_leads)} leads`
    : `${count(item.leads)} leads`;
  const n = Number(item.creatives) || 0;
  return `${item.label} — ${rupees(item.metric_cost)} ${per} (${sample}, ${n} creative${n === 1 ? "" : "s"})`;
}

export function underTestedLine(list) {
  if (!list?.length) return "Every tag has at least 3 creatives.";
  return list.map((u) => `${u.label} (${Number(u.creatives) || 0})`).join(", ");
}

// ─── Wearing out on other screens ────────────────────────────────────────────
// From GET /api/growth/scorecard/flags/: how many open flags each campaign has, and
// which Meta ads carry one.
export function flagsByCampaign(flags) {
  const out = {};
  for (const f of flags ?? []) {
    if (!given(f?.campaign_id)) continue;
    out[f.campaign_id] = (out[f.campaign_id] ?? 0) + 1;
  }
  return out;
}

export function flaggedAds(flags) {
  return new Set((flags ?? []).map((f) => String(f?.meta_ad_id ?? "")).filter(Boolean));
}

// ─── Export (admins only) ────────────────────────────────────────────────────
// The rows as they are on the screen: sums per creative or per tag. A lead's name,
// phone or email is never in a row, and no column is made for one.
const CSV_COLUMNS = {
  creative: [
    ["Code", (r) => r.code], ["Title", (r) => r.title], ["Kind", (r) => r.kind], ["Client", (r) => r.client],
    ["Project", (r) => r.project], ["Property type", (r) => r.property_type_label], ["City band", (r) => r.city_band_label],
    ["Hook type", (r) => r.tags?.hook_type], ["Format", (r) => r.tags?.format], ["Language", (r) => r.tags?.language],
    ["Tags", (r) => r.tags?.status],
  ],
  group: [
    ["Value", (r) => r.label], ["Property type", (r) => r.property_type_label], ["City band", (r) => r.city_band_label],
    ["Creatives", (r) => r.creatives],
  ],
};
const CSV_NUMBERS = [
  ["Spend", (r) => r.spend], ["Impressions", (r) => r.impressions], ["Clicks", (r) => r.clicks], ["CTR %", (r) => r.ctr],
  ["Meta leads", (r) => r.leads], ["CPL", (r) => r.cpl], ["CRM leads", (r) => r.crm_leads],
  ["Feedback %", (r) => r.feedback_pct], ["Qualified", (r) => r.qualified],
  ["CPQL", (r) => (r.cpql_state === "ok" ? r.cpql : gatedCost(r.cpql, r.cpql_state))],
  ["Site visits", (r) => r.visits],
  ["Cost per visit", (r) => (r.cost_per_visit_state === "ok" ? r.cost_per_visit : gatedCost(r.cost_per_visit, r.cost_per_visit_state))],
  ["Bookings", (r) => r.bookings], ["Broker %", (r) => r.broker_pct], ["Junk %", (r) => r.junk_pct],
  ["Hook rate %", (r) => r.hook_rate], ["Hold rate %", (r) => r.hold_rate],
  ["Rank", (r) => rankText(r)], ["Wearing out (ads)", (r) => r.wearing_out],
];

// The CSV cell. safeCell first: a title or name that starts with = + - @ is not run
// as a formula when the file is opened (SEC-24).
const cell = (value) => {
  const v = safeCell(value);
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function csvColumns(groupBy) {
  return [...(groupBy === "creative" ? CSV_COLUMNS.creative : CSV_COLUMNS.group), ...CSV_NUMBERS].map((c) => c[0]);
}

export function scorecardCsv(rows, groupBy) {
  const cols = [...(groupBy === "creative" ? CSV_COLUMNS.creative : CSV_COLUMNS.group), ...CSV_NUMBERS];
  const lines = [cols.map((c) => cell(c[0])).join(",")];
  for (const r of rows ?? []) lines.push(cols.map((c) => cell(c[1](r))).join(","));
  return lines.join("\r\n");
}

export function csvName(range, groupBy) {
  const from = range?.from ?? "from";
  const to = range?.to ?? "to";
  return `creative-scorecard-${from}-to-${to}-by-${groupBy || "creative"}.csv`;
}
