// A campaign made with Launch campaign, as Meta has it now, and the changes that can be made to it
// from here: add an ad, change who an ad set is shown to, change the words of ads, add an ad set.
// Backend: apps/launch/changes.py. Every change is read from Meta first, recorded, and goes through
// the same Meta switch as a launch. A new ad set starts paused and needs approval.
//
// 24 Dec 2026: on a project with no RERA number a new ad, new words and a new ad set follow the pre-RERA
// rules like a launch does, and somebody on the pre-RERA approval list approves each one. The drawer shows the same panel as the launch
// (components/prerera/LaunchPanel.jsx) and keeps "send" off while anything stands. A live campaign that
// shows "type not set" gets its type here: only a label, nothing changes in Meta.
import { For, Show, createEffect, createResource, createSignal, on, onCleanup } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import {
  CHANGE_TONE, applyChange, discardChange, getChange, launchStructure, listChanges, removeChangeCreative,
  retryChange, saveChange, setChangeCreative, startChange, undoChange, uploadChangeCreative,
} from "../../services/launch";
import { Badge, Button, Card, Drawer, Field, Loading, fmtRs, fmtWhen, inputCls } from "../../components/crm/ui";
import Checklist from "./Checklist";
import { Audience, LibraryPicker } from "./parts";
import AudiencePicker, { useAudience } from "../../components/audiences/AudiencePicker";
import { AudienceTag } from "../../components/audiences/AudienceTag";
import { adsetNameNote, audienceNow } from "../../components/audiences/pickerLogic";
import LaunchPanel from "../../components/prerera/LaunchPanel";
import Label from "../../components/prerera/Label";
import SetType from "../../components/prerera/SetType";
import { UNSET } from "../../components/prerera/preReraLogic";
import { approversSay, createStops, needsApprover, stopsText, whoApproves } from "./preReraRules";

// Meta's status words, in plain ones.
const META_STATUS = {
  ACTIVE: ["Running", "green"], PAUSED: ["Off", "slate"], CAMPAIGN_PAUSED: ["Off (campaign is off)", "slate"],
  ADSET_PAUSED: ["Off (ad set is off)", "slate"], PENDING_REVIEW: ["In Meta review", "gold"],
  IN_PROCESS: ["Being set up by Meta", "gold"], PREAPPROVED: ["Approved, not started", "gold"],
  DISAPPROVED: ["Rejected by Meta", "crimson"], WITH_ISSUES: ["Has a problem", "crimson"],
  ARCHIVED: ["Archived", "slate"], DELETED: ["Deleted", "slate"],
};
const MetaStatus = (p) => {
  const s = () => META_STATUS[p.value] || [p.value || "Unknown", "slate"];
  return <Badge tone={s()[1]}>{s()[0]}</Badge>;
};
const MAX_ADS = 6;
const noteCls = "rounded-lg bg-[#FBF3E2] dark:bg-amber-900/20 text-[#8a5f10] dark:text-amber-300 text-sm px-3 py-2 mb-3";

