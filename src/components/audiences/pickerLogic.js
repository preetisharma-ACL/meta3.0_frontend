// The decisions of "Choose an audience" (audience tracking, 24 Dec 2026), as plain functions so that
// scripts/verify-audience-picker.mjs can run them. No Solid, no network. The server has the final say: it
// says in `audience` of the launch or change whether the settings are one of the library's. The words about
// numbers, dates and addresses are in shared/words.js.
import { leftOutOf } from "../../utils/audienceForm.js";
import { dayText, hasPlace } from "./shared/words.js";

export const NEW_WORDS = "This will be saved as a new audience";
export const MUST_PICK_WORDS = "Choose an audience from the library. If none of them fits, ask an admin or coordination to add one.";
export const MUST_PICK_MODE = "Choose an audience from the library.";
export const NOTHING_FOUND = "Nothing in the library matches this. Try fewer words, or a code such as AUD-PLOT-014.";
export const NO_SUGGESTIONS = "Nothing to suggest for this project yet. Search the library, or set the audience yourself.";
export const NO_PROJECT = "Choose the project first to see what fits it. You can also search the library.";
export const NO_SUGGESTIONS_PICK_ONLY = "Nothing to suggest for this project yet. Search the library.";
export const COULD_NOT_READ = "The library could not be read just now. You can still set the audience yourself.";
export const COULD_NOT_READ_PICK_ONLY = "The library could not be read just now. Try again in a minute.";
export const CODE = /^AUD-[A-Z]{2,8}-\d+$/;
// ?audience=AUD-PLOT-014 on the launch pages. Anything else in the address is ignored.
export const arrivedCode = (v) => {
  const c = String(v ?? "").trim().toUpperCase();
  return CODE.test(c) ? c : "";
};

// ─── The settings in the form ────────────────────────────────────────────────
const num = (v, d) => (Number.isFinite(Number(v)) && v !== "" && v != null ? Math.round(Number(v)) : d);
const ids = (g) => ["interests", "behaviors"].map((k) => [...new Set((g?.[k] || []).map((i) => String(i.id)))].sort());
const groups = (t) => [...new Set([t, ...(t?.also || [])].map(ids).filter((g) => g[0].length || g[1].length).map((g) => JSON.stringify(g)))].sort();
const spots = (t) => [
  (t?.cities || []).map((c) => `${c.key}:${c.city_only ? 0 : num(c.radius, 17) || 17}`).sort(),
  (t?.pins || []).map((p) => `${Number(p.lat).toFixed(4)},${Number(p.lng).toFixed(4)}:${num(p.radius, 10)}`).sort(),
  (t?.places || []).map((p) => `${p.key}:${num(p.radius, 5)}`).sort(), (t?.zips || []).map((z) => z.key).sort(),
];
const key = (t) => JSON.stringify([
  spots(t), spots(leftOutOf(t)), leftOutOf(t).regions.map((r) => String(r.key)).sort(), t?.advantage_audience ? [] : [...(t?.wider || [])].sort(),
  num(t?.age_min, 25), num(t?.age_max, 65), t?.genders?.[0] || 0,
  groups(t), !!t?.advantage_audience,
]);
// The same audience, whatever the order and the names. It only bridges the time between typing and saving.
export const sameSettings = (a, b) => key(a) === key(b);

// What the form holds now: the server's answer while nothing was typed since, else "new" until it is saved.
//   { state: "picked" | "changed" | "new" | "none", code, name, line, words }
export function audienceNow(audience, saved, form) {
  const none = { state: "none", code: "", name: "", line: "", words: "" };
  const a = audience ?? none;
  if (sameSettings(saved, form)) return { ...none, ...a, words: a.words || (["new", "changed"].includes(a.state) ? NEW_WORDS : "") };
  if (!hasPlace(form)) return none;
  return { ...none, state: a.state === "picked" || a.state === "changed" ? "changed" : "new", words: NEW_WORDS };
}

// ─── What is on screen ───────────────────────────────────────────────────────
//   state      audienceNow().state
//   canPick    the audience of this launch may still be changed
//   canType    this person may type one ("Campaign managers must pick from the library" is off, or not a CM)
//   choosing   null until they press Change / Choose / Hide, then true or false
//   editing    "Edit settings" was pressed
//   closed     a narrow place: the picker waits behind its button
//   replacing  the drawer that changes a live ad set's audience: the picker is what they came for
export function sectionView({ state, places, canPick, canType, choosing = null, editing = false, closed = false, replacing = false }) {
  const picked = state === "picked";
  const usual = !canType ? !picked || replacing : closed ? false : replacing ? true : state === "none" || state === "new";
  const picker = !!canPick && (choosing ?? usual);
  return {
    codeRow: picked,
    newRow: !!canPick && !picked && (state === "new" || state === "changed"),
    picker,
    mustPick: !!canPick && !canType && (!picked || editing),
    // The form as today. A picked audience folds it away until "Edit settings"; with nothing to read in it,
    // somebody who may not type gets no empty form.
    form: picked ? editing : canType || !canPick || !!places,
    readOnly: !canPick || !canType,
    // "Change" / "Choose an audience" opens the picker; with it open there is nothing to press.
    openLabel: !canPick || picker ? "" : picked ? "Change" : "Choose an audience",
    settingsLabel: !picked ? "" : editing ? "Hide settings" : canPick && canType ? "Edit settings" : "See settings",
    canHide: picker && (picked || !!canType),
  };
}
// How many clicks it takes from what is on screen to a picked audience: the suggestion itself, plus one when
// the picker has to be opened first. Alok's limit is 2.
export const clicksToPick = (view) => (view.picker ? 1 : view.openLabel ? 2 : Infinity);

