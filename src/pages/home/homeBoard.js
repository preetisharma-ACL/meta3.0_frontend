import { fmtMoneyShort, fmtBig, fmtClockShort, eyebrowDate } from "../../services/home.js";

// ─── Home "Section board" (Batch 3 item 1, Dec 2026): the pure logic ──────────
// No Solid here, so scripts/verify-home-board.mjs can import it under Node.
//
// The board reads the same GET /api/home/brief/ answer as the Morning brief
// (HomeBrief.jsx), extended with `layout`, `needs_you`, a `section` and `banner`
// flag on every item, a `tiles` block (the calm values) and, for admins, a
// `setup` block. One tile per menu section; a tile is coloured only when a red
// or amber item sits in it, and otherwise shows its calm headline with a green
// dot and "All clear ✓", so the reader sees that every section was checked.
//
// EVERY FIGURE IS THE SERVER'S. The words round a number are chosen here by the
// item's `key` (WORDS below) so a tile line reads "2 stopped by Budget Guard ›"
// as in the mock-ups; an unknown key falls back to the server's title.

export const CM = "campaign_manager";
const isCm = (role) => role === CM;
// The server sends open_tasks to every staff role, but /my-work opens for these
// two only: anyone else following the line would be sent straight back Home.
const MY_WORK_ROLES = new Set(["admin", CM]);

// Sidebar routes, section by section (src/components/Sidebar.jsx).
export const SECTIONS = [
  { key: "inbox", label: "Inbox", link: () => "/inbox/approvals", go: "Open ›", tall: true, cap: 8 },
  { key: "leads", label: "Leads", link: () => "/leads/all", cap: 4 },
  { key: "campaigns", label: "Campaigns", link: () => "/campaigns", cap: 4 },
  { key: "money", label: "Money", link: () => "/client-payments", cap: 4 },
  { key: "clients", label: "Clients", link: () => "/hub/clients", cap: 4 },
  { key: "automation", label: "Automation", link: () => "/automation", cap: 4 },
  {
    key: "team",
    label: (role) => (isCm(role) ? "My clients' sales teams" : "Team"),
    link: (role) => (isCm(role) ? "/leads/speed-to-lead" : "/hub/team-managers"),
    cap: 4,
  },
];
export const sectionLabel = (s, role) => (typeof s.label === "function" ? s.label(role) : s.label);

export const SPEED_LINK = "/leads/speed-to-lead";
export const SITE_VISITS_LINK = "/leads/site-visits";
export const HEALTH_LINK = "/clients/health";
export const FUNDS_LINK = "/inbox/approvals?section=funds";
export const LEDGER_LINK = "/performance/ledger";
export const NOT_AVAILABLE = "Not available yet";
export const ALL_CLEAR = "All clear ✓";
export const MUTED_LINE = "Every section is checked below. Red means act, amber means look, the rest is fine.";

