// The decisions of the pre-RERA screens that have a right and a wrong answer, kept out of the pages so
// `npm run verify:pre-rera` can check them without a browser. No Solid, no network.
//
// The server has the last word on every rule here. These only decide what a screen offers, and what
// it says while something is still missing. Types and statuses are compared by key; what they are
// called comes from the server (services/preRera.js).

// Who marks projects and uploads letters, and who verifies, withdraws and switches (spec 1.2 and 1.3).
// The route guards in App.jsx and the menu in Sidebar.jsx carry the same two lists.
export const MARK_ROLES = ["admin", "coordination", "campaign_manager"];
export const ADMIN_ROLES = ["admin"];
// Adding the RERA number stays with admin and coordination.
export const NUMBER_ROLES = ["admin", "coordination"];
export const mayMark = (role) => MARK_ROLES.includes(role);
export const mayAddNumber = (role) => NUMBER_ROLES.includes(role);
export const mayDecide = (role) => ADMIN_ROLES.includes(role);

const words = (v) => String(v ?? "").trim();
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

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
// What "RERA awaited" still needs before Save works: the tick, the day it was searched and a note.
export const awaitedMissing = ({ tick, searchedOn, note }, today) => {
  const out = [];
  if (tick !== true) out.push("the tick");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(words(searchedOn))) out.push("the date you searched");
  else if (today && searchedOn > today) out.push("a date that is not in the future");
  if (!words(note)) out.push("a short note");
  return out;
};
export const missingText = (list) =>
  !list?.length ? "" : `Still needed: ${list.length === 1 ? list[0] : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`}.`;

// What stops this card's Save. "" when it may be pressed. "registered" can never be picked by hand: it
// follows from the number.
export const markProblem = (row, pick, answers, today) => {
  if (typeIsBlank(row)) return "Set the project type first.";
  if (pick === "number_missing") return "";
  if (pick === "awaited") return missingText(awaitedMissing(answers || {}, today));
  return "Pick one of the two.";
};
// What goes to POST mark/. The search answers belong to "awaited" only.
export const markBody = (pick, { tick, searchedOn, note } = {}) =>
  pick === "awaited"
    ? { status: pick, searched_tick: tick === true, searched_on: searchedOn, note: words(note) }
    : { status: pick, searched_tick: false, searched_on: null, note: words(note) };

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

// ─── The lawyer's OK and the switches ─────────────────────────────────────────
// Said on the settings screen until an OK is on file for the type.
export const lawyerNote = (types) => {
  const list = types || [];
  const without = list.filter((t) => !t.lawyer_ok);
  if (!list.length || !without.length) return "";
  if (without.length === list.length)
    return `No lawyer has confirmed ${list.length === 2 ? "either type" : "these types"}. They stay switched off until AAJneeti's lawyer gives a written OK for each and it is uploaded here.`;
  return `No lawyer has confirmed ${without.map((t) => t.name).join(" or ")}. It stays switched off until AAJneeti's lawyer gives a written OK and it is uploaded here.`;
};
// Why the switch of a type cannot be turned on ("" = it can). A switch that is on can always go off.
export const switchProblem = (type) => {
  if (!type || type.is_on) return "";
  if (type.can_turn_on && type.lawyer_ok) return "";
  return type.why_not || "Switched off until the lawyer's written OK is on file.";
};

// ─── Letters ──────────────────────────────────────────────────────────────────
export const LETTER_TICKS = [
  { key: "says_asked", label: "The developer asked for this campaign" },
  { key: "says_rera_status", label: "What the RERA status of the project is" },
  { key: "says_penalty", label: "The developer will cover any penalty" },
];
// It counts only after an admin has opened it and ticked that it says all three.
export const verifyProblem = (opened, ticks) => {
  if (!opened) return "Open the letter first.";
  const left = LETTER_TICKS.filter((t) => ticks?.[t.key] !== true).length;
  return left ? `Tick all three. ${plural(left, "is", "are")} left.` : "";
};
export const letterState = (letter) => {
  if (letter?.withdrawn_at) return { key: "withdrawn", label: "Withdrawn", tone: "slate" };
  if (letter?.verified_at) return { key: "verified", label: "Verified", tone: "green" };
  return { key: "waiting", label: "Waiting for an admin to verify", tone: "gold" };
};
// The details the letter confirms: only the ones somebody typed, in the letter's own words.
export const confirmedOf = (typed) =>
  Object.fromEntries(Object.entries(typed || {}).map(([k, v]) => [k, words(v)]).filter(([, v]) => v));
// The server takes these and nothing larger (apps/prerera/files.py), and says so itself. Said here too,
// before somebody waits for a large upload to be refused.
export const FILE_TYPES = [".pdf", ".jpg", ".jpeg", ".png", ".webp", ".heic", ".doc", ".docx"];
export const MAX_FILE_MB = 20;
export const fileProblem = (file, whenMissing) => {
  if (!file) return whenMissing;
  const name = String(file.name ?? "").toLowerCase();
  if (!FILE_TYPES.some((ext) => name.endsWith(ext))) return "Upload a PDF, a picture or a Word document.";
  if (file.size === 0) return "This file is empty.";
  return file.size > MAX_FILE_MB * 1024 * 1024 ? `The file is larger than ${MAX_FILE_MB} MB.` : "";
};
export const letterProblems = (f, file, today) => {
  const out = {};
  if (!words(f.developer_company)) out.developer_company = "Type the developer's company name.";
  if (!words(f.signatory_name)) out.signatory_name = "Type who signed the letter.";
  if (!words(f.signatory_designation)) out.signatory_designation = "Type the signatory's designation.";
  if (!words(f.signed_on)) out.signed_on = "Pick the date it was signed.";
  else if (today && f.signed_on > today) out.signed_on = "The date can't be in the future.";
  const wrongFile = fileProblem(file, "Choose the signed letter.");
  if (wrongFile) out.file = wrongFile;
  return out;
};
export const lawyerOkProblems = (f, file, today) => {
  const out = {};
  if (!words(f.lawyer_name)) out.lawyer_name = "Type the lawyer's name.";
  if (!words(f.given_on)) out.given_on = "Pick the date of the written OK.";
  else if (today && f.given_on > today) out.given_on = "The date can't be in the future.";
  const wrongFile = fileProblem(file, "Choose the lawyer's written OK.");
  if (wrongFile) out.file = wrongFile;
  return out;
};

// ─── History ──────────────────────────────────────────────────────────────────
// An old or new value may be a key (a status, a type) or plain words: `label` turns a key into words.
export const historyWord = (value, label) => {
  const v = words(value);
  return v ? label(v) || v : "";
};
