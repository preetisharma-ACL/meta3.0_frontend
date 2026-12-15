// ─── Growth 4: the weekly report, low balance and client health (what a screen says) ──
// Plain functions with no imports, so scripts/verify-growth4.mjs can check them.
//
// The server (GET /api/growth/weekly-reports/, /balance-reminders/ and /health/) does every count
// and every rule; these turn its answer into words. Rules a reader must never get wrong:
//   * Weeks run Monday to Sunday in India time, whatever the browser's own zone.
//   * Qualified leads, site visits and bookings read "Not available" when fewer than 60% of the
//     week's leads have feedback. Never 0.
//   * What a client reads carries counts only: no spend, CPL, margin, markup or "cost per".
//   * Health: green at 70 and over, amber 40 to 69, red under 40; no score is "Not enough data".
//     It is internal: AAJneeti's admins and each client's own account managers.

const given = (v) => v != null && v !== "";
const num = (v) => (given(v) && Number.isFinite(Number(v)) ? Number(v) : null);

export const NOT_AVAILABLE = "Not available";
export const MIN_COVERAGE_PCT = 60;
export const IST_OFFSET_MIN = 330; // India time is UTC+5:30 all year (no daylight saving)
const DAY_MS = 86400000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// ─── Weeks, India time ───────────────────────────────────────────────────────
const parseDay = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? "").slice(0, 10));
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};
const fmtDay = (t) => new Date(t).toISOString().slice(0, 10);

// The India-time day of a moment, "YYYY-MM-DD".
export function istDay(ms = Date.now()) {
  return fmtDay(Number(ms) + IST_OFFSET_MIN * 60000);
}

export function addDays(iso, n) {
  const t = parseDay(iso);
  return t == null ? "" : fmtDay(t + n * DAY_MS);
}

// The Monday of the week a day falls in: "2026-12-13" (a Sunday) -> "2026-12-07".
export function mondayOf(iso) {
  const t = parseDay(iso);
  if (t == null) return "";
  const fromMonday = (new Date(t).getUTCDay() + 6) % 7;
  return fmtDay(t - fromMonday * DAY_MS);
}

// The last full week: on a Monday, the week that ended yesterday.
export function lastWeek(ms = Date.now()) {
  return addDays(mondayOf(istDay(ms)), -7);
}

// When a week starts: Monday 00:00 India time, as a moment (ms since 1970, UTC).
export function weekStartMs(mondayIso) {
  const t = parseDay(mondayIso);
  return t == null ? null : t - IST_OFFSET_MIN * 60000;
}

// Does a moment fall in the week? Monday 00:00 India time up to (not including) the next Monday.
export function inWeek(mondayIso, ms) {
  const start = weekStartMs(mondayIso);
  const at = typeof ms === "string" ? Date.parse(ms) : Number(ms);
  return start != null && Number.isFinite(at) && at >= start && at < start + 7 * DAY_MS;
}

// "7 to 13 Dec 2026", "30 Nov to 6 Dec 2026", "29 Dec 2025 to 4 Jan 2026": the server's own words.
export function weekLabel(mondayIso) {
  const t = parseDay(mondayIso);
  if (t == null) return "";
  const a = new Date(t);
  const b = new Date(t + 6 * DAY_MS);
  const d = (x) => x.getUTCDate();
  const mon = (x) => MONTHS[x.getUTCMonth()];
  const y = (x) => x.getUTCFullYear();
  if (y(a) !== y(b)) return `${d(a)} ${mon(a)} ${y(a)} to ${d(b)} ${mon(b)} ${y(b)}`;
  if (a.getUTCMonth() !== b.getUTCMonth()) return `${d(a)} ${mon(a)} to ${d(b)} ${mon(b)} ${y(b)}`;
  return `${d(a)} to ${d(b)} ${mon(b)} ${y(b)}`;
}

// The weeks a staff member can pick, newest first: last week and the ones before it.
export function weekChoices(ms = Date.now(), n = 12) {
  const first = lastWeek(ms);
  return Array.from({ length: n }, (_, i) => {
    const value = addDays(first, -7 * i);
    return { value, label: i === 0 ? `Last week (${weekLabel(value)})` : weekLabel(value) };
  });
}

// ─── Numbers in words ────────────────────────────────────────────────────────
export function countText(v) {
  const n = num(v);
  return n == null ? "—" : n.toLocaleString("en-IN");
}