// ── words round the server's number, by item key ─────────────────────────────
// {one, many} for a count; a plain string for a money figure (₹ in big_label).
const W = (one, many) => ({ one, many: many ?? `${one}s` });
export const WORDS = {
  budget_guard: W("stopped by Budget Guard", "stopped by Budget Guard"),
  accounts_empty: W("account at ₹0", "accounts at ₹0"),
  bank_transfers: "bank transfers to verify",
  losing_money: W("campaign losing money", "campaigns losing money"),
  ai_actions: W("AI action to approve", "AI actions to approve"),
  wrong_names: W("wrong campaign name", "wrong campaign names"),
  budget_requests_waiting: W("budget increase request waiting", "budget increase requests waiting"),
  lead_gap: W("not in CRM", "not in CRM"),
  delivery: W("not delivered to client CRMs", "not delivered to client CRMs"),
  intake_silent: null, // the title is the whole line ("No new lead for 47 min.")
  hot_waiting: W("hot lead not called", "hot leads not called"),
  feedback: W("client, no feedback 48h", "clients, no feedback 48h"),
  quality: W("campaign, lead quality dropped", "campaigns, lead quality dropped"),
  cpl_over: W("campaign over 1.5× ideal CPL", "campaigns over 1.5× ideal CPL"),
  no_lead_6h: W("campaign, no lead for 6 h", "campaigns, no lead for 6 h"),
  behind_target: W("behind target by 2 PM", "behind target by 2 PM"),
  fatigue: W("creative with ad fatigue", "creatives with ad fatigue"),
  rejected: W("ad rejected by Meta", "ads rejected by Meta"),
  ending_soon: W("campaign ending soon", "campaigns ending soon"),
  topups_due: "top-ups due today",
  running_out: W("client under 3 days", "clients under 3 days"),
  funds_stretched: "to top up, accounts stretched",
  no_ideal_cpl: W("project with no ideal CPL", "projects with no ideal CPL"),
  overspend_now: W("client over allowed budget", "clients over allowed budget"),
  accounts_disabled: W("ad account disabled by Meta", "ad accounts disabled by Meta"),
  pages_disconnected: W("Page not connected", "Pages not connected"),
};
// A campaign manager cannot decide a Budget Guard stop; the line says so.
const CM_WORDS = {
  budget_guard: W("stopped by guard, admin decides", "stopped by guard, admin decides"),
};

// Which section an item belongs to when the server left `section` out (an older
// backend); the contract's map.
export const SECTION_OF = {
  budget_guard: "inbox", accounts_empty: "inbox", bank_transfers: "inbox", losing_money: "inbox", ai_actions: "inbox",
  wrong_names: "inbox", budget_requests_waiting: "inbox",
  lead_gap: "leads", delivery: "leads", intake_silent: "leads", hot_waiting: "leads", feedback: "leads", quality: "leads",
  cpl_over: "campaigns", no_lead_6h: "campaigns", behind_target: "campaigns", fatigue: "campaigns", rejected: "campaigns",
  ending_soon: "campaigns",
  topups_due: "money", running_out: "money", funds_stretched: "money",
  no_ideal_cpl: "automation", overspend_now: "automation",
  accounts_disabled: "setup", pages_disconnected: "setup",
};
export const BANNER_KEYS = new Set(["lead_gap", "delivery", "intake_silent", "accounts_disabled", "pages_disconnected"]);
const BANNER_BUTTON = {
  lead_gap: "Open lead check ›",
  delivery: "Fix delivery ›",
  intake_silent: "Check intake ›",
  accounts_disabled: "Open ›",
  pages_disconnected: "Fix ›",
};

// ── small helpers ────────────────────────────────────────────────────────────
const text = (v) => (v == null ? "" : String(v));
export const num = (v) => {
  const n = Number(v);
  return v == null || v === "" || !Number.isFinite(n) ? null : n;
};
const pctText = (v) => {
  const n = num(v);
  return n == null ? "" : `${Math.round(n)}%`;
};
const plural = (n, one, many) => (n === 1 ? one : many);
const lower1 = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const isMoney = (it) => /^₹/.test(text(it.big_label).trim());
// "3 + 2" (ending_soon) → 3; a number → itself.
const countOf = (it) => {
  if (Array.isArray(it.ids) && it.ids.length && it.key === "losing_money") return it.ids.length;
  if (typeof it.big === "string") {
    const m = it.big.trim().match(/^-?\d+/);
    return m ? Number(m[0]) : null;
  }
  return num(it.big);
};
// An item is shown only when it has a count (the server leaves 0 rows out; this
// is the guard for a stray one).
export const hasCount = (it) => {
  if (it == null) return false;
  if (typeof it.big === "string") return it.big.trim() !== "" && !/^₹?\s*0(\.0+)?$/.test(it.big.trim());
  const n = num(it.big);
  return n == null ? true : n !== 0;
};
export const sectionOf = (it) => text(it?.section) || SECTION_OF[it?.key] || "inbox";
export const isBanner = (it) => (it?.banner != null ? Boolean(it.banner) : BANNER_KEYS.has(it?.key));

