import { For, Match, Show, Switch, createEffect, createMemo, createResource, createSignal, on, onCleanup, onMount } from "solid-js";
import { A, useSearchParams } from "@solidjs/router";
import { Button, Card, Loading, PageHeader } from "../../components/crm/ui";
import { BAD, BOX, Fold, GOOD, INK, LINK, Labelled, MUTED, Note } from "../prerera/bits";
import {
  copyFromMeta, copyUsableParts, getAudience, metaAccounts, metaCampaigns, metaSavedAudiences, readPastedAudience,
} from "../../services/audiences";
import { fetchProjectById } from "../../services/campaigns";
import { AudienceCard, AudienceForm, CodeLink, SettingsList } from "../../components/audiences/shared/bits";
import { audienceInfo } from "../../components/audiences/shared/feature";
import { LIBRARY, emptyForm, errorWords, formProblem, fullForm, useInLaunchPath } from "../../components/audiences/shared/words.js";
import { kindWord, mayAsk, needsCity, pasteLines, progressAt, settledWord, unsettled, withOption } from "./audienceLogic";
import { Choose, Failed, Gate, GhostLink, LeftOut, Part, ProductType, ProjectPick, SaveResult, useSaver } from "./parts";
import { askClaude, openWork, setWork, startAgain, work } from "./claudeWork";

// New audience: with Claude, pasted, copied from Meta, or typed. All four end in the same place: the settings are shown,
// checked against the library, and saved under a new code. Nothing here changes anything in Meta.
//   ?way=claude | paste | meta | hand   &project=<id>   &campaign=<id>   &from=<code>
const WAYS = [
  { key: "claude", title: "With Claude", text: "Say which project. Claude suggests 2 to 4 audiences, with what our own results say." },
  { key: "paste", title: "Paste", text: "From Ads Manager, a sheet or WhatsApp." },
  { key: "meta", title: "Copy from Meta", text: "From a campaign or a saved audience." },
];
export default () => <Gate><NewAudience /></Gate>;

function NewAudience() {
  const [sp, setSp] = useSearchParams();
  const way = () => (["claude", "paste", "meta", "hand"].includes(sp.way) ? sp.way : sp.from ? "hand" : sp.campaign ? "meta" : "claude");
  const go = (key) => setSp({ way: key, from: undefined, campaign: undefined });
  const [pasted, setPasted] = createSignal("");
  // The project somebody came from. Not found (or another client's): the box simply stays empty.
  const [project] = createResource(() => sp.project, (id) => projectById(id));
  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6 max-w-[1180px]">
      <A href={LIBRARY} class={`inline-flex items-center min-h-[40px] text-[14px] font-semibold ${LINK}`}>All audiences</A>
      <PageHeader title="New audience" sub="It gets a code by itself. Nothing changes in Meta." />
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="How to make it">
        <For each={WAYS}>
          {(w) => (
            <button type="button" aria-pressed={way() === w.key} onClick={() => go(w.key)}
              class={`flex flex-col text-left rounded-[18px] border-2 p-4 transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-crimson/30 bg-white dark:bg-[#121729] ${w.key === "claude" ? "col-span-2" : ""} ${
                way() === w.key ? "border-brand-crimson dark:border-brand-crimson-light" : "border-brand-line dark:border-[#232a42] hover:border-brand-grey"}`}>
              <span class={`block font-bold ${w.key === "claude" ? "text-[20px]" : "text-[16px]"} ${way() === w.key ? "text-brand-crimson dark:text-red-300" : INK}`}>{w.title}</span>
              <span class={`mt-0.5 block text-[14px] ${MUTED}`}>{w.text}</span>
            </button>
          )}
        </For>
      </div>
      <Show when={way() !== "hand"}>
        <button type="button" class={`mt-2 min-h-[40px] text-[14px] font-semibold ${LINK}`} onClick={() => go("hand")}>Fill it in by hand</button>
      </Show>
      <div class="mt-3">
        <Switch>
          <Match when={way() === "claude"}><WithClaude project={project()} onWay={go} /></Match>
          <Match when={way() === "paste"}><Paste text={pasted()} onText={setPasted} project={project()} /></Match>
          <Match when={way() === "meta"}><FromMeta campaign={sp.campaign} project={project()} /></Match>
          <Match when={way() === "hand"}><Show when={sp.from ?? "new"} keyed>{(from) => <ByHand from={from === "new" ? "" : from} project={project()} />}</Show></Match>
        </Switch>
      </div>
    </div>
  );
}
const projectById = async (id) => {
  if (!/^\d+$/.test(String(id))) return null;
  try {
    const p = (await fetchProjectById(id))?.data;
    return p?.id ? { id: p.id, name: p.name, city: p.city, property_type: p.property_type } : null;
  } catch {
    return null;
  }
};