export function pctText(v) {
  const n = num(v);
  return n == null ? "—" : `${Math.round(n)}%`;
}

// "up 8 on the week before", "down 3 on the week before", "same as the week before", or "".
export function changeText(pair) {
  if (!pair || !given(pair.this) || !given(pair.prev)) return "";
  const d = Number(pair.this) - Number(pair.prev);
  if (d === 0) return "same as the week before";
  return `${d > 0 ? "up" : "down"} ${Math.abs(d)} on the week before`;
}

// ─── The coverage rule: "Not available", never 0 ────────────────────────────
// Stage counts are shown only when at least min% of the leads have feedback.
export function stagesShown(gatePct, minPct = MIN_COVERAGE_PCT) {
  const g = num(gatePct);
  const m = num(minPct) ?? MIN_COVERAGE_PCT;
  return g != null && g >= m;
}

// One stage count of the report ("qualified", "visits_scheduled", "visits_done", "bookings").
// `stages` is the report's own block; which: "this" or "prev".
export function stageText(stages, key, which = "this") {
  const s = stages?.[key];
  if (!s) return NOT_AVAILABLE;
  if (which === "prev") {
    if (given(s.prev_text)) return s.prev_text === "-" ? "—" : s.prev_text;
    return given(s.prev) ? countText(s.prev) : "—";
  }
  if (stages.available === false || !given(s.this)) return NOT_AVAILABLE;
  return countText(s.this);
}

// The line under the stage counts when they are not shown.
export function notAvailableNote(stages) {
  if (!stages || stages.available !== false) return "";
  const min = num(stages.min_pct) ?? MIN_COVERAGE_PCT;
  const got = num(stages.gate_pct);
  const basis = stages.gate_basis === "28_days" ? "of the last 28 days' leads" : "of this week's leads";
  return got == null
    ? `Not available: there were no leads to count. These show once ${min}% of leads have feedback.`
    : `Not available: ${Math.round(got)}% ${basis} have feedback, and these show from ${min}%.`;
}

// Feedback coverage in words for a client.
export function coverageText(cov) {
  const n = num(cov?.this);
  return n == null ? "No leads this week, so there was nothing to update." : `Your team updated ${Math.round(n)}% of this week's leads.`;
}

// "Speed to lead" as the report says it ("" when there is nothing to say).
export function speedText(sp) {
  if (!sp || !sp.shown) return "";
  if (!sp.available) return NOT_AVAILABLE;
  const parts = [];
  const med = num(sp.median_minutes);
  if (med != null) {
    const m = Math.round(med);
    parts.push(`half of your leads were called within ${m} minute${m === 1 ? "" : "s"}`);
  }
  const w = num(sp.within_15_pct);
  if (w != null) parts.push(`${Math.round(w)}% within 15 minutes`);
  return parts.join(", ");
}

// A CPL client's leads left: "About 9 leads left (about 2 days)".
export function leadsLeftText(b) {
  if (!b || !given(b.leads_left)) return "";
  const n = Number(b.leads_left);
  const d = num(b.days_left);
  const days = d == null ? "" : ` (about ${Math.round(d)} day${Math.round(d) === 1 ? "" : "s"})`;
  return `About ${countText(n)} lead${n === 1 ? "" : "s"} left${days}`;
}

// ─── What a client may read ──────────────────────────────────────────────────
// The server's own check (apps/growth/client_safe.py): no money words and no rupee figure. Used to
// warn an account manager before saving "What we did this week"; the server decides.
const MONEY_WORDS = /spend|spent|\bcpl|cpql|margin|mark[\s-]?up|cost\s*per|cost[\s-]*per[\s-]*lead/gi;
const RUPEES = /(?:₹|\bRs\.?|\bINR)\s*[0-9][0-9,]*(?:\.[0-9]+)?/gi;

export function clientSafeProblems(text) {
  const t = String(text ?? "");
  const out = [];
  for (const m of t.matchAll(MONEY_WORDS)) {
    const w = m[0].toLowerCase();
    if (!out.includes(w)) out.push(w);
  }
  if (RUPEES.test(t)) out.push("a rupee figure");
  RUPEES.lastIndex = 0;
  return out;
}

// The account manager's lines as the server keeps them: no blanks, no bullets, at most `max`.
export function splitLines(text, max = 5, lineMax = 200) {
  return String(text ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim().replace(/^[-*•]+\s*/, "").trim().slice(0, lineMax))
    .filter(Boolean)
    .slice(0, Math.max(0, max + 1)); // one over, so "too many" can be told, not cut silently
}

