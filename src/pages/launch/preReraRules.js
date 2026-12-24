// What the launch screens decide about pre-RERA campaigns (24 Dec 2026), kept as plain functions so that
// scripts/verify-launch-fixes.mjs can import them. No Solid, no network.
//
// The rule itself lives in ONE place on the server (apps/prerera/gate.py) and is asked again at every
// Create, approval and change. This file only reads its answer: what a screen shows, which button goes
// where, and why a button is off. There is no override in here for anybody, an admin included.
// The two types are compared by key only; what they are called comes from the server.

export const EOI = "pre_rera_eoi";
export const PRELAUNCH = "developer_prelaunch";
const words = (v) => String(v ?? "").trim();
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ─── The gate's keys ──────────────────────────────────────────────────────────
// Which part of the panel each one is sorted out in.
export const PART_OF = {
  rera_project: "project", rera_type_of_project: "project-type", rera_status: "status", rera_number: "status",
  pre_rera_type: "type", pre_rera_switch: "type", pre_rera_asked: "asked", pre_rera_letter: "letter",
  pre_rera_developer: "status", pre_rera_source: "source", pre_rera_content: "words", pre_rera_ticks: "ticks",
  pre_rera: "words",                                         // the checklist's own line about the words
};
export const PRE_RERA_KEYS = Object.keys(PART_OF);
// "rera" on its own is the older check on the number in the ad: it keeps its own rules.
export const isPreReraKey = (key) => PRE_RERA_KEYS.includes(key) || /^pre_rera(_|$)/.test(String(key ?? ""));
// The buttons the server names on a line. None of them is posted to prelaunch/action/.
export const PRE_RERA_ACTIONS = [
  "choose_project", "set_project_type", "mark_rera", "choose_pre_rera_type", "pre_rera_settings",
  "answer_developer_asked", "add_letter", "verify_letter", "set_developer", "add_public_source", "fix_content",
  "give_ticks",
];
export const isPreReraAction = (kind) => PRE_RERA_ACTIONS.includes(kind);
export const partOf = (item) => PART_OF[item?.key] ?? "blockers";
// The id of a part on the page. The launch and an open change to it can both be there, so each has its own.
export const partId = (scope, part) => `pre-rera-${scope}-${part}`;
export const launchScope = (launchId) => `launch-${launchId}`;
export const changeScope = (changeId) => `change-${changeId}`;

// Scrolls to a part of the panel and puts the cursor in it. False when that panel is not on this page.
export const goToPart = (scope, part) => {
  const el = document.getElementById(partId(scope, part)) || document.getElementById(partId(scope, "panel"));
  if (!el) return false;
  // A part taller than the window is shown from its top, not from its middle.
  el.scrollIntoView({ behavior: "smooth", block: el.offsetHeight > window.innerHeight * 0.7 ? "start" : "center" });
  const box = el.querySelector("input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href]");
  setTimeout(() => (box ?? el).focus?.({ preventScroll: true }), 300);
  return true;
};

// ─── Does the panel show at all ───────────────────────────────────────────────
// "off"      a project with a RERA number, or one that is not real estate: nothing on the page changes
// "project"  no project is linked yet: it is chosen or created before anything else
// "type"     the project's own type is blank: it is asked for before anything else
// "full"     a real-estate project with no RERA number
export const panelMode = (d) => {
  if (!d) return "off";
  const blockers = d.blockers || [];
  const has = (key) => blockers.some((b) => b?.key === key);
  if (has("rera_project")) return "project";
  if (has("rera_type_of_project")) return "type";
  if (!d.applies && !blockers.length) return "off";
  if (!d.project) return "project";
  if (!words(d.project.property_type)) return "type";
  return "full";
};
// A type can be chosen, or changed for the other one, only while RERA is awaited.
export const mayChooseType = (d) => d?.project?.rera_status === "awaited";
export const letterNeeded = (d) => d?.developer_asked === true || d?.type === PRELAUNCH;
export const sourceNeeded = (d) => d?.type === EOI;

// ─── Why Create is off ────────────────────────────────────────────────────────
const undone = (d, b) => (b?.ticks?.length ? b.ticks : d?.ticks || []).filter((t) => !t.done);
// The blockers that stop the person who is preparing the launch. A tick that only an admin gives is
// given when approving, so on its own it never stops the launch from being sent.
export const createStops = (d) => (d?.blockers || []).filter((b) => {
  if (b.key !== "pre_rera_ticks") return true;
  const left = undone(d, b);
  return !left.length || left.some((t) => t.who !== "admin");
});
export const stopsText = (stops, lead = "Create is off.") => {
  if (!stops?.length) return "";
  const first = words(stops[0].message) || words(stops[0].title);
  const more = stops.length > 1 ? ` ${count(stops.length - 1, "more thing stands", "more things stand")} in the way.` : "";
  return `${lead} ${first}${more}`;
};
export const standsText = (n) => (n ? `${count(n, "thing stands", "things stand")} in the way` : "Nothing in the way");

