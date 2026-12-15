import { api } from "../api/api";

// ─── Home "Morning brief" (Step 2e; backend apps/home) ───────────────────────
// One read, GET /api/home/brief/, for admin, coordination, accounts and campaign
// managers. A client role is 403ed by the server and never calls this (RoleHome
// keeps their old Home). A 404 means the brief is switched off on the server
// (HOME_BRIEF_ENABLED=False) or not deployed yet: the Home route then shows the
// old Home for the rest of the session (see components/common/withFallback).
//
// Response (data):
//   {
//     generated_at: iso,
//     scope: { label: "all clients" | "your N clients" | "<CM>'s N clients", client_count },
//     fix_now:  [Item],            // red: money or leads being lost
//     do_today: [Item],            // amber
//     also_checked: [{ label, detail }],   // every check that ran and found nothing
//     today: { spend, spend_change_pct|null, leads, qualified_pct|null, avg_cpl|null,
//              within_ideal_pct|null, live_campaigns, clients },
//     ideal_cpl_gap: { missing, total },
//     greeting_name: str,
//     overspends_month: {                      // Budget control (Step 2g); may be absent
//       rows: [{ cm_id, cm, events, over_total, auto_cuts, red: bool }],  // admin, coordination
//       mine: { events, over_total } | null    // a campaign manager's own count
//     }
//   }
// Budget control also adds ordinary rows the page already knows how to draw:
//   overspend_now (red), funds_stretched (amber), budget_requests_waiting (amber).
// The "Overspends this month" card links each CM to
//   /automation?section=budget-control&cm=<cm_id>.
//   Item = { key, level: "red"|"amber", source, title, why, big: num|str, big_label,
//            button_label, link (a frontend path), notified: [{ name, at }], ids: [int] }
// Items arrive sorted (red first, then by money at risk, then count) and a row with
// count 0 is already left out; the page guards both anyway.
export const fetchHomeBrief = ({ cm } = {}) => {
  const q = cm ? `?cm=${encodeURIComponent(cm)}` : "";
  return api(`/home/brief/${q}`).then((r) => r?.data ?? r);
};

// The "Overspends this month" card: the server's rows, highest count first, with
// anything that has no CM id or no events left out. [] when the key is missing.
export const overspendRows = (brief) => {
  const rows = brief?.overspends_month?.rows;
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((r) => r && r.cm_id != null && Number(r.events) > 0)
    .sort((a, b) => Number(b.events) - Number(a.events));
};
// A CM's own count; null when there is none or it is 0 (the line is hidden at 0).
export const myOverspends = (brief) => {
  const m = brief?.overspends_month?.mine;
  if (!m || !(Number(m.events) > 0)) return null;
  return { events: Number(m.events), over_total: m.over_total ?? null };
};
export const budgetControlLink = (cmId) =>
  `/automation?section=budget-control${cmId != null && cmId !== "" ? `&cm=${encodeURIComponent(cmId)}` : ""}`;

// ─── Formatting shared by Home and Lead check ─────────────────────────────────
// Rupees the way the mock-ups print them: ₹4.82L past a lakh, ₹2.45Cr past a crore,
// plain en-IN grouping below. Strings are printed as sent (the server may already
// have formatted a money figure).
export const fmtMoneyShort = (v) => {
  if (v == null || v === "") return "—";
  if (typeof v === "string") return v;
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  const abs = Math.abs(n);
  if (abs >= 1e7) return `₹${(n / 1e7).toFixed(2).replace(/\.?0+$/, "")}Cr`;
  if (abs >= 1e5) return `₹${(n / 1e5).toFixed(2).replace(/\.?0+$/, "")}L`;
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
};

export const fmtBig = (v) => {
  if (v == null || v === "") return "—";
  if (typeof v === "string") return v;
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("en-IN") : String(v);
};

// "10:12" from an ISO time, in the browser's clock.
export const fmtClockShort = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
};

// "Sonu told 10:12 · Alok told 10:12" from Item.notified.
export const notifiedLine = (notified) =>
  (Array.isArray(notified) ? notified : [])
    .filter((n) => n && (n.name || n.at))
    .map((n) => `${n.name || "Someone"} told ${fmtClockShort(n.at)}`.trim())
    .join(" · ");

// The greeting follows the person's clock, not the server's.
export const greetingWord = (d = new Date()) => {
  const h = d.getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
};

// "MONDAY 15 DEC · 10:30 AM" for the eyebrow.
export const eyebrowDate = (d = new Date()) => {
  const day = d.toLocaleDateString("en-IN", { weekday: "long" });
  const date = d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
  return `${day} ${date} · ${time}`.toUpperCase();
};
