// ─── Speed to lead and site visits (Growth 3): what a screen says ─────────────
// Plain functions with no imports, so scripts/verify-speed-visits.mjs can check them.
//
// The server (GET /api/crm/speed/ and /api/crm/site-visits/) does every sum and every rule;
// these turn its answer into words. Rules a reader must never get wrong:
//   * "Not available", never 0: a client whose leads go to its own CRM and who sends no call
//     times has no contact data. Its figures come as null and the screen says so.
//   * "Too early": "called within 15 minutes vs later" needs 30 leads on each side (the server
//     sends the number it uses).
//   * Working hours are India time: a lead at 23:00 is measured from 09:30 the next morning,
//     and the hours the office is shut do not count.
//   * Speed is shown to a client as help, not blame.

const given = (v) => v != null && v !== "";
const num = (v) => (given(v) && Number.isFinite(Number(v)) ? Number(v) : null);

export const IST = "Asia/Kolkata";
export const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// ─── Numbers in words ────────────────────────────────────────────────────────
export function minutesText(v) {
  const n = num(v);
  if (n == null) return "—";
  if (n < 60) return `${Math.round(n)} min`;
  if (n < 1440) {
    const h = Math.floor(n / 60);
    const m = Math.round(n - h * 60);
    return m ? `${h} h ${m} min` : `${h} h`;
  }
  const d = Math.round(n / 1440);
  return `${d} day${d === 1 ? "" : "s"}`;
}

export function pctText(v) {
  const n = num(v);
  return n == null ? "—" : `${Math.round(n)}%`;
}

