// The decisions of Campaigns ▸ All campaigns that can be checked without a browser: which
// request a URL stands for, which filters are on, what a click on a column header does, and
// whether the two Premium headers may be clicked. scripts/verify-campaigns-list.mjs runs
// against this file, so it imports nothing but the pre-RERA filter's own rules.
//
// The tab keeps everything in the URL, under its own names so they never collide with the other
// tabs': lq (search), lstatus, lstart (start date), ad_account, client_nomen_id, lsort, lpage,
// lsize, audience (a code such as AUD-PLOT-014). The pre-RERA filter is ?pre_rera=, the same name on every screen (components/prerera).
// The server filters, sorts and pages; nothing here downloads a list to work on it.
import { preReraOf } from "../../../components/prerera/preReraLogic.js";

export const SIZES = [50, 100, 200];
export const DEFAULT_SORT = "spend";

// The Start date choices, as the server names them (apps/campaigns/selectors_overview.STARTED).
// The server sends the list with the drop-down choices; this copy labels the control until
// that arrives, and is what an unknown value in the URL is checked against.
export const STARTED = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "last3days", label: "Last 3 days" },
  { key: "last7days", label: "Last 7 days" },
  { key: "thisMonth", label: "This month" },
  { key: "lastMonth", label: "Last month" },
];

export const STATUS = { active: "Running", paused: "Paused", completed: "Completed", draft: "Draft" };

// Today's columns. `sort` is what the server is asked for; the two `premium` ones can be sorted
// only while the server offers it (see premiumHeader).
export const COLUMNS = [
  { key: "id", label: "ID", sort: "id" },
  { key: "name", label: "Campaign", sort: "name" },
  { key: "client", label: "Client", sort: "client" },
  { key: "project", label: "Project", sort: "project" },
  { key: "account", label: "Ad account", sort: "account" },
  { key: "audience", label: "Audience", audience: true },
  { key: "status", label: "Status", sort: "status" },
  { key: "start", label: "Start", sort: "start" },
  { key: "stop", label: "Stop", sort: "stop" },
  { key: "cpl", label: "CPL", sort: "cpl", right: true },
  { key: "pcpl", label: "Premium CPL", sort: "premium_cpl", right: true, premium: true },
  { key: "rule", label: "Rule" },
  { key: "spend", label: "Spend", sort: "spend", right: true },
  { key: "pspend", label: "Premium spend", sort: "premium_spend", right: true, premium: true },
  { key: "leads", label: "Leads", sort: "leads", right: true },
];

// The Audience column and filter (audience tracking, 24 Dec 2026): only while the server sends them, and it does
// so to AAJneeti staff with the feature on. Without them the list is as it was.
export const audienceOf = (sp) => {
  const code = String(sp?.audience ?? "").trim().toUpperCase();
  return /^AUD-[A-Z]{2,8}-\d+$/.test(code) ? code : undefined;
};
export const showsAudiences = (rows, options) => Array.isArray(options?.audiences) || (rows ?? []).some((r) => Array.isArray(r.audiences));
export const columnsFor = (audiences) => COLUMNS.filter((c) => audiences || !c.audience);
export const audienceOptions = (list, picked) => {
  const out = (list ?? []).map((a) => ({ id: a.code, name: `${a.code} ${a.name ?? ""}`.trim(), count: a.campaigns }));
  return !picked || out.some((o) => o.id === picked) ? out : [{ id: picked, name: picked }, ...out];
};

const idOf = (v) => (/^\d+$/.test(String(v ?? "")) ? String(v) : undefined);
const text = (v) => String(v ?? "").trim() || undefined;

export const sizeOf = (sp) => (SIZES.includes(Number(sp?.lsize)) ? Number(sp.lsize) : 50);
export const sortOf = (sp) => sp?.lsort || DEFAULT_SORT;
// A start-date value the server does not know is dropped here, not sent: the server refuses an
// unknown one (422), and a mistyped link should open the list, not an error.
export const startedOf = (sp, choices = STARTED) =>
  (choices.some((c) => c.key === sp?.lstart) ? sp.lstart : undefined);
export const rangeOf = (sp) =>
  (sp?.from || sp?.to ? { from: sp.from, to: sp.to } : { range: sp?.range || "30d" });

// What the URL asks the server for: one page of the flat list.
export function listParams(sp = {}, choices = STARTED) {
  return {
    ...rangeOf(sp),
    page: Math.max(Math.floor(Number(sp.lpage)) || 1, 1),
    page_size: sizeOf(sp),
    q: text(sp.lq),
    status: STATUS[sp.lstatus] ? sp.lstatus : undefined,
    started: startedOf(sp, choices),
    ad_account: idOf(sp.ad_account),
    client_nomen_id: idOf(sp.client_nomen_id),
    audience: audienceOf(sp),
    pre_rera: preReraOf(sp),
    sort: sortOf(sp),
    top: sp.top === "1" ? 1 : undefined,
    attention: sp.attention === "1" ? 1 : undefined,
  };
}

// What the two drop-downs ask for: the range, and what is picked now (so it stays listed when
// the range moves on without it).
export function optionParams(sp = {}) {
  return { ...rangeOf(sp), ad_account: idOf(sp.ad_account), client_nomen_id: idOf(sp.client_nomen_id) };
}