// The panel lists every blocker, so another list on the same page (the pre-launch list, the checklist) says
// in ONE line how many there are and where they are. `panel` is the panel's own answer: null when there is no
// panel on the page, or it could not be read, and then the lines stay as they are, in full.
//   n      what that one line says: the panel's own number, so the page never shows two. 0 = no such line
//   lines  the lines that are still shown
export const foldRera = (lines, panel) => {
  const all = lines || [];
  const stands = (l) => isPreReraKey(l?.key) && (l.level ?? "block") === "block";
  const n = all.some(stands) ? panel?.blockers?.length || 0 : 0;
  return { n, lines: n ? all.filter((l) => !stands(l)) : all };
};
export const reraLine = (n) => `RERA: ${standsText(n)}`;
export const seeRera = (n) => `See ${n === 1 ? "it" : "them"} in the RERA part`;

// One wording problem. The place is shown in front of it already, so the sentence does not say it again.
export const issueText = (x) => {
  const t = words(x?.message), at = `${words(x?.where)}: `;
  const rest = at.length > 2 && t.startsWith(at) ? t.slice(at.length) : t;
  return rest.charAt(0).toUpperCase() + rest.slice(1);
};

// The wording problems and the ticks are listed in full in their own parts, so the list of blockers
// says how many there are and does not repeat them.
export const blockerText = (b, d) => {
  if (b?.key === "pre_rera_content" && d?.issues?.length)
    return `${count(d.issues.length, "thing in the ad breaks", "things in the ad break")} the rules of this type. ${d.issues.length === 1 ? "It is" : "Each one is"} listed under "What to change in the words".`;
  return words(b?.message);
};

// ─── Ticks ────────────────────────────────────────────────────────────────────
// The campaign manager and the admin each give the same tick about a video, so a tick says whose it is.
export const tickWhose = (tick) => (tick?.who === "admin" ? "Approving admin's tick" : "Campaign manager's tick");
// Those two are about the same rules, which are shown once, above the ticks. Under a tick: only its own.
const rulesIn = (tick) => (Array.isArray(tick?.rules) ? tick.rules : [tick?.rules]).filter((r) => words(r));
export const sharedRules = (ticks) => {
  const each = (ticks || []).map(rulesIn);
  return [...new Set(each.flat())].filter((r) => each.filter((list) => list.includes(r)).length > 1);
};
export const ownRules = (tick, shared) => rulesIn(tick).filter((r) => !shared.includes(r));
// Who may press a tick here. The server decides again, by the login.
export const mayTick = (tick, { admin = false, editable = false } = {}) => {
  if (!tick || tick.done) return false;
  return tick.who === "admin" ? admin : editable;
};
export const tickWaits = (tick) =>
  (tick?.who === "admin" ? "Not given yet. An admin gives it when approving." : "Not given yet. Only the campaign manager can give it.");