// Every red and amber item, red first (the server already sorts; this keeps a
// stray order honest), with count-0 rows dropped and each kind once.
export const allItems = (data) => {
  const red = (Array.isArray(data?.fix_now) ? data.fix_now : []).filter((it) => it && it.level !== "amber");
  const amber = (Array.isArray(data?.do_today) ? data.do_today : []).filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const it of [...red, ...amber]) {
    if (!hasCount(it)) continue;
    const k = text(it.key) || `${it.level}:${it.title}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ ...it, level: it.level === "red" ? "red" : "amber" });
  }
  return out;
};

// {count, words} for one item: "₹15,200" + "accounts at ₹0", "2" + "stopped by Budget Guard".
export const itemWords = (it, role) => {
  const spec = (isCm(role) && CM_WORDS[it.key]) || WORDS[it.key];
  if (spec === null) return { count: null, words: text(it.title).replace(/\.$/, "") };
  if (isMoney(it) && !(it.key === "losing_money" && Array.isArray(it.ids) && it.ids.length)) {
    const words = typeof spec === "string" ? spec : spec.many;
    const n = Array.isArray(it.ids) ? it.ids.length : null;
    // "₹15,200 top-ups · 2 accounts at ₹0" keeps the account count in sight.
    if (it.key === "accounts_empty" && n) return { count: fmtMoneyShort(it.big), words: `top-ups · ${n} ${plural(n, "account", "accounts")} at ₹0` };
    return { count: fmtMoneyShort(it.big), words: lower1(words) };
  }
  const n = countOf(it);
  const count = n == null ? fmtBig(it.big) : fmtBig(n);
  if (spec === undefined) return { count, words: lower1(text(it.title)) || text(it.big_label) };
  if (typeof spec === "string") return { count, words: spec };
  return { count, words: plural(n ?? 2, spec.one, spec.many) };
};

const line = (count, words, link, tone = "ink", extra = {}) => ({ count, text: words, link: link || null, tone, ...extra });
const naLine = (label) => line(null, `${label} · ${NOT_AVAILABLE}`, null, "na");
const itemLine = (it, role) => {
  const { count, words } = itemWords(it, role);
  // A banner item is red once, in the banner: its tile line is plain.
  return line(count, words, text(it.link), isBanner(it) ? "plain" : it.level, { key: it.key, banner: isBanner(it) });
};
// A calm line is hidden at 0 and says "Not available yet" at null.
const calmLine = (value, label, words, link, opts = {}) => {
  if (value === undefined || value === null) return opts.optional ? null : naLine(label);
  const n = num(value);
  if (n === null || n === 0) return null;
  const count = opts.money ? fmtMoneyShort(n) : fmtBig(n);
  return line(count, typeof words === "function" ? words(n) : words, link, opts.tone ?? "ink");
};

const pick = (data, key) => (data?.tiles && typeof data.tiles === "object" ? data.tiles[key] ?? null : null);

// ── the calm headline, tile by tile ──────────────────────────────────────────
// Returns {big: {value, label, tone}, sub, lines: [], notAvailable: []} from the
// tiles block alone (no items). `calmAsLine` is how the headline reads once the
// tile has items and the headline must drop to a line.
function calm(section, data, role, ctx) {
  const t = pick(data, section);
  const cm = isCm(role);
  const na = [];
  const lines = [];
  let big = null;
  let sub = "";
  let calmAsLine = null;
  const missing = (label) => {
    na.push(label);
    return { value: NOT_AVAILABLE, label: "", tone: "na" };
  };
  switch (section) {
    case "inbox": {
      big = { value: "Inbox is empty", label: "", tone: "ink", text: true };
      const alerts = calmLine(t?.unread_alerts, "New alerts", (n) => plural(n, "new alert", "new alerts"), text(t?.alerts_link) || "/inbox/alerts");
      const tasks = MY_WORK_ROLES.has(role)
        ? calmLine(t?.open_tasks, "Tasks in My work", "tasks in My work", text(t?.tasks_link) || "/my-work")
        : null;
      if (alerts) lines.push(alerts);
      if (tasks) lines.push(tasks);
      break;
    }
    case "leads": {
      const n = t?.leads_today ?? data?.today?.leads;
      big = n == null ? missing("Leads today") : { value: fmtBig(n), label: plural(num(n), "lead today", "leads today"), tone: "ink" };
      const q = pctText(t?.qualified_pct ?? data?.today?.qualified_pct);
      sub = q ? `${q} qualified` : "";
      const brokers = calmLine(t?.brokers_today, "Possible brokers today", (k) => plural(k, "possible broker today", "possible brokers today"), null, { optional: true });
      if (brokers) lines.push(brokers);
      // The numbers strip already shows today's leads: no demoted line here.
      break;
    }
    case "campaigns": {
      const n = t?.top_performers;
      const link = text(t?.top_link) || "/campaigns?view=all&top=1";
      big = n == null ? missing("Top performers") : { value: fmtBig(n), label: plural(num(n), "top performer", "top performers"), tone: "ink", link };
      const best = t?.best;
      sub = best && (best.client_name || best.cpl != null) ? `Best: ${text(best.client_name)}${best.cpl != null ? `, ${fmtMoneyShort(best.cpl)} CPL` : ""}` : "";
      if (n != null && num(n) > 0) calmAsLine = line(fmtBig(n), plural(num(n), "top performer", "top performers"), link);
      const att = calmLine(t?.attention, "Need attention", (k) => plural(k, "needs attention", "need attention"), "/campaigns", { optional: true });
      if (att) lines.push(att);
      const launched = calmLine(t?.launched_today, "Launched today", "launched today", null);
      if (launched) lines.push(launched);
      break;
    }
    case "money": {
      const v = t?.balance_held;
      const label = text(t?.balance_label) || (cm ? "held for your clients" : "held for all clients");
      big = v == null ? missing("Client balance held") : { value: fmtMoneyShort(v), label, tone: "ink" };
      if (v != null) calmAsLine = line(fmtMoneyShort(v), label, "/client-payments");
      if (!ctx.hasTopups) {
        const under = calmLine(t?.accounts_under_6h, "Ad accounts under 6 h", (k) => plural(k, "ad account under 6 h", "ad accounts under 6 h"), FUNDS_LINK, { optional: true });
        if (under) lines.push(under);
      }
      break;
    }
    case "clients": {
      const n = t?.active ?? data?.scope?.client_count;
      big = n == null ? missing("Active clients") : { value: fmtBig(n), label: cm ? "your clients" : "active", tone: "ink" };
      const h = t?.health;
      if (h && typeof h === "object") {
        sub = { health: { red: num(h.red) ?? 0, amber: num(h.amber) ?? 0, good: num(h.good) ?? 0 } };
      } else {
        sub = `Health · ${NOT_AVAILABLE}`;
        na.push("Health");
      }
      const dropped = calmLine(t?.dropped_band_week, "Dropped a band this week", "dropped a band this week", HEALTH_LINK, { optional: true, tone: h ? "amber" : "ink" });
      if (dropped) lines.push(dropped);
      const fresh = calmLine(t?.new_this_week, "New clients this week", (k) => plural(k, "new client this week", "new clients this week"), "/hub/clients", { optional: true });
      if (fresh) lines.push(fresh);
      break;
    }
    case "automation": {
      const saved = t?.saved_overnight;
      const paused = num(t?.paused_24h) ?? 0;
      const raised = num(t?.raised_24h) ?? 0;
      const pr = `Paused ${fmtBig(paused)} · raised ${fmtBig(raised)} ${plural(raised, "budget", "budgets")}`;
      if (saved != null) {
        big = { value: fmtMoneyShort(saved), label: "saved overnight", tone: "green" };
        sub = pr;
      } else if (t) {
        big = { value: fmtBig(paused), label: `paused in 24 h`, tone: "ink" };
        sub = `Raised ${fmtBig(raised)} ${plural(raised, "budget", "budgets")} · saved overnight: ${NOT_AVAILABLE.toLowerCase()}`;
        na.push("Saved overnight");
      } else {
        big = missing("Saved overnight");
      }
      const ic = t?.ideal_cpl;
      if (ic && typeof ic === "object" && num(ic.total) != null) {
        const done = num(ic.done) ?? 0;
        const total = num(ic.total) ?? 0;
        lines.push({
          ...line(`${fmtBig(done)} of ${fmtBig(total)}`, "projects have an ideal CPL", text(t?.ideal_cpl_link) || "/automation/ideal-cpl", done < total ? "amber" : "ink"),
          bar: { done, total, pct: total > 0 ? Math.max(0, Math.min(100, Math.round((done / total) * 100))) : 0 },
          key: "ideal_cpl_bar",
        });
      }
      break;
    }
    case "team": {
      const m = t?.first_call_minutes;
      big = m == null ? missing("Average first call") : { value: `${fmtBig(Math.round(num(m)))} min`, label: "avg first call", tone: "ink", link: SPEED_LINK };
      const s = t?.slowest;
      sub = s && s.name ? `Slowest today: ${text(s.name)}${s.minutes != null ? `, ${fmtBig(Math.round(num(s.minutes)))} min` : ""}` : "";
      const week = calmLine(t?.site_visits_week, "Site visits this week", (k) => plural(k, "site visit this week", "site visits this week"), `${SITE_VISITS_LINK}?when=week`);
      if (week) lines.push(week);
      if (cm) {
        const today = calmLine(t?.site_visits_today, "Site visits today", (k) => plural(k, "site visit today", "site visits today"), `${SITE_VISITS_LINK}?when=today`);
        if (today) lines.push(today);
      } else {
        const online = calmLine(t?.cms_online, "CMs online", (k) => plural(k, "CM online", "CMs online"), "/hub/team-managers");
        if (online) lines.push(online);
      }
      break;
    }
    default:
      big = missing(section);
  }
  for (const l of lines) if (l.tone === "na" && !na.includes(l.text.split(" · ")[0])) na.push(l.text.split(" · ")[0]);
  return { big, sub, lines, notAvailable: na, calmAsLine };
}

// The Clients tile has no server item: a red client, or one that dropped a band,
// is an amber "look" when Growth 4 health exists (prompt §3).
export const clientsAmber = (data) => {
  const t = pick(data, "clients");
  if (!t || !t.health || typeof t.health !== "object") return false;
  return (num(t.health.red) ?? 0) > 0 || (num(t.dropped_band_week) ?? 0) > 0;
};

// ── the tiles ────────────────────────────────────────────────────────────────
export function tileModel(data, role) {
  const items = allItems(data);
  const by = new Map();
  for (const it of items) {
    const s = sectionOf(it);
    if (!by.has(s)) by.set(s, []);
    by.get(s).push(it);
  }
  const hasTopups = items.some((it) => it.key === "topups_due");
  return SECTIONS.map((s) => {
    const own = by.get(s.key) ?? [];
    const c = calm(s.key, data, role, { hasTopups });
    const derivedAmber = s.key === "clients" && clientsAmber(data);
    const anyRed = own.some((it) => it.level === "red");
    const anyAmber = own.some((it) => it.level === "amber") || derivedAmber;
    const dot = anyRed ? "red" : anyAmber ? "amber" : "green";
    const isCalm = own.length === 0 && !derivedAmber;
    const label = sectionLabel(s, role);
    const link = s.link(role);

    let big;
    let sub;
    let lines;
    if (s.key === "inbox" && own.length) {
      big = { value: fmtBig(own.length), label: "to act on", tone: dot };
      sub = "";
      lines = [...own.map((it) => itemLine(it, role)), ...c.lines];
    } else if (own.length) {
      const [top, ...rest] = own;
      const w = itemWords(top, role);
      big = { value: w.count ?? "", label: w.count == null ? w.words : w.words, tone: top.level, link: text(top.link) || null, key: top.key, text: w.count == null };
      sub = text(top.why);
      lines = [...rest.map((it) => itemLine(it, role)), ...(c.calmAsLine ? [c.calmAsLine] : []), ...c.lines];
    } else {
      big = { ...c.big, tone: derivedAmber && c.big.tone === "ink" ? "amber" : c.big.tone };
      sub = c.sub;
      lines = c.lines;
    }
    const cap = s.cap ?? 4;
    const shown = lines.slice(0, cap);
    const more = Math.max(0, lines.length - cap);
    return {
      key: s.key,
      label,
      link,
      go: s.go ?? "›",
      tall: Boolean(s.tall),
      dot,
      tint: anyRed,
      big,
      sub,
      lines: shown,
      more,
      moreLink: link,
      calm: isCalm,
      notAvailable: c.notAvailable,
      items: own.length,
    };
  });
}

// ── the banner ───────────────────────────────────────────────────────────────
// "Sonu and Rahul told at 10:12." from Item.notified (newest first); "" if nobody.
export const notifiedSentence = (notified, viewerName = "") => {
  const rows = (Array.isArray(notified) ? notified : []).filter((n) => n && (n.name || n.at));
  if (!rows.length) return "";
  const at = fmtClockShort(rows[0].at);
  const names = rows.map((n) => text(n.name).trim()).filter(Boolean);
  const me = viewerName && names.length === 1 && names[0].split(" ")[0].toLowerCase() === viewerName.split(" ")[0].toLowerCase();
  if (me) return `You were told${at ? ` at ${at}` : ""}.`;
  const who = names.length <= 1 ? names[0] || "Someone" : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${who} told${at ? ` at ${at}` : ""}.`;
};

