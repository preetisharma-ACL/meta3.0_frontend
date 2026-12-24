import { createSignal } from "solid-js";
import { api, BASE_URL } from "../api/api";

// ─── Pre-RERA campaigns (backend apps/prerera, /api/pre-rera/) ───────────────
// The RERA status of each project, the lawyer's written OK and the switch of each campaign type,
// the developers' letters, and the pre-RERA answers on a launch. AAJneeti staff only: the server
// answers 403 to a client login on every address here.
//
// The two types are compared by KEY only. What they are called comes from GET meta/ and may be
// changed on the server, so no screen writes a type's name itself: use typeName(key).
//
// Every call below answers the usual envelope { success, message, data, meta }, except the few that
// say otherwise. The files (letters, the lawyer's OK, public sources) are private: they are fetched
// with the login's token (openPrivateFile), never linked to.

const B = "/pre-rera";
const post = (url, body) => api(url, { method: "POST", body: JSON.stringify(body ?? {}) });
const put = (url, body) => api(url, { method: "PUT", body: JSON.stringify(body ?? {}) });
const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v != null && v !== "" && p.set(k, v));
  const s = p.toString();
  return s ? `?${s}` : "";
};
// A form with a file in it. Empty values are left out; objects go as JSON text.
const form = (fields, file, fileField = "file") => {
  const fd = new FormData();
  Object.entries(fields || {}).forEach(([k, v]) => {
    if (v == null) return;
    fd.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  });
  if (file) fd.append(fileField, file);
  return fd;
};
const upload = (url, fields, file, fileField) => api(url, { method: "POST", body: form(fields, file, fileField) });

export const EOI = "pre_rera_eoi";
export const PRELAUNCH = "developer_prelaunch";

// ─── The words, once per session ──────────────────────────────────────────────
// GET meta/ → { types: [{ key, name, what_for, rules: [..], is_on }], statuses: [{ key, label }],
//   filters: [{ key, label }], details: [{ key, label }], searched_tick, line_en, line_hi, unset_label }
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
export const typeOf = (key) => (meta()?.types || []).find((t) => t.key === key) ?? null;
export const typeName = (key) => labelIn(meta()?.types, key, "name");
export const statusLabel = (key) => labelIn(meta()?.statuses, key, "label");
export const detailLabel = (key) => labelIn(meta()?.details, key, "label");

// ─── Projects: the RERA status ────────────────────────────────────────────────
// GET projects/?status=&q=&live=1&page=&page_size= → data: rows (live campaigns first), and
//   meta.counts { total, marked, unmarked, number_missing, awaited, registered, blank_type, unmarked_live }
// row { id, name, property_type, property_type_label, developer_name, developer_aliases, city, state,
//   location, clients: [{ id, name }], live_campaigns, rera_status, rera_status_label, rera_number,
//   searched_on, note, marked_by, marked_at, rera_site: { state, url } | null, can_mark,
//   can_add_number, can_edit_developer, can_set_type, is_real_estate,
//   letter: { id, verified, withdrawn } | null }
// They are the real-estate projects; the ones with no type yet are listed with ?status=blank_type.
export const BLANK_TYPE = "blank_type";
export const listReraProjects = (params) => api(`${B}/projects/${qs(params)}`);
// All four answer the project's row again.
export const markProject = (id, body) => post(`${B}/projects/${id}/mark/`, body); // { status, searched_tick, searched_on, note }
export const saveReraNumber = (id, reraNumber) => post(`${B}/projects/${id}/number/`, { rera_number: reraNumber });
export const saveProjectType = (id, propertyType) => post(`${B}/projects/${id}/type/`, { property_type: propertyType });
export const saveDeveloper = (id, name, aliases) =>
  post(`${B}/projects/${id}/developer/`, { developer_name: name, developer_aliases: aliases || [] });
// → [{ what, label, old, new, note, who, at }], newest first
export const reraHistory = (id) => api(`${B}/projects/${id}/history/`);

// The rows of a list answer, whichever way the page wrapper sent them.
export const rowsOf = (r) => (Array.isArray(r?.data) ? r.data : r?.data?.rows ?? r?.data?.results ?? r?.data?.letters ?? []);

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
// GET settings/ → { types: [{ key, name, is_on, can_turn_on, why_not, changed_by, changed_at,
//     lawyer_ok: ok | null, past: [ok] }], line_en, line_hi, letters_to_verify: [letter],
//     no_letter: [{ campaign_id, name, project, type }] }
//   ok { id, type, lawyer_name, given_on, conditions, file_name, uploaded_by, uploaded_at,
//        withdrawn_at, withdrawn_by, withdrawn_reason }
export const getPreReraSettings = () => api(`${B}/settings/`);
// Only ever called after the confirmation box. 409 no_lawyer_ok when the type has no OK on file.
export const setTypeSwitch = (type, on) => post(`${B}/settings/switch/`, { type, on, confirm: true });
export const saveWording = (lineEn, lineHi) => put(`${B}/settings/wording/`, { line_en: lineEn, line_hi: lineHi });
// fields { type, lawyer_name, given_on, conditions }
export const addLawyerOk = (fields, file) => upload(`${B}/lawyer-ok/`, fields, file);
export const withdrawLawyerOk = (id, reason) => post(`${B}/lawyer-ok/${id}/withdraw/`, { reason });
export const openLawyerOk = (ok) => openPrivateFile(`${B}/lawyer-ok/${ok.id}/file/`, ok.file_name);