export function countText(v) {
  const n = num(v);
  return n == null ? "—" : n.toLocaleString("en-IN");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "2026-12-16" -> "16 Dec" (a date the server already worked out in India time).
export function dayText(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : "";
}

// ─── The tiles: "Not available" is never shown as 0 ─────────────────────────
export const NOT_AVAILABLE = "Not available";

export function tileText(tiles, key, kind = "pct") {
  if (!tiles) return "—";
  if (tiles.available === false) return NOT_AVAILABLE;
  const v = tiles[key];
  if (!given(v)) return "—";
  return kind === "minutes" ? minutesText(v) : kind === "count" ? countText(v) : pctText(v);
}

// The small line under a tile: how many leads it is out of.
export function withinSub(tiles, x) {
  if (!tiles || tiles.available === false) return "";
  const of = tiles[`within_${x}_of`];
  if (!of) return "No lead old enough yet";
  return `${countText(tiles[`within_${x}`])} of ${countText(of)} leads`;
}

export function neverSub(tiles) {
  if (!tiles || tiles.available === false) return "";
  if (!tiles.leads_24h_old) return "No lead is a day old yet";
  return `${countText(tiles.never_contacted_24h)} of ${countText(tiles.leads_24h_old)} leads`;
}

// ─── "Called within 15 minutes vs later" ─────────────────────────────────────
export function compareText(cmp, side, key) {
  if (!cmp) return "—";
  if (cmp.too_early) return "Too early";
  return pctText(cmp?.[side]?.[key]);
}

export function tooEarlyNote(cmp) {
  if (!cmp || !cmp.too_early) return "";
  const a = cmp.within_15?.leads ?? 0;
  const b = cmp.later?.leads ?? 0;
  return `Too early to compare: ${cmp.min_leads} leads are needed on each side, and there are ${a} called within 15 minutes and ${b} called later.`;
}

// One line of help for the team, never blame.
export function helpLine(tiles) {
  if (!tiles) return "";
  if (tiles.available === false) {
    return "Send us the time of each lead's first call (first_contacted_at) and these figures fill in.";
  }
  const within = num(tiles.within_15_pct);
  const never = num(tiles.never_contacted_24h_pct);
  if (within == null && never == null) return "Figures appear as leads come in.";
  if (never != null && never >= 20) {
    return "Some leads were never called. A call on the first day is the surest way to a site visit.";
  }
  if (within != null && within >= 70) return "Most leads are called within 15 minutes. That is what turns leads into site visits.";
  return "Leads called within 15 minutes turn into site visits far more often. The hot-lead alert can help.";
}

// ─── Working hours, India time (the same maths as the server, for display) ───
export function parseHHMM(text) {
  const m = /^\s*(\d{1,2})[:.](\d{2})\s*$/.exec(String(text ?? ""));
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

export function parseDays(text) {
  const t = String(text ?? "").trim();
  if (!t) return null;
  const day = (w) => {
    const i = DAY_LABELS.findIndex((d) => d.toLowerCase() === String(w).trim().slice(0, 3).toLowerCase());
    return i < 0 ? null : i;
  };
  const out = new Set();
  for (const part of t.split(/[,;\s]+/).filter(Boolean)) {
    if (part.includes("-")) {
      const [a, b] = part.split("-");
      const ia = day(a);
      const ib = day(b);
      if (ia == null || ib == null) return null;
      for (let i = ia; ; i = (i + 1) % 7) {
        out.add(i);
        if (i === ib) break;
      }
    } else {
      const i = day(part);
      if (i == null) return null;
      out.add(i);
    }
  }
  return out.size ? out : null;
}

export function daysText(days) {
  const ds = [...(days ?? [])].sort((a, b) => a - b);
  if (!ds.length) return "";
  if (ds.length === 7) return "Mon-Sun";
  const run = ds.every((d, i) => i === 0 || d === ds[i - 1] + 1);
  if (run && ds.length > 2) return `${DAY_LABELS[ds[0]]}-${DAY_LABELS[ds[ds.length - 1]]}`;
  return ds.map((d) => DAY_LABELS[d]).join(", ");
}

// India time has no daylight saving: always UTC+05:30.
const IST_MS = 330 * 60000;
const istDayStart = (ms) => Math.floor((ms + IST_MS) / 86400000) * 86400000 - IST_MS;
const istWeekday = (ms) => (new Date(ms + IST_MS).getUTCDay() + 6) % 7;      // Monday 0

// Working minutes between two moments (ISO strings or Dates), with hours like the server's
// { start: "09:30", end: "20:00", days: "Mon-Sun" }.
export function workingMinutes(a, b, hours) {
  const t0 = new Date(a).getTime();
  const t1 = new Date(b).getTime();
  if (!Number.isFinite(t0) || !Number.isFinite(t1) || t1 <= t0) return 0;
  const s = parseHHMM(hours?.start ?? "09:30");
  const e = parseHHMM(hours?.end ?? "20:00");
  const days = parseDays(hours?.days ?? "Mon-Sun") ?? new Set([0, 1, 2, 3, 4, 5, 6]);
  let total = 0;
  for (let day = istDayStart(t0), n = 0; day <= t1 && n < 62; day += 86400000, n++) {
    if (!days.has(istWeekday(day))) continue;
    const lo = Math.max(day + s * 60000, t0);
    const hi = Math.min(day + e * 60000, t1);
    if (hi > lo) total += (hi - lo) / 60000;
  }
  return Math.round(total * 10) / 10;
}

export function hoursLine(h) {
  if (!h) return "";
  return `Working hours ${h.start}-${h.end}, ${h.days} (India time). A lead that comes in outside them is counted from the next start, and closed hours do not count.`;
}

// ─── Site visits ─────────────────────────────────────────────────────────────
const parts = (iso) => {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const get = (t) => f.find((p) => p.type === t)?.value ?? "";
  return { weekday: get("weekday"), day: get("day"), month: get("month"), hour: get("hour"), minute: get("minute") };
};

// "Wed 16 Dec, 11:00", "Wed 16 Dec (time not given)", or "Date missing".
export function visitWhen(v) {
  if (!v || v.date_missing || !v.scheduled_for) return "Date missing";
  const p = parts(v.scheduled_for);
  if (!p) return "Date missing";
  const day = `${p.weekday} ${p.day} ${p.month}`;
  return v.time_given === false ? `${day} (time not given)` : `${day}, ${p.hour}:${p.minute}`;
}

export const VISIT_STATUS = {
  scheduled: { label: "Scheduled", tone: "navy" },
  done: { label: "Done", tone: "green" },
  no_show: { label: "No-show", tone: "crimson" },
  rescheduled: { label: "Rescheduled", tone: "gold" },
  cancelled: { label: "Cancelled", tone: "slate" },
};
export const visitStatusLabel = (s) => VISIT_STATUS[s]?.label ?? String(s ?? "—");
export const visitTone = (s) => VISIT_STATUS[s]?.tone ?? "slate";

// Done out of done + no-show. "—" until a visit has had an outcome.
export function showUpText(done, noShow) {
  const d = num(done) ?? 0;
  const n = num(noShow) ?? 0;
  return d + n ? pctText((100 * d) / (d + n)) : "—";
}

// The buttons a visit offers to someone who may change it.
export function visitActions(v, now = Date.now()) {
  if (!v || !v.can_edit) return [];
  if (v.status === "scheduled") {
    if (v.date_missing) return ["add_date", "done", "cancelled"];
    const due = new Date(v.scheduled_for).getTime() <= now + 12 * 3600000;
    return due ? ["done", "no_show", "rescheduled", "cancelled"] : ["rescheduled", "cancelled"];
  }
  if (v.status === "no_show" && !v.rescheduled_to_id) return ["rescheduled"];
  return [];
}

export const ACTION_LABELS = {
  add_date: "Add date",
  done: "Done",
  no_show: "No-show",
  rescheduled: "Reschedule",
  cancelled: "Cancel visit",
};

// What the dialog sends: a date alone, or a date and a time, both India time. The server
// reads a value without a zone as India time, whatever the browser's own clock says.
export function scheduledForValue(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? ""))) return "";
  return /^\d{2}:\d{2}$/.test(String(time ?? "")) ? `${date}T${time}` : date;
}

export const WHEN_TABS = [
  { key: "today", label: "Today" },
  { key: "tomorrow", label: "Tomorrow" },
  { key: "week", label: "This week" },
  { key: "past", label: "Needs an answer" },
  { key: "missing", label: "Date missing" },
  { key: "all", label: "All" },
  { key: "range", label: "Pick dates" },
];

// A map link is shown as a link only when it is a web address (the server checks this too).
export function safeLink(url) {
  const t = String(url ?? "").trim();
  return /^https?:\/\/\S+$/i.test(t) ? t : "";
}

// Today's date in India time ("2026-12-15"), whatever the browser's own clock zone is.
export function istToday(now = Date.now()) {
  return new Date(new Date(now).getTime() + IST_MS).toISOString().slice(0, 10);
}

// Which reminders went out for a visit, in words, for the visit screen.
export const REMINDER_LABELS = {
  salesperson_day_before: "Salesperson, the day before",
  salesperson_2h: "Salesperson, 2 hours before",
  buyer_day_before: "Buyer, the day before",
  buyer_2h: "Buyer, 2 hours before",
  asked_outcome: "Asked whether it happened",
  told_admin: "Client admin told it is still unanswered",
};