// ─── The project's own city ──────────────────────────────────────────────────
const plain = (s) => String(s ?? "").trim().toLowerCase();
// "Use these people with Noida", for a library line: it knows the city's name.
export const otherCity = (line, projectCity) => !!projectCity?.key && !!plain(line?.city) && plain(line.city) !== plain(projectCity.name);
// ...and for what is in the form now, by Meta's own key. Pins are places somebody chose by hand: left alone.
export const formInOtherCity = (form, projectCity) => !!projectCity?.key && (form?.cities || []).length > 0
  && !(form.cities || []).some((c) => String(c.key) === String(projectCity.key) || plain(c.name) === plain(projectCity.name));
export const cityWords = (projectCity) => `Use these people with ${projectCity?.name ?? "the project's city"}`;

// ─── The list ────────────────────────────────────────────────────────────────
// Never one that can't be picked, whatever the server sent, and no code twice.
export function pickRows(rows, most = 20) {
  const seen = new Set();
  return (rows || []).filter((r) => r?.code && r.pickable !== false && r.is_active !== false && !r.needs_attention
    && !seen.has(r.code) && seen.add(r.code)).slice(0, most);
}
// "Choose another audience": the one that is chosen already is not suggested again.
export const suggestions = (rows, now = "") => pickRows((rows || []).filter((r) => r?.code !== now), 3);
export const offeredCodes = (...lists) => [...new Set(lists.flat().filter(Boolean).map((r) => r.code).filter(Boolean))];

// What pick/ is asked for. The project's id when the launch is linked to one, else what is known by name.
export const pickParams = (p, q = "") => ({
  project: p?.project || undefined,
  project_name: p?.project ? undefined : p?.projectName || undefined,
  property_type: p?.project ? undefined : p?.propertyType || undefined,
  city: p?.project ? undefined : p?.city || undefined,
  client: p?.client || undefined,
  launch: p?.launch || undefined,
  q: String(q || "").trim() || undefined,
});
// The city/ and create answers: the line itself, or { audience: line }.
export const lineOf = (r) => r?.data?.audience ?? r?.data ?? null;

// ─── The name of an added ad set ─────────────────────────────────────────────
// As it will be sent: the server's own `adset_name`. While the audience has no code yet the code is given
// when the ad set is made, and the screen says so.
export const adsetNameNote = (state) => (state === "picked" ? "Given by itself from the project and the audience's code."
  : "Given by itself. The audience's code is added when the ad set is made.");

// ─── The campaign page ───────────────────────────────────────────────────────
export const spanWords = (from, to) => (from && to ? `${dayText(from)} to ${dayText(to)}` : from ? `since ${dayText(from)}` : to ? `until ${dayText(to)}` : "");
// "Changed by Meta" and "Assumed…" are worth a mark; "Known" and "Launched in META 3.0" are not.
export const isAssumed = (row) => /^assumed/i.test(row?.sure_label || "") || row?.sure === "assumed";
export const isKnown = (row) => !/^not known/i.test(row?.sure_label || "") && row?.sure !== "unknown";
export const byMeta = (row) => row?.how === "meta" || /changed by meta/i.test(row?.how_label || "");
export const isPlain = (row) => !row?.kind || row.kind === "plain";
// "Copy to the library": for settings that are not in it as something that can be picked. A buyer lookalike belongs to
// its client, so there is nothing to copy.
export const canCopy = (row) => isKnown(row) && row?.kind !== "lookalike" && row?.audience?.kind !== "lookalike" && !(row?.audience?.code && isPlain(row) && isPlain(row.audience));

// ─── The project page ────────────────────────────────────────────────────────
// Suggested ones that are already in "used here" are marked there, not listed twice.
// To suggest one more: not the ones the team suggests already.
export const notSuggestedYet = (rows) => (rows || []).filter((r) => r.reason !== "team");
export function projectLists(data) {
  const used = data?.used || [];
  const suggested = data?.suggested || [];
  const team = new Set(suggested.map((x) => x.code));
  const ran = new Set(used.map((x) => x.code));
  return { used: used.map((x) => ({ ...x, team: team.has(x.code) })), suggested: suggested.filter((x) => !ran.has(x.code)) };
}