export const bannerTitle = (it) => {
  const n = countOf(it);
  const c = n == null ? "" : fmtBig(n);
  switch (it.key) {
    case "lead_gap":
      return `${c} Meta ${plural(n, "lead hasn't", "leads haven't")} reached the CRM today.`;
    case "delivery":
      return `${c} ${plural(n, "lead", "leads")} not delivered to client CRMs.`;
    case "intake_silent":
      return text(it.title).replace(/\.?$/, ".");
    case "accounts_disabled":
      return `${c} ad ${plural(n, "account", "accounts")} disabled by Meta.`;
    case "pages_disconnected":
      return `${c} ${plural(n, "Page", "Pages")} not connected to the lead gate.`;
    default:
      return text(it.title).replace(/\.?$/, ".");
  }
};

export const BANNER_MAX = 3;
export function bannerLines(data, viewerName = "") {
  const all = allItems(data).filter((it) => isBanner(it) && it.level === "red");
  const lines = all.slice(0, BANNER_MAX).map((it) => {
    const why = text(it.why).trim();
    const told = notifiedSentence(it.notified, viewerName);
    return {
      key: it.key,
      title: bannerTitle(it),
      why: [why ? why.replace(/\.?$/, ".") : "", told].filter(Boolean).join(" "),
      button: BANNER_BUTTON[it.key] || text(it.button_label) || "Open ›",
      link: text(it.link) || null,
    };
  });
  return { lines, more: Math.max(0, all.length - BANNER_MAX) };
}

