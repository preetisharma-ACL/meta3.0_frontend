import { createSignal } from "solid-js";
import { api } from "../api/api";

// ─── Pre-RERA campaigns (backend apps/prerera, /api/pre-rera/) ───────────────
// The RERA status of each project, the switch of each campaign type, the people who can approve a
// pre-RERA campaign, and the pre-RERA answers on a launch. AAJneeti staff only: the server answers 403
// to a client login on every address here.
//
// Who may do what is never worked out here from the login's role. The server says it with each answer:
// can_approve, can_switch, can_manage, can_mark, can_add_number, can_edit.
//
// The two types are compared by KEY only. What they are called comes from GET meta/ and may be
// changed on the server, so no screen writes a type's name itself: use typeName(key).
//
// Every call below answers the usual envelope { success, message, data, meta }, except the few that
// say otherwise.

const B = "/pre-rera";
const post = (url, body) => api(url, { method: "POST", body: JSON.stringify(body ?? {}) });
const put = (url, body) => api(url, { method: "PUT", body: JSON.stringify(body ?? {}) });
const patch = (url, body) => api(url, { method: "PATCH", body: JSON.stringify(body ?? {}) });
const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v != null && v !== "" && p.set(k, v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const EOI = "pre_rera_eoi";
export const PRELAUNCH = "developer_prelaunch";

// ─── The words, once per session ──────────────────────────────────────────────
// GET meta/ → { types: [{ key, name, what_for, rules: [..], is_on }], statuses: [{ key, label }],
//   filters: [{ key, label }], line_en, line_hi, unset_label }
//
// getMeta() answers that object itself (no envelope) and asks the server once; a failed read is not
// kept, so the next caller asks again. meta() is the same answer as a signal, null until it is here.
const [meta, setMeta] = createSignal(null);
export { meta };
let asked = null;

export const getMeta = () => {
  if (!asked) {
    asked = api(`${B}/meta/`).then(
      (r) => {
        if (!r?.data) throw new Error("Could not read the pre-RERA settings.");
        setMeta(r.data);
        return r.data;
      },
    ).catch((e) => {
      asked = null;
      throw e;
    });
  }
  return asked;
};
// After a switch or the wording changed: the next read asks the server again.
export const refreshMeta = () => {
  asked = null;
  return getMeta();
};

const labelIn = (list, key, word) => (list || []).find((x) => x.key === key)?.[word] ?? "";
export const typeName = (key) => labelIn(meta()?.types, key, "name");
export const statusLabel = (key) => labelIn(meta()?.statuses, key, "label");

// ─── Projects: the RERA status ────────────────────────────────────────────────
// GET projects/?status=&q=&live=1&page=&page_size= → data: rows (live campaigns first), and
//   meta.counts { total, marked, unmarked, number_missing, awaited, registered, blank_type, unmarked_live }
// row { id, name, property_type, property_type_label, developer_name, developer_aliases, city, state,
//   location, clients: [{ id, name }], live_campaigns, rera_status, rera_status_label, rera_number,
//   searched_on, note, marked_by, marked_at, rera_site: { state, url } | null, can_mark,
//   can_add_number, can_edit_developer, can_set_type, is_real_estate }
// They are the real-estate projects; the ones with no type yet are listed with ?status=blank_type.
export const BLANK_TYPE = "blank_type";
export const listReraProjects = (params) => api(`${B}/projects/${qs(params)}`);
// All four answer the project's row again.
// { status, searched_on?, note? }. { status: "awaited" } alone is enough: one click.
export const markProject = (id, body) => post(`${B}/projects/${id}/mark/`, body);
export const saveReraNumber = (id, reraNumber) => post(`${B}/projects/${id}/number/`, { rera_number: reraNumber });
export const saveProjectType = (id, propertyType) => post(`${B}/projects/${id}/type/`, { property_type: propertyType });
export const saveDeveloper = (id, name, aliases) =>
  post(`${B}/projects/${id}/developer/`, { developer_name: name, developer_aliases: aliases || [] });
// → [{ what, label, old, new, note, who, at }], newest first
export const reraHistory = (id) => api(`${B}/projects/${id}/history/`);

// The rows of a list answer, whichever way the page wrapper sent them.
export const rowsOf = (r) => (Array.isArray(r?.data) ? r.data : r?.data?.rows ?? r?.data?.results ?? []);

// One project's row (not an envelope), or null when this login may not see it, or when its type is one
// that RERA does not cover. A project with no type yet has a row: the type is asked for first.
export const findReraProject = async (id) => {
  let row;
  try {
    row = (await api(`${B}/projects/${id}/`))?.data;
  } catch (e) {
    if (e?.status === 404) return null;
    throw e;
  }
  return row?.id && (row.is_real_estate !== false || !row.property_type) ? row : null;
};

// GET /api/projects/types/ (apps/projects, not this app): every project type with its industry.
// → { types: [{ value, label, industry }], industries: [..] }. Asked once per session.
let typesAsked = null;
export const projectTypes = () => {
  if (!typesAsked) {
    typesAsked = api("/projects/types/").then((r) => r?.data ?? r).catch((e) => {
      typesAsked = null;
      throw e;
    });
  }
  return typesAsked;
};

// ─── Admin settings ───────────────────────────────────────────────────────────
// GET settings/ → { types: [{ key, name, what_for, rules, is_on, changed_by, changed_at }],
//     line_en, line_hi,
//     people: [{ user_id, name, email, role, role_label, is_active, can_switch, can_manage, added_by, added_at }],
//     can_switch, can_manage }
// `people` is the list of who can approve a pre-RERA campaign. The last two are about the person who
// asks: may they switch a type, and may they change the list. Every write below answers the settings again.
export const getPreReraSettings = () => api(`${B}/settings/`);
// Only ever called after the confirmation box.
export const setTypeSwitch = (type, on) => post(`${B}/settings/switch/`, { type, on, confirm: true });
export const saveWording = (lineEn, lineHi) => put(`${B}/settings/wording/`, { line_en: lineEn, line_hi: lineHi });
// Staff logins that are not on the list yet → [{ user_id, name, email, role, role_label }], 20 at most
export const peopleCandidates = (q) => api(`${B}/settings/people/candidates/${qs({ q })}`);
export const addPerson = (userId) => post(`${B}/settings/people/`, { user_id: userId });
export const setPersonSwitch = (userId, canSwitch) => patch(`${B}/settings/people/${userId}/`, { can_switch: canSwitch });
export const removePerson = (userId) => api(`${B}/settings/people/${userId}/`, { method: "DELETE" });

// ─── The pre-RERA answers on a launch, and on a change to a live campaign ─────
// GET launches/<id>/ and GET changes/<id>/ answer the same shape:
//   { applies, project: {..} | null, type, type_name, types: [{ key, name, is_on, why_not }],
//     public_source: { url, by, at } | null, developer_needed, line,
//     details: [{ kind, label, found: [{ text, where }] }], look_at: [sentence],
//     blockers: [{ key, title, message, action }], issues: [{ key, where, found, message }],
//     needs_approver, approvers: [name], can_approve, decision: { approved, by, at, note } | null, can_edit }
export const launchPreRera = (launchId) => api(`${B}/launches/${launchId}/`);
export const changePreRera = (changeId) => api(`${B}/changes/${changeId}/`);
// body { type?, public_source_url? }; an empty address takes the link away.
export const saveLaunchPreRera = (launchId, body) => post(`${B}/launches/${launchId}/`, body);
// The type of a campaign that is already live. A label only: nothing changes in Meta.
export const setCampaignType = (campaignId, type) => post(`${B}/campaigns/${campaignId}/type/`, { type });

// The one filter, the same on every list: ?pre_rera=<one of meta().filters>
export const FILTER_PARAM = "pre_rera";