export function linesProblem(lines, max = 5) {
  if (lines.length > max) return `At most ${max} lines, please.`;
  const bad = lines.flatMap(clientSafeProblems);
  return bad.length ? `The client reads this: leave out ${[...new Set(bad)].join(", ")}.` : "";
}

// ─── Client health (internal) ────────────────────────────────────────────────
export const BANDS = {
  red: { label: "Red", tone: "crimson" },
  amber: { label: "Amber", tone: "gold" },
  green: { label: "Green", tone: "green" },
  unknown: { label: "Not enough data", tone: "slate" },
};
const BAND_ORDER = { red: 0, amber: 1, green: 2, unknown: 3 };

export function bandFor(score) {
  const n = num(score);
  if (n == null) return "unknown";
  return n >= 70 ? "green" : n >= 40 ? "amber" : "red";
}

export const bandLabel = (band) => (BANDS[band] ?? BANDS.unknown).label;
export const bandTone = (band) => (BANDS[band] ?? BANDS.unknown).tone;

export function signalsLine(used, total) {
  return `based on ${num(used) ?? 0} of ${num(total) ?? 8} signals`;
}

// "+5", "−3", "0", or "—" when there is nothing to compare with.
export function scoreChange(change) {
  const n = num(change);
  if (n == null) return "—";
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0";
}

// Worst first: red, amber, green, then no score; the lower score first; then by name.
export function worstFirst(rows) {
  return [...(rows ?? [])].sort(
    (a, b) =>
      (BAND_ORDER[a.band] ?? 4) - (BAND_ORDER[b.band] ?? 4) ||
      (num(a.score) ?? 999) - (num(b.score) ?? 999) ||
      String(a.client_name ?? "").toLowerCase().localeCompare(String(b.client_name ?? "").toLowerCase()) ||
      (a.client_id ?? 0) - (b.client_id ?? 0),
  );
}

// The 12-week line as an SVG path: one point per week, a gap where a week has no score.
export function sparkPath(points, width = 160, height = 36) {
  const pts = points ?? [];
  if (!pts.length) return "";
  const step = pts.length > 1 ? width / (pts.length - 1) : 0;
  let path = "";
  let pen = false;
  pts.forEach((p, i) => {
    const s = num(p?.score);
    if (s == null) {
      pen = false;
      return;
    }
    const x = Math.round(i * step * 10) / 10;
    const y = Math.round((height - (Math.max(0, Math.min(100, s)) / 100) * height) * 10) / 10;
    path += `${pen ? "L" : "M"}${x} ${y} `;
    pen = true;
  });
  return path.trim();
}

// ─── Low balance (staff) ─────────────────────────────────────────────────────
export function reminderStep(row, max = 3) {
  return row ? `Reminder ${row.number} of ${max}` : "";
}

export function lowReason(row) {
  if (!row) return "";
  if (row.reason === "empty") return "Balance has run out";
  if (row.client_type === "cpl") {
    const left = leadsLeftText(row);
    return left || "Low balance";
  }
  const pct = num(row.pct_left);
  return pct == null ? "Low balance" : `${pct}% of the last top-up left`;
}

const LINK_WORDS = {
  none: "No link",
  created: "New link made",
  reused: "Open link used again",
  would_create: "Would make a link",
  would_reuse: "Would use the open link again",
};
export const linkText = (action) => LINK_WORDS[action] ?? "No link";

const STATE_TONES = { sent: "green", dry_run: "navy", skipped: "slate", failed: "crimson" };
export const reminderTone = (state) => STATE_TONES[state] ?? "slate";

// The ids of the latest reminder of each open episode: only those take a new amount.
export function latestOfEpisode(rows) {
  const seen = new Set();
  const out = new Set();
  for (const r of rows ?? []) {
    const k = `${r.client_id}:${r.episode}`;
    if (seen.has(k)) continue;
    seen.add(k);
    if (r.open) out.add(r.id);
  }
  return out;
}

// "" when the amount is fine, else what is wrong (the server checks again).
export function amountProblem(raw) {
  const n = Number(String(raw ?? "").replace(/,/g, "").trim());
  if (!String(raw ?? "").trim() || !Number.isFinite(n)) return "Write the amount in rupees, for example 100000.";
  if (n <= 0 || n > 100000000) return "The amount must be more than zero and at most Rs 10 crore.";
  return "";
}
