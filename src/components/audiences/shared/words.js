// Audience tracking: what the screens say about an audience and its numbers. Plain functions, so
// scripts/verify-audiences.mjs can check them without a browser. Shapes: AUDIENCE_CONTRACT.md (Line, Numbers, Form).
//
// The server does every sum, every rule and every masking of names. Three things hold here:
//   * a number that is not known reads "Not available" (or "None yet"), never 0;
//   * under the limits an audience is "Too early", never good or bad;
//   * a name the server masked ("Another client") is shown as it came, with no link and nothing to guess from.
import { cpqlText, costPerVisitText, count, percent, rupees } from "../../../utils/scorecard.js";
import { NO_PLACE, WIDER_WARNING, alsoGroups, blankAudience, cityText, groupNames, hasPlace, leftOutNames, widerText } from "../../../utils/audienceForm.js";

export { cpqlText, costPerVisitText };
export const NOT_AVAILABLE = "Not available";
export const NOT_TESTED = "New, not tested yet";
export const LIBRARY = "/campaigns/audiences";
// Who the server answers under /api/audiences/ (apps/audiences/access.py STAFF_ROLES).
export const AUDIENCE_ROLES = ["admin", "coordination", "campaign_manager"];

// ── Addresses on the website ─────────────────────────────────────────────────
const query = (o) => {
  const q = new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)]));
  return q.size ? `?${q}` : "";
};
export const audiencePath = (code) => `${LIBRARY}/${encodeURIComponent(code)}`;
// The "New audience" page. { way: "claude" | "paste" | "meta" | "hand", project: id, campaign: id, from: code }.
// project: Claude starts with that project. campaign: "Copy from Meta" opens on that campaign. from: "Copy and change".
export const newAudiencePath = (o = {}) => `${LIBRARY}/new${query({ way: o.way, project: o.project, campaign: o.campaign, from: o.from })}`;
export const useInLaunchPath = (code) => `/campaigns/launch${query({ audience: code })}`;

// ── Numbers ──────────────────────────────────────────────────────────────────
const given = (v) => v != null && v !== "" && Number.isFinite(Number(v));
export const money = (v) => (given(v) ? rupees(v) : NOT_AVAILABLE);
export const howMany = (v) => (given(v) ? count(v) : NOT_AVAILABLE);
export const plural = (n, one, many = `${one}s`) => `${count(n)} ${Number(n) === 1 ? one : many}`;
// Nothing ran with it yet, so there is no number to show at all.
export const isNew = (n) => !n || n.label === "new";
// What to say instead of a row of numbers when there are none, or "" when there are.
export const noResults = (n) => {
  if (isNew(n)) return NOT_TESTED;
  return !Number(n.spend) && !Number(n.leads) && !Number(n.crm_leads) ? "Not used in these dates" : "";
};
// Cost per lead: with spend and no lead there is no cost yet, and that is not the same as not knowing.
export const cplText = (n) => (given(n?.cpl) ? rupees(n.cpl) : given(n?.leads) && Number(n.leads) === 0 && Number(n.spend) > 0 ? "No leads yet" : NOT_AVAILABLE);
// Too little feedback: a share of the leads would be a guess, also when the server's sum says 0.
export const qualifiedPctText = (n) => (!n || n.cpql_state === "not_available" || !given(n.qualified_pct) ? NOT_AVAILABLE : percent(n.qualified_pct, 0));
// The count itself is a fact as soon as there is one; "0" is only said when enough clients answered.
export const qualifiedText = (n) => {
  if (!given(n?.qualified)) return NOT_AVAILABLE;
  if (n.cpql_state !== "not_available") return count(n.qualified);
  return Number(n.qualified) > 0 ? `${count(n.qualified)} so far` : NOT_AVAILABLE;
};
export const shareText = (v) => (given(v) ? percent(v, 0) : NOT_AVAILABLE);
export const known = (text) => text !== NOT_AVAILABLE && text !== "None yet" && text !== "No leads yet";

// "18% cheaper than others" for a small place; the whole sentence is compare.words. `metric` (cpl | cpql): only when it is about that cost.
export const compareShort = (n, metric) => {
  const c = n?.compare;
  if (!c?.fair || !given(c.pct) || n.too_early || (metric && (c.metric || "cpl") !== metric)) return "";
  const pct = Math.round(Math.abs(Number(c.pct)));
  return pct === 0 ? "Same cost as others" : `${pct}% ${Number(c.pct) < 0 ? "cheaper" : "more expensive"} than others`;
};
export const compareTone = (n) => (!compareShort(n) || Math.round(Math.abs(Number(n.compare.pct))) === 0 ? "slate" : Number(n.compare.pct) < 0 ? "green" : "gold");
const sentence = (t) => (!t || /[.!?]$/.test(t) ? t || "" : `${t}.`);
export const compareLine = (n) => {
  if (noResults(n)) return "";
  if (n.too_early) return "Too early to compare with other audiences.";
  return sentence(n.compare?.words || "There is nothing fair to compare it with yet");
};

// The result in one line, for a picker or a small card. The server's own line wins.
export const resultLine = (a) => {
  if (a?.result_line) return a.result_line;
  const n = a?.numbers;
  if (noResults(n)) return noResults(n);
  if (n.too_early) return `Too early: ${plural(n.leads ?? 0, "lead")}`;
  return `${cplText(n)}${given(n.cpl) ? " per lead" : ""}, ${plural(n.leads ?? 0, "lead")}`;
};