// ── the header ───────────────────────────────────────────────────────────────
// Red + amber items across every tile and the banner, each kind once; the
// server's needs_you when it sends one, plus the Clients tile's derived amber.
export const needsYou = (data) => {
  const n = num(data?.needs_you);
  const base = n != null ? n : allItems(data).length;
  return base + (clientsAmber(data) ? 1 : 0);
};

// {before, strong, after, text}: "Good morning, Alok. **7 things** need you today."
export const headline = (name, n, greeting = "Good morning") => {
  const who = text(name).trim();
  const before = `${greeting}${who ? `, ${who}` : ""}. `;
  const k = num(n) ?? 0;
  if (k <= 0) return { before, strong: "", after: "Nothing needs you today.", text: `${before}Nothing needs you today.` };
  const strong = `${fmtBig(k)} ${plural(k, "thing", "things")}`;
  const after = k === 1 ? " needs you today." : " need you today.";
  return { before, strong, after, text: `${before}${strong}${after}` };
};

// "MONDAY 15 DEC · 10:30 AM · ALL CLIENTS"
export const eyebrow = (data, role, now = new Date()) => {
  const label = text(data?.scope?.label).trim() || (isCm(role) ? "your clients" : "all clients");
  return `${eyebrowDate(now)} · ${label}`.toUpperCase();
};