// ─── With Claude ──────────────────────────────────────────────────────────────
function WithClaude(props) {
  onMount(openWork);
  createEffect(on(() => props.project, (p) => {
    if (!p || work.busy || work.project?.id === p.id) return;
    startAgain({ project: p });
  }));
  const ask = (e) => { e.preventDefault(); askClaude(); };
  const off = () => audienceInfo()?.ai_on === false;
  return (
    <div class="space-y-5">
      <Part title="Who is it for?" sub={off() ? "Claude is switched off now. You still get our best past audiences." : undefined}>
        <form onSubmit={ask}>
          <div class="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-start">
            <ProjectPick value={work.project} onPick={(p) => setWork("project", p)} disabled={work.busy} />
            <Show when={!work.project}><p class={`md:pt-9 text-center text-[14px] font-semibold ${MUTED}`}>or</p></Show>
            <Show when={!work.project || needsCity(work)}>
              <div class={`grid gap-4 ${work.project ? "" : "sm:grid-cols-2"}`}>
                <Show when={!work.project}><ProductType any="Choose" value={work.property_type} onChange={(v) => setWork("property_type", v)} /></Show>
                <Labelled label="City" labelClass={work.project ? "text-[14px]" : "text-[13px]"} help={work.project ? "This project has no city yet." : undefined}>
                  {(a) => <input id={a.id} class={`${BOX} min-h-[42px]`} autocomplete="off" maxLength={100} placeholder="e.g. Gurugram" value={work.city} disabled={work.busy} onInput={(e) => setWork("city", e.currentTarget.value)} />}
                </Labelled>
              </div>
            </Show>
          </div>
          <Fold class="mt-4 text-[15px] [&>summary]:py-2.5" title="More (optional)">
            {() => (
              <div class="grid gap-4 md:grid-cols-2">
                <Labelled label="Price">{(a) => <input id={a.id} class={`${BOX} min-h-[42px]`} maxLength={120} placeholder="e.g. ₹85 lakh to ₹1.2 crore" value={work.price} disabled={work.busy} onInput={(e) => setWork("price", e.currentTarget.value)} />}</Labelled>
                <Labelled label="About the buyers">{(a) => <input id={a.id} class={`${BOX} min-h-[42px]`} maxLength={2000} placeholder="e.g. investors from Delhi, second home" value={work.notes} disabled={work.busy} onInput={(e) => setWork("notes", e.currentTarget.value)} />}</Labelled>
                <Labelled label="Research" class="md:col-span-2" help="Leave out clients' and leads' names.">{(a) => <textarea id={a.id} aria-describedby={a.describedby} class={BOX} rows={5} placeholder="Paste anything you found" value={work.research} disabled={work.busy} onInput={(e) => setWork("research", e.currentTarget.value)} />}</Labelled>
              </div>
            )}
          </Fold>
          <div class="mt-4 flex flex-wrap items-center gap-3">
            <Button kind="primary" type="submit" class="w-full sm:w-auto !px-6 !min-h-[46px] !text-[16px]" disabled={work.busy || !mayAsk(work)}>{work.busy ? "Working…" : off() ? "Show our best audiences" : "Suggest audiences"}</Button>
            <Show when={!work.busy && !mayAsk(work)}><p class={`text-[14px] ${MUTED}`}>{work.project ? "Type the city first." : "Choose a project, or a product type and a city."}</p></Show>
          </div>
        </form>
      </Part>
      <div aria-live="polite">
        <Show when={work.busy}><Progress /></Show>
        <Show when={work.error}><Note tone="crimson" class="text-[15px]">{work.error}</Note></Show>
      </div>
      <Show when={work.result}><Answer onWay={props.onWay} /></Show>
    </div>
  );
}

