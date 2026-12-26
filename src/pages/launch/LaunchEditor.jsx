import { For, Show, createEffect, createResource, createSignal, on, onCleanup } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import {
  CTA_LABEL, STATUS_TONE, autofill, copyFrom, createInMeta, discardLaunch, getLaunch, launchOptions,
  metaForms, metaInstagram, metaPages, removeCreative, requestAsset, retryLaunch, saveLaunch,
  setCreative, suggest, uploadCreative,
} from "../../services/launch";
import PrelaunchList, { PreviewBanner } from "./Prelaunch";
import LeadFormPreview from "./LeadFormPreview";
import {
  AUTOFILL_CHANGE, AUTOFILL_TARGET, DEFAULT_SLOTS, IMAGES_NOT_ALLOWED, adsNote, adsTitle, autofillText, canFill,
  creativeFor, isImageFile, ratioCheck, slotsFrom, suggestedCplText, twoVideosRequired,
} from "./launchFixes";
import { Badge, Button, Card, ErrorNote, Field, Loading, Modal, currentRole, fmtRs, fmtWhen, inputCls, useToast } from "../../components/crm/ui";
import CampaignInMeta from "./LaunchChanges";
import Checklist from "./Checklist";
import { Audience, LibraryPicker } from "./parts";
import AudiencePicker, { useArrivingAudience, useAudience } from "../../components/audiences/AudiencePicker";
import MetaShell, { AajneetiMark } from "./meta/MetaShell";
import AboutChip from "../../components/kb/AboutChip";
import MetaAdPreview from "./meta/MetaAdPreview";
import useActiveSection from "./meta/useActiveSection";
import { CARD_PAD, SECTION_H, MUTE, INK, BTN_GHOST, BTN_SECONDARY } from "./meta/metaStyle";
import { MonitorCard, SplitCard } from "./SafetyCards";
import { blankAudience, hasPlace, leftOutNames, leftOutOf, peopleText, placesText, widerText } from "../../utils/audienceForm";
import GrowthOptions from "./GrowthOptions";
import SuggestionPanel from "./Suggestion";
import AskIdealCpl from "../../components/cpl/AskIdealCpl";
import LaunchPanel from "../../components/prerera/LaunchPanel";
import { createStops, stopsText, textExample, whoApproves } from "./preReraRules";

const FIELDS = [
  "project_nomen", "ad_account_id", "name_owner", "daily_budget", "start_date", "end_date", "ad_category", "ideal_cpl",
  "page_id", "page_name", "instagram_user_id", "lead_form_id", "lead_form_name", "targeting", "primary_text",
  "headline", "description", "cta_type", "ticket_size_lakh",
];
const NO_AUDIENCE = blankAudience();
// The four video tiles (Fix 5, Batch 2 item 2): founder and project, each for Feed (4:5 or 1:1) and
// Stories/Reels (9:16). The server's `options.slots` wins when it sends them (slotsFrom); this is the
// default. Shared with the Create new campaign page (CreatePage.jsx). No static image at launch.
export const SLOTS = DEFAULT_SLOTS;

// How big the video is, read in the browser before it is sent (HTMLVideoElement videoWidth/videoHeight).
// null when the browser cannot read the file: the server measures it then.
export const measureVideo = (file) => new Promise((resolve) => {
  try {
    const v = document.createElement("video");
    const url = URL.createObjectURL(file);
    let done = false;
    const finish = (dims) => { if (done) return; done = true; URL.revokeObjectURL(url); resolve(dims); };
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => finish(v.videoWidth && v.videoHeight ? { width: v.videoWidth, height: v.videoHeight } : null);
    v.onerror = () => finish(null);
    setTimeout(() => finish(null), 8000);
    v.src = url;
  } catch {
    resolve(null);
  }
});

const Step = (p) => (
  <section id={p.sec ? `meta-${p.sec}` : undefined} class={`${CARD_PAD} mb-4 scroll-mt-20`}>
    <div class="flex items-center gap-2.5 mb-4 flex-wrap">
      <span class="w-7 h-7 rounded-full bg-[#0866ff] text-white text-[13px] font-bold flex items-center justify-center">{p.n}</span>
      <h2 class={SECTION_H}>{p.title}</h2>
      <Show when={p.note}><span class={`text-[13px] ${MUTE}`}>{p.note}</span></Show>
    </div>
    {p.children}
  </section>
);