// ─── Approval ─────────────────────────────────────────────────────────────────
export const ONLY_ADMIN = "Only an admin can approve this.";
export const isPreReraLaunch = (d) => !!d && d.applies === true && !!d.type;
export const adminOnly = (d) => !!d && d.applies === true && (d.needs_admin === true || !!d.type);
// Why the Approve button of a launch or a change is off for an admin; "" when it may be pressed.
//   state: "loading" | "failed" | "ready"; expected: the row says it is a pre-RERA one
export const approveStop = ({ state, d, expected }) => {
  if (state === "loading") return expected ? "Reading the pre-RERA details…" : "";
  if (state === "failed") return expected ? "The pre-RERA details could not be read, so this can't be approved yet." : "";
  const blockers = d?.blockers || [];
  if (!blockers.length) return "";
  const ticksOnly = blockers.every((b) => b.key === "pre_rera_ticks");
  if (ticksOnly) {
    const left = undone(d, blockers[0]);
    if (left.some((t) => t.who === "admin")) return "Give the ticks above first.";
    return "The campaign manager has to tick that they watched the video first.";
  }
  const first = blockers.find((b) => b.key !== "pre_rera_ticks");
  return `This can't be approved. ${blockerText(first, d)}`;
};
// How the letter stands, in one line.
export const saidDay = (iso) => {
  const x = iso ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00` : iso) : null;
  return x && !isNaN(x) ? x.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
};
export const letterState = (x) => {
  if (!x) return "No letter on file.";
  if (x.withdrawn_at) return `Withdrawn on ${saidDay(x.withdrawn_at)}${words(x.withdrawn_reason) ? `: ${words(x.withdrawn_reason)}` : ""}.`;
  if (!x.verified_at) return "Uploaded, but no admin has verified it yet.";
  return `Verified${x.verified_by ? ` by ${x.verified_by}` : ""} on ${saidDay(x.verified_at)}.`;
};
// One ad on the approval card.
export const adName = (ad, i = 0) => words(ad?.name) || words(ad?.video?.tile_label) || `Ad ${i + 1}`;
// Only a file on a web address, or on this site, is ever played or shown.
const webFile = (u) => (/^(https?:\/\/|\/(?!\/))/i.test(words(u)) ? words(u) : "");
export const videoOf = (v) => ({
  play: v?.is_video ? webFile(v.file_url) : "",
  picture: webFile(v?.thumbnail_url) || (v && !v.is_video ? webFile(v.file_url) : ""),
});
// Who approves a launch or a change that waits. `admin`: the server says only an admin may.
export const whoApproves = (admin, what = "approves it") =>
  (admin ? `An admin ${what}. For a pre-RERA campaign a Tier 1 manager is not enough.` : `A Tier 1 manager or an admin ${what}.`);

// ─── A line of the checklist or of the approval card ──────────────────────────
// Nobody answers, ticks or overrides it there, an admin included: it goes away when the thing is done.
export const noOverride = (line) => !!line && (line.no_override === true || isPreReraKey(line.key));
// Said once under the approval card, however many of them there are.
export const STANDING_TEXT = "Nobody can allow a line marked \"Blocks it\", an admin included, and it is not part of an Approve here. Each one goes away when what it names is put right.";
export const NO_OVERRIDE_TEXT = "Nobody can allow this one, an admin included. It goes away when it is sorted out in the RERA part of the launch.";
// The same for a line that is not about RERA: a lead form that asks for Aadhaar, PAN or another ID.
export const noOverrideText = (line) => (isPreReraKey(line?.key) ? NO_OVERRIDE_TEXT
  : "Nobody can allow this one, an admin included. Change what it names, then check again.");

// ─── The public source ────────────────────────────────────────────────────────
// Only a plain web address is saved, and only one is ever shown as a link.
export const sourceLink = (url) => (/^https?:\/\/[^\s]+\.[^\s]+$/i.test(words(url)) ? words(url) : "");
export const sourceProblem = (url) =>
  (!words(url) ? "Paste the link first." : sourceLink(url) ? "" : "Paste the whole address, starting with https://");
export const hasSource = (s) => !!s && !!(words(s.url) || words(s.file_name));

// ─── The project a launch is linked to ────────────────────────────────────────
// The server links a launch to a project by its exact name.
export const sameProject = (list, name) => (list || []).find((p) => words(p.name) === words(name)) ?? null;
export const projectMatches = (list, text, most = 6) => {
  const q = words(text).toLowerCase();
  if (!q) return [];
  const starts = (p) => (words(p.name).toLowerCase().startsWith(q) ? 0 : 1);
  return (list || []).filter((p) => words(p.name).toLowerCase().includes(q)).sort((a, b) => starts(a) - starts(b)).slice(0, most);
};

// ─── The lead form ────────────────────────────────────────────────────────────
// A check on the form that names one of its questions is shown next to that question. The server says
// which one (`question`, a key); an older answer is matched by the question's own words.
export const checksForQuestion = (checks, q) => (checks || []).filter((c) => {
  if (c?.question != null) return String(c.question) === String(q?.key);
  const label = words(q?.label).toLowerCase();
  return !!label && label.length > 3 && c?.level === "block" && words(c?.message).toLowerCase().includes(`"${label}"`);
});
// The line that is already in the intro is marked, so it can be seen that it is there once.
export const splitLine = (text, line) => {
  const t = String(text ?? ""), l = words(line);
  const at = l ? t.indexOf(l) : -1;
  return at < 0 ? null : [t.slice(0, at), l, t.slice(at + l.length)];
};

// The example in the empty text box must not show what the chosen type may not say.
export const textExample = (type) =>
  (type ? "Write the ad text here. Keep to the rules of the chosen type, shown at the top." : "e.g. 3 BHK homes in Ghaziabad from ₹85 L. Possession 2027. Book your site visit.");