export default function CampaignInMeta(props) {
  const id = () => props.launch.id;
  const [st, { refetch: reloadSt }] = createResource(id, (i) => launchStructure(i).catch((e) => ({ error: e.message })));
  const [list, { refetch: reloadList }] = createResource(id, (i) => listChanges(i).catch(() => ({ data: [] })));
  const [ch, setCh] = createSignal(null); // the change open in the drawer
  const [picked, setPicked] = createSignal([]); // ads ticked for a text change
  const [busy, setBusy] = createSignal("");
  const d = () => st()?.data;
  const can = () => !!d()?.can_change;
  const adsOf = (sid) => (d()?.ads || []).filter((a) => a.adset_id === sid);
  const reload = () => {
    reloadSt();
    reloadList();
  };
  const say = (e) => props.toast.show(e.message, "crimson");

  const begin = async (body) => {
    setBusy(body.kind + (body.meta_adset_id || ""));
    try {
      setCh((await startChange(id(), body)).data);
      reloadList();
    } catch (e) {
      say(e);
    } finally {
      setBusy("");
    }
  };
  const open = async (cid) => {
    try {
      setCh((await getChange(cid)).data);
    } catch (e) {
      say(e);
    }
  };
  const close = () => {
    setCh(null);
    setPicked([]);
    reload();
  };
  const rowAct = async (what, c) => {
    const ask = {
      undo: "Put back what Meta had before this change? Meta may review the ads again.",
      discard: "Discard this change? Anything it already made in Meta stays there, switched off.",
    }[what];
    if (ask && !confirm(ask)) return;
    setBusy(what + c.id);
    try {
      const r = await (what === "undo" ? undoChange : what === "retry" ? retryChange : discardChange)(c.id);
      props.toast.show(r.message || "Done");
    } catch (e) {
      say(e);
    } finally {
      setBusy("");
      reload();
    }
  };

  // While a change is being sent to Meta, check every 5 seconds (the drawer, or the list when it is closed).
  const timer = setInterval(async () => {
    const c = ch();
    if (c?.status === "building") {
      try {
        const r = await getChange(c.id);
        if (ch()?.id === c.id) setCh(r.data);
        if (r.data.status !== "building") reload();
      } catch {
        /* try again on the next tick */
      }
    } else if (!c && (list()?.data || []).some((x) => x.status === "building")) reload();
  }, 5000);
  onCleanup(() => clearInterval(timer));

  // The campaign's pre-RERA label, as the launch row carries it (null for every other campaign).
  const label = () => props.launch.pre_rera || null;
  const tick = (adId, on) => setPicked(on ? [...picked(), adId] : picked().filter((x) => x !== adId));

  return (
    <>
      <Card class="p-5 mb-4">
        <div class="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div>
            <h2 class="text-base font-bold text-[#141826] dark:text-gray-50">Campaign in Meta</h2>
            <p class="text-xs text-[#8f96ad]">Read from Meta just now, so changes made in Ads Manager show here too.</p>
          </div>
          <Button disabled={st.loading} onClick={reload}>{st.loading ? "Reading…" : "Read again"}</Button>
        </div>
        <Show when={label()?.key}>
          <div class="mb-3 rounded-lg border border-[#e3e5ee] dark:border-gray-700 px-3 py-2.5 text-[14px] text-[#141826] dark:text-gray-100">
            <div class="flex flex-wrap items-center gap-2">
              <Label preRera={label()} />
              {/* Before it is live its type is chosen on the launch itself, in the RERA part above. */}
              <Show when={props.launch.status === "live"}>
                <SetType campaignId={props.launch.campaign_id} name={props.launch.campaign_name || props.launch.display_name} preRera={label()} change
                  onSet={() => { reload(); props.onChanged?.(); }} />
              </Show>
            </div>
            <p class="mt-1 text-[13px] text-[#5d6478] dark:text-gray-400">
              {label().key === UNSET
                ? "This project has no RERA number. Setting the type only labels the campaign: it approves nothing and changes nothing in Meta. A new ad, new words or a new ad set need the type first, and follow its rules."
                : "A new ad, new words, a new ad set or a new form on this campaign follow the rules of this type."}{" "}
              <Show when={d()?.switches?.approver_only}>{approversSay(d().switches.approver_words, "each one")}</Show>
            </p>
          </div>
        </Show>
        <Show when={!st.loading || d()} fallback={<Loading />}>
          <Show when={!st()?.error} fallback={<p class="text-sm text-[#d93025]">Couldn't read the campaign from Meta: {st().error}</p>}>
            {/* The "switched off" sentence is the one banner at the top of the page now (Fix 10). */}
            <div class="space-y-3">
              <For each={d()?.adsets || []}>
                {(s) => (
                  <div class="rounded-xl border border-[#e3e5ee] dark:border-gray-700 p-3.5">
                    <div class="flex flex-wrap items-start justify-between gap-3">
                      <div class="min-w-0">
                        <p class="font-semibold text-sm">Ad set: {s.name} <span class="ml-1"><MetaStatus value={s.effective_status || s.status} /></span></p>
                        <p class="text-xs text-[#5d6478] mt-0.5">Shown to: {s.summary}</p>
                      </div>
                      <Show when={can()}>
                        <div class="flex flex-wrap gap-2">
                          <Button class="!min-h-[36px]" disabled={!!busy()} onClick={() => begin({ kind: "add_ad", meta_adset_id: s.id })}>
                            {busy() === "add_ad" + s.id ? "Reading…" : "Add an ad"}
                          </Button>
                          <Button class="!min-h-[36px]" disabled={!!busy() || !s.audience_editable}
                            title={s.audience_editable ? "" : "This ad set uses detailed targeting made in Ads Manager. Change its audience there."}
                            onClick={() => begin({ kind: "edit_audience", meta_adset_id: s.id })}>
                            {busy() === "edit_audience" + s.id ? "Reading…" : "Change audience"}
                          </Button>
                        </div>
                      </Show>
                    </div>
                    <div class="mt-3 space-y-2">
                      <For each={adsOf(s.id)} fallback={<p class="text-xs text-[#8f96ad]">No ads in this ad set.</p>}>
                        {(a) => (
                          <label class="flex items-start gap-3 rounded-lg bg-[#f7f8fb] dark:bg-gray-800 p-2.5">
                            <Show when={can()}>
                              <input type="checkbox" class="mt-1" disabled={!a.text_editable} checked={picked().includes(a.id)}
                                title={a.text_editable ? "Tick to change this ad's text" : "This ad's text can only be changed in Ads Manager"}
                                onChange={(e) => tick(a.id, e.currentTarget.checked)} />
                            </Show>
                            <Show when={a.thumbnail_url}><img src={a.thumbnail_url} class="w-12 h-12 object-cover rounded" alt="" /></Show>
                            <div class="min-w-0 flex-1">
                              <p class="text-sm"><b class="font-mono">{a.name}</b> <span class="ml-1"><MetaStatus value={a.effective_status || a.status} /></span> <span class="text-xs text-[#8f96ad] ml-1">{a.is_video ? "Video" : "Image"}</span></p>
                              <p class="text-xs text-[#5d6478] truncate">{a.primary_text || "No text"}{a.headline ? ` · ${a.headline}` : ""}</p>
                            </div>
                          </label>
                        )}
                      </For>
                    </div>
                  </div>
                )}
              </For>
            </div>
            <Show when={can()}>
              <div class="flex flex-wrap gap-2 mt-3">
                <Button disabled={!!busy() || !picked().length} onClick={() => begin({ kind: "edit_text", ad_ids: picked() })}>
                  {busy() === "edit_text" ? "Reading…" : picked().length ? `Change text of ${picked().length} ticked ad${picked().length > 1 ? "s" : ""}` : "Change text (tick ads first)"}
                </Button>
                <Button disabled={!!busy()} onClick={() => begin({ kind: "add_adset" })}>{busy() === "add_adset" ? "Reading…" : "Add an ad set"}</Button>
              </div>
              <p class="text-xs text-[#8f96ad] mt-2">Page, lead form and budget are not changed here. The budget stays on the budget control in Campaigns.</p>
            </Show>
          </Show>
        </Show>
      </Card>

      <Show when={(list()?.data || []).length}>
        <Card class="p-5 mb-4">
          <h2 class="text-base font-bold mb-2">Changes</h2>
          <div class="divide-y divide-[#eef0f5] dark:divide-gray-700">
            <For each={list().data}>
              {(c) => (
                <div class="py-2.5 flex flex-wrap items-start justify-between gap-3">
                  <div class="min-w-0">
                    <p class="text-sm font-semibold">
                      {c.is_undo ? "Undo: " : ""}{c.kind_label} <span class="ml-1"><Badge tone={CHANGE_TONE[c.status]}>{c.undone ? "Undone" : c.status_label}</Badge></span>
                    </p>
                    <p class="text-xs text-[#5d6478] break-words">{c.summary}</p>
                    <AudienceTag audience={c.audience} class="mt-0.5" />
                    <p class="text-xs text-[#8f96ad]">{c.created_by} · {fmtWhen(c.applied_at || c.created_at)}</p>
                    <Show when={c.error}><p class="text-xs text-[#d93025]">{c.error}</p></Show>
                  </div>
                  <div class="flex flex-wrap gap-2">
                    <Button class="!min-h-[34px]" onClick={() => open(c.id)}>Open</Button>
                    <Show when={c.can_undo}><Button class="!min-h-[34px]" disabled={!!busy()} onClick={() => rowAct("undo", c)}>{busy() === "undo" + c.id ? "Putting back…" : "Undo"}</Button></Show>
                    <Show when={c.can_retry}><Button class="!min-h-[34px]" disabled={!!busy()} onClick={() => rowAct("retry", c)}>{c.status === "rejected" ? "Ask again" : "Try again"}</Button></Show>
                    <Show when={c.can_discard}><Button kind="danger" class="!min-h-[34px]" disabled={!!busy()} onClick={() => rowAct("discard", c)}>Discard</Button></Show>
                  </div>
                </div>
              )}
            </For>
          </div>
        </Card>
      </Show>

      <Show when={ch()?.id} keyed>
        {() => <ChangeDrawer ch={ch} setCh={setCh} opts={props.opts} toast={props.toast} onClose={close} project={props.launch.project_id} client={props.launch.client_id}
          campaign={{ id: props.launch.campaign_id, name: props.launch.campaign_name || props.launch.display_name }} onTyped={() => props.onChanged?.()} />}
      </Show>
    </>
  );
}

function ChangeDrawer(p) {
  const c = () => p.ch() || {};
  const blank = { cities: [], pins: [], interests: [], genders: [], age_min: 25, age_max: 60, advantage_audience: false };
  const pick = (x) => ({
    targeting: { ...blank, ...(x.targeting || {}) }, primary_text: x.primary_text || "", headline: x.headline || "",
    description: x.description || "", adset_name: x.adset_name || "", ad_category: x.ad_category || "NONE",
  });
  const [f, setF] = createStore(pick(c()));
  const [dirty, setDirty] = createSignal(false);
  const [busy, setBusy] = createSignal("");
  const editable = () => !!c().can_edit;
  // Audience tracking (24 Dec 2026): choose one of the library, and the ad set is named by itself.
  const audiencesOn = () => p.opts.audiences_on === true;
  const library = useAudience(audiencesOn);
  const audienceOpen = () => editable() && !(c().locked || []).includes("targeting");
  const locked = (k) => !editable() || (c().locked || []).includes(k) || (k === "targeting" && library.typeLocked());
  const pickAudience = async (line, offered) => {
    const r = await saveChange(c().id, { audience_code: line.code, audience_offered: offered });
    p.setCh(r.data);
    const next = pick(r.data);
    setF("targeting", reconcile(next.targeting));
    setF("adset_name", next.adset_name);
  };
  // Goes up each time the server sends the change back: it checked it again, so the checklist reads again.
  const [ver, setVer] = createSignal(0);
  createEffect(on(p.ch, () => setVer((v) => v + 1), { defer: true }));
  const set = (k, v) => {
    setF(k, v);
    setDirty(true);
  };
  const setT = (k, v) => {
    setF("targeting", k, v);
    setDirty(true);
  };
  const kind = () => c().kind;
  // The RERA rule on this change: null when it does not apply. An audience change puts no new words in
  // front of anybody, so it is asked about only on a campaign that has a pre-RERA type.
  const [pre, setPre] = createSignal(null);
  const stops = () => createStops(pre());
  const listed = () => needsApprover(pre());
  const hasAudience = () => ["edit_audience", "add_adset"].includes(kind());
  const hasText = () => ["add_ad", "edit_text", "add_adset"].includes(kind());
  const hasAds = () => ["add_ad", "add_adset"].includes(kind());
  const acct = () => c().ad_account_id || null;

  const save = async (quiet) => {
    const body = {};
    if (hasAudience() && !locked("targeting")) body.targeting = f.targeting;
    if (hasText()) Object.assign(body, { primary_text: f.primary_text, headline: f.headline, description: f.description });
    if (kind() === "add_adset" && !locked("adset_name") && !audiencesOn()) body.adset_name = f.adset_name;
    setBusy("save");
    try {
      const r = await saveChange(c().id, body);
      p.setCh(r.data);
      setF(reconcile(pick(r.data)));
      setDirty(false);
      if (!quiet) p.toast.show("Saved");
      return true;
    } catch (e) {
      const fields = e.fields ? Object.entries(e.fields).map(([k, v]) => `${k}: ${v}`).join(" · ") : "";
      p.toast.show(`${e.message} ${fields}`, "crimson");
      return false;
    } finally {
      setBusy("");
    }
  };
  const refresh = async () => {
    try {
      p.setCh((await getChange(c().id)).data);
    } catch {
      /* keep what is shown */
    }
  };
  const run = async (what) => {
    const ask = {
      discard: "Discard this change? Anything it already made in Meta stays there, switched off.",
      apply: kind() === "edit_audience" && !c().needs_approval ? "Change who this ad set is shown to, in Meta, now?"
        : kind() === "edit_text" && !c().needs_approval ? "Change the text of these ads in Meta now? Each ad goes back to Meta review."
          : "",
    }[what];
    if (ask && !confirm(ask)) return;
    if (what !== "discard" && editable() && dirty() && !(await save(true))) return;
    setBusy(what);
    try {
      const r = await (what === "apply" ? applyChange : what === "retry" ? retryChange : discardChange)(c().id);
      p.setCh(r.data);
      p.toast.show(r.message || "Done");
      if (what === "discard") p.onClose();
    } catch (e) {
      p.toast.show(e.fields?.problems ? "Some things need fixing first (see the list)." : e.message, "crimson");
      await refresh();
    } finally {
      setBusy("");
    }
  };

  const goLabel = () => {
    if (kind() === "add_adset") return "Create it paused and ask for approval";
    if (kind() === "add_ad") return c().needs_approval ? "Create it switched off and ask for approval" : "Add the ad";
    if (c().needs_approval) return "Ask for approval";
    return kind() === "edit_audience" ? "Change the audience in Meta" : "Change the text in Meta";
  };
  const slots = () => {
    const have = (c().ads || []).map((a) => a.n);
    if (kind() === "add_ad") return [1];
    const free = Array.from({ length: MAX_ADS }, (_, i) => i + 1).find((n) => !have.includes(n));
    return editable() && free ? [...have, free] : have;
  };
  const before = () => c().before || {};

  return (
    <Drawer open onClose={p.onClose}>
      <div class="p-5">
        <div class="flex items-start justify-between gap-3 mb-3">
          <div>
            <h2 class="text-lg font-bold text-[#141826] dark:text-gray-50">{c().is_undo ? "Undo: " : ""}{c().kind_label}</h2>
            <p class="text-xs text-[#8f96ad]"><Badge tone={CHANGE_TONE[c().status]}>{c().status_label}</Badge> <span class="ml-1">{c().created_by} · {fmtWhen(c().created_at)}</span></p>
          </div>
          <button class="text-[#8f96ad] hover:text-[#141826] text-xl leading-none" onClick={p.onClose}>×</button>
        </div>

        {/* ── where it stands ─────────────────────────────────────── */}
        <Show when={c().status === "building"}>
          <p class="text-sm mb-3">Sending it to Meta now. Videos can take a few minutes to process. This updates by itself.</p>
        </Show>
        <Show when={c().status === "waiting_approval"}>
          <p class="text-sm mb-3">
            {["add_ad", "add_adset"].includes(kind()) ? "It is in Meta, switched off, and waiting in " : "Nothing has changed in Meta yet. It is waiting in "}
            <a class="text-[#0866ff] font-semibold hover:underline" href="/inbox/approvals">Inbox ▸ Approvals</a>. {whoApproves({ listed: listed(), names: pre()?.approvers })}
          </p>
          <Show when={c().safety_problem}>
            <p class="text-sm text-[#d93025] mb-3"><b>It could not be approved yet.</b> {c().safety_problem}</p>
          </Show>
        </Show>
        <Show when={c().status === "applied"}>
          <p class="text-sm text-[#15966A] mb-3">Done{c().applied_at ? `, ${fmtWhen(c().applied_at)}` : ""}.{c().undone ? " It was undone later." : ""}</p>
        </Show>
        <Show when={c().error}>
          <p class="text-sm text-[#d93025] mb-3"><b>{c().status === "rejected" ? "Rejected:" : "Problem:"}</b> {c().error}</p>
        </Show>

        {/* ── what the change is ──────────────────────────────────── */}
        <Show when={kind() === "add_ad"}>
          <p class="text-sm mb-3">
            The ad goes into the ad set <b>{before().adset?.name}</b>, with the campaign's Page and lead form.{" "}
            {c().needs_approval ? "It is created switched off and starts after approval." : "It starts running once Meta has reviewed it. It does not raise spend: the budget is on the campaign."}
          </p>
        </Show>
        <Show when={kind() === "edit_audience"}>
          <p class={noteCls}>Changing who sees an ad set can restart Meta's learning for a few days.</p>
          <p class="text-sm mb-3">Ad set: <b>{before().adset?.name}</b></p>
        </Show>
        <Show when={kind() === "edit_text"}>
          <p class={noteCls}>Each ad goes back to Meta review and may restart learning.</p>
          <p class="text-sm mb-3">Ads: <For each={Object.values(before().ads || {})}>{(a, i) => <><b class="font-mono">{a.name}</b>{i() < Object.keys(before().ads).length - 1 ? ", " : ""}</>}</For></p>
        </Show>
        <Show when={kind() === "add_adset"}>
          <p class={noteCls}>It shares the campaign's {fmtRs(c().daily_budget)}/day budget. It starts paused and goes live after approval. {whoApproves({ listed: listed(), names: pre()?.approvers })}</p>
          <Show when={audiencesOn()} fallback={
            <Field label="Name of the ad set">
              <input class={inputCls} disabled={locked("adset_name")} value={f.adset_name} onInput={(e) => set("adset_name", e.currentTarget.value)} placeholder="e.g. Noida 30-45" />
            </Field>
          }>
            <div class="mb-3">
              <p class="text-[13px] font-semibold text-[#5d6478] dark:text-gray-400">Name of the ad set in Meta</p>
              <p class="mt-0.5 font-mono text-[14px] font-semibold break-words text-[#141826] dark:text-gray-100">{c().adset_name || "Given when the audience is chosen"}</p>
              <Show when={editable()}><p class="mt-0.5 text-[13px] text-[#5d6478] dark:text-gray-400">{adsetNameNote(audienceNow(c().audience, c().targeting, f.targeting).state)}</p></Show>
            </div>
          </Show>
        </Show>

        <Show when={hasAudience()}>
          <div class={audiencesOn() ? "mb-4" : ""}>
            <AudiencePicker on={audiencesOn()} audience={c().audience} saved={c().targeting} value={f.targeting} canPick={audienceOpen()}
              project={p.project} client={p.client} launch={c().launch_id} replacing={kind() === "edit_audience" && !!c().can_edit} onPick={pickAudience}>
              <Audience f={f} setT={setT} acct={acct()} locked={locked("targeting")} />
            </AudiencePicker>
          </div>
        </Show>

        <Show when={hasAds()}>
          <p class="text-[12.5px] font-semibold text-[#5d6478] dark:text-gray-400 mb-1">{kind() === "add_ad" ? "The ad" : "Ads in this ad set"}</p>
          <div class="space-y-3 mb-3">
            <For each={slots()}>
              {(n) => <ChangeAd ch={c()} n={n} opts={p.opts} acct={acct()} editable={editable()} onChange={p.setCh} toast={p.toast} />}
            </For>
          </div>
        </Show>

        <Show when={hasText()}>
          <Field label={kind() === "edit_text" ? "Primary text" : "Primary text (as the campaign's ads say now; change it for this ad if you like)"}>
            <textarea class={inputCls + " min-h-[110px]"} disabled={!editable()} value={f.primary_text} onInput={(e) => set("primary_text", e.currentTarget.value)} />
          </Field>
          <Field label="Headline">
            <input class={inputCls} disabled={!editable()} value={f.headline} onInput={(e) => set("headline", e.currentTarget.value)} />
          </Field>
          <Field label="Description (optional)">
            <input class={inputCls} disabled={!editable()} value={f.description} onInput={(e) => set("description", e.currentTarget.value)} />
          </Field>
        </Show>

        {/* ── the RERA rule on this change. Nothing for a project with a RERA number. ── */}
        <Show when={["draft", "failed", "rejected", "waiting_approval"].includes(c().status)}>
          <LaunchPanel compact id={c().launch_id} changeId={c().id} version={ver()} editable={editable()}
            onlyTyped={kind() === "edit_audience"} campaign={p.campaign} onData={setPre} toast={p.toast} onChanged={() => { refresh(); p.onTyped?.(); }} />
        </Show>

        {/* ── the safety checks on this change, as on a first launch ── */}
        <Show when={["draft", "failed", "rejected", "waiting_approval"].includes(c().status)}>
          <Show when={dirty()}>
            <p class="text-xs text-[#B07A14] mb-2">Save first. The checks read what is saved.</p>
          </Show>
          <Checklist id={c().launch_id} changeId={c().id} title="Before it goes to Meta" class="!p-4 !mb-3"
            toast={p.toast} canEdit={editable()} canAnswer={c().status === "waiting_approval" && !!c().can_discard}
            version={ver()} onAnswered={refresh} panel={pre()} />
        </Show>

        {/* ── what is missing, and the buttons ────────────────────── */}
        <Show when={editable() && c().problems?.length}>
          <div class="rounded-lg bg-[#fdecea] dark:bg-[#d93025]/15 px-3 py-2 mb-3">
            <p class="text-xs font-bold text-[#d93025] mb-1">Before it can be sent{dirty() ? " (save to check again)" : ""}</p>
            <ul class="text-sm text-[#d93025] list-disc pl-5 space-y-0.5"><For each={c().problems}>{(x) => <li>{x}</li>}</For></ul>
          </div>
        </Show>
        <Show when={editable() && c().warnings?.length}>
          <ul class="mb-3 text-xs text-[#B07A14] space-y-0.5"><For each={c().warnings}>{(w) => <li>⚠ {w}</li>}</For></ul>
        </Show>
        <Show when={stops().length && (c().status === "draft" || c().can_retry)}>
          <p id="change-off" role="status" class="mb-3 text-[13px] font-semibold text-[#d93025] dark:text-[#f28b82]">
            {stopsText(stops(), "It can't be sent yet.")}{dirty() ? " Save to check it again." : ""}
          </p>
        </Show>
        <div class="flex flex-wrap gap-2">
          <Show when={editable()}>
            <Button disabled={!!busy() || !dirty()} onClick={() => save()}>{busy() === "save" ? "Saving…" : dirty() ? "Save" : "Saved"}</Button>
          </Show>
          <Show when={editable() && c().status === "draft"}>
            <Button kind="primary" disabled={!!busy() || stops().length > 0} aria-describedby={stops().length ? "change-off" : undefined} onClick={() => run("apply")}>{busy() === "apply" ? "Sending…" : goLabel()}</Button>
          </Show>
          <Show when={c().can_retry}>
            <Button kind="primary" disabled={!!busy() || stops().length > 0} aria-describedby={stops().length ? "change-off" : undefined} onClick={() => run("retry")}>{busy() === "retry" ? "Sending…" : c().status === "rejected" ? "Ask for approval again" : "Try again"}</Button>
          </Show>
          <Show when={c().can_discard}>
            <Button kind="danger" disabled={!!busy()} onClick={() => run("discard")}>Discard</Button>
          </Show>
          <Button onClick={p.onClose}>Close</Button>
        </div>

        <Show when={c().log?.length}>
          <h3 class="text-sm font-bold mt-5 mb-1">What happened</h3>
          <ul class="text-xs space-y-1"><For each={[...c().log].reverse()}>{(x) => <li><span class="text-[#8f96ad] mr-2">{fmtWhen(x.at)}</span>{x.text}</li>}</For></ul>
        </Show>
      </div>
    </Drawer>
  );
}

function ChangeAd(p) {
  // One ad of a change: a file uploaded here or something from the ad account's Meta library.
  const a = () => (p.ch.ads || []).find((x) => x.n === p.n);
  const [busy, setBusy] = createSignal(false);
  const [lib, setLib] = createSignal(""); // "video" | "image" | ""
  const codes = () => (p.opts.library_creatives || []).filter((k) => (a()?.kind === "video" ? k.kind === "video" : k.kind !== "video"));
  const can = () => p.editable && !a()?.in_meta;
  const call = async (fn) => {
    setBusy(true);
    try {
      p.onChange((await fn()).data);
    } catch (e) {
      p.toast.show(e.message, "crimson");
    } finally {
      setBusy(false);
    }
  };
  const doUpload = (file) => {
    if (!file) return;
    const video = file.type.startsWith("video/") || /\.(mp4|mov|m4v)$/i.test(file.name);
    const cap = video ? p.opts.max_video_mb || 500 : p.opts.max_image_mb || 30;
    if (file.size > cap * 1048576) return p.toast.show(`The file is larger than ${cap} MB.`, "crimson");
    call(() => uploadChangeCreative(p.ch.id, p.n, file));
  };

  return (
    <div class={`rounded-xl border p-3.5 ${a() ? "border-[#cfe9dd] bg-[#f6fbf8] dark:bg-green-900/10" : "border-dashed border-[#d5d9e4]"}`}>
      <Show when={a()} fallback={<p class="text-xs text-[#5d6478] mb-2">{p.n === 1 ? "Add a video or an image." : "Another ad (optional): a video or an image."}</p>}>
        <Show when={a().thumbnail_url}><img src={a().thumbnail_url} class="w-full h-28 object-cover rounded-lg mb-2" alt="" /></Show>
        <p class="text-xs mb-1 break-all">
          {a().kind === "video" ? "Video" : "Image"} · {a().file_name ? `File: ${a().file_name}${a().file_size_mb ? ` (${a().file_size_mb} MB)` : ""}` : `From the Meta library: ${a().meta_video_id || a().meta_image_hash}`}
        </p>
        <p class="text-xs text-[#5d6478] mb-2">Ad name: <b class="font-mono">{a().ad_name}</b>{a().in_meta ? " · in Meta" : ""}</p>
      </Show>
      <Show when={can()}>
        <div class="flex flex-wrap gap-2">
          <label class={`inline-flex items-center justify-center px-3 min-h-[36px] rounded-[10px] text-sm font-semibold border border-[#e3e5ee] bg-white dark:bg-gray-800 cursor-pointer ${busy() ? "opacity-50 pointer-events-none" : ""}`}>
            {busy() ? "Working…" : a() ? "Replace" : "Upload"}
            <input type="file" class="hidden" accept="video/mp4,video/quicktime,.mp4,.mov,.m4v,image/jpeg,image/png" onChange={(e) => doUpload(e.currentTarget.files?.[0])} />
          </label>
          <Button class="!min-h-[36px]" disabled={!p.acct || busy()} onClick={() => setLib("video")}>Meta videos</Button>
          <Button class="!min-h-[36px]" disabled={!p.acct || busy()} onClick={() => setLib("image")}>Meta images</Button>
          <Show when={a()}><Button kind="danger" class="!min-h-[36px]" disabled={busy()} onClick={() => call(() => removeChangeCreative(p.ch.id, p.n))}>Remove</Button></Show>
        </div>
        <Show when={a()}>
          <div class="mt-2">
            <select class={inputCls + " !py-1.5 text-xs"} value={a().library_creative_id ?? ""} onChange={(e) => call(() => setChangeCreative(p.ch.id, p.n, { library_creative_id: e.currentTarget.value || null }))}>
              <option value="">Creative code: none (name it from the project)</option>
              <For each={codes()}>{(k) => <option value={k.id} selected={k.id === a().library_creative_id}>{k.code} · {k.title}</option>}</For>
            </select>
          </div>
        </Show>
      </Show>
      <LibraryPicker open={!!lib()} kind={lib() || "video"} acct={p.acct} onClose={() => setLib("")}
        onPick={(x) => { const k = lib(); setLib(""); call(() => setChangeCreative(p.ch.id, p.n, k === "video" ? { meta_video_id: x.id, thumbnail_url: x.thumbnail || "" } : { meta_image_hash: x.hash })); }} />
    </div>
  );
}
