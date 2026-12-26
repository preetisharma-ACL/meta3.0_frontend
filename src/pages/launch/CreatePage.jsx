// Campaigns ▸ Launch campaign ▸ Create new campaign (B14). One page: the form on the left, one card per
// section, and Claude on the right. Both edit the same draft. A field saved here reaches Claude as a
// "Since your last reply" line (and shows in the chat), and when Claude changes the draft this form
// reads it again.
//
// Each section is typed, described in words, or left to Claude:
//   Type            the fields, as in the launch form.
//   Describe        one box. When you click away Claude reads it and fills that section: cities only from
//                   Meta's city search, interests only from Meta's interest search. What it understood shows
//                   as chips; removing a chip takes that value off the draft.
//   Let AI decide   "Claude will choose, based on past campaigns and the brief". Open it to look.
// The audience is chosen from the library first (components/audiences, while audience tracking is on); the three
// ways come below it. The client, the daily budget, the ads and the go-live approval are always a person's: those switches
// are greyed here and refused by the server.
//
// Create is Claude's button in the chat, offered after the "Plan we agreed" card. The classic form (Quick
// launch and the full form) opens the same draft, with its own Create button, one click away.
import { For, Match, Show, Switch, createEffect, createResource, createSignal, on, onCleanup } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import PilotBadge from "../../components/common/PilotBadge";
import { Badge, Button, Card, ErrorNote, Field, Loading, currentRole, fmtRs, inputCls, useToast } from "../../components/crm/ui";
import {
  CTA_LABEL, STATUS_TONE, autofill, getLaunch, launchOptions, metaForms, metaInstagram, metaPages, removeChip, saveLaunch,
  setSectionMode, suggest,
} from "../../services/launch";
import ChatThread from "../chat/ChatThread";
import AskIdealCpl from "../../components/cpl/AskIdealCpl";
import Checklist from "./Checklist";
import { AdSlot } from "./LaunchEditor";
import PrelaunchList, { PreviewBanner } from "./Prelaunch";
import LeadFormPreview from "./LeadFormPreview";
import { AUTOFILL_CHANGE, AUTOFILL_TARGET, autofillText, canFill, slotsFrom, suggestedCplText } from "./launchFixes";
import { createStops, stopsText, textExample, whoApproves } from "./preReraRules";
import LaunchPanel from "../../components/prerera/LaunchPanel";
import { Audience } from "./parts";
import AudiencePicker, { useArrivingAudience, useAudience } from "../../components/audiences/AudiencePicker";
import { MUST_PICK_MODE } from "../../components/audiences/pickerLogic";
import { blankAudience, hasPlace, leftOutOf } from "../../utils/audienceForm";
import AboutChip from "../../components/kb/AboutChip";
import MetaShell, { AajneetiMark } from "./meta/MetaShell";
import MetaAdPreview from "./meta/MetaAdPreview";
import useActiveSection from "./meta/useActiveSection";
import { META_SECTION, CARD_PAD, BTN_SECONDARY, INK, MUTE, SECTION_H, BTN_GHOST } from "./meta/metaStyle";
import {
  AI_LINE, CPL_FROM, DESCRIBE_HINT, MODES, MODE_LABEL, NEVER_AI, costCapText, pauseText,
} from "../../utils/createCampaign";

const FIELDS = [
  "project_nomen", "ad_account_id", "name_owner", "daily_budget", "start_date", "end_date", "ad_category", "ideal_cpl",
  "page_id", "page_name", "instagram_user_id", "lead_form_id", "lead_form_name", "targeting", "primary_text",
  "headline", "description", "cta_type",
];
const NULLABLE = ["daily_budget", "ideal_cpl", "ad_account_id", "start_date", "end_date"];
const TARGETING = blankAudience();

