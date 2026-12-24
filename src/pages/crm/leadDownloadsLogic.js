// The words on Leads ▸ Lead downloads that need no browser: the "whose downloads" filter, and the
// filters somebody had on when they downloaded, as a person would say them.
// scripts/verify-campaigns-list.mjs runs against this file, so it imports nothing.

// ?by= in the address and in the request. Admins only: the server decides what a client login is sent.
export const BY = [
  { key: "all", label: "All" },
  { key: "staff", label: "AAJneeti staff" },
  { key: "client", label: "Client's team" },
];
export const byOf = (sp) => (BY.some((b) => b.key === sp?.by) ? sp.by : "all");
export const NO_ROWS = {
  all: "No downloads yet.",
  staff: "No downloads by AAJneeti staff yet.",
  client: "No downloads by a client's team yet.",
};

// The tabs of the leads list, as they are called there.
const TABS = {
  feedback_pending: "Feedback pending", not_called: "Not called", follow_ups: "Follow-ups",
  good: "Good leads", unassigned: "Unassigned", repeat: "Repeat enquiries",
};
const words = (key) => {
  const s = String(key ?? "").replace(/_/g, " ").trim();
  return s ? s[0].toUpperCase() + s.slice(1) : "";
};
const day = (iso) => {
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00`);
  return isNaN(d) ? String(iso) : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};
const nameIn = (list, value) => (list ?? []).find((x) => (x.value ?? x.key) === value)?.label;

// The stored filters ({ tab, q, status, ai_intent, client_id, campaign_id, start, end, pre_rera })
// as short sentences, in the order they stand on the leads list. [] = the whole list, no filter.
// `names`: { statuses, intents, preRera } are the lists the drop-downs are drawn from, and `clients`
// the clients in the file, so a client's number can be said by name.
// A filter this file does not know yet is still shown, in plain letters, never dropped.
export function filterWords(filters, names = {}) {
  const f = { ...(filters ?? {}) };
  const out = [];
  const take = (key) => {
    const v = f[key];
    delete f[key];
    return v == null || v === "" ? undefined : String(v);
  };
  take("page"); take("page_size");                   // where they were in the list, not a filter

  const from = take("from");
  const picked = take("picked");
  if (from) out.push(`Leads ticked one by one in the ${from}`);
  else if (picked) out.push("Leads ticked one by one");

  const tab = take("tab");
  if (tab && tab !== "all") out.push(`Tab: ${TABS[tab] ?? words(tab)}`);
  const q = take("q");
  if (q?.trim()) out.push(`Search: "${q.trim()}"`);
  const status = take("status");
  if (status) out.push(`Status: ${nameIn(names.statuses, status) ?? words(status)}`);
  const intent = take("ai_intent");
  if (intent) out.push(`AI rating: ${nameIn(names.intents, intent) ?? words(intent)}`);
  const pre = take("pre_rera");
  if (pre && pre !== "all") out.push(`Pre-RERA: ${nameIn(names.preRera, pre) ?? "filter on"}`);
  const client = take("client_id");
  if (client) out.push(`Client: ${(names.clients ?? []).find((c) => String(c.id) === client)?.name ?? `number ${client}`}`);
  const campaign = take("campaign_id");
  if (campaign) out.push(`One campaign: number ${campaign}`);
  const start = take("start"), end = take("end");
  if (start && end) out.push(start === end ? `Received on ${day(start)}` : `Received ${day(start)} to ${day(end)}`);
  else if (start) out.push(`Received from ${day(start)}`);
  else if (end) out.push(`Received up to ${day(end)}`);

  for (const key of Object.keys(f)) {
    const v = take(key);
    if (v) out.push(`${words(key)}: ${v}`);
  }
  return out;
}

// "Client not recorded" is the server's own sentence for a row from before 24 Dec 2026: nobody wrote
// down whose leads were in that file, and nothing here guesses.
export const clientsOf = (row) => {
  const list = row?.clients ?? [];
  return { names: list, text: list.length ? "" : row?.clients_text || "Client not recorded" };
};