export default function LaunchEditor(props) {
  const toast = useToast();
  const [l, setL] = createSignal(null);
  const [err, setErr] = createSignal(null);
  const [f, setF] = createStore({});
  const [busy, setBusy] = createSignal("");
  const [dirty, setDirty] = createSignal(false);
  // The to-do list sits in the bar that stays on screen, so it opens only when asked for.
  const [showList, setShowList] = createSignal(false);
  // A launch started with "Quick launch" opens as the short form. The full form shows the same draft.
  const [fullView, setFullView] = createSignal(false);
  // Goes up each time the server sends the draft back. The checklist reads itself again then,
  // because the server runs the checks again on every save and every swapped ad.
  const [ver, setVer] = createSignal(0);

  const load = async () => {
    try {
      const r = await getLaunch(props.id);
      apply(r.data);
    } catch (e) {
      setErr(e);
    }
  };
  const apply = (d) => {
    setL(d);
    const next = {};
    FIELDS.forEach((k) => (next[k] = d[k] ?? (k === "targeting" ? {} : "")));
    next.targeting = { ...NO_AUDIENCE, ...(d.targeting || {}) };
    setF(reconcile(next));
    setDirty(false);
    setVer((v) => v + 1);
  };
  // The same, for an answer that touches only part of the page: what the CM is typing is kept.
  const took = (d) => {
    if (!dirty()) return apply(d);
    setL(d);
    setVer((v) => v + 1);
  };
  load();

  // While Meta is building it, check every 5 seconds.
  const timer = setInterval(() => l()?.status === "building" && load(), 5000);
  onCleanup(() => clearInterval(timer));

  const [opts] = createResource(() => l()?.client_id, (cid) => launchOptions(cid));
  const o = () => opts()?.data || {};
  const editable = () => !!l()?.can_edit;
  // Audience tracking (24 Dec 2026). While it is off nothing on this page is different.
  const audiencesOn = () => opts.state === "ready" && o().audiences_on === true;
  const library = useAudience(audiencesOn);
  const audienceOpen = () => editable() && !(l()?.locked || []).includes("targeting");
  const locked = (k) => !editable() || (l()?.locked || []).includes(k) || (k === "targeting" && library.typeLocked());
  const set = (k, v) => {
    setF(k, v);
    setDirty(true);
  };
  const setT = (k, v) => {
    setF("targeting", k, v);
    setDirty(true);
  };
  // The draft again, keeping what is being typed (after a pre-launch button or a new lead form).
  const reload = async () => {
    try {
      took((await getLaunch(props.id)).data);
    } catch (e) {
      setErr(e);
    }
  };
  const [leadForm, setLeadForm] = createSignal(false);     // the lead-form preview (Fix 3)
  // An audience of the library: saved at once, on its own. The server copies its settings into the draft and keeps
  // the code. What is being typed elsewhere is kept.
  const pickAudience = async (line, offered) => {
    const r = await saveLaunch(props.id, { audience_code: line.code, audience_offered: offered, _source: source() });
    setF("targeting", reconcile({ ...NO_AUDIENCE, ...(r.data.targeting || {}) }));
    setFilled("geo", undefined);
    setFilled("age", undefined);
    took(r.data);
  };

  // ---------------------------------------------------------------- the RERA rule (24 Dec 2026)
  // What the server says about this launch's project (components/prerera/LaunchPanel.jsx reads it). Null for
  // a project with a RERA number, or one that is not real estate: nothing on this page changes then.
  const [pre, setPre] = createSignal(null);
  const stops = () => createStops(pre());
  // The rules are read on what is saved, so with something typed and not saved it says that too.
  const whyOff = (lead) => (stops().length ? `${stopsText(stops(), lead)}${dirty() ? " Save to check it again." : ""}` : "");
  // The launch is linked to a project by its name when the name is saved. So a new name is saved as soon as
  // it is chosen, on its own (what is being typed elsewhere is kept): its RERA status shows at once.
  const linkProject = async (name) => {
    const r = await saveLaunch(props.id, { project_nomen: name, _source: source() });
    setF("project_nomen", name);
    took(r.data);
    return true;
  };
  const projectChosen = () => {
    if (locked("project_nomen") || (f.project_nomen || "").trim() === (l().project_nomen || "")) return;
    linkProject((f.project_nomen || "").trim()).catch((e) => toast.show(e.message, "crimson"));
  };

  // ---------------------------------------------------------------- Fix 2: auto-fill
  // Once, when the client and the project are both set: the server's last-used ad account, Page,
  // form, Instagram, geography and ages go into EMPTY fields only, each with a grey "Using …, ….
  // Change?" line under it. The ideal CPL box is never filled: it gets a line and a suggestion.
  const [filled, setFilled] = createStore({});            // key → the field the server sent
  const [autoCpl, setAutoCpl] = createSignal(null);        // { ideal_cpl, suggested_cpl }
  let autofilledFor = "";
  const applyAutofill = async (d) => {
    const fields = d.fields || {};
    const next = {};
    const take = (key, target, value, name) => {
      if (!canFill(key, fields[key], f) || locked(target)) return;
      set(target, value);
      if (name) set(name[0], name[1]);
      next[key] = fields[key];
    };
    take("ad_account", "ad_account_id", Number(fields.ad_account?.value));
    take("page", "page_id", String(fields.page?.value ?? ""), ["page_name", fields.page?.label || ""]);
    take("lead_form", "lead_form_id", String(fields.lead_form?.value ?? ""), ["lead_form_name", fields.lead_form?.label || ""]);
    take("instagram", "instagram_user_id", String(fields.instagram?.value ?? ""));
    if (canFill("geo", fields.geo, f) && !locked("targeting")) {
      setT("cities", fields.geo.value.cities || []);
      setT("pins", fields.geo.value.pins || []);
      setT("places", fields.geo.value.places || []);
      setT("zips", fields.geo.value.zips || []);
      setT("left_out", leftOutOf(fields.geo.value));
      next.geo = fields.geo;
    }
    // Ages: the form shows 25–60 by default, so "empty" is read from the saved draft, not the form.
    if (fields.age?.value && !locked("targeting") && (next.geo || canFill("age", fields.age, { targeting: l()?.targeting || {} }))) {
      setT("age_min", fields.age.value.age_min);
      setT("age_max", fields.age.value.age_max);
      next.age = fields.age;
    }
    setFilled(reconcile(next));
    setAutoCpl({ ideal_cpl: fields.ideal_cpl || null, suggested_cpl: d.suggested_cpl || null });
    if (Object.keys(next).length) await save(true);      // so the server (and the pre-launch list) see it
  };
  // "Use in a new campaign" on an audience's page arrives as ?audience=<code>.
  const arriving = useArrivingAudience({
    code: () => (audiencesOn() && audienceOpen() ? props.audience : ""),
    ready: () => !!l()?.client_id && !!l()?.project_id,
    pick: (code) => pickAudience({ code }, []),
    done: () => props.onAudienceUsed?.(),
    say: (words, tone) => toast.show(words, tone),
  });
  createEffect(on(() => [l()?.client_id, l()?.project_id, editable(), ["ready", "errored"].includes(opts.state) && library.ready()], async ([cid, pid, ok, known]) => {
    if (!cid || !pid || !ok || !known) return;
    const key = `${cid}:${pid}`;
    if (autofilledFor === key) return;
    autofilledFor = key;
    try {
      const r = await autofill(cid, pid, props.id);
      await arriving.wait();
      await library.settled();
      if (r?.data && r.data.enabled !== false) await applyAutofill(r.data);
    } catch {
      /* the form works without it */
    }
  }));
  // The line is shown while the value the server filled is still the one in the form.
  const using = (key) => {
    const fld = filled[key];
    if (!fld) return null;
    const target = AUTOFILL_TARGET[key]?.[0];
    if (target === "targeting") return fld;
    return String(f[target] ?? "") === String(fld.value ?? "") ? fld : null;
  };
  // "Change?" puts the cursor in the usual picker.
  let acctEl, pageEl, formEl, audEl;
  const focusField = (key) => {
    if (key === "page" || key === "instagram") setChangePage(true);
    const el = { ad_account: acctEl, page: pageEl, instagram: pageEl, lead_form: formEl }[key] || audEl?.querySelector("input");
    setTimeout(() => { el?.scrollIntoView?.({ behavior: "smooth", block: "center" }); el?.focus?.(); }, 50);
  };
  const Using = (p) => (
    <Show when={using(p.k)}>
      <span class="block mt-1 text-xs text-[#8f96ad]">
        {autofillText(p.k, using(p.k))}{" "}
        <Show when={!locked(AUTOFILL_TARGET[p.k]?.[0])}>
          <button type="button" class="font-semibold text-[#0866ff] hover:underline" onClick={() => focusField(p.k)}>{AUTOFILL_CHANGE}</button>
        </Show>
      </span>
    </Show>
  );

  const save = async (quiet) => {
    const body = {};
    FIELDS.forEach((k) => {
      if (!locked(k)) body[k] = f[k] === "" && ["daily_budget", "ideal_cpl", "ad_account_id", "start_date", "end_date", "ticket_size_lakh"].includes(k) ? null : f[k];
    });
    body._source = source();
    setBusy("save");
    try {
      const r = await saveLaunch(props.id, body);
      apply(r.data);
      if (!quiet) toast.show("Saved");
      return true;
    } catch (e) {
      const fields = e.fields ? Object.entries(e.fields).map(([k, v]) => `${k}: ${v}`).join(" · ") : "";
      toast.show(`${e.message} ${fields}`, "crimson");
      return false;
    } finally {
      setBusy("");
    }
  };

  // "Too many fields? Use Quick launch." (Part A of the chat prompt): the same draft, shown as the
  // short form. What was typed so far is saved first, so nothing is lost on the way.
  const useQuick = async () => {
    if (dirty() && !(await save(true))) return;
    setBusy("quick");
    try {
      const r = await saveLaunch(props.id, { quick: true });
      apply(r.data);
      setFullView(false);
      toast.show("This is the same draft in the short form.");
    } catch (e) { toast.show(e.message, "crimson"); } finally { setBusy(""); }
  };

  const run = async (what) => {
    if (dirty() && editable() && !(await save(true))) return;
    setBusy(what);
    try {
      const r = what === "create" ? await createInMeta(props.id) : what === "retry" ? await retryLaunch(props.id) : await discardLaunch(props.id);
      apply(r.data);
      toast.show(r.message || "Done");
    } catch (e) {
      const probs = e.fields?.problems;
      toast.show(probs ? "Some things need fixing first (see the list at the top)." : e.message, "crimson");
      if (probs) setShowList(true);
      load();
    } finally {
      setBusy("");
    }
  };

  // Only the Pages this client is allowed on are offered. If the right one is missing,
  // the CM asks for it here and an admin or a Tier 1 manager decides (never the CM).
  const [ask, setAsk] = createStore({ open: false, id: "", reason: "", busy: false });
  const askForPage = async () => {
    const id = ask.id.replace(/\D/g, "");
    if (!id) return toast.show("Enter the Page ID. It is numbers only.", "crimson");
    if (!ask.reason.trim()) return toast.show("Say why this client should be advertised on this Page.", "crimson");
    setAsk("busy", true);
    try {
      const r = await requestAsset({ client_id: l().client_id, kind: "page", meta_id: id, reason: ask.reason.trim() });
      toast.show(r.message || "Asked. An admin or a Tier 1 manager decides.");
      setAsk({ open: false, id: "", reason: "", busy: false });
    } catch (e) {
      toast.show(e.message, "crimson");
      setAsk("busy", false);
    }
  };

  // ---------------------------------------------------------------- Meta lookups
  const acct = () => f.ad_account_id || null;
  const [pages] = createResource(acct, (a) => metaPages(a, l()?.client_id).catch((e) => ({ error: e.message })));
  const [forms, { refetch: refetchForms }] = createResource(
    () => (acct() && f.page_id ? [acct(), f.page_id] : null),
    ([a, p]) => metaForms(a, p, l()?.client_id).catch((e) => ({ error: e.message })),
  );
  // What can be picked. Meta's list is already cut down to this client's approved Pages by the
  // server; when Meta can't be read, the approved list itself is offered. Typing an ID is for
  // admins only (the server refuses it from anyone else), so nobody lands on a wrong Page by typo.
  const approvedPages = () => (o().assets?.page || []).map((a) => ({ id: a.meta_id, name: a.name || a.meta_id }));
  const pageList = () => ((pages()?.data || []).length ? pages().data : approvedPages());
  const canType = () => !!l()?.can_type_ids;
  const [typePage, setTypePage] = createSignal(false);
  const [typeForm, setTypeForm] = createSignal(false);
  const [changePage, setChangePage] = createSignal(false);
  // Exactly one approved Page, and it is the one on the draft: shown as filled in, with "change".
  const onlyPage = () => {
    const a = approvedPages();
    return a.length === 1 && a[0].id === String(f.page_id || "") ? a[0] : null;
  };
  const approvedForms = (page) => (o().assets?.lead_form || []).filter((a) => !a.page_id || a.page_id === String(page || ""));
  const usualForm = (page) => {
    const fs = approvedForms(page);
    return fs.find((a) => a.is_usual) || (fs.length === 1 ? fs[0] : null);
  };
  const isUsual = (id) => (o().assets?.lead_form || []).some((a) => a.meta_id === id && a.is_usual);
  const formList = () => (!forms()?.error && (forms()?.data || []).length
    ? forms().data : approvedForms(f.page_id).map((a) => ({ id: a.meta_id, name: a.name || a.meta_id })));
  const pickPage = (id, name) => {
    set("page_id", id);
    set("page_name", id ? name || pageList().find((x) => x.id === id)?.name || "" : "");
    const u = id ? usualForm(id) : null;          // the client's usual form for this Page, when it has one
    set("lead_form_id", u?.meta_id || "");
    set("lead_form_name", u?.name || "");
  };
  const pickForm = (id) => {
    set("lead_form_id", id);
    set("lead_form_name", id ? formList().find((x) => x.id === id)?.name || "" : "");
  };
  createEffect(on(() => f.page_id, async (page, prev) => {
    if (!page || prev === undefined || page === prev || !acct() || locked("page_id")) return;
    try {
      const r = await metaInstagram(acct(), page);
      set("instagram_user_id", r.data?.id || "");
    } catch {
      /* no Instagram account linked: Facebook only */
    }
  }));

  const copy = async (campaignId) => {
    if (!campaignId) return;
    if (dirty()) await save(true);
    setBusy("copy");
    try {
      const r = await copyFrom(props.id, Number(campaignId), source());
      apply(r.data);
      toast.show(r.message);
    } catch (e) {
      toast.show(e.message, "crimson");
    } finally {
      setBusy("");
    }
  };

  const project = () => (o().projects || []).find((p) => p.name === f.project_nomen);
  const quickMode = () => !!l()?.quick && editable() && !fullView();
  // Which screen an input came from, for the History tab.
  const source = () => (quickMode() ? "quick" : "form");

  // ---------------------------------------------------------------- Quick launch: the suggestion
  // It only reads (past campaigns, Meta searches, the AI when on). The launch changes when the CM
  // presses "Use this audience" or "Use ₹X as ideal CPL", and both stay editable afterwards.
  const doSuggest = async (body) => {
    if (dirty() && !(await save(true))) return;
    setBusy("suggest");
    try {
      const r = await suggest(props.id, body);
      apply(r.data);
      toast.show(r.message || "Suggestion ready");
    } catch (e) {
      toast.show(e.message, "crimson");
    } finally {
      setBusy("");
    }
  };
  const useSuggestedAudience = async (next) => {
    set("targeting", next);
    if (await save(true)) toast.show("Audience filled in. You can still change it.");
  };
  const useCpl = async (v) => {
    set("ideal_cpl", String(v));
    if (await save(true)) toast.show(`Ideal CPL set to ₹${Number(v).toLocaleString("en-IN")}. The approver confirms it.`);
  };
  const audienceLine = () => {
    const t = f.targeting || {};
    if (!hasPlace(t)) return "No cities yet";
    const who = t.genders?.[0] === 1 ? "men" : t.genders?.[0] === 2 ? "women" : "all genders";
    return `${placesText(t, false)} · ages ${t.age_min} to ${t.age_max} · ${who} · ${peopleText(t) || "0 interests"}${leftOutNames(t).length ? ` · left out: ${leftOutNames(t).join(", ")}` : ""}${widerText(t) ? ` · Meta may go wider on ${widerText(t)}` : ""}`;
  };
  const suggestion = () => (
    <SuggestionPanel l={l()} f={f} set={set} opts={o()} project={project()} acct={acct()} busy={busy()}
      editable={editable()} audienceLocked={locked("targeting")} audienceAbove={audiencesOn()}
      onSuggest={doSuggest} onUseAudience={useSuggestedAudience} onUseCpl={useCpl} />
  );
  // "Choose an audience", round the audience form, in the full form and in Quick launch.
  const Chooser = (p) => (
    <AudiencePicker on={audiencesOn()} audience={l().audience} saved={l().targeting} value={f.targeting} canPick={audienceOpen()}
      project={l().project_id} projectName={f.project_nomen} client={l().client_id} launch={props.id}
      propertyType={project()?.property_type || l().project_property_type} city={project()?.city || l().project_city}
      waitingFor={props.audience && !l().project_id ? props.audience : ""} quiet={p.quiet} quietLine={audienceLine()} onPick={pickAudience}>
      {p.children}
    </AudiencePicker>
  );
  // The server says whether both videos, in both sizes, are needed (LAUNCH_REQUIRE_TWO_VIDEOS) or one is enough.
  const twoVideos = () => twoVideosRequired(o());
  const tiles = () => slotsFrom(o());


  // ---------------------------------------------------------------- the form's parts
  // The full form and the quick form show the same fields in a different order, so each part is
  // written once here and placed by both.
  const cplSet = () => !l().quick && (project()?.ideal_cpl || l().has_ideal_cpl);
  const projectField = () => (
    <>
      <Field label="Project (2nd part of the name, as in the Nomenclature sheet)">
        <input class={inputCls} list="launch-projects" disabled={locked("project_nomen")} value={f.project_nomen}
          onInput={(e) => set("project_nomen", e.currentTarget.value)} onChange={projectChosen} placeholder="e.g. DurgaResidency" />
        <datalist id="launch-projects"><For each={o().projects || []}>{(p) => <option value={p.name} />}</For></datalist>
        {/* The chosen project has no ideal CPL: say so and offer to ask (GET status/ confirms it;
            nothing shows when the project has one). The launch is never blocked by it. */}
        <Show when={l().project_id && !l().project_ideal_cpl && !project()?.ideal_cpl}>
          <AskIdealCpl variant="line" projectId={l().project_id} clientId={l().client_id} launchId={props.id} class="mt-1.5" />
        </Show>
        <Show when={l().project_id && l().area_set === false}>
          <span class="block mt-1 text-xs text-[#B07A14]">
            <Show when={l().project_city} fallback={
              <>Nobody has set where this project may be advertised, and it has no city. Until a Tier 1 manager or an admin
              sets the area (Launch campaign ▸ Approved Meta assets), they have to allow the location on every launch.</>
            }>
              No allowed area is set for this project, so its city ({l().project_city}) plus {l().default_area_km ?? 60} km is used.
              You tick that it is the right {l().project_city}. Any other city, a wider radius or a map pin needs a Tier 1 manager
              or an admin, until they set the area (Launch campaign ▸ Approved Meta assets).
            </Show>
          </span>
        </Show>
      </Field>
    </>
  );
  const accountField = () => (
    <>
      <Field label="Meta ad account">
        <select ref={acctEl} class={inputCls} disabled={locked("ad_account_id")} value={f.ad_account_id ?? ""}
          onChange={(e) => set("ad_account_id", e.currentTarget.value ? Number(e.currentTarget.value) : "")}>
          <option value="">Choose</option>
          <For each={o().ad_accounts || []}>
            {(a) => <option value={a.id} selected={String(a.id) === String(f.ad_account_id ?? "")}>{a.name}{a.used_for_client ? " ★ used for this client" : ""}{a.balance != null ? ` · ₹${Number(a.balance).toLocaleString("en-IN")} left` : ""}</option>}
          </For>
        </select>
        <Using k="ad_account" />
      </Field>
    </>
  );
  const copyField = () => (
    <>
      <Show when={editable() && !locked("page_id") && (o().recent_campaigns || []).length}>
        <Field label="Start from one of this client's campaigns (copies Page, lead form, audience and text)">
          <select class={inputCls} disabled={busy() === "copy"} onChange={(e) => copy(e.currentTarget.value)}>
            <option value="">{busy() === "copy" ? "Copying…" : "Choose a campaign to copy from"}</option>
            <For each={o().recent_campaigns}>{(c) => <option value={c.id}>{c.name} ({c.status})</option>}</For>
          </select>
        </Field>
      </Show>
    </>
  );
  const budgetField = () => (
    <>
      <Field label="Daily budget (₹)">
        <input class={inputCls} type="number" min="100" step="50" disabled={locked("daily_budget")} value={f.daily_budget ?? ""}
          onInput={(e) => set("daily_budget", e.currentTarget.value)} />
      </Field>
    </>
  );
  const startField = () => (
    <>
      <Field label="Start date">
        <input class={inputCls} type="date" disabled={locked("start_date")} value={f.start_date ?? ""}
          onInput={(e) => set("start_date", e.currentTarget.value)} />
      </Field>
      <Field label="End date">
        <input class={inputCls} type="date" min={f.start_date || undefined} disabled={locked("end_date")} value={f.end_date ?? ""}
          onInput={(e) => set("end_date", e.currentTarget.value)} />
        <span class="block mt-1 text-xs text-[#8f96ad]">Leave it empty to keep running until someone stops it.</span>
      </Field>
    </>
  );
  const ownerField = () => (
    <>
      <Field label="Your name in the campaign name">
        <input class={inputCls} disabled={locked("name_owner")} value={f.name_owner}
          onInput={(e) => set("name_owner", e.currentTarget.value)} />
      </Field>
    </>
  );
  const cplField = () => (
    <>
      <Field label={cplSet() ? "Ideal CPL (set)" : "Ideal CPL (₹) — needed"}>
        <Show when={!cplSet()} fallback={<p class="py-2 text-sm font-semibold">{project()?.ideal_cpl ? fmtRs(project().ideal_cpl) : "Set"}</p>}>
          <input class={inputCls} type="number" min="1" disabled={!editable()} value={f.ideal_cpl ?? ""}
            onInput={(e) => set("ideal_cpl", e.currentTarget.value)} placeholder="Saved when approved" />
        </Show>
        {/* Fix 2: where the ideal CPL comes from, or a suggestion. The box is never filled by itself. */}
        <Show when={autoCpl()?.ideal_cpl}>
          <span class="block mt-1 text-xs text-[#8f96ad]">{autofillText("ideal_cpl", autoCpl().ideal_cpl)}</span>
        </Show>
        <Show when={!cplSet() && !autoCpl()?.ideal_cpl && autoCpl()?.suggested_cpl && f.ideal_cpl === ""}>
          <span class="block mt-1 text-xs text-[#8f96ad]">
            {suggestedCplText(autoCpl().suggested_cpl)}{" "}
            <Show when={editable()}>
              <button type="button" class="font-semibold text-[#0866ff] hover:underline" onClick={() => set("ideal_cpl", String(Number(autoCpl().suggested_cpl.value)))}>Use it</button>
            </Show>
          </span>
        </Show>
        {/* B14.3: ticked on the Create new campaign page; it is changed there, not here */}
        <Show when={l().cost_cap?.ticked}>
          <span class="block mt-1 text-xs text-[#5d6478]">Optimise for this CPL in Meta: on (Meta's cost cap at the ideal CPL).</span>
        </Show>
      </Field>
    </>
  );
  const pageAndForm = () => (
    <>
      <Show when={acct()} fallback={<p class="text-sm text-[#8f96ad]">Choose the ad account first.</p>}>
        <div class="grid sm:grid-cols-2 gap-x-4">
          <Field label="Page">
            <Show when={!(onlyPage() && !changePage() && !typePage())} fallback={
              <p class="py-2 text-sm">
                <b>{onlyPage()?.name}</b> <span class="text-[#8f96ad]">· this client's approved Page, filled in for you</span>
                <Show when={!locked("page_id")}>
                  <button type="button" class="ml-2 text-xs font-semibold text-[#0866ff] hover:underline" onClick={() => setChangePage(true)}>change</button>
                </Show>
              </p>
            }>
              <Show when={!(canType() && typePage())} fallback={
                <>
                  <input class={inputCls} disabled={locked("page_id")} value={f.page_id} placeholder="Page ID (numbers only)" inputmode="numeric"
                    onChange={(e) => pickPage(e.currentTarget.value.replace(/\D/g, ""), "")} />
                  <p class="text-xs text-[#B07A14] mt-1">
                    Admins only. The ID is in the Page's About section, or in Ads Manager. A Page that is not on the client's list is flagged on the checklist.
                  </p>
                  <button type="button" class="mt-1 text-xs font-semibold text-[#0866ff] hover:underline" onClick={() => setTypePage(false)}>Back to the list</button>
                </>
              }>
                <select ref={pageEl} class={inputCls} disabled={locked("page_id")} value={f.page_id}
                  onChange={(e) => pickPage(e.currentTarget.value, "")}>
                  <option value="">{pages.loading ? "Loading Pages…" : "Choose"}</option>
                  <Show when={f.page_id && !pageList().some((x) => x.id === f.page_id)}><option value={f.page_id}>{f.page_name || f.page_id}</option></Show>
                  <For each={pageList()}>{(x) => <option value={x.id} selected={x.id === f.page_id}>{x.name}</option>}</For>
                </select>
                <Show when={pages()?.error}>
                  <p class="text-xs text-[#B07A14] mt-1">
                    Couldn't list Pages from Meta ({pages().error}).
                    {pageList().length ? " These are the client's approved Pages." : " Try again in a minute."}
                  </p>
                </Show>
                <Show when={!pages.loading && pages() && !pages().error && !pageList().length}>
                  <p class="text-xs text-[#B07A14] mt-1">No Page is approved for this client on this ad account yet.</p>
                </Show>
              </Show>
            </Show>
            {/* the one approved Page already says "filled in for you" above: no second line then */}
            <Show when={!(onlyPage() && !changePage() && !typePage())}><Using k="page" /></Show>
            <p class="text-xs text-[#8f96ad] mt-1">{f.instagram_user_id ? "Also runs on the Page's Instagram account." : "No Instagram account found for this Page: Facebook placements only."}</p>
            <Show when={editable() && !locked("page_id")}>
              <Show when={canType()} fallback={
                <button type="button" class="mt-1 text-xs font-semibold text-[#0866ff] hover:underline" onClick={() => setAsk("open", true)}>
                  The Page isn't listed?
                </button>
              }>
                <Show when={!typePage()}>
                  <button type="button" class="mt-1 text-xs font-semibold text-[#0866ff] hover:underline" onClick={() => setTypePage(true)}>
                    Type a Page ID (admins only)
                  </button>
                </Show>
              </Show>
            </Show>
          </Field>
          <Field label="Lead form">
            <Show when={f.page_id} fallback={<p class="text-sm text-[#8f96ad] py-2">Choose the Page first.</p>}>
              <Show when={!(canType() && typeForm())} fallback={
                <>
                  <input class={inputCls} disabled={!editable()} value={f.lead_form_id} placeholder="Lead form ID" inputmode="numeric"
                    onChange={(e) => { set("lead_form_id", e.currentTarget.value.replace(/\D/g, "")); set("lead_form_name", ""); }} />
                  <p class="text-xs text-[#B07A14] mt-1">Admins only. Paste the form ID from Ads Manager.</p>
                  <button type="button" class="mt-1 text-xs font-semibold text-[#0866ff] hover:underline" onClick={() => setTypeForm(false)}>Back to the list</button>
                </>
              }>
                <div class="flex gap-2">
                  <select ref={formEl} class={inputCls} disabled={!editable()} value={f.lead_form_id} onChange={(e) => pickForm(e.currentTarget.value)}>
                    <option value="">{forms.loading ? "Loading forms…" : "Choose"}</option>
                    <Show when={f.lead_form_id && !formList().some((x) => x.id === f.lead_form_id)}><option value={f.lead_form_id}>{f.lead_form_name || f.lead_form_id}</option></Show>
                    <For each={formList()}>{(x) => (
                      <option value={x.id} selected={x.id === f.lead_form_id}>{x.name}{x.created ? ` (${x.created})` : ""}{isUsual(x.id) ? " · usual form" : ""}</option>
                    )}</For>
                  </select>
                  <Button onClick={refetchForms} title="Reload forms">↻</Button>
                  <Show when={editable()}>
                    <Button class="whitespace-nowrap" onClick={() => setLeadForm(true)} title="A form built from the brief: name, phone, city, budget band and best time to call. You see it first; nothing is made in Meta until you press Create form in Meta.">
                      Create lead form
                    </Button>
                  </Show>
                </div>
                <Using k="lead_form" />
                <Show when={forms()?.error}>
                  <p class="text-xs text-[#B07A14] mt-1">
                    Couldn't list forms from Meta ({forms().error}).
                    {formList().length ? " These are the client's approved forms." : " Press ↻ to try again."}
                  </p>
                </Show>
                <p class="text-xs text-[#8f96ad] mt-1">Only this Page's forms are listed. “Create lead form” makes one from the brief; a form made in Ads Manager shows after ↻.</p>
                <Show when={canType() && editable()}>
                  <button type="button" class="mt-1 text-xs font-semibold text-[#0866ff] hover:underline" onClick={() => setTypeForm(true)}>
                    Type a form ID (admins only)
                  </button>
                </Show>
              </Show>
            </Show>
          </Field>
        </div>
      </Show>
    </>
  );
  const categoryField = () => (
    <>
      <details class="mt-3">
        <summary class="text-sm font-semibold text-[#5d6478] cursor-pointer">Special ad category (advanced)</summary>
        <div class="mt-2 max-w-md">
          <select class={inputCls} disabled={locked("ad_category")} value={f.ad_category} onChange={(e) => set("ad_category", e.currentTarget.value)}>
            <option value="NONE">None: normal targeting (how AAJneeti runs today)</option>
            <option value="HOUSING">Housing: ages 18-65, no gender choice</option>
          </select>
          <p class="text-xs text-[#8f96ad] mt-1">In India Meta makes the Housing category optional. Choose it only if a client or Meta asks for it.</p>
        </div>
      </details>
    </>
  );
  const adsGrid = () => (
    <>
      <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <For each={tiles()}>
          {(s) => <AdSlot s={s} l={l()} opts={o()} acct={acct()} editable={editable()} source={source()} onChange={took} toast={toast} />}
        </For>
      </div>
    </>
  );
  const adText = () => (
    <>
      <Field label="Primary text">
        <textarea class={inputCls + " min-h-[110px]"} disabled={!editable()} value={f.primary_text} onInput={(e) => set("primary_text", e.currentTarget.value)}
          placeholder={textExample(l().pre_rera_type)} />
      </Field>
      <div class="grid sm:grid-cols-3 gap-x-4">
        <Field label="Headline">
          <input class={inputCls} disabled={!editable()} value={f.headline} onInput={(e) => set("headline", e.currentTarget.value)} />
        </Field>
        <Field label="Description (optional)">
          <input class={inputCls} disabled={!editable()} value={f.description} onInput={(e) => set("description", e.currentTarget.value)} />
        </Field>
        <Field label="Button">
          <select class={inputCls} disabled={!editable()} value={f.cta_type} onChange={(e) => set("cta_type", e.currentTarget.value)}>
            <For each={o().cta_types || Object.keys(CTA_LABEL)}>{(c) => <option value={c} selected={c === f.cta_type}>{CTA_LABEL[c] || c}</option>}</For>
          </select>
        </Field>
      </div>
    </>
  );

  // The step rail: which sections are filled, for the ticks.
  const sectionDone = () => {
    const d = new Set();
    if (f.project_nomen && f.ad_account_id) d.add("project");
    if (f.daily_budget !== "" && f.start_date) d.add("budget");
    if (f.page_id && f.lead_form_id) d.add("page");
    const t = f.targeting || {};
    if (hasPlace(t)) d.add("audience");
    if ((l()?.creatives || []).some((c) => c.in_meta || c.meta_video_id || c.thumbnail_url)) d.add("ads");
    if (f.primary_text && f.headline) d.add("text");
    return d;
  };
  const { active, goTo } = useActiveSection(["project", "budget", "page", "audience", "ads", "text"]);
  // Bottom "Publish" area, like Ads Manager's. "Publish" when Meta writes are on;
  // while they are off the button says what really happens: Create paused in Meta.
  const publishBar = () => {
    if (!l()) return null;
    const writesOn = opts()?.data?.writes_enabled !== false;
    if (editable() && l().status === "draft") return {
      label: busy() === "create" ? "Sending…" : writesOn ? "Publish" : "Create paused in Meta",
      title: writesOn ? "Creates the campaign in Meta, paused, and sends it for approval." : "Meta writes are off: it is created in META 3.0 and waits, nothing reaches Meta.",
      disabled: !!busy() || stops().length > 0,
      why: whyOff(writesOn ? "Publish is off." : "Create is off."),
      onClick: () => run("create"),
      secondary: busy() === "save" ? "Saving…" : dirty() ? "Save" : "Saved",
      secondaryDisabled: !!busy() || !dirty(),
      onSecondary: () => save(),
      left: l().problems?.length
        ? `${l().problems.length} to fix before it can be created. Next: ${l().problems[0]}`
        : l().campaign_name || "Fill in the project and the budget to see the campaign name.",
      right: (
        <button type="button" class={BTN_GHOST} disabled={!!busy()}
          onClick={() => confirm("Discard this launch? If it is already in Meta it will be archived there.") && run("discard")}>
          Discard
        </button>
      ),
    };
    if (editable() && ["failed", "rejected"].includes(l().status)) return {
      label: busy() ? "Sending…" : l().status === "rejected" ? "Ask for approval again" : "Try again",
      disabled: !!busy() || stops().length > 0,
      why: whyOff("It can't be sent again yet."),
      onClick: () => run("retry"),
      secondary: busy() === "save" ? "Saving…" : dirty() ? "Save" : "Saved",
      secondaryDisabled: !!busy() || !dirty(),
      onSecondary: () => save(),
      left: l().error || "",
      right: (
        <button type="button" class={BTN_GHOST} disabled={!!busy()}
          onClick={() => confirm("Discard this launch? If it is already in Meta it will be archived there.") && run("discard")}>
          Discard
        </button>
      ),
    };
    if (editable() && dirty()) return {
      label: busy() === "save" ? "Saving…" : "Save",
      disabled: !!busy(),
      onClick: () => save(),
      left: l().status_label,
    };
    return null;
  };

  return (
    <MetaShell
      rail={{ active: active(), done: sectionDone(), blocked: new Set(), onPick: goTo }}
      preview={
        <MetaAdPreview
          page_name={f.page_name || l()?.page_name}
          primary_text={f.primary_text}
          headline={f.headline}
          description={f.description}
          cta_label={CTA_LABEL?.[f.cta_type] || "Learn more"}
          ads={l()?.creatives || []}
        />
      }
      header={
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2 flex-wrap">
            <AajneetiMark />
            <AboutChip />
            <Show when={l()}>
              <Badge tone={STATUS_TONE[l().status]}>{l().status_label}</Badge>
              <Show when={l().quick}><Badge tone="navy">Quick launch</Badge></Show>
              <span class={`text-[12.5px] ${MUTE}`}>{l().client_name} · started by {l().created_by}</span>
            </Show>
          </div>
          <button type="button" class={BTN_GHOST} onClick={props.onBack}>← All launches</button>
        </div>
      }
      publish={publishBar()}
    >
      <ErrorNote error={err()} />
      {/* Fix 10: the one banner while Meta writes are off on the server */}
      <PreviewBanner options={opts()?.data} />
      <Show when={l()} fallback={<Loading />}>
        {/* ── Status bar ─────────────────────────────────────────── */}
        <section class={`${CARD_PAD} mb-4`}>
          <div class="min-w-0">
              <p class={`font-mono text-[15px] font-semibold ${INK} break-all`}>{l().campaign_name || l().display_name}</p>
              <p class={`text-[13px] ${MUTE} mt-0.5`}>
                {l().campaign_name ? "Campaign name, made from the parts below in AAJneeti's style." : "The campaign gets its name once the project and the budget are set."}
              </p>
              {/* B14: a draft started on the Create new campaign page goes back there, with its chat */}
              <Show when={l().create_page && props.onCreatePage && editable()}>
                <button type="button" class="text-[13px] font-semibold text-[#0866ff] hover:underline mt-1 mr-3" onClick={() => props.onCreatePage(props.id)}>
                  Back to Create new campaign (with Claude)
                </button>
              </Show>
              <Show when={l().quick && editable()}>
                <button type="button" class="text-[13px] font-semibold text-[#0866ff] hover:underline mt-1" onClick={() => setFullView(!fullView())}>
                  {fullView() ? "Back to the quick form" : "Open the full form (same draft)"}
                </button>
              </Show>
              <Show when={!l().quick && editable()}>
                <button type="button" class="text-[13px] font-semibold text-[#0866ff] hover:underline mt-1 disabled:opacity-50" disabled={!!busy()} onClick={useQuick}>
                  {busy() === "quick" ? "Switching…" : "Too many fields? Use Quick launch."}
                </button>
              </Show>
          </div>
          <Show when={l().status === "building"}>
            <p class="mt-3 text-sm text-[#141826]">Creating it in Meta now (paused). Videos can take a few minutes to process. This page updates by itself.</p>
          </Show>
          <Show when={l().status === "waiting_approval"}>
            <p class="mt-3 text-sm">It is in Meta, paused, and waiting in <a class="text-[#0866ff] font-semibold hover:underline" href="/inbox/approvals">Inbox ▸ Approvals</a>. {whoApproves({ listed: l().needs_approver, names: pre()?.approvers, what: "approves it to start spending" })}<Show when={l().cpl_confirm_needed}> They confirm the ideal CPL ({fmtRs(l().ideal_cpl)}) first.</Show></p>
            <Show when={l().go_live_problem}>
              <p class="mt-2 text-sm text-[#d93025]"><b>It could not be approved yet.</b> {l().go_live_problem}</p>
            </Show>
          </Show>
          <Show when={l().status === "live"}>
            <p class="mt-3 text-sm text-[#15966A]">Live since {fmtWhen(l().live_at)}. It now shows in Campaigns, Budget Guard, alerts and Automation like every other campaign.</p>
          </Show>
          <Show when={l().error}>
            <p class="mt-3 text-sm text-[#d93025]"><b>{l().status === "rejected" ? "Rejected:" : "Problem:"}</b> {l().error}</p>
          </Show>
          <Show when={editable() && l().problems?.length}>
            <div class="mt-3 rounded-lg bg-[#fdecea] dark:bg-[#d93025]/15 px-3 py-2">
              <button type="button" class="w-full flex items-center justify-between gap-3 text-left" aria-expanded={showList()} onClick={() => setShowList(!showList())}>
                <span class="text-xs text-[#d93025] min-w-0 truncate">
                  <b>Before it can be created ({l().problems.length})</b>
                  <Show when={!showList()}> · Next: {l().problems[0]}</Show>
                </span>
                <span class="text-xs font-semibold text-[#0866ff] hover:underline shrink-0">{showList() ? "Hide list" : "Show list"}</span>
              </button>
              <Show when={showList()}>
                <ul class="mt-1 max-h-[30vh] overflow-y-auto text-sm text-[#d93025] list-disc pl-5 space-y-0.5"><For each={l().problems}>{(p) => <li>{p}</li>}</For></ul>
              </Show>
            </div>
          </Show>
          <Show when={l().warnings?.length}>
            <ul class="mt-2 text-[13px] text-[#B07A14] space-y-0.5"><For each={l().warnings}>{(w) => <li>⚠ {w}</li>}</For></ul>
          </Show>
        </section>

        {/* ── The RERA rule: the project first, then its type, then everything a project with no RERA
               number needs. Shows nothing for any other project. ─────────────────────────────── */}
        <Show when={["draft", "failed", "rejected", "waiting_approval"].includes(l().status)}>
          <LaunchPanel id={props.id} version={ver()} editable={editable()}
            projects={o().projects} projectName={f.project_nomen} onProject={linkProject} onData={setPre} onChanged={reload} toast={toast} />
        </Show>

        {/* ── Fix 1: every blocker and warning at once, with the button that fixes each ──────────── */}
        <Show when={editable() && l().project_id}>
          <PrelaunchList clientId={l().client_id} projectId={l().project_id} launchId={props.id} version={ver()} toast={toast} panel={pre()}
            adAccountId={f.ad_account_id} onLeadForm={() => setLeadForm(true)} onChanged={reload} />
        </Show>

        {/* ── What META checked before it can be created ───────────────────── */}
        <Show when={["draft", "failed", "rejected", "waiting_approval"].includes(l().status)}>
          <Checklist id={props.id} toast={toast} canEdit={editable()} version={ver()} source={source()} panel={pre()}
            canAnswer={l().status === "waiting_approval" && (["admin", "campaign_manager"].includes(currentRole()) || l().can_approve === true)}
            onAnswered={(probs) => {
              if (l().status === "waiting_approval") return load();      // what stopped the approval may be gone
              if (probs) setL({ ...l(), problems: probs });
            }} />
        </Show>

        {/* ── Another AAJneeti client on the same project: where it runs, and the split ── */}
        <SplitCard l={l()} acct={acct()} toast={toast} editable={editable()} onChange={took} />

        {/* ── Growth: "Optimise for" and the buyer lookalike ad set (both off on the server) ── */}
        <GrowthOptions l={l()} toast={toast} editable={editable()} source={source()} onChange={took} />

        {/* ── What the monitor found on the live campaign ─────────────────── */}
        <Show when={l().status === "live"}>
          <MonitorCard l={l()} toast={toast} onDone={load} />
        </Show>

        {/* ── The campaign as Meta has it, and changes to it (once it is in Meta) ── */}
        <Show when={["live", "waiting_approval"].includes(l().status)}>
          <CampaignInMeta launch={l()} opts={o()} toast={toast} onChanged={reload} />
        </Show>

        <Show when={quickMode()} fallback={
          <>
            {/* ── 1. Client, project, ad account ───────────────────────── */}
            <Step n="1" sec="project" title="Project and ad account">
              <div class="grid sm:grid-cols-2 gap-x-4">
                {projectField()}
                {accountField()}
              </div>
              {copyField()}
            </Step>

            {/* ── 2. Budget and dates ─────────────────────────────────── */}
            <Step n="2" sec="budget" title="Budget and start">
              <div class="grid sm:grid-cols-4 gap-x-4">
                {budgetField()}
                {startField()}
                {ownerField()}
                {cplField()}
              </div>
              <BudgetLine b={l().budget} budget={f.daily_budget} />
            </Step>

            {/* ── 3. Page and lead form ───────────────────────────────── */}
            <Step n="3" sec="page" title="Facebook Page and instant form" note="Leads land in this form, then reach the CRM the usual way.">
              {pageAndForm()}
            </Step>

            {/* ── 4. Audience ─────────────────────────────────────────── */}
            <Step n="4" sec="audience" title="Audience">
              <Chooser>
                <div ref={(el) => (audEl = el)}>
                  <Using k="geo" />
                  <Using k="age" />
                  <Audience f={f} setT={setT} acct={acct()} locked={locked("targeting")} />
                </div>
              </Chooser>
              {categoryField()}
            </Step>

            {/* ── 5. Ads ──────────────────────────────────────────────── */}
            <Step n="5" sec="ads" title={adsTitle(twoVideos())} note={adsNote(twoVideos())}>
              {adsGrid()}
            </Step>

            {/* ── 6. Text ─────────────────────────────────────────────── */}
            <Step n="6" sec="text" title="Ad text and call to action" note="Used by every ad unless an ad has its own.">
              {adText()}
            </Step>
          </>
        }>
          {/* ── Quick launch: one short column. The same draft as the full form. ── */}
          <Step n="1" sec="project" title="Client and project">
            <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-x-4">
              <Field label="Client"><p class="py-2 text-sm font-semibold">{l().client_name}</p></Field>
              {projectField()}
              {accountField()}
              {startField()}
            </div>
          </Step>

          <Step n="2" sec="page" title="Facebook Page and instant form" note="Leads land in this form, then reach the CRM the usual way.">
            {pageAndForm()}
          </Step>

          <Step n="3" sec="text" title="Ad text and call to action" note="The suggestion reads this, so write it first.">
            {adText()}
          </Step>

          <Step n="4" sec="audience" title="Audience and CPL"
            note={audiencesOn() ? "Choose an audience first. The CPL is suggested from the best past campaigns." : "Suggested from the best past campaigns. You can change everything."}>
            {/* Audience tracking on: choose one of the library first, then the suggestion, then the form by hand. */}
            <Show when={audiencesOn()} fallback={
              <>
                {suggestion()}
                <details class="mt-3">
                  <summary class="text-sm font-semibold text-[#5d6478] cursor-pointer">Audience now: {audienceLine()} (open to change by hand)</summary>
                  <div class="mt-3" ref={(el) => (audEl = el)}>
                    <Using k="geo" />
                    <Using k="age" />
                    <Audience f={f} setT={setT} acct={acct()} locked={locked("targeting")} />
                    {categoryField()}
                  </div>
                </details>
              </>
            }>
              <Chooser quiet>
                <div ref={(el) => (audEl = el)}>
                  <Using k="geo" />
                  <Using k="age" />
                  <Audience f={f} setT={setT} acct={acct()} locked={locked("targeting")} />
                  {categoryField()}
                </div>
              </Chooser>
              <div class="mt-5 pt-4 border-t border-[#dcdfe3] dark:border-[#3e4042]">{suggestion()}</div>
            </Show>
          </Step>

          <Step n="5" sec="budget" title="Daily budget" note="You set this. The suggestion never fills it.">
            <div class="grid sm:grid-cols-4 gap-x-4">
              {budgetField()}
              {ownerField()}
            </div>
            <BudgetLine b={l().budget} budget={f.daily_budget} />
          </Step>

          <Step n="6" sec="ads" title={adsTitle(twoVideos())} note={adsNote(twoVideos())}>
            {adsGrid()}
          </Step>
        </Show>

        <Show when={l().log?.length}>
          <Card class="p-5 mb-4">
            <h2 class="text-base font-bold mb-2">What happened</h2>
            <ul class="text-sm space-y-1"><For each={[...l().log].reverse()}>{(x) => <li><span class="text-[#8f96ad] mr-2">{fmtWhen(x.at)}</span>{x.text}</li>}</For></ul>
          </Card>
        </Show>
      </Show>
      <Modal open={ask.open} title="Ask for a Page" onClose={() => setAsk("open", false)}>
        <p class="text-sm text-[#5d6478] mb-3">
          An admin or a Tier 1 manager checks that this Page belongs to {l()?.client_name || "the client"} and approves it.
          After that it shows in the list here.
        </p>
        <Field label="Page ID in Meta (numbers only)">
          <input class={inputCls} inputmode="numeric" value={ask.id} placeholder="From the Page's About section, or Ads Manager"
            onInput={(e) => setAsk("id", e.currentTarget.value.replace(/\D/g, ""))} />
        </Field>
        <Field label="Why should this client be advertised on it?">
          <textarea class={inputCls} rows="2" maxlength="300" value={ask.reason} onInput={(e) => setAsk("reason", e.currentTarget.value)} />
        </Field>
        <div class="flex justify-end gap-2">
          <Button onClick={() => setAsk("open", false)}>Cancel</Button>
          <Button kind="primary" disabled={ask.busy} onClick={askForPage}>{ask.busy ? "Sending…" : "Ask"}</Button>
        </div>
      </Modal>
      <LeadFormPreview open={leadForm()} launchId={props.id} preReraType={l()?.pre_rera_type || ""} toast={toast} onClose={() => setLeadForm(false)}
        onAttached={(d) => { if (d?.form_id) { set("lead_form_id", String(d.form_id)); set("lead_form_name", d.name || ""); } refetchForms(); reload(); }} />
      <toast.View />
    </MetaShell>
  );
}

function BudgetLine(p) {
  const b = () => p.b || {};
  return (
    <p class="text-xs text-[#5d6478]">
      <Show when={b().allowed != null} fallback={"No Allowed Budget is set for this client, so there is no ceiling to check."}>
        Allowed Budget {fmtRs(b().allowed)}/day · already live {fmtRs(b().live)}/day · free {fmtRs(b().headroom)}/day
        <Show when={p.budget && b().headroom != null && Number(p.budget) > Number(b().headroom)}>
          <span class="text-[#d93025] font-semibold"> · this budget is over what is free</span>
        </Show>
      </Show>
    </p>
  );
}

// One video tile (slot × placement): upload, choose from the library, or remove. Shared with CreatePage.jsx.
// Before a file is sent its size is read in the browser; the wrong shape for the tile (±2 %) and any
// image are refused here with the server's own sentences, and width/height travel with the upload.
export function AdSlot(p) {
  const c = () => creativeFor(p.l.creatives, p.s);
  const [busy, setBusy] = createSignal(false);
  const [lib, setLib] = createSignal(false);
  const codes = () => (p.opts.library_creatives || []).filter((k) => k.kind === "video");
  const can = () => p.editable && !c()?.in_meta;
  const placement = () => p.s.placement || "feed";

  const doUpload = async (file) => {
    if (!file) return;
    if (isImageFile(file)) return p.toast.show(IMAGES_NOT_ALLOWED, "crimson");
    const cap = p.opts.max_video_mb || 500;
    if (file.size > cap * 1048576) return p.toast.show(`The file is larger than ${cap} MB.`, "crimson");
    setBusy(true);
    try {
      const dims = await measureVideo(file);
      const r = ratioCheck(dims?.width, dims?.height, placement());
      if (!r.ok) return p.toast.show(r.message, "crimson");
      p.onChange((await uploadCreative(p.l.id, p.s.slot, placement(), file, dims || {}, { _source: p.source })).data);
    } catch (e) {
      p.toast.show(e.message, "crimson");
    } finally {
      setBusy(false);
    }
  };
  const update = async (body) => {
    setBusy(true);
    try {
      p.onChange((await setCreative(p.l.id, p.s.slot, { ...body, _source: p.source, placement: placement() }, placement())).data);
    } catch (e) {
      p.toast.show(e.message, "crimson");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      p.onChange((await removeCreative(p.l.id, p.s.slot, placement())).data);
    } catch (e) {
      p.toast.show(e.message, "crimson");
    } finally {
      setBusy(false);
    }
  };
  const has = () => c() && (c().file_name || c().meta_video_id || c().meta_image_hash);

  return (
    <div class={`rounded-xl border p-3.5 ${has() ? "border-[#cfe9dd] bg-[#f6fbf8] dark:bg-green-900/10" : "border-dashed border-[#d5d9e4]"}`}>
      <p class="font-semibold text-sm">{p.s.label}</p>
      <p class="text-xs text-[#8f96ad] mb-2">{p.s.hint}<Show when={p.s.ratio}> <span class="font-semibold">{p.s.ratio}</span></Show></p>
      <Show when={has()} fallback={<p class="text-xs text-[#d93025] mb-2">Not added yet</p>}>
        <Show when={c().thumbnail_url}><img src={c().thumbnail_url} class="w-full h-28 object-cover rounded-lg mb-2" alt="" /></Show>
        <p class="text-xs mb-1 break-all">{c().file_name ? `File: ${c().file_name}${c().file_size_mb ? ` (${c().file_size_mb} MB)` : ""}` : `From the Meta library: ${c().meta_video_id || c().meta_image_hash}`}{c().width && c().height ? ` · ${c().width}×${c().height}` : ""}</p>
        <p class="text-xs text-[#5d6478] mb-2">Ad name: <b class="font-mono">{c().ad_name}</b>{c().in_meta ? " · in Meta" : ""}</p>
      </Show>
      <Show when={can()}>
        <div class="flex flex-wrap gap-2">
          <label class={`inline-flex items-center justify-center px-3 min-h-[36px] rounded-[10px] text-sm font-semibold border border-[#e3e5ee] bg-white dark:bg-gray-800 cursor-pointer ${busy() ? "opacity-50 pointer-events-none" : ""}`}>
            {busy() ? "Uploading…" : has() ? "Replace" : "Upload"}
            <input type="file" class="hidden" accept="video/mp4,video/quicktime,.mp4,.mov,.m4v" onChange={(e) => { doUpload(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} />
          </label>
          <Button class="!min-h-[36px]" disabled={!p.acct || busy()} onClick={() => setLib(true)}>Meta library</Button>
          <Show when={has()}><Button kind="danger" class="!min-h-[36px]" disabled={busy()} onClick={remove}>Remove</Button></Show>
        </div>
        <Show when={has()}>
          <div class="mt-2">
            <select class={inputCls + " !py-1.5 text-xs"} value={c().library_creative_id ?? ""} onChange={(e) => update({ library_creative_id: e.currentTarget.value || null })}>
              <option value="">Creative code: none (name it from the project)</option>
              <For each={codes()}>{(k) => <option value={k.id} selected={k.id === c().library_creative_id}>{k.code} · {k.title}</option>}</For>
            </select>
          </div>
        </Show>
      </Show>
      <LibraryPicker open={lib()} kind="video" acct={p.acct} onClose={() => setLib(false)}
        onPick={(x) => { setLib(false); update({ meta_video_id: x.id, thumbnail_url: x.thumbnail || "" }); }} />
    </div>
  );
}
