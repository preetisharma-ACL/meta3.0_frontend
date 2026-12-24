// The library's own rules, as plain functions so scripts/verify-audiences.mjs can check them: what is asked for, what
// a check before saving means, and what a pasted text still needs. Words about numbers: components/audiences/shared/words.js.
import { count } from "../../utils/scorecard.js";
import { addAlso } from "../../utils/audienceForm.js";
import { emptyForm, errorFields, fullForm, money, plural } from "../../components/audiences/shared/words.js";

// ── The list ─────────────────────────────────────────────────────────────────
export const PAGE_SIZE = 25;
export const MAIN_FILTERS = ["q", "property_type", "city", "period"];
export const MORE_FILTERS = ["project", "client", "made_by", "label", "state", "kind"];
export const LABELS = [{ value: "proven", label: "Proven" }, { value: "too_early", label: "Too early" }, { value: "new", label: "New, not tested" }];
export const STATES = [{ value: "active", label: "In use" }, { value: "stopped", label: "Not in use" }, { value: "attention", label: "Needs attention" }];
export const KINDS = [{ value: "plain", label: "Can be picked" }, { value: "ads_manager", label: "Made in Ads Manager" }, { value: "lookalike", label: "Lookalike" }];
// The columns that can be sorted, with the way they start: the cheapest and the newest first.
export const SORTS = { code: "", leads: "-", cpl: "", qualified_pct: "-", cpql: "", last_used: "-" };
export const nextSort = (now, key) => (now === `${SORTS[key]}${key}` ? (SORTS[key] ? key : `-${key}`) : `${SORTS[key]}${key}`);
export const sortState = (now, key) => (now === key ? "ascending" : now === `-${key}` ? "descending" : "none");
export const PERIODS = [{ value: "30", label: "Last 30 days" }, { value: "90", label: "Last 90 days" }, { value: "365", label: "Last 365 days" }, { value: "dates", label: "Choose dates" }];
export const usualPeriod = (rules) => (rules?.history_days ? `Last ${rules.history_days} days` : "Usual period");

const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
// Nothing chosen = the server's own period (AUDIENCE_HISTORY_DAYS).
export const rangeOf = (sp, today = new Date()) => {
  if (sp.period === "dates") return sp.from && sp.to && sp.from <= sp.to ? { from: sp.from, to: sp.to } : {};
  const days = Number(sp.period);
  if (!days) return {};
  return { from: iso(new Date(today.getTime() - (days - 1) * 86400000)), to: iso(today) };
};
// The page's address → what is asked of the server.
export const listParams = (sp, today) => {
  const out = { ...rangeOf(sp, today), page: Math.max(1, Number(sp.page) || 1), page_size: PAGE_SIZE, sort: sp.sort || undefined, past: sp.past === "1" ? 1 : undefined };
  for (const k of ["q", "property_type", "city", ...MORE_FILTERS]) if (sp[k]) out[k] = sp[k];
  return out;
};
export const filtersOn = (sp) => [...MAIN_FILTERS, ...MORE_FILTERS].filter((k) => sp[k]).length;
export const moreOn = (sp) => MORE_FILTERS.filter((k) => sp[k]).length;
export const noFilters = () => Object.fromEntries([...MAIN_FILTERS, ...MORE_FILTERS, "from", "to", "page"].map((k) => [k, undefined]));
export const pagesOf = (total, size = PAGE_SIZE) => Math.max(1, Math.ceil((Number(total) || 0) / (Number(size) || PAGE_SIZE)));

const pct = (v) => (v != null && v !== "" && Number.isFinite(Number(v)) ? `${Math.round(Number(v))}%` : null);
// "These numbers cover 82% of the spend and 76% of the leads." Never a share that nobody worked out.
export const coverageText = (c) => {
  const spend = pct(c?.spend_pct), leads = pct(c?.leads_pct);
  if (!spend && !leads) return "We can't say yet what share of the spend and leads these numbers cover.";
  const parts = [spend && `${spend} of the spend`, leads && `${leads} of the leads`].filter(Boolean).join(" and ");
  return `These numbers cover ${parts} in this period. For the rest, the audience is not known.`;
};
export const coverageDetail = (c) =>
  c?.spend_all == null ? "" : `${money(c.spend_known)} of ${money(c.spend_all)} spend, ${count(c.leads_known)} of ${count(c.leads_all)} leads.`;
export const rulesText = (r) => {
  const out = [];
  if (r?.min_spend != null && r?.min_leads != null) out.push(`Too early: less than ${money(r.min_spend)} spent or fewer than ${plural(r.min_leads, "lead")}.`);
  if (r?.proven_leads != null) out.push(`Proven: at least ${plural(r.proven_leads, "lead")} in ${plural(r.proven_campaigns ?? 2, "campaign")} or more, and cheaper than other audiences on the same projects and dates.`);
  out.push('Not available: too few clients told us what happened with the leads.');
  return out;
};

// ── Before saving ────────────────────────────────────────────────────────────
// What POST check/ said → what the screen does. `sure` = the person chose to save although one is nearly the same.
export const afterCheck = (d, sure = false) => {
  if (d?.refusal) return { step: "refused", message: d.refusal };
  if (d?.existing) return { step: "existing", audience: d.existing, message: `This is already ${d.existing.code}.` };
  if (!sure && d?.similar?.length) return { step: "similar", similar: d.similar };
  return { step: "save", auto_name: d?.auto_name || "" };
};
// What POST / answered, or how it failed.
export const afterSave = (d, message = "") =>
  !d?.audience ? { step: "error", message: "The server didn't say whether it was saved. Look in the library." }
    : d.made === false ? { step: "existing", audience: d.audience, message: d.message || message || `This is already ${d.audience.code}.` }
      : { step: "saved", audience: d.audience };