export default function CreatePage(props) {
  const toast = useToast();
  const [l, setL] = createSignal(null);
  const [err, setErr] = createSignal(null);
  const [f, setF] = createStore({});
  const [busy, setBusy] = createSignal("");
  const [ver, setVer] = createSignal(0);         // the checklist reads itself again when this moves
  const [poke, setPoke] = createSignal(0);       // the chat asks the server for what is new when this moves
  const [words, setWords] = createStore({});     // what is typed in each Describe box
  const [pending, setPending] = createStore({});  // a section switched to Describe, nothing sent yet
  const [looking, setLooking] = createStore({});  // a section left to Claude, opened to look
  let saving = 0;
  let audienceTimer = null;
  let seenAt = "";                                // the draft's updated_at as this form last read it

  const apply = (d) => {
    setL(d);
    seenAt = d.updated_at;
    const next = {};
    FIELDS.forEach((k) => (next[k] = d[k] ?? ""));
    next.targeting = { ...TARGETING, ...(d.targeting || {}) };
    next.cost_cap = !!d.cost_cap?.ticked;
    setF(reconcile(next));
    Object.entries(d.described || {}).forEach(([k, v]) => { if (words[k] == null) setWords(k, v); });
    setVer((v) => v + 1);
  };
  const load = async () => {
    try {
      apply((await getLaunch(props.id)).data);
    } catch (e) {
      setErr(e);
    }
  };
  load();
  onCleanup(() => clearTimeout(audienceTimer));

  const [opts] = createResource(() => l()?.client_id, (cid) => launchOptions(cid));
  const o = () => opts()?.data || {};
  const editable = () => !!l()?.can_edit;
  // Audience tracking (24 Dec 2026). While it is off nothing on this page is different.
  const audiencesOn = () => opts.state === "ready" && o().audiences_on === true;
  const library = useAudience(audiencesOn);
  const audienceOpen = () => editable() && !(l()?.locked || []).includes("targeting");
  const locked = (k) => !editable() || (l()?.locked || []).includes(k) || (k === "targeting" && library.typeLocked());
  const sections = () => l()?.sections || [];
  const section = (key) => sections().find((s) => s.key === key) || { key, label: key, modes: ["type"] };
  const modeOf = (s) => pending[s] || l()?.input_modes?.[s] || "type";
  const told = () => setPoke((n) => n + 1);

  // Only the fields given are sent, so what Claude filled meanwhile is left as it is.
  const save = async (keys, extra = {}) => {
    const body = { _source: "form", ...extra };
    keys.forEach((k) => {
      if (!locked(k)) body[k] = f[k] === "" && NULLABLE.includes(k) ? null : f[k];
    });
    saving += 1;
    try {
      apply((await saveLaunch(props.id, body)).data);
      told();
      return true;
    } catch (e) {
      const why = e.fields ? Object.values(e.fields).flat().join(" ") : "";
      toast.show(`${e.message} ${why}`.trim(), "crimson");
      load();
      return false;
    } finally {
      saving -= 1;
    }
  };
  const set = (k, v) => setF(k, v);
  // Ages and radius are typed key by key: the audience is saved once the typing stops.
  const setT = (k, v) => {
    setF("targeting", k, v);
    clearTimeout(audienceTimer);
    audienceTimer = setTimeout(() => {
      audienceTimer = null;
      save(["targeting"]);
    }, 900);
  };

  // An audience of the library: the server copies its settings into the draft and keeps the code. A section that
  // was described or left to Claude is the manager's own from then on.
  const pickAudience = async (line, offered) => {
    clearTimeout(audienceTimer);
    audienceTimer = null;
    saving += 1;
    try {
      if (l()?.input_modes?.audience && l().input_modes.audience !== "type") apply((await setSectionMode(props.id, "audience", "type")).data);
      setPending("audience", undefined);
      apply((await saveLaunch(props.id, { audience_code: line.code, audience_offered: offered, _source: "form" })).data);
      setFilled("geo", undefined);
      setFilled("age", undefined);
      told();
    } finally {
      saving -= 1;
    }
  };

  // The chat changed the draft: read it again, unless something typed here is still on its way.
  const onChat = (d) => {
    const at = d?.draft?.updated_at;
    if (at && at !== seenAt && !saving && !audienceTimer) load();
  };

  // ---------------------------------------------------------------- the three-way switch
  const switchMode = async (s, m) => {
    if (m === modeOf(s)) return;
    if (m === "describe") return setPending(s, "describe");      // saved when the words are sent
    setPending(s, undefined);
    setBusy(`mode:${s}`);
    try {
      const r = await setSectionMode(props.id, s, m);
      apply(r.data);
      told();
      if (m === "ai") {
        toast.show(r.data?.result?.filled?.length
          ? "Filled from past campaigns. Claude can still change it in the chat."
          : "Claude will choose this in the chat.");
      }
    } catch (e) {
      toast.show(e.message, "crimson");
    } finally {
      setBusy("");
    }
  };
  const describe = async (s) => {
    const text = (words[s] || "").trim();
    if (!text || (text === (l()?.described?.[s] || "") && l()?.input_modes?.[s] === "describe")) return;
    setBusy(`describe:${s}`);
    try {
      const r = await setSectionMode(props.id, s, "describe", text);
      apply(r.data);
      setPending(s, undefined);
      told();
      const res = r.data?.result || {};
      toast.show(res.sent ? "Sent to Claude. It fills this section in a moment." : res.why || r.message, res.sent ? "green" : "crimson");
    } catch (e) {
      toast.show(e.message, "crimson");
    } finally {
      setBusy("");
    }
  };
  const dropChip = async (s, c) => {
    setBusy(`chip:${c.kind}:${c.key}`);
    try {
      apply((await removeChip(props.id, { section: s, kind: c.kind, key: c.key })).data);
      told();
    } catch (e) {
      toast.show(e.message, "crimson");
    } finally {
      setBusy("");
    }
  };

  const ModeSwitch = (p) => (
    <div class="inline-flex rounded-md border border-[#c9cfd6] dark:border-[#3e4042] overflow-hidden text-[13px] font-semibold" role="group">
      <For each={MODES}>
        {(m) => {
          const fromLibrary = () => p.s === "audience" && m !== "type" && library.typeLocked();
          const allowed = () => section(p.s).modes.includes(m) && !fromLibrary();
          return (
            <button
              type="button"
              class={`px-3 py-1.5 ${modeOf(p.s) === m ? "bg-[#0866ff] text-white" : "bg-white dark:bg-[#242526] text-[#606770] dark:text-[#b0b3b8] hover:bg-[#f0f2f5] dark:hover:bg-[#3e4042]"} disabled:opacity-40 disabled:cursor-not-allowed`}
              disabled={!editable() || !allowed() || !!busy()}
              title={allowed() ? "" : fromLibrary() ? MUST_PICK_MODE : m === "ai" ? NEVER_AI[p.s] || "A person decides this." : "Type it in this section."}
              onClick={() => switchMode(p.s, m)}
            >
              {MODE_LABEL[m]}
            </button>
          );
        }}
      </For>
    </div>
  );

  const Chips = (p) => (
    <Show when={(l()?.chips?.[p.s] || []).length} fallback={<Show when={p.empty}><p class="mt-2 text-xs text-[#8f96ad]">{p.empty}</p></Show>}>
      <div class="mt-2 flex flex-wrap gap-1.5">
        <For each={l().chips[p.s]}>
          {(c) => (
            <span class="inline-flex items-center gap-1.5 rounded-full bg-[#e7f0ff] dark:bg-[#0866ff]/20 text-[#1c1e21] dark:text-[#e4e6eb] px-2.5 py-1 text-[13px]">
              {c.label}
              <Show when={editable() && !p.readOnly}>
                <button type="button" class="text-[#606770] hover:text-[#0866ff] disabled:opacity-40" title="Take this off the draft"
                  disabled={!!busy()} onClick={() => dropChip(p.s, c)}>×</button>
              </Show>
            </span>
          )}
        </For>
      </div>
    </Show>
  );

  const sectionTitle = (k) => META_SECTION[k] || section(k).label;
  // What a section holds: the fields, the Describe box, or the line that Claude will choose.
  const SectionBody = (p) => (
      <Switch fallback={p.children}>
        <Match when={modeOf(p.s) === "describe"}>
          <textarea class={inputCls + " min-h-[76px]"} disabled={!editable() || busy() === `describe:${p.s}`} value={words[p.s] ?? ""}
            placeholder={(p.s === "text" && pre()?.type && "Say what the ad should tell people, within the rules of the chosen type") || DESCRIBE_HINT[p.s] || "Say what you want in your own words"}
            onInput={(e) => setWords(p.s, e.currentTarget.value)} onBlur={() => describe(p.s)} />
          <p class="mt-1 text-xs text-[#8f96ad]">
            {busy() === `describe:${p.s}` ? "Sending to Claude…" : "When you click away, Claude reads this and fills the section. Remove anything it got wrong."}
          </p>
          <Chips s={p.s} empty={l()?.described?.[p.s] ? "Nothing filled in yet. Claude's reply is in the chat." : ""} />
        </Match>
        <Match when={modeOf(p.s) === "ai"}>
          <p class="text-sm text-[#5d6478] dark:text-gray-400">
            {AI_LINE}.{" "}
            <button type="button" class="text-[13px] font-semibold text-[#0866ff] hover:underline" onClick={() => setLooking(p.s, !looking[p.s])}>
              {looking[p.s] ? "Hide" : "Look"}
            </button>
          </p>
          <Show when={looking[p.s]}>
            <Chips s={p.s} readOnly empty="Nothing chosen yet. Claude fills this in the chat, in its next reply to you." />
            <Show when={editable()}>
              <button type="button" class="mt-2 text-[13px] font-semibold text-[#0866ff] hover:underline" onClick={() => switchMode(p.s, "type")}>
                Change it myself
              </button>
            </Show>
          </Show>
        </Match>
      </Switch>
  );
  const Section = (p) => (
    <section id={`meta-${p.s}`} class={`${CARD_PAD} mb-4 scroll-mt-20`}>
      <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 class={SECTION_H}>{sectionTitle(p.s)}<Show when={p.needed}><span class="ml-2 text-[12px] font-semibold text-[#d93025] uppercase tracking-wider">needed</span></Show></h2>
        <Show when={!p.switchBelow}><ModeSwitch s={p.s} /></Show>
      </div>
      <Show when={!p.ownBody} fallback={p.children}><SectionBody s={p.s}>{p.children}</SectionBody></Show>
    </section>
  );

  // ---------------------------------------------------------------- Page and lead form
  const acct = () => f.ad_account_id || null;
  const [pages] = createResource(acct, (a) => metaPages(a, l()?.client_id).catch((e) => ({ error: e.message })));
  const [forms] = createResource(
    () => (acct() && f.page_id ? [acct(), f.page_id] : null),
    ([a, p]) => metaForms(a, p, l()?.client_id).catch((e) => ({ error: e.message })),
  );
  const approvedPages = () => (o().assets?.page || []).map((a) => ({ id: a.meta_id, name: a.name || a.meta_id }));
  const pageList = () => ((pages()?.data || []).length ? pages().data : approvedPages());
  const approvedForms = (page) => (o().assets?.lead_form || []).filter((a) => !a.page_id || a.page_id === String(page || ""));
  const formList = () => (!forms()?.error && (forms()?.data || []).length
    ? forms().data : approvedForms(f.page_id).map((a) => ({ id: a.meta_id, name: a.name || a.meta_id })));
  const pickPage = async (id) => {
    const fs = id ? approvedForms(id) : [];
    const usual = fs.find((a) => a.is_usual) || (fs.length === 1 ? fs[0] : null);
    set("page_id", id);
    set("page_name", id ? pageList().find((x) => x.id === id)?.name || "" : "");
    set("lead_form_id", usual?.meta_id || "");
    set("lead_form_name", usual?.name || "");
    set("instagram_user_id", "");
    if (id && acct()) {
      try {
        set("instagram_user_id", (await metaInstagram(acct(), id)).data?.id || "");
      } catch {
        /* no Instagram account linked: Facebook only */
      }
    }
    save(["page_id", "page_name", "lead_form_id", "lead_form_name", "instagram_user_id"]);
  };
  const pickForm = (id) => {
    set("lead_form_id", id);
    set("lead_form_name", id ? formList().find((x) => x.id === id)?.name || "" : "");
    save(["lead_form_id", "lead_form_name"]);
  };

  // ---------------------------------------------------------------- the ideal CPL (needed to create)
  const cplLine = () => {
    const d = l();
    if (!d) return "";
    if (f.ideal_cpl !== "" && d.cpl_source && CPL_FROM[d.cpl_source]) return `Ideal CPL ${CPL_FROM[d.cpl_source]}.`;
    if (f.ideal_cpl === "" && d.project_ideal_cpl) return `This project's ideal CPL is ${fmtRs(d.project_ideal_cpl)}.`;
    return "";
  };
  const suggested = () => l()?.suggestion?.cpl || null;
  const useSuggested = async () => {
    set("ideal_cpl", String(suggested().likely));
    await save(["ideal_cpl"]);
  };
  const askSuggestion = async () => {
    setBusy("suggest");
    try {
      apply((await suggest(props.id, {})).data);
    } catch (e) {
      toast.show(e.message, "crimson");
    } finally {
      setBusy("");
    }
  };

  const plan = () => l()?.plan;
  const problems = () => l()?.problems || [];
  const [leadForm, setLeadForm] = createSignal(false);     // the lead-form preview (Fix 3)
  // The RERA rule (24 Dec 2026): what the server says about this launch's project, null when it does not
  // apply. Claude's Create button in the chat is refused by the server for the same reasons.
  const [pre, setPre] = createSignal(null);
  const stops = () => (editable() ? createStops(pre()) : []);
  const linkProject = (name) => { set("project_nomen", name); return save(["project_nomen"]); };

  // ---------------------------------------------------------------- Fix 2: auto-fill
  // Once, when the client and the project are both set: last-used values into EMPTY fields only, each
  // with a grey "Using …, …. Change?" line. The ideal CPL box is never filled: a line and a suggestion.
  const [filled, setFilled] = createStore({});
  const [autoCpl, setAutoCpl] = createSignal(null);
  let autofilledFor = "";
  const applyAutofill = async (d) => {
    const fields = d.fields || {};
    const next = {};
    const keys = [];
    const take = (key, target, value, name) => {
      if (!canFill(key, fields[key], f) || locked(target)) return;
      set(target, value);
      keys.push(target);
      if (name) { set(name[0], name[1]); keys.push(name[0]); }
      next[key] = fields[key];
    };
    take("ad_account", "ad_account_id", Number(fields.ad_account?.value));
    take("page", "page_id", String(fields.page?.value ?? ""), ["page_name", fields.page?.label || ""]);
    take("lead_form", "lead_form_id", String(fields.lead_form?.value ?? ""), ["lead_form_name", fields.lead_form?.label || ""]);
    take("instagram", "instagram_user_id", String(fields.instagram?.value ?? ""));
    if (canFill("geo", fields.geo, f) && !locked("targeting")) {
      setF("targeting", "cities", fields.geo.value.cities || []);
      setF("targeting", "pins", fields.geo.value.pins || []);
      setF("targeting", "places", fields.geo.value.places || []);
      setF("targeting", "zips", fields.geo.value.zips || []);
      setF("targeting", "left_out", leftOutOf(fields.geo.value));
      next.geo = fields.geo;
      keys.push("targeting");
    }
    if (fields.age?.value && !locked("targeting") && (next.geo || canFill("age", fields.age, { targeting: l()?.targeting || {} }))) {
      setF("targeting", "age_min", fields.age.value.age_min);
      setF("targeting", "age_max", fields.age.value.age_max);
      next.age = fields.age;
      keys.push("targeting");
    }
    setFilled(reconcile(next));
    setAutoCpl({ ideal_cpl: fields.ideal_cpl || null, suggested_cpl: d.suggested_cpl || null });
    if (keys.length) await save([...new Set(keys)]);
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
      /* the page works without it */
    }
  }));
  const using = (key) => {
    const fld = filled[key];
    if (!fld) return null;
    const target = AUTOFILL_TARGET[key]?.[0];
    if (target === "targeting") return fld;
    return String(f[target] ?? "") === String(fld.value ?? "") ? fld : null;
  };
  let acctEl, pageEl, formEl, audEl;
  const focusField = (key) => {
    const el = { ad_account: acctEl, page: pageEl, instagram: pageEl, lead_form: formEl }[key] || audEl?.querySelector("input");
    el?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    el?.focus?.();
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

  // Which sections the server considers filled / blocked, for the step rail.
  const sectionDone = () => {
    const d = new Set();
    if (f.project_nomen && f.ad_account_id) d.add("project");
    if (f.daily_budget !== "" && f.ideal_cpl !== "" && f.start_date) d.add("budget");
    if (f.page_id && f.lead_form_id) d.add("page");
    const t = f.targeting || {};
    if (hasPlace(t)) d.add("audience");
    if ((l()?.creatives || []).length) d.add("ads");
    if (f.primary_text && f.headline && f.cta_type) d.add("text");
    return d;
  };
  const sectionBlocked = () => {
    const b = new Set();
    for (const p of (l()?.prelaunch?.problems || [])) {
      // Server tags each blocker with the section it belongs to; fall back to project.
      b.add(p.section || "project");
    }
    return b;
  };
  const { active, goTo } = useActiveSection(["project", "budget", "audience", "page", "ads", "text"]);

  return (
    <Show when={l()} fallback={
      <div class="px-4 py-10">
        <ErrorNote error={err()} />
        <Show when={!err()}><Loading /></Show>
      </div>
    }>
      <MetaShell
        rail={{ active: active(), done: sectionDone(), blocked: sectionBlocked(), onPick: goTo }}
        preview={
          <aside id="meta-chat" class="w-full lg:w-[400px] shrink-0 lg:sticky lg:top-4 space-y-4 scroll-mt-20">
            <details open class="group">
              <summary class={`cursor-pointer list-none text-[13px] font-semibold ${MUTE} mb-2`}>
                Ad preview <span class="font-normal">(click to fold)</span>
              </summary>
              <MetaAdPreview inColumn
                page_name={f.page_name || l().page_name}
                primary_text={f.primary_text}
                headline={f.headline}
                description={f.description}
                cta_label={CTA_LABEL?.[f.cta_type] || "Learn more"}
                ads={l().creatives || []}
              />
            </details>
            <Show when={l().chat_thread_id} fallback={
              <div class={`${CARD_PAD} text-[14px] ${MUTE}`}>
                This draft has no open chat with Claude. Fill it in here, or use the classic form.
              </div>
            }>
              <ChatThread id={l().chat_thread_id} embedded noSide poke={poke()} onState={onChat} />
            </Show>
          </aside>
        }
        header={
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2 mb-1">
                <AajneetiMark />
                <Badge tone="navy">Create new campaign</Badge>
                <Badge tone={STATUS_TONE[l().status]}>{l().status_label}</Badge>
                <span class={`text-[12.5px] ${MUTE}`}>{l().client_name}<PilotBadge clientId={l().client_id} name={l().client_name} /></span>
              </div>
              <div class="flex items-center gap-2 flex-wrap">
                <h1 class={`text-[22px] font-bold ${INK} break-words leading-tight`}>{l().display_name}</h1>
                <AboutChip />
              </div>
              <p class={`text-[13px] ${MUTE} mt-0.5`}>
                {l().campaign_name ? "Campaign name made from the project, the budget, the date and your name." : "The campaign gets its name once the project and the budget are set."}
              </p>
            </div>
            <div class="flex items-center gap-2">
              <button type="button" class={BTN_GHOST} onClick={props.onBack}>← All launches</button>
              <button type="button" class={BTN_SECONDARY} onClick={() => props.onClassic(props.id)}
                title="Quick launch and the full form, for this same draft, with their own Create button.">
                Switch to classic form
              </button>
            </div>
          </div>
        }
        publish={{
          label: "Review and publish in chat",
          title: "Create is Claude's button in the chat, after the plan is agreed.",
          onClick: () => {
            const el = document.getElementById("meta-chat");
            if (el) { const top = el.getBoundingClientRect().top + window.scrollY - 60; window.scrollTo({ top, behavior: "smooth" }); }
          },
          left: l().campaign_name
            ? `Draft: ${l().campaign_name}. Claude creates it in the chat when the plan is agreed.`
            : "Fill in the project and the budget to see the campaign name.",
          why: stopsText(stops(), "This can't be created yet."),
        }}
      >
        <ErrorNote error={err()} />
        <PreviewBanner options={opts()?.data} />
        <Show when={!editable()}>
          <div class="mb-4 rounded-md border border-[#dcdfe3] bg-[#e4e6eb]/40 dark:border-[#3e4042] dark:bg-[#3a3b3c]/40 px-4 py-3 text-[14px] text-[#606770] dark:text-[#b0b3b8]">
            This campaign is {l().status_label.toLowerCase()} and can't be changed here. The classic form shows where it is.
          </div>
        </Show>
        <div class="min-w-0">
            {/* The RERA rule: the project first, then its type, then what a project with no RERA number needs */}
            <Show when={["draft", "failed", "rejected", "waiting_approval"].includes(l().status)}>
              <LaunchPanel id={props.id} version={ver()} editable={editable()}
                projects={o().projects} projectName={f.project_nomen} onProject={linkProject} onData={setPre} toast={toast}
                onChanged={() => { load(); told(); }} />
            </Show>
            {/* Fix 1: every blocker and warning at once, with the button that fixes each */}
            <Show when={editable() && l().project_id}>
              <PrelaunchList clientId={l().client_id} projectId={l().project_id} launchId={props.id} version={ver()} toast={toast} panel={pre()}
                adAccountId={f.ad_account_id} onLeadForm={() => setLeadForm(true)} onChanged={() => { load(); told(); }} />
            </Show>
            <Section s="project" needed={!f.project_nomen}>
              <div class="grid sm:grid-cols-2 gap-x-4">
                <Field label="Client"><p class="py-2 text-sm font-semibold">{l().client_name}</p></Field>
                <Field label="Project (AAJneeti)">
                  <input class={inputCls} list="create-projects" disabled={locked("project_nomen")} value={f.project_nomen}
                    placeholder="e.g. DurgaResidency" onInput={(e) => set("project_nomen", e.currentTarget.value)}
                    onChange={() => save(["project_nomen"])} />
                  <datalist id="create-projects"><For each={o().projects || []}>{(p) => <option value={p.name} />}</For></datalist>
                  {/* The chosen project has no ideal CPL: offer to ask. Never blocks the launch. */}
                  <Show when={l().project_id && !l().project_ideal_cpl}>
                    <AskIdealCpl variant="line" projectId={l().project_id} clientId={l().client_id} launchId={props.id} class="mt-1.5" />
                  </Show>
                </Field>
                <Field label="Ad account">
                  <select ref={acctEl} class={inputCls} disabled={locked("ad_account_id")} value={f.ad_account_id ?? ""}
                    onChange={(e) => { set("ad_account_id", e.currentTarget.value ? Number(e.currentTarget.value) : ""); save(["ad_account_id"]); }}>
                    <option value="">Choose</option>
                    <For each={o().ad_accounts || []}>
                      {(a) => <option value={a.id} selected={String(a.id) === String(f.ad_account_id ?? "")}>{a.name}{a.used_for_client ? " ★ used for this client" : ""}</option>}
                    </For>
                  </select>
                  <Using k="ad_account" />
                </Field>
                <Field label="Campaign name — your part">
                  <input class={inputCls} disabled={locked("name_owner")} value={f.name_owner}
                    onInput={(e) => set("name_owner", e.currentTarget.value)} onChange={() => save(["name_owner"])} />
                </Field>
              </div>
            </Section>

            <Section s="budget" needed={f.daily_budget === "" || f.ideal_cpl === ""}>
              <div class="grid sm:grid-cols-2 gap-x-4">
                <Field label="Daily budget">
                  <input class={inputCls} type="number" min="100" step="50" disabled={locked("daily_budget")} value={f.daily_budget ?? ""}
                    onInput={(e) => set("daily_budget", e.currentTarget.value)} onChange={() => save(["daily_budget"])} />
                  <Show when={l().budget?.allowed != null}>
                    <span class="block mt-1 text-xs text-[#5d6478]">Allowed Budget {fmtRs(l().budget.allowed)}/day · free {fmtRs(l().budget.headroom)}/day</span>
                  </Show>
                </Field>
                <Field label={f.ideal_cpl === "" ? "Ideal CPL (₹): needed" : "Ideal CPL (₹)"}>
                  <input class={inputCls} type="number" min="1" disabled={!editable()} value={f.ideal_cpl ?? ""}
                    onInput={(e) => set("ideal_cpl", e.currentTarget.value)} onChange={() => save(["ideal_cpl"])} />
                  <Show when={cplLine()}><span class="block mt-1 text-xs text-[#8f96ad]">{cplLine()}</span></Show>
                  {/* Fix 2: where the ideal CPL comes from, or a suggestion. The box is never filled by itself. */}
                  <Show when={autoCpl()?.ideal_cpl && !cplLine()}>
                    <span class="block mt-1 text-xs text-[#8f96ad]">{autofillText("ideal_cpl", autoCpl().ideal_cpl)}</span>
                  </Show>
                  <Show when={f.ideal_cpl === "" && !autoCpl()?.ideal_cpl && autoCpl()?.suggested_cpl && !suggested()}>
                    <span class="block mt-1 text-xs text-[#8f96ad]">
                      {suggestedCplText(autoCpl().suggested_cpl)}{" "}
                      <Show when={editable()}>
                        <button type="button" class="font-semibold text-[#0866ff] hover:underline"
                          onClick={() => { set("ideal_cpl", String(Number(autoCpl().suggested_cpl.value))); save(["ideal_cpl"]); }}>Use it</button>
                      </Show>
                    </span>
                  </Show>
                  <Show when={f.ideal_cpl === "" && editable()}>
                    <Show when={suggested()} fallback={
                      <button type="button" class="mt-1 text-[13px] font-semibold text-[#0866ff] hover:underline disabled:opacity-50"
                        disabled={!!busy() || !f.ad_account_id || !f.project_nomen} onClick={askSuggestion}>
                        {busy() === "suggest" ? "Looking at past campaigns…" : "Suggest one from past campaigns"}
                      </button>
                    }>
                      <button type="button" class="mt-1 text-[13px] font-semibold text-[#0866ff] hover:underline" onClick={useSuggested}>
                        Use {fmtRs(suggested().likely)} (suggested, {fmtRs(suggested().low)} to {fmtRs(suggested().high)})
                      </button>
                    </Show>
                  </Show>
                  <span class="block mt-1 text-xs text-[#5d6478] dark:text-gray-400">{pauseText(f.ideal_cpl)}</span>
                </Field>
                <Field label="Start date">
                  <input class={inputCls} type="date" disabled={locked("start_date")} value={f.start_date ?? ""}
                    onInput={(e) => set("start_date", e.currentTarget.value)} onChange={() => save(["start_date"])} />
                </Field>
                <Field label="End date (optional)">
                  <input class={inputCls} type="date" min={f.start_date || undefined} disabled={locked("end_date")} value={f.end_date ?? ""}
                    onInput={(e) => set("end_date", e.currentTarget.value)} onChange={() => save(["end_date"])} />
                </Field>
              </div>
              {/* B14.3: shown while LAUNCH_COST_CAP_OPTION is on (or when it was ticked before). Off by default. */}
              <Show when={l().cost_cap}>
                <label class="mt-1 flex items-start gap-2 text-sm">
                  <input type="checkbox" class="mt-1" checked={!!f.cost_cap}
                    disabled={!editable() || locked("cost_cap") || (!l().cost_cap.offered && !f.cost_cap) || !!busy()}
                    onChange={(e) => { set("cost_cap", e.currentTarget.checked); save([], { cost_cap: e.currentTarget.checked }); }} />
                  <span>
                    <b>Optimise for this CPL in Meta</b>
                    <span class="block text-xs text-[#5d6478] dark:text-gray-400">{costCapText(f.ideal_cpl)}</span>
                    <Show when={l().cost_cap.why}><span class="block text-xs text-[#B07A14]">{l().cost_cap.why}</span></Show>
                    <Show when={l().cost_cap.locked}><span class="block text-xs text-[#8f96ad]">Already in Meta: it can't be changed here.</span></Show>
                  </span>
                </label>
              </Show>
            </Section>

            <Section s="page" needed={!f.page_id || !f.lead_form_id}>
              <Show when={acct()} fallback={<p class="text-sm text-[#8f96ad]">Choose the ad account first (Client and project).</p>}>
                <div class="grid sm:grid-cols-2 gap-x-4">
                  <Field label="Facebook Page">
                    <select ref={pageEl} class={inputCls} disabled={locked("page_id")} value={f.page_id} onChange={(e) => pickPage(e.currentTarget.value)}>
                      <option value="">{pages.loading ? "Loading Pages…" : "Choose"}</option>
                      <Show when={f.page_id && !pageList().some((x) => x.id === f.page_id)}><option value={f.page_id}>{f.page_name || f.page_id}</option></Show>
                      <For each={pageList()}>{(x) => <option value={x.id} selected={x.id === f.page_id}>{x.name}</option>}</For>
                    </select>
                    <Show when={pages()?.error}><p class="text-xs text-[#B07A14] mt-1">Couldn't list Pages from Meta ({pages().error}).</p></Show>
                    <Using k="page" />
                  </Field>
                  <Field label="Instant form">
                    <Show when={f.page_id} fallback={<p class="text-sm text-[#8f96ad] py-2">Choose the Page first.</p>}>
                      <div class="flex gap-2">
                        <select ref={formEl} class={inputCls} disabled={!editable()} value={f.lead_form_id} onChange={(e) => pickForm(e.currentTarget.value)}>
                          <option value="">{forms.loading ? "Loading forms…" : "Choose"}</option>
                          <Show when={f.lead_form_id && !formList().some((x) => x.id === f.lead_form_id)}><option value={f.lead_form_id}>{f.lead_form_name || f.lead_form_id}</option></Show>
                          <For each={formList()}>{(x) => <option value={x.id} selected={x.id === f.lead_form_id}>{x.name}</option>}</For>
                        </select>
                        {/* Fix 3: a form from the brief, seen first, then made in Meta */}
                        <Show when={editable()}>
                          <Button class="whitespace-nowrap" onClick={() => setLeadForm(true)} title="A form built from the brief. You see it first; nothing is made in Meta until you press Create form in Meta.">
                            Create lead form
                          </Button>
                        </Show>
                      </div>
                      <Using k="lead_form" />
                    </Show>
                  </Field>
                </div>
                <p class="text-xs text-[#8f96ad]">Only this client's approved Pages and forms are offered. A missing Page is asked for in the classic form; “Create lead form” makes a form from the brief.</p>
              </Show>
            </Section>

            {/* Audience tracking on: choose one of the library first, and the three ways below it. Off: as before. */}
            <Section s="audience" ownBody switchBelow={audiencesOn()} needed={!hasPlace(f.targeting)}>
              <AudiencePicker on={audiencesOn()} audience={l().audience} saved={l().targeting} value={f.targeting} canPick={audienceOpen()}
                project={l().project_id} projectName={f.project_nomen} client={l().client_id} launch={props.id} city={l().project_city}
                waitingFor={props.audience && !l().project_id ? props.audience : ""} onPick={pickAudience}>
                <Show when={audiencesOn()}><div class="mb-3"><ModeSwitch s="audience" /></div></Show>
                <SectionBody s="audience">
                  <div ref={(el) => (audEl = el)}>
                    <Using k="geo" />
                    <Using k="age" />
                    <Audience f={f} setT={setT} acct={acct()} locked={locked("targeting")} />
                  </div>
                </SectionBody>
              </AudiencePicker>
            </Section>

            {/* Fix 5: four video tiles, founder and project for Feed and for Stories/Reels */}
            <Section s="ads" needed={!(l().creatives || []).length}>
              <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <For each={slotsFrom(o())}>
                  {(s) => <AdSlot s={s} l={l()} opts={o()} acct={acct()} editable={editable()} source="form" toast={toast}
                    onChange={(d) => { apply(d); told(); }} />}
                </For>
              </div>
            </Section>

            <Section s="text" needed={!f.primary_text}>
              <Field label="Primary text">
                <textarea class={inputCls + " min-h-[96px]"} disabled={!editable()} value={f.primary_text}
                  placeholder={textExample(l().pre_rera_type)}
                  onInput={(e) => set("primary_text", e.currentTarget.value)} onChange={() => save(["primary_text"])} />
              </Field>
              <div class="grid sm:grid-cols-3 gap-x-4">
                <Field label="Headline">
                  <input class={inputCls} disabled={!editable()} value={f.headline}
                    onInput={(e) => set("headline", e.currentTarget.value)} onChange={() => save(["headline"])} />
                </Field>
                <Field label="Description (optional)">
                  <input class={inputCls} disabled={!editable()} value={f.description}
                    onInput={(e) => set("description", e.currentTarget.value)} onChange={() => save(["description"])} />
                </Field>
                <Field label="Button">
                  <select class={inputCls} disabled={!editable()} value={f.cta_type}
                    onChange={(e) => { set("cta_type", e.currentTarget.value); save(["cta_type"]); }}>
                    <For each={o().cta_types || Object.keys(CTA_LABEL)}>{(c) => <option value={c} selected={c === f.cta_type}>{CTA_LABEL[c] || c}</option>}</For>
                  </select>
                </Field>
              </div>
            </Section>

            {/* ── What is left, the plan, the checklist ─────────────── */}
            <Card class="p-4 mb-3">
              <h2 class="text-base font-bold text-[#141826] dark:text-gray-50 mb-2">Create</h2>
              <Show when={plan()} fallback={
                <p class="text-sm text-[#5d6478] dark:text-gray-400">
                  Talk it through with Claude on the right. When you have agreed, Claude posts the “Plan we agreed” card and then
                  offers “Create paused in Meta” in the chat. It goes live only after it is approved. {whoApproves({ listed: l().needs_approver, names: pre()?.approvers })}
                </p>
              }>
                <div class="rounded-lg border border-[#e3e5ee] dark:border-gray-600 p-3">
                  <p class="text-sm font-semibold">Plan we agreed</p>
                  <ul class="mt-1 list-disc pl-5 text-sm space-y-0.5"><For each={plan().lines}>{(x) => <li>{x}</li>}</For></ul>
                  <Show when={plan().disagreed?.length}>
                    <p class="mt-2 text-xs font-semibold text-[#B07A14]">Points we disagreed on</p>
                    <ul class="list-disc pl-5 text-xs text-[#7a5410] space-y-0.5"><For each={plan().disagreed}>{(x) => <li>{x}</li>}</For></ul>
                  </Show>
                  <Show when={plan().ideal_cpl}>
                    <p class="mt-2 text-xs text-[#5d6478]">Ideal CPL {fmtRs(plan().ideal_cpl)}: {plan().cpl_basis}</p>
                  </Show>
                  <Show when={plan().changed_since}>
                    <p class="mt-2 text-xs text-[#d93025]">The draft changed after this card. Ask Claude to post it again before you create.</p>
                  </Show>
                </div>
              </Show>
              <Show when={stops().length}>
                <p class="mt-3 rounded-lg border border-[#f3c7c3] dark:border-[#6b2f2b] px-3 py-2 text-[13px] font-semibold text-[#d93025] dark:text-[#f28b82]" role="status">
                  {stopsText(stops(), "Claude can't create this yet.")} It is all in the RERA part at the top of this page.
                </p>
              </Show>
              <Show when={editable() && problems().length}>
                <div class="mt-3 rounded-lg bg-[#fbe9ea] dark:bg-red-900/20 px-3 py-2">
                  <p class="text-xs font-semibold text-[#d93025]">Before it can be created ({problems().length})</p>
                  <ul class="mt-1 max-h-[30vh] overflow-y-auto text-sm text-[#d93025] list-disc pl-5 space-y-0.5"><For each={problems()}>{(p) => <li>{p}</li>}</For></ul>
                </div>
              </Show>
              <Show when={l().warnings?.length}>
                <ul class="mt-2 text-xs text-[#B07A14] space-y-0.5"><For each={l().warnings}>{(w) => <li>⚠ {w}</li>}</For></ul>
              </Show>
            </Card>
            <Show when={["draft", "failed", "rejected", "waiting_approval"].includes(l().status)}>
              <Checklist id={props.id} toast={toast} canEdit={editable()} version={ver()} source="form" panel={pre()}
                canAnswer={l().status === "waiting_approval" && (["admin", "campaign_manager"].includes(currentRole()) || l().can_approve === true)}
                onAnswered={(probs) => {
                  if (l().status === "waiting_approval") return load();
                  if (probs) setL({ ...l(), problems: probs });
                  told();
                }} />
            </Show>
          </div>

      </MetaShell>
      <LeadFormPreview open={leadForm()} launchId={props.id} preReraType={l().pre_rera_type || ""} toast={toast} onClose={() => setLeadForm(false)}
        onAttached={() => { load(); told(); }} />
      <toast.View />
    </Show>
  );
}