// ── Chips ────────────────────────────────────────────────────────────────────
const LABEL_TONE = { new: "slate", too_early: "gold", proven: "green" };
const LABEL_TEXT = { new: "New", too_early: "Too early", proven: "Proven" };
// [{ text, tone, title? }] in the tones of the Pill in pages/prerera/bits.jsx.
export const chipsOf = (a) => {
  const out = [];
  if (!a) return out;
  const n = a.numbers;
  if (a.is_active === false) out.push({ text: "Not in use", tone: "slate" });
  if (a.needs_attention) out.push({ text: "Needs attention", tone: "crimson", title: a.needs_attention });
  if (a.kind && a.kind !== "plain") out.push({ text: a.kind_label || (a.kind === "lookalike" ? "Lookalike" : "Made in Ads Manager"), tone: "navy" });
  const label = n?.label || (isNew(n) ? "new" : "");
  if (label) out.push({ text: n?.label_text || LABEL_TEXT[label] || label, tone: LABEL_TONE[label] ?? "slate", key: label });
  if (n?.running) out.push({ text: "Running now", tone: "green" });
  if (a.advantage) out.push({ text: "Meta may go wider", tone: "navy", title: "Advantage+ audience is on, so Meta may also show the ad to other people." });
  return out;
};

// Why it can't be picked in a launch, or "".
export const whyNotPickable = (a) => {
  if (!a || a.pickable) return "";
  if (a.needs_attention) return a.needs_attention;
  if (a.kind === "lookalike") return "A lookalike belongs to one client's buyers, so it can't be used in a new campaign from here.";
  if (a.kind === "ads_manager") return "It has parts that our launch form can't show. Copy the parts we can use to get a new audience.";
  if (a.is_active === false) return "It is not in use. Press Use again first.";
  return "It can't be picked in a launch.";
};

// ── The form (cities, places, pins, ages, gender, interests, behaviours, the groups they must also match, Advantage+) ──
export { hasPlace };
export const emptyForm = blankAudience;
export const fullForm = (form) => ({ ...emptyForm(), ...(form || {}) });
export const formProblem = (form) => {
  if (!hasPlace(form)) return NO_PLACE;
  const { age_min: from, age_max: to } = fullForm(form);
  return !(from >= 18 && to <= 65 && from <= to) ? "Ages must be between 18 and 65, youngest first." : "";
};
export const genderText = (form) => (form?.genders?.[0] === 1 ? "Men" : form?.genders?.[0] === 2 ? "Women" : "All");
const pinsText = (pins) => (pins?.length ? [`${plural(pins.length, "map pin")}${pins.length === 1 ? ` (${pins[0].radius} km)` : ""}`] : []);
// [{ label, items: [...] }] to read, in the words of the launch form.
export const settingsOf = (form) => {
  const f = fullForm(form);
  return [
    { label: "Places", items: [...(f.cities || []).map((c) => cityText(c)), ...(f.zips?.length ? [`PIN ${f.zips.map((z) => z.name).join(", ")}`] : []), ...(f.places || []).map((c) => `${c.name || "A place"} +${c.radius} km`), ...pinsText(f.pins)] },
    ...(leftOutNames(f).length ? [{ label: "Left out", items: leftOutNames(f) }] : []),
    { label: "Age", items: [`${f.age_min} to ${f.age_max}`] },
    { label: "Gender", items: [genderText(f)] },
    ...(f.interests?.length || !f.behaviors?.length ? [{ label: "Interests", items: f.interests?.length ? f.interests.map((i) => i.name) : ["None"] }] : []),
    ...(f.behaviors?.length ? [{ label: f.interests?.length ? "or Behaviours" : "Behaviours", items: f.behaviors.map((i) => i.name) }] : []),
    ...alsoGroups(f).map((g) => ({ label: "Must also match", items: groupNames(g) })),
    { label: "Advantage+ audience", items: [f.advantage_audience ? "On. Meta may go wider than these settings" : "Off"] },
    ...(widerText(f) ? [{ label: "Meta may go wider", items: [`On ${widerText(f)}. ${WIDER_WARNING}`] }] : []),
  ];
};

// ── Small things ─────────────────────────────────────────────────────────────
// "24 Dec 2026". A plain date is that day here, not midnight in London.
export const dayText = (iso) => {
  if (!iso) return "";
  const s = String(iso);
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00` : s);
  return isNaN(d) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};
export const datesText = (row) => {
  const from = dayText(row?.from);
  const to = row?.running || !row?.to ? "now" : dayText(row.to);
  return from ? `${from} to ${to}` : row?.to ? `Until ${dayText(row.to)}` : "Dates not known";
};
export const lastUsed = (n) => (n?.running ? "Running now" : n?.last_used ? dayText(n.last_used) : "Not used yet");
// "Green Park, Palm Meadows and 3 more"
export const projectsText = (row) => {
  const names = row?.project_names ?? [];
  const more = Number(row?.more_projects) || 0;
  if (!names.length) return more ? plural(more, "project") : "None yet";
  return names.join(", ") + (more ? ` and ${more} more` : "");
};
// The errors of a refused call, whichever way the server sent them: { similar: [Line] } or { name: ["…"] }.
export const errorFields = (e) => e?.fields ?? e?.data?.error?.fields ?? e?.data?.errors ?? {};
export const errorWords = (e, fallback = "Something went wrong. Try again.") => {
  if (!e) return "";
  const m = String(e.message || "");
  return !m || m === "API Error" ? fallback : m === "Failed to fetch" ? "No connection. Check the internet and try again." : m;
};
