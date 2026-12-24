// The decisions of the pre-RERA label, filter and lead note that need no browser.
// scripts/verify-campaigns-list.mjs runs against this file, so it imports nothing.
//
// Code compares KEYS only. The names of the types and of the six filter choices come from the
// server (GET /pre-rera/meta/), so renaming a type there renames it on every screen.

// Where the filter lives in the page address, and what it is called in every request.
export const PARAM = "pre_rera";
export const TYPE_KEYS = ["pre_rera_eoi", "developer_prelaunch"];
export const UNSET = "unset";
// "all" is the filter being off. It is never written into the address and never sent.
export const FILTER_KEYS = [...TYPE_KEYS, "any", UNSET, "hide"];

// The value to send as ?pre_rera=, or undefined for "all". A mistyped or old link opens the whole
// list instead of an error.
export const preReraOf = (sp) => (FILTER_KEYS.includes(sp?.[PARAM]) ? sp[PARAM] : undefined);

// The same filter over rows that are already in the browser (two old lists download every campaign).
// A row has a label exactly when "All pre-RERA" shows it, so nothing here needs to know the rules.
export function keepsRow(value, filter) {
  if (!filter || filter === "all") return true;
  if (filter === "hide") return !value?.key;
  if (filter === "any") return Boolean(value?.key);
  return value?.key === filter;
}

// Who is shown the filter and the labels: AAJneeti staff, by the same named list as the server
// (apps/prerera/filters.staff_only). The server decides for itself what each login is sent; this is
// the second lock on the same door.
const STAFF = ["admin", "campaign_manager", "coordination", "accounts", "sales", "creative"];
const CLIENT_LOGINS = ["client", "client_staff"];
export const isStaffRole = (role) => STAFF.includes(role);
export const isClientRole = (role) => CLIENT_LOGINS.includes(role);

// A row's `pre_rera` as something to draw, or null. A campaign that has left pre-RERA (its RERA
// number was added) can still carry its history with no key: that has no label.
export const labelOf = (value, role) =>
  (value?.key && value?.label && !isClientRole(role) ? value : null);

// The "Pre-RERA type" column of a report file the browser builds (Excel, CSV, PDF, picture): the
// type's name, or an empty cell. Only a staff login's file has the column at all, and only while the
// file is for staff: a report made to be sent to a client (`forClient`) leaves the column out,
// because a client is never shown a type.
export const TYPE_COLUMN = "Pre-RERA type";
export const hasTypeColumn = (role, { forClient = false } = {}) => isStaffRole(role) && !forClient;
export const typeCell = (value) => (value?.key && value?.label) || "";

export const isUnset = (value) => value?.key === UNSET;

// Who is offered "Set type" on a campaign that shows "type not set": an admin, or a campaign manager
// (the server checks that the client is theirs).
export const maySetType = (value, role) =>
  isUnset(value) && ["admin", "campaign_manager"].includes(role);

// The same two people may correct a type that was picked by hand. A campaign that was approved and
// launched as a type keeps it (the server refuses), so nobody is offered a change there.
export const mayChangeType = (value, role) =>
  TYPE_KEYS.includes(value?.key) && !value?.launched_as && ["admin", "campaign_manager"].includes(role);

export const longDay = (iso) => {
  if (!iso) return "";
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00`);
  return isNaN(d) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

// "Launched as <type> on 24 Dec 2026", or "" when the campaign was not launched as one. The server
// sends the type's name, and keeps sending it after a RERA number has cleared the label.
export function launchedLine(value) {
  if (!value?.launched_as) return "";
  const day = longDay(value.launched_on);
  return `Launched as ${value.launched_as}${day ? ` on ${day}` : ""}`;
}

// The sentence of the note on a lead, whole. The developer's name is added only when the server's
// sentence does not already say it, so it is never written twice.
export function noteText(note) {
  const text = String(note?.text ?? "").trim();
  if (!text) return "";
  const dev = String(note?.developer ?? "").trim();
  return dev && !text.toLowerCase().includes(dev.toLowerCase()) ? `${text} Developer: ${dev}.` : text;
}