export const afterError = (e) => {
  const similar = errorFields(e).similar;
  if ((e?.code === "similar" || e?.status === 409) && Array.isArray(similar) && similar.length) return { step: "similar", similar };
  return { step: "error", message: e?.message === "Failed to fetch" ? "No connection. Check the internet and try again." : e?.message || "Could not save. Try again." };
};

// Always the check first. `check` and `create` are the two calls. The one that exists is sent too when it is for a project:
// the server then suggests that one there, and saves nothing new.
export const saveSteps = async (body, sure, check, create) => {
  try {
    const next = afterCheck((await check(body.targeting))?.data, sure);
    if (next.step !== "save" && !(next.step === "existing" && body.projects?.length)) return next;
    const r = await create({ ...body, ...(sure ? { even_if_similar: true } : {}) });
    return afterSave(r?.data, r?.message);
  } catch (e) {
    return afterError(e);
  }
};

// ── Where it ran ─────────────────────────────────────────────────────────────
// Every name as the server sent it, and a link only when it sent a number too. Another client's comes without one.
const named = (text, to, id) => ({ text: text || "Not known", href: id == null || id === "" ? null : `${to}/${id}` });
export const historyNames = (r) => ({ project: named(r.project, "/project", r.project_id), client: r.client || "Not known", campaign: named(r.campaign, "/campaign", r.campaign_id) });

// ── A pasted text ────────────────────────────────────────────────────────────
// Every line of the text is on screen. A line that was not found stops the saving until it is fixed or removed.
export const pasteLines = (d) => (d?.lines ?? []).map((l, i) => ({ ...l, id: i, done: l.status === "found" ? "found" : l.status === "not_found" ? "" : "not_used" }));
export const unsettled = (lines) => lines.filter((l) => l.status === "not_found" && !l.done).length;
// One of the near matches was chosen: into the form it goes, once. For a line that Meta knew under one name in two
// places, the chosen one takes the place of the other.
export const withOption = (form, line, option) => {
  let f = fullForm(form);
  if (line.status === "found") {
    const others = new Set((line.options ?? []).map((o) => String(o.key ?? o.id)));
    f = { ...f, cities: line.kind === "place" ? f.cities.filter((c) => !others.has(String(c.key))) : f.cities, interests: line.kind === "interest" ? f.interests.filter((i) => !others.has(String(i.id))) : f.interests };
  }
  const list = { interest: "interests", behaviour: "behaviors" }[line.kind];
  if (list && line.also != null) return { ...f, also: addAlso(f.also, line.also, list, option) };
  if (line.kind === "behaviour") {
    return f.behaviors.some((i) => String(i.id) === String(option.id)) ? f : { ...f, behaviors: [...f.behaviors, { id: option.id, name: option.name }] };
  }
  if (line.kind === "interest") {
    return f.interests.some((i) => String(i.id) === String(option.id)) ? f : { ...f, interests: [...f.interests, { id: option.id, name: option.name }] };
  }
  if (option.spot) return f.places.some((c) => c.key === option.spot.key) ? f : { ...f, places: [...f.places, option.spot] };
  if (line.kind === "place") {
    const key = option.key ?? option.id;
    if (f.cities.some((c) => String(c.key) === String(key))) return f;
    return { ...f, cities: [...f.cities, { key, name: option.name, region: option.region ?? "", radius: option.radius ?? line.radius ?? 17 }] };
  }
  return f;
};
export const kindWord = (k) => ({ place: "Place", interest: "Interest", behaviour: "Behaviour", age: "Age", gender: "Gender", advantage: "Advantage+" }[k] ?? "Other");
export const settledWord = (n) => (n === 1 ? "1 line was not found. Choose one of the matches or remove it." : `${n} lines were not found. Choose a match for each, or remove it.`);

// ── Claude ───────────────────────────────────────────────────────────────────
export const PROGRESS = ["Reading our past results…", "Claude is thinking of audiences…", "Looking up the places and interests in Meta…", "Almost there. This can take a minute…"];
export const progressAt = (seconds) => PROGRESS[seconds < 6 ? 0 : seconds < 20 ? 1 : seconds < 40 ? 2 : 3];
// A project whose city nobody has filled in: Claude needs one, so the box appears.
export const needsCity = (f) => !f.project?.id || !f.project.city;
export const mayAsk = (f) => !!(f.project?.id || f.property_type) && (!needsCity(f) || !!String(f.city || "").trim());
export const askBody = (f, session, reply) => ({
  ...(f.project?.id ? { project_id: f.project.id, ...(needsCity(f) ? { city: String(f.city || "").trim() } : {}) } : { property_type: f.property_type, city: String(f.city || "").trim() }),
  ...Object.fromEntries(["price", "notes", "research"].map((k) => [k, String(f[k] || "").trim()]).filter(([, v]) => v)),
  ...(session ? { session } : {}), ...(reply ? { reply: reply.trim() } : {}),
});
export const formOf = (x) => (x ? fullForm(x) : emptyForm());