function Progress() {
  const [now, setNow] = createSignal(Date.now());
  const t = setInterval(() => setNow(Date.now()), 1000);
  onCleanup(() => clearInterval(t));
  return (
    <Card class="p-5 flex items-center gap-4">
      <span aria-hidden="true" class="h-7 w-7 shrink-0 rounded-full border-[3px] border-brand-crimson-pale border-t-brand-crimson animate-spin" />
      <div>
        <p class={`text-[16px] font-semibold ${INK}`}>{progressAt((now() - work.since) / 1000)}</p>
        <p class={`text-[14px] ${MUTED}`}>You can open another page. The answer will be here when you come back.</p>
      </div>
    </Card>
  );
}

function Answer(props) {
  const r = () => work.result;
  const options = () => r().options ?? [];
  const about = () => work.about ?? {};
  // One way to save per card, made again with every new answer.
  const cards = createMemo(on(() => work.round, () => (r()?.options ?? []).map((o) => {
    const [form, setForm] = createSignal(fullForm(o.form));
    const saver = useSaver(() => ({
      targeting: form(), name: o.title, why: [o.who, o.why].filter(Boolean).join("\n"), source: "claude", based_on: o.based_on || undefined,
      property_type: about().project?.property_type || about().property_type || "", city: about().project?.city || about().city || "",
      projects: about().project ? [about().project.id] : [],
    }));
    return { o, form, setForm, saver };
  })));
  const open = () => cards().filter((c) => !["saved", "existing"].includes(c.saver.state().step) && !formProblem(c.form()));
  const [all, setAll] = createSignal(false);
  // One after the other, so two of them can't be taken for each other while the codes are given.
  const saveAll = async () => {
    if (all()) return;
    setAll(true);
    try { for (const c of open()) await c.saver.save(); } finally { setAll(false); }
  };
  return (
    <section aria-label="What Claude suggests">
      <Show when={r().message}><Note tone={r().ai === false ? "gold" : "slate"} class="text-[15px]">{r().message}</Note></Show>
      <div class={`mt-4 grid gap-4 ${options().length > 1 ? "lg:grid-cols-2" : ""} items-start ${work.busy ? "opacity-50 pointer-events-none" : ""}`}>
        <For each={cards()}>{(c) => <Option c={c} project={about().project} busy={all() || work.busy} />}</For>
      </div>
      <Show when={open().length > 1}>
        <div class="mt-4"><Button kind="primary" type="button" class="w-full sm:w-auto" disabled={all() || work.busy} onClick={saveAll}>{all() ? "Saving…" : `Save all ${open().length}`}</Button></div>
      </Show>
      <Show when={r().sources?.length}>
        <Fold class="mt-4 text-[15px] [&>summary]:py-2.5" title="Where Claude looked">
          {() => <ul class="space-y-1 text-[14px]"><For each={r().sources.filter((s) => /^https?:\/\//i.test(s.url))}>{(s) => <li><a class={`${LINK} break-words`} href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.title || s.url}</a></li>}</For></ul>}
        </Fold>
      </Show>
      <Show when={r().ai !== false && work.session && options().length}>
        <form class="mt-5 rounded-[18px] border border-brand-line dark:border-[#232a42] bg-white dark:bg-[#121729] p-4 sm:p-5" onSubmit={(e) => { e.preventDefault(); if (work.reply.trim()) askClaude(work.reply); }}>
          <Labelled label="Should something change?" labelClass="text-[16px]" help="Save what you like first: the answer replaces these cards.">
            {(a) => <textarea id={a.id} aria-describedby={a.describedby} class={BOX} rows={2} maxLength={1000} placeholder="e.g. Drop Delhi, make it investors only" value={work.reply} disabled={work.busy} onInput={(e) => setWork("reply", e.currentTarget.value)} />}
          </Labelled>
          <Button type="submit" class="mt-3" disabled={work.busy || !work.reply.trim()}>{work.busy ? "Working…" : "Ask Claude to change them"}</Button>
        </form>
      </Show>
      <Show when={r().ai === false || !options().length}>
        <div class="mt-5">
          <Show when={r().best_past?.length} fallback={<p class={`text-[15px] ${MUTED}`}>We have no past audience with good results for this yet.</p>}>
            <h2 class={`text-[18px] font-bold ${INK}`}>Our best past audiences for this</h2>
            <div class="mt-3 grid gap-3 lg:grid-cols-2">
              <For each={r().best_past}>{(a) => <AudienceCard a={a}><Show when={a.pickable}><GhostLink href={useInLaunchPath(a.code)}>Use in a new campaign</GhostLink></Show></AudienceCard>}</For>
            </div>
          </Show>
          <div class="mt-4 flex flex-wrap gap-2">
            <Button type="button" onClick={() => props.onWay("paste")}>Paste one</Button>
            <Button type="button" onClick={() => props.onWay("meta")}>Copy from Meta</Button>
            <Button type="button" onClick={() => props.onWay("hand")}>Fill it in by hand</Button>
          </div>
        </div>
      </Show>
    </section>
  );
}

function Option(props) {
  const o = props.c.o;                                       // a card is made once per answer, so this never changes
  const [edit, setEdit] = createSignal(false);
  const saver = props.c.saver;
  const problem = () => formProblem(props.c.form());
  const done = () => ["saved", "existing"].includes(saver.state().step);
  return (
    <Card class="p-4 sm:p-5">
      <h3 class={`text-[18px] font-bold break-words ${INK}`}>{o.title}</h3>
      <p class={`mt-1 text-[15px] break-words ${INK}`}>{o.who}</p>
      <Show when={o.why}><p class={`mt-1 text-[14px] break-words ${MUTED}`}>{o.why}</p></Show>
      <div class="mt-4 border-t border-brand-line dark:border-gray-700 pt-4">
        <Show when={edit()} fallback={<SettingsList form={props.c.form()} />}><AudienceForm form={props.c.form()} onChange={props.c.setForm} /></Show>
      </div>
      <Show when={o.extra_words_not_found?.length}>
        <p class={`mt-3 text-[14px] font-semibold ${BAD}`}>Not found in Meta, so left out: {o.extra_words_not_found.join(", ")}</p>
      </Show>
      <Show when={o.refusal}><p class={`mt-3 text-[14px] font-semibold ${BAD}`}>{o.refusal}</p></Show>
      <Show when={o.past}><p class={`mt-3 text-[14px] ${INK}`}><span class="font-semibold">Our results: </span>{o.past}</p></Show>
      <Show when={o.existing && saver.state().step === ""}><p class={`mt-2 text-[14px] ${INK}`}>Already in the library: <CodeLink a={o.existing} /></p></Show>
      <Show when={!done()}>
        <Show when={problem()}><p class={`mt-3 text-[14px] font-semibold ${BAD}`}>{problem()}</p></Show>
        <div class="mt-4 flex flex-wrap gap-2">
          <Button kind="primary" type="button" aria-label={`Save ${o.title}`} disabled={saver.busy() || props.busy || !!problem()} onClick={() => saver.save()}>{saver.busy() ? "Saving…" : "Save"}</Button>
          <Button type="button" onClick={() => setEdit(!edit())}>{edit() ? "Done changing" : "Change by hand"}</Button>
        </div>
      </Show>
      <SaveResult saver={saver} note={props.project ? `It is suggested for ${props.project.name}.` : ""} />
    </Card>
  );
}

// ─── What every other way ends in: look at it, name it if you like, save ───────
// props.form / onForm: the settings. props.source, basedOn, project, type. props.wait: a sentence while it can't be saved.
function LookAndSave(props) {
  const [edit, setEdit] = createSignal(false);
  const [name, setName] = createSignal("");
  const [why, setWhy] = createSignal("");
  const [type, setType] = createSignal(null);                // null = as the project (or the first one) has it
  const typeNow = () => type() ?? (props.project?.property_type || props.type || "");
  const saver = useSaver(() => ({
    targeting: props.form, name: name().trim(), why: why().trim(), property_type: typeNow(), source: props.source, based_on: props.basedOn || undefined,
    projects: props.project ? [props.project.id] : [],
  }));
  // Other settings: what was said about the last ones is gone.
  createEffect(on(() => JSON.stringify(props.form), () => saver.reset(), { defer: true }));
  const editing = () => props.open || edit();
  const problem = () => props.wait || formProblem(props.form);
  const done = () => ["saved", "existing"].includes(saver.state().step);
  return (
    <Part title={props.title ?? "Look at it, then save"} actions={<Show when={!props.open}><Button type="button" onClick={() => setEdit(!edit())}>{edit() ? "Done changing" : "Change the settings"}</Button></Show>}>
      <Show when={editing()} fallback={<SettingsList form={props.form} />}><AudienceForm form={props.form} onChange={props.onForm} /></Show>
      <div class="mt-5 grid gap-4 md:grid-cols-2 border-t border-brand-line dark:border-gray-700 pt-4">
        <Labelled label="Name" optional help="Leave it empty and we name it.">{(a) => <input id={a.id} aria-describedby={a.describedby} class={`${BOX} min-h-[42px]`} maxLength={160} value={name()} onInput={(e) => setName(e.currentTarget.value)} />}</Labelled>
        <Choose label="Product type" optional any="Not set" list={audienceInfo()?.property_types} value={typeNow()} onChange={setType} />
        <Labelled label="Who this is, and why" optional class="md:col-span-2">{(a) => <textarea id={a.id} class={BOX} rows={2} maxLength={600} value={why()} onInput={(e) => setWhy(e.currentTarget.value)} />}</Labelled>
      </div>
      <Show when={!done()}>
        <div class="mt-4 flex flex-wrap items-center gap-3">
          <Button kind="primary" type="button" class="w-full sm:w-auto !px-6 !min-h-[46px] !text-[16px]" disabled={saver.busy() || !!problem()} onClick={() => saver.save()}>{saver.busy() ? "Saving…" : "Save"}</Button>
          <Show when={problem()}><p class={`text-[14px] ${props.wait ? `font-semibold ${BAD}` : MUTED}`}>{problem()}</p></Show>
        </div>
      </Show>
      <SaveResult saver={saver} note={props.project ? `It is suggested for ${props.project.name}.` : ""} />
    </Part>
  );
}

// ─── Paste ────────────────────────────────────────────────────────────────────
function Paste(props) {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal(null);
  const [got, setGot] = createSignal(null);
  const [form, setForm] = createSignal(emptyForm());
  const [lines, setLines] = createSignal([]);
  const [picked, setPicked] = createSignal(undefined);
  const project = () => (picked() === undefined ? props.project : picked());
  const read = async (e) => {
    e.preventDefault();
    if (busy() || !props.text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const d = (await readPastedAudience({ text: props.text, project_id: project()?.id }))?.data;
      if (!d) throw new Error("");
      setForm(fullForm(d.form));
      setLines(pasteLines(d));
      setGot(d);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  const settle = (line, done, option) => {
    if (option) setForm(withOption(form(), line, option));
    setLines(lines().map((l) => (l.id === line.id ? { ...l, done, chosen: option && [option.name, option.region].filter(Boolean).join(", ") } : l)));
  };
  const left = () => unsettled(lines());
  return (
    <div class="space-y-5">
      <Part title="Paste the audience">
        <form onSubmit={read}>
          <Labelled label="Text" help="We look up every place and interest in Meta. Nothing is saved yet.">
            {(a) => <textarea id={a.id} aria-describedby={a.describedby} class={BOX} rows={8} placeholder={"Location: Gurugram (+25 km)\nAge: 30 - 55\nGender: Men\nInterests: Real estate investing, 99acres"} value={props.text} disabled={busy()} onInput={(e) => props.onText(e.currentTarget.value)} />}
          </Labelled>
          <ProjectPick class="mt-4 md:max-w-[420px]" optional value={project() ?? null} onPick={(p) => setPicked(p)} disabled={busy()} />
          <Button kind="primary" type="submit" class="mt-4 w-full sm:w-auto !px-6 !min-h-[46px] !text-[16px]" disabled={busy() || !props.text.trim()}>{busy() ? "Reading, this can take a minute…" : got() ? "Read it again" : "Read it"}</Button>
        </form>
        <Failed class="mt-4" error={error()} fallback="Could not read the text. Try again." />
      </Part>
      <Show when={got()}>
        <Part title="What we read" sub={left() ? undefined : "Every line of your text is here."}>
          <Show when={left()}><Note tone="crimson" role="status" class="mb-3 text-[15px] font-semibold">{settledWord(left())}</Note></Show>
          <ul class="divide-y divide-brand-line dark:divide-gray-700"><For each={lines()}>{(l, i) => <PasteLine l={l} whole={l.line && l.line !== l.text && l.line !== lines()[i() - 1]?.line ? l.line : ""} onSettle={settle} />}</For></ul>
          <Show when={got().refusal}><Note tone="crimson" class="mt-4 text-[14px]">{got().refusal}</Note></Show>
          <For each={got().notes ?? []}>{(t) => <Note tone="gold" class="mt-4 text-[14px]">{t}</Note>}</For>
          <LeftOut class="mt-4" items={got().left_out} />
        </Part>
        <LookAndSave form={form()} onForm={setForm} source="pasted" project={project()} wait={left() ? settledWord(left()) : ""} />
      </Show>
    </div>
  );
}
function PasteLine(props) {
  const l = () => props.l;
  const open = () => l().status === "not_found" && !l().done;
  // Found, but Meta has more than one place with that name: the others can still be chosen.
  const doubt = () => l().done === "found" && l().options?.length > 1;
  const good = () => l().done === "found" || l().done === "chosen";
  return (
    <li class="py-3">
      <Show when={props.whole}><p class={`mb-1.5 text-[13px] break-words ${MUTED}`}>{props.whole}</p></Show>
      <div class="grid gap-x-4 gap-y-0.5 sm:grid-cols-[90px_minmax(0,1fr)_minmax(0,1fr)]">
        <p class={`text-[13px] sm:pt-0.5 ${MUTED}`}>{kindWord(l().kind)}</p>
        <p class={`text-[15px] break-words ${open() ? `font-semibold ${BAD}` : INK} ${l().done === "removed" ? "line-through opacity-70" : ""}`}>{l().text}</p>
        <div class="text-[14px] break-words">
          <p class={open() ? `font-semibold ${BAD}` : good() ? `font-semibold ${GOOD}` : MUTED}>
            {open() ? "Not found" : l().done === "removed" ? "Removed" : l().done === "chosen" ? l().chosen : l().done === "found" ? l().match || "Found" : "Not used"}
          </p>
          <Show when={l().words && l().done !== "removed" && l().done !== "chosen"}><p class={MUTED}>{l().words}</p></Show>
        </div>
      </div>
      <Show when={open() || doubt()}>
        <div class="mt-2 flex flex-wrap items-center gap-2 sm:pl-[106px]">
          <Show when={l().options?.length}><span class={`text-[14px] ${INK}`}>{open() ? "Did you mean" : "Or"}</span></Show>
          <For each={l().options ?? []}>{(o) => <Button type="button" onClick={() => props.onSettle(l(), "chosen", o)}>{[o.name, o.region].filter(Boolean).join(", ")}</Button>}</For>
          <Show when={open()}><button type="button" class={`px-2 min-h-[40px] text-[14px] font-semibold ${LINK}`} aria-label={`Remove ${l().text}`} onClick={() => props.onSettle(l(), "removed")}>Remove</button></Show>
        </div>
      </Show>
    </li>
  );
}

// ─── Copy from Meta ───────────────────────────────────────────────────────────
function FromMeta(props) {
  const [what, setWhat] = createSignal("campaign");
  const [chosen, setChosen] = createSignal(null);            // { form, left_out, source, existing }
  const [form, setForm] = createSignal(emptyForm());
  const take = (x, source) => { setForm(fullForm(x.form)); setChosen({ ...x, source }); };
  const drop = () => setChosen(null);
  return (
    <div class="space-y-5">
      <Part title="Copy which one?">
        <div class="flex flex-wrap gap-2" role="group" aria-label="Copy from">
          <For each={[["campaign", "A campaign"], ["saved", "A saved audience"]]}>
            {([key, label]) => (
              <button type="button" aria-pressed={what() === key} onClick={() => { setWhat(key); drop(); }}
                class={`px-4 min-h-[40px] rounded-full border text-[14px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson ${
                  what() === key ? "bg-brand-ink border-brand-ink text-white dark:bg-gray-100 dark:border-gray-100 dark:text-gray-900" : `bg-white dark:bg-gray-800 border-brand-line dark:border-gray-600 ${INK}`}`}>{label}</button>
            )}
          </For>
        </div>
        <div class="mt-4"><Show when={what() === "campaign"} fallback={<FromSaved onTake={(x) => take(x, "meta_saved")} onDrop={drop} chosen={chosen()} />}><FromCampaign campaign={props.campaign} onTake={(x) => take(x, "campaign")} onDrop={drop} chosen={chosen()} /></Show></div>
      </Part>
      <Show when={chosen()} keyed>
        {(c) => (
          <>
            <LeftOut items={c.left_out} />
            <LookAndSave form={form()} onForm={setForm} source={c.source} project={props.project} />
          </>
        )}
      </Show>
    </div>
  );
}
const Row = (props) => (
  <li>
    <button type="button" aria-pressed={props.on} disabled={props.disabled} onClick={() => props.onClick()}
      class={`block w-full min-h-[48px] px-4 py-2.5 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-crimson disabled:opacity-60 ${props.on ? "border-l-4 border-brand-crimson dark:border-brand-crimson-light bg-brand-crimson-tint dark:bg-red-900/20" : "hover:bg-[#F8F9FC] dark:hover:bg-gray-800"}`}>
      <span class={`block text-[15px] font-semibold break-words ${INK}`}>{props.title}</span>
      <span class={`block text-[13px] break-words ${MUTED}`}>{props.sub}</span>
    </button>
    {props.children}
  </li>
);
const LIST = "max-h-[420px] overflow-y-auto rounded-xl border border-brand-line dark:border-gray-700 divide-y divide-brand-line dark:divide-gray-700";

function FromCampaign(props) {
  const [q, setQ] = createSignal("");
  const [asked, setAsked] = createSignal("");
  const [pick, setPick] = createSignal(props.campaign ? { campaign_id: props.campaign, name: "" } : null);
  let timer;
  onCleanup(() => clearTimeout(timer));
  const [found, { refetch }] = createResource(() => (pick() ? null : { q: asked() }), (p) => metaCampaigns(p).then((r) => ({ rows: r?.data?.rows ?? [] }), (e) => ({ rows: [], error: e })));
  const [sets, { refetch: again }] = createResource(pick, (c) => copyFromMeta({ campaign_id: c.campaign_id }).then((r) => {
    const rows = r?.data?.adsets ?? [];
    if (rows.length === 1) props.onTake(rows[0]);
    return { rows };
  }, (e) => ({ rows: [], error: e })));
  const other = () => { props.onDrop(); setPick(null); };
  return (
    <Show when={pick()} fallback={
      <>
        <Labelled label="Campaign" class="md:max-w-[520px]">
          {(a) => <input id={a.id} type="search" autocomplete="off" class={`${BOX} min-h-[42px]`} placeholder="Type a part of its name" value={q()} onInput={(e) => { const v = e.currentTarget.value; setQ(v); clearTimeout(timer); timer = setTimeout(() => setAsked(v.trim()), 350); }} />}
        </Labelled>
        <div class="mt-3">
          <Show when={!found.loading} fallback={<Loading />}>
            <Failed error={found()?.error} onRetry={refetch} />
            <Show when={found()?.rows.length} fallback={<Show when={!found()?.error}><p class={`text-[14px] ${MUTED}`}>No campaign with this name.</p></Show>}>
              <ul class={LIST}><For each={found().rows}>{(c) => <Row title={c.name} sub={[c.client, c.status].filter(Boolean).join(" · ")} onClick={() => setPick(c)} />}</For></ul>
            </Show>
          </Show>
        </div>
      </>
    }>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class={`text-[15px] font-semibold break-words ${INK}`}>{pick().name || "The campaign you came from"}</p>
        <Button type="button" onClick={other}>Choose another campaign</Button>
      </div>
      <Show when={!sets.loading} fallback={<><Loading /><p class={`text-center text-[14px] ${MUTED}`}>Reading it from Meta…</p></>}>
        <Failed class="mt-3" error={sets()?.error} onRetry={again} />
        <Show when={!sets()?.error && !sets()?.rows.length}><p class={`mt-3 text-[14px] ${MUTED}`}>This campaign has no ad set.</p></Show>
        <Show when={sets()?.rows.length}>
          <Show when={sets().rows.length > 1}><p class={`mt-3 mb-2 text-[14px] ${MUTED}`}>It has {sets().rows.length} ad sets. Choose one.</p></Show>
          <ul class={`mt-3 ${LIST}`}><For each={sets().rows}>{(s) => <AdSet s={s} on={props.chosen?.meta_adset_id === s.meta_adset_id} onClick={() => props.onTake(s)} />}</For></ul>
        </Show>
      </Show>
    </Show>
  );
}
const AdSet = (props) => (
  <Row title={props.s.name} sub={props.s.line} on={props.on} onClick={props.onClick}>
    <Show when={props.s.existing}><p class={`px-4 pb-3 text-[14px] ${INK}`}>Already in the library: <CodeLink a={props.s.existing} /></p></Show>
  </Row>
);

function FromSaved(props) {
  const [picked, setPicked] = createSignal("");
  const [accounts, { refetch: again }] = createResource(() => metaAccounts().then((r) => ({ rows: r?.data?.rows ?? [] }), (e) => ({ rows: [], error: e })));
  const [saved, { refetch }] = createResource(picked, (id) => metaSavedAudiences(id).then((r) => ({ rows: r?.data?.rows ?? [] }), (e) => ({ rows: [], error: e })));
  return (
    <Show when={!accounts.loading} fallback={<Loading />}>
      <Failed error={accounts()?.error} onRetry={again} />
      <Choose class="md:max-w-[520px]" label="Ad account" any="Choose an ad account" list={(accounts()?.rows ?? []).map((a) => ({ value: a.id, label: a.name }))} value={picked()} onChange={(v) => { props.onDrop(); setPicked(v); }} />
      <Show when={picked()}>
        <div class="mt-3">
          <Show when={!saved.loading} fallback={<><Loading /><p class={`text-center text-[14px] ${MUTED}`}>Reading it from Meta…</p></>}>
            <Failed error={saved()?.error} onRetry={refetch} />
            <Show when={saved()?.rows.length} fallback={<Show when={!saved()?.error}><p class={`text-[14px] ${MUTED}`}>This ad account has no saved audience.</p></Show>}>
              <ul class={LIST}><For each={saved().rows}>{(s) => <Row title={s.name} sub={s.line} on={props.chosen?.id === s.id} onClick={() => props.onTake(s)} />}</For></ul>
            </Show>
          </Show>
        </div>
      </Show>
    </Show>
  );
}

// ─── By hand, and "Copy and change" ───────────────────────────────────────────
function ByHand(props) {
  const [form, setForm] = createSignal(emptyForm());
  const [base, { refetch }] = createResource(() => props.from || null, async (code) => {
    try {
      const [copy, a] = await Promise.all([copyUsableParts(code), getAudience(code).catch(() => null)]);
      if (!copy?.data?.form) throw new Error("");
      setForm(fullForm(copy.data.form));
      return { left_out: copy.data.left_out, a: a?.data ?? { code } };
    } catch (e) {
      return { error: e };
    }
  });
  return (
    <Show when={!props.from || (base() && !base().error)} fallback={<Show when={base()?.error} fallback={<Card><Loading /></Card>}><Failed error={base().error} onRetry={refetch} fallback="Could not copy this audience." /></Show>}>
      <div class="space-y-5">
        <Show when={props.from}>
          <p class={`text-[15px] ${INK}`}>A copy of <CodeLink a={base().a} />. Change what you like and save: it gets its own code, and {base().a.code} stays as it is.</p>
          <LeftOut items={base().left_out} />
        </Show>
        <LookAndSave open title="Settings" form={form()} onForm={setForm} source="typed" basedOn={props.from} project={props.project} type={base()?.a?.property_type} />
      </div>
    </Show>
  );
}