// ── the numbers strip ────────────────────────────────────────────────────────
const weekdayShort = (d = new Date()) => d.toLocaleDateString("en-IN", { weekday: "short" });
export function stripCells(today, now = new Date()) {
  const t = today ?? {};
  const change = num(t.spend_change_pct);
  const up = change != null && change >= 0;
  const q = pctText(t.qualified_pct);
  const w = pctText(t.within_ideal_pct);
  const clients = num(t.clients);
  return [
    {
      key: "spend",
      label: "Spend today",
      value: t.spend == null ? "—" : fmtMoneyShort(t.spend),
      sub: change == null ? "" : `${up ? "▲" : "▼"} ${Math.abs(Math.round(change))}% vs last ${weekdayShort(now)}`,
      tone: change == null ? "" : up ? "green" : "red",
    },
    { key: "leads", label: "Leads today", value: fmtBig(t.leads ?? 0), sub: q ? `${q} qualified` : "", tone: "" },
    { key: "cpl", label: "Average CPL", value: t.avg_cpl == null ? "—" : fmtMoneyShort(t.avg_cpl), sub: w ? `${w} within ideal` : "", tone: "" },
    {
      key: "live",
      label: "Live campaigns",
      value: fmtBig(t.live_campaigns ?? 0),
      sub: clients != null ? `${fmtBig(clients)} ${plural(clients, "client", "clients")}` : "",
      tone: "",
    },
  ];
}

// ── the Setup strip (admins only; the server leaves `setup` out otherwise) ───
const agoText = (iso, now) => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  const m = Math.max(0, Math.round((now.getTime() - d.getTime()) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
};
export const SYNC_STALE_MIN = 120;
export function setupModel(data, now = new Date()) {
  const s = data?.setup;
  if (!s || typeof s !== "object") return null;
  const synced = s.meta_sync_at ? new Date(s.meta_sync_at) : null;
  const syncOk = Boolean(synced && !Number.isNaN(synced.getTime()) && now.getTime() - synced.getTime() <= SYNC_STALE_MIN * 60000);
  const pc = num(s.pages_connected) ?? 0;
  const pt = num(s.pages_total) ?? 0;
  return {
    sync: { ok: syncOk, text: synced ? `Meta sync ${agoText(s.meta_sync_at, now)}` : "Meta sync: never" },
    tokens: { ok: s.tokens_ok !== false, text: s.tokens_ok !== false ? "Ad account tokens OK" : "Ad account tokens expired" },
    pages: { tone: pt > 0 && pc >= pt ? "green" : "amber", text: `Direct lead gate: ${fmtBig(pc)} of ${fmtBig(pt)} Pages connected` },
    link: text(s.link) || "/setup",
  };
}