// The filters that are on, by their URL name — the number on "Clear filters".
export function activeFilters(sp = {}, choices = STARTED) {
  const p = listParams(sp, choices);
  return [
    p.q && "lq", p.status && "lstatus", p.started && "lstart", p.ad_account && "ad_account",
    p.client_nomen_id && "client_nomen_id", p.audience && "audience", p.pre_rera && "pre_rera", p.top && "top",
    p.attention && "attention",
  ].filter(Boolean);
}

// "Clear filters": every filter off and back to page one. The range, the sort and the page
// size are not filters and stay as they are.
export const CLEARED = {
  lq: undefined, lstatus: undefined, lstart: undefined, ad_account: undefined,
  client_nomen_id: undefined, audience: undefined, pre_rera: undefined, top: undefined, attention: undefined,
  lpage: undefined,
};

// A click on a column header. The first click sorts the column its usual way (biggest spend
// and most leads first, cheapest CPL first, names A to Z); a second click turns it round.
export const nextSort = (current, column) =>
  (!column?.sort ? current : current === column.sort ? `-${column.sort}` : column.sort);
export const sortArrow = (current, column) =>
  (!column?.sort ? "" : current === column.sort ? " ▾" : current === `-${column.sort}` ? " ▴" : "");
export const isPremiumSort = (sort) => /^-?premium_(spend|cpl)$/.test(sort || "");

// Whether the two Premium headers can be clicked for the list now on screen, and what to say
// when they cannot. The Premium figures are what each campaign's own client is shown; the
// server works them out campaign by campaign, so it offers the sort only while the list is
// short enough, and only to the roles that are shown Premium figures at all. `premiumSort` is
// the list's meta.premium_sort.
export function premiumHeader(premiumSort) {
  if (!premiumSort) return { sortable: false, why: "" };
  if (premiumSort.available) return { sortable: true, why: "Sort by this column" };
  if (premiumSort.reason === "role") {
    return { sortable: false, why: "Premium figures are shown to admin and campaign managers only." };
  }
  return {
    sortable: false,
    why: "Too many campaigns to sort by Premium. Pick a shorter range, a client or an ad account first.",
  };
}

// The line under the filters when a link asks for a Premium sort the server could not do. The
// list is then in its usual order (biggest spend first), and should say so.
export function premiumNote(sort, premiumSort) {
  if (!isPremiumSort(sort) || !premiumSort || premiumSort.applied) return "";
  return premiumSort.reason === "role"
    ? "Premium figures are not shown to your login, so the list is sorted by spend."
    : "This list is too long to sort by Premium, so it is sorted by spend. Pick a shorter range, a client or an ad account, then sort again.";
}

// Whether a click on this header does anything.
export const canSort = (column, premiumSort) =>
  Boolean(column?.sort) && (!column.premium || premiumHeader(premiumSort).sortable);

// The Client drop-down's choices.
export const clientOptions = (clients = []) =>
  clients.map((c) => ({ id: String(c.id), name: c.name || `Client ${c.id}`, count: c.campaigns }));

// The Ad account drop-down's choices. Two ad accounts can share a name; when they do, each
// one's label ends with the last digits of its Meta id so the two can be told apart.
export function accountOptions(accounts = []) {
  const same = {};
  const keyOf = (a) => String(a.name ?? "").trim().toLowerCase();
  accounts.forEach((a) => { same[keyOf(a)] = (same[keyOf(a)] || 0) + 1; });
  return accounts.map((a) => {
    const name = a.name || `Ad account ${a.id}`;
    const tail = String(a.meta_account_id ?? "").replace(/^act_/i, "").slice(-5);
    return {
      id: String(a.id),
      name: same[keyOf(a)] > 1 && tail ? `${name} · …${tail}` : name,
      count: a.campaigns,
    };
  });
}

// The Campaign column's width. Drag the line at its right edge to change it, double-click the
// line to switch between the usual width and a wide one. The choice is kept on this computer
// under the old list's own key, so a width somebody picked there still applies here.
export const NAME_COL = { key: "campaigns.nameColWidth", min: 160, max: 900, usual: 260, wide: 520 };
export const nameWidth = (stored) => {
  const w = Number(stored);
  return w >= NAME_COL.min && w <= NAME_COL.max ? w : NAME_COL.usual;
};
export const dragWidth = (startWidth, movedBy) =>
  Math.min(NAME_COL.max, Math.max(NAME_COL.min, Math.round(startWidth + movedBy)));
export const toggleWidth = (width) => (width > NAME_COL.usual ? NAME_COL.usual : NAME_COL.wide);

// "Showing 51–100 of 412 campaigns".
export function showingLine(pagination, rowsOnPage) {
  const total = pagination?.total ?? 0;
  if (!total || !rowsOnPage) return "No campaigns";
  const first = ((pagination?.page ?? 1) - 1) * (pagination?.page_size ?? rowsOnPage) + 1;
  const n = (x) => Number(x).toLocaleString("en-IN");
  return `Showing ${n(first)}–${n(first + rowsOnPage - 1)} of ${n(total)} campaign${total === 1 ? "" : "s"}`;
}
