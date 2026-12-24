// The decisions of the pre-RERA screens that have a right and a wrong answer, kept out of the pages so
// `npm run verify:pre-rera` can check them without a browser. No Solid, no network.
//
// The server has the last word on every rule here. These only decide what a screen offers, and what
// it says while something is still missing. Types and statuses are compared by key; what they are
// called comes from the server (services/preRera.js).

// Who opens the marking screen, and who opens the settings. The route guards in App.jsx and the menu in
// Sidebar.jsx carry the same two lists. Who can APPROVE is not a role: it is a list on the settings
// screen, and the server says it with each launch (can_approve).
export const MARK_ROLES = ["admin", "coordination", "campaign_manager"];
export const ADMIN_ROLES = ["admin"];
// Adding the RERA number stays with admin and coordination.
export const NUMBER_ROLES = ["admin", "coordination"];
export const mayMark = (role) => MARK_ROLES.includes(role);
export const mayAddNumber = (role) => NUMBER_ROLES.includes(role);

const words = (v) => String(v ?? "").trim();

// ─── The counter ──────────────────────────────────────────────────────────────
// "37 of 402 marked". Only the server's own count: no answer yet shows nothing, never "0 of 0".
export const counterText = (counts) =>
  Number.isFinite(counts?.total) && Number.isFinite(counts?.marked) ? `${counts.marked} of ${counts.total} marked` : "";
export const counterPct = (counts) =>
  counts?.total > 0 ? Math.min(100, Math.round((100 * (counts.marked ?? 0)) / counts.total)) : 0;

// ─── The queue ────────────────────────────────────────────────────────────────
// Whether this person can do something about a project: mark it, or first give it the type it lacks (the
// server says can_mark: false until it has one).
export const typeIsBlank = (row) => !words(row?.property_type);
export const maySetType = (row) => row?.can_set_type ?? row?.can_mark ?? false;
export const canAnswer = (row) => (typeIsBlank(row) ? maySetType(row) : row?.can_mark !== false);
// The next project for this person: in the server's order (live campaigns first), passing over the
// ones they skipped and the ones they may not mark. Null when this page has none for them.
export const nextInQueue = (rows, skipped) => (rows || []).find((r) => canAnswer(r) && !skipped.has(r.id)) ?? null;

// ─── Marking ──────────────────────────────────────────────────────────────────
// "RERA awaited" is one click: { status: "awaited" } and nothing else. The day it was searched and a note
// can be added, and only what was typed is sent, so that marking again never empties what is there.
export const AWAITED = "awaited";
export const markBody = (status, { searchedOn, note } = {}) => ({
  status,
  ...(status === AWAITED && words(searchedOn) ? { searched_on: words(searchedOn) } : {}),
  ...(words(note) ? { note: words(note) } : {}),
});
// What stops a mark. "" when it may be sent.
export const markProblem = (row, { searchedOn } = {}, today) => {
  if (typeIsBlank(row)) return "Set the project type first.";
  if (words(searchedOn) && today && words(searchedOn) > today) return "The date can't be in the future.";
  return "";
};

// A link from the server, only when it is a plain https address.
export const siteLink = (site) => (/^https:\/\/[^\s]+$/i.test(words(site?.url)) ? words(site.url) : "");

// The server keeps a note of this length (apps/prerera/status.py NOTE_MAX).
export const NOTE_MAX = 400;

// ─── Developer names ──────────────────────────────────────────────────────────
// "ABC Infra, ABC Group" typed in one box → ["ABC Infra", "ABC Group"], once each, any case.
export const aliasesOf = (text) => {
  const seen = new Set();
  return String(text ?? "").split(/[,\n]/).map(words).filter((a) => {
    const k = a.toLowerCase();
    if (!a || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};
// The server keeps no other names without the developer's own, and never empties a name.
export const developerProblem = (name) => (words(name).length < 2 ? "Type the developer's name." : "");

// ─── The project type ─────────────────────────────────────────────────────────
// `types` is the server's list: [{ value, label, industry }].
export const industryOf = (types, value) => (types || []).find((t) => t.value === value)?.industry ?? "";
export const isRealEstate = (types, value) => industryOf(types, value) === "Real estate";
// Leaving real estate also takes the project out of the RERA rule, so it is said before Save. Also
// for a blank type set to something else: the rule never starts for it.
export const typeWarning = (types, from, to) => {
  if (!words(to) || from === to) return "";
  if (!types?.length || isRealEstate(types, to)) return "";
  return words(from) && isRealEstate(types, from)
    ? "This takes the project out of real estate, so the RERA rule stops applying to it. While it has no RERA number, only an admin or coordination can do this. The change is logged with your name."
    : words(from) ? "" : "This type is not real estate, so the RERA rule will not apply to this project. The change is logged with your name.";
};
// Emptying the type of a project blocks its launches until somebody sets it again.
export const typeClearedWarning = (from, to) =>
  words(from) && !words(to) ? "Without a project type this project can't be launched until somebody sets it again." : "";

// ─── The settings screen ──────────────────────────────────────────────────────
// "Alok, Rishabh and Gaurav". The server sends names, never a sentence, where a screen has its own words.
export const namesOf = (list, joiner = "and") => {
  const who = (list || []).map(words).filter(Boolean);
  return who.length < 2 ? who.join("") : `${who.slice(0, -1).join(", ")} ${joiner} ${who.at(-1)}`;
};
// Why the switches are locked for this person ("" = they are not). `settings` is GET settings/.
export const switchLocked = (settings) => {
  if (!settings || settings.can_switch === true) return "";
  const who = namesOf((settings.people || []).filter((p) => p.can_switch && p.is_active !== false).map((p) => p.name));
  return who ? `Only ${who} can switch this.` : "Nobody on the list below can switch this yet.";
};
// Only an admin login can switch a type, so the box is offered for no other login.
export const canBeSwitcher = (person) => person?.role === "admin";

// ─── History ──────────────────────────────────────────────────────────────────
// An old or new value may be a key (a status, a type) or plain words: `label` turns a key into words.
export const historyWord = (value, label) => {
  const v = words(value);
  return v ? label(v) || v : "";
};