// ─── Developer letters ────────────────────────────────────────────────────────
// letter { id, project_id, project_name, developer_company, signatory_name, signatory_designation,
//   signed_on, confirmed_details: { key: "the letter's own words" }, file_name, uploaded_by,
//   uploaded_at, says_asked, says_rera_status, says_penalty, verified_at, verified_by,
//   withdrawn_at, withdrawn_reason, counts }
export const listLetters = (projectId) => api(`${B}/letters/${qs({ project_id: projectId })}`);
// fields { project_id, developer_company, signatory_name, signatory_designation, signed_on, confirmed_details }
export const addLetter = (fields, file) => upload(`${B}/letters/`, fields, file);
export const verifyLetter = (id, ticks) => post(`${B}/letters/${id}/verify/`, ticks); // { says_asked, says_rera_status, says_penalty }
export const withdrawLetter = (id, reason) => post(`${B}/letters/${id}/withdraw/`, { reason });
export const openLetter = (letter) => openPrivateFile(`${B}/letters/${letter.id}/file/`, letter.file_name);

// ─── The pre-RERA answers on a launch, and on a change to a live campaign ─────
// GET launches/<id>/ and GET changes/<id>/ answer the same shape:
//   { applies, project: {..} | null, type, type_name, types: [{ key, name, is_on, why_not }],
//     developer_asked, public_source: { url, file_name, by, at } | null, letter | null, conditions,
//     line, blockers: [{ key, title, message, action }], issues: [{ key, where, found, message }],
//     ticks: [{ kind, who, label, rules, done, by, at }], needs_admin }
export const launchPreRera = (launchId) => api(`${B}/launches/${launchId}/`);
export const changePreRera = (changeId) => api(`${B}/changes/${changeId}/`);
// body { type, developer_asked, public_source_url }; `file` is the public source when it is a file.
export const saveLaunchPreRera = (launchId, body, file) =>
  file ? upload(`${B}/launches/${launchId}/`, body, file, "public_source_file") : post(`${B}/launches/${launchId}/`, body);
export const openLaunchSource = (launchId, fileName) => openPrivateFile(`${B}/launches/${launchId}/source-file/`, fileName);
export const tickLaunch = (launchId, kind, changeId) =>
  post(`${B}/launches/${launchId}/tick/`, { kind, ...(changeId != null ? { change_id: changeId } : {}) });
// The type of a campaign that is already live. A label only: nothing changes in Meta.
export const setCampaignType = (campaignId, type) => post(`${B}/campaigns/${campaignId}/type/`, { type });

// The one filter, the same on every list: ?pre_rera=<one of meta().filters>
export const FILTER_PARAM = "pre_rera";

// ─── Private files ────────────────────────────────────────────────────────────
// Fetched with the login's token and handed to the browser as a blob. A PDF or a picture opens in a
// new tab; anything else is downloaded, because an opened HTML or SVG file would run its scripts as
// this website. The server writes every opening to its log.
const SHOWN_IN_TAB = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp"]);

export async function openPrivateFile(path, fileName) {
  const auth = JSON.parse(localStorage.getItem("auth") || "null");
  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      headers: auth?.token ? { Authorization: `Bearer ${auth.token}` } : {},
    });
  } catch {
    throw new Error("The file could not be opened. Check your connection and try again.");
  }
  if (!res.ok) {
    let said = "";
    try {
      const body = await res.json();
      said = body?.error?.message || body?.message || body?.detail || "";
    } catch { /* not JSON */ }
    const err = new Error(
      res.status === 401 ? "Your session has ended. Reload the page and try again."
        : said || (res.status === 403 ? "You don't have permission to open this file."
          : res.status === 404 ? "This file is not there any more."
            : "The file could not be opened."),
    );
    err.status = res.status;
    throw err;
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  if (SHOWN_IN_TAB.has(blob.type.split(";")[0].trim().toLowerCase())) {
    const tab = window.open(url, "_blank");
    if (tab) {
      tab.opener = null;
      return;
    }
  }
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName || "file";
  document.body.appendChild(a);
  a.click();
  a.remove();
}
