import { For, Show, createEffect, createSignal, on, onCleanup, onMount, untrack } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import AboutChip from "../../components/kb/AboutChip";
import { Button, Loading, isoDay } from "../../components/crm/ui";
import {
  BLANK_TYPE as BLANK, findReraProject, getMeta, listReraProjects, markProject, meta, rowsOf, saveReraNumber, statusLabel,
} from "../../services/preRera";
import { scopeKey } from "../../stores/cmScope";
import { keyAction } from "../automation/cplSetupLogic";
import { NOTE_MAX, canAnswer, counterPct, counterText, markBody, markProblem, maySetType, nextInQueue, typeIsBlank } from "./preReraLogic";
import {
  BAD, BOX, Fold, INK, LINK, Labelled, MUTED, Note, PANEL, Pill, STATUS_TONE, WARN, fieldErrors, fmtDay, orNone, plural, useNotice,
} from "./bits";
import { DeveloperEditor, ProjectHistory, ReraSiteLink, TypeEditor } from "./ProjectRera";
import LetterBox from "./LetterBox";

// Automation ▸ RERA status. A real-estate project with no RERA number can't be launched until a
// person has marked what is true of it: registered but the number is missing, or registration not
// come yet. One project at a time, in the style of Set ideal CPLs: big letters, one question, and
// the next project appears when this one is saved. Projects with a live campaign come first.
//
// What it never does: guess. Nothing is filled in from the ad text, the name or a date, and there is
// no way to mark many at once. "Registered" cannot be picked at all: it follows from the number.
//
// Opened with ?project_id=<id> it shows that project; with ?status=awaited (or any status) the list.
// Admin, coordination, and campaign managers for their own clients' projects (the server decides).

const PAGE_SIZE = 50;
const ALL = "all";
const today = () => isoDay(new Date());

const Btn = (props) => <Button {...props} class={`!text-[18px] !min-h-[48px] !px-5 ${props.class ?? ""}`} />;

function Problem(props) {
  return (
    <div class="max-w-[1180px] mx-auto py-12 text-center" role="alert">
      <p class={`text-[24px] font-bold ${BAD}`}>{props.error?.message || "Something went wrong."}</p>
      <Show when={props.onRetry}><div class="mt-5"><Btn onClick={props.onRetry}>Try again</Btn></div></Show>
    </div>
  );
}

function Progress(props) {
  const c = () => props.counts;
  return (
    <Show when={counterText(c())}>
      <div class="mb-6">
        <div class={`flex flex-wrap items-baseline justify-between gap-x-6 text-[18px] ${MUTED}`}>
          <b class={INK}>{counterText(c())}</b>
          <Show when={c().unmarked_live > 0}>
            <span>{plural(c().unmarked_live, "project with a live campaign is", "projects with a live campaign are")} not marked</span>
          </Show>
        </div>
        <div class="h-2 mt-2 rounded-full bg-brand-line dark:bg-gray-700 overflow-hidden" aria-hidden="true">
          <div class="h-full rounded-full bg-brand-crimson" style={{ width: `${counterPct(c())}%` }} />
        </div>
      </div>
    </Show>
  );
}

function Tile(props) {
  return (
    <div class="rounded-xl bg-[#F8F9FC] dark:bg-gray-800 p-4">
      <p class={`text-[18px] font-semibold ${MUTED}`}>{props.label}</p>
      <div class="mt-1">{props.children}</div>
    </div>
  );
}
const Big = (props) => <p class={`text-[24px] font-semibold break-words ${INK}`}>{props.children}</p>;

// One of the two answers. The whole box is the radio button's label.
function Choice(props) {
  return (
    <div class={`rounded-2xl border-2 ${props.picked ? "border-brand-crimson bg-brand-crimson/5 dark:bg-brand-crimson/20" : "border-brand-line dark:border-gray-700"} ${props.disabled ? "opacity-60" : ""}`}>
      <label class={`flex items-start gap-4 px-5 py-4 ${props.disabled ? "cursor-not-allowed" : "cursor-pointer"}`}>
        <input type="radio" name="rera-status" value={props.value} checked={props.picked} disabled={props.disabled}
          class="mt-1.5 h-5 w-5 shrink-0 accent-brand-crimson" onChange={() => props.onPick(props.value)} />
        <span class="min-w-0">
          <span class={`block text-[22px] font-bold ${INK}`}>{props.title}</span>
          <span class={`block text-[18px] ${MUTED}`}>{props.what}</span>
        </span>
      </label>
      <Show when={props.picked}><div class="px-5 pb-5 sm:pl-14">{props.children}</div></Show>
    </div>
  );
}

// One project. Made afresh for every project (the keyed <Show> below), so nothing typed or ticked for
// the last one can be left behind on the next.
function ProjectCard(props) {
  // The project as the server last sent it: a new type or developer keeps what is being answered.
  const [row, setRow] = createSignal(untrack(() => props.row));
  const toast = props.toast;
  const marked = () => row().rera_status !== "unmarked";
  const [pick, setPick] = createSignal(["number_missing", "awaited"].includes(props.row.rera_status) && props.fromList ? props.row.rera_status : "");
  const [number, setNumber] = createSignal("");
  const [tick, setTick] = createSignal(false);
  const [searchedOn, setSearchedOn] = createSignal("");
  const [note, setNote] = createSignal("");
  const [errors, setErrors] = createSignal({});
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [saves, setSaves] = createSignal(0);
  let root;

  const answers = () => ({ tick: tick(), searchedOn: searchedOn(), note: note() });
  const problem = () => markProblem(row(), pick(), answers(), today());
  const savingNumber = () => pick() === "number_missing" && row().can_add_number && !!number().trim();
  const blankType = () => typeIsBlank(row());
  const choose = (value) => { setPick(value); setErrors({}); setError(""); };

  const took = (next, message) => {
    if (next?.id) setRow(next);
    setSaves(saves() + 1);
    toast.show(message);
  };
  // A type outside real estate takes the project out of the RERA rule: nothing is left to mark on it.
  const tookType = async (next, message) => {
    took(next, message);
    if (next?.is_real_estate !== false) return;
    toast.show(`${next.name} is not real estate, so it needs no RERA status.`);
    await props.onDone(next);
  };

  const save = async () => {
    if (busy() || !row().can_mark && !savingNumber()) return;
    if (problem()) return setError(problem());
    setBusy(true);
    setErrors({});
    setError("");
    let r;
    try {
      r = savingNumber()
        ? await saveReraNumber(row().id, number().trim())
        : await markProject(row().id, markBody(pick(), answers()));
    } catch (e) {
      setErrors(fieldErrors(e));
      setError(e?.message || "Could not save. Check your connection and try again.");
      setBusy(false);
      return;
    }
    const next = r?.data;
    toast.show(r?.message || `${row().name}: ${next?.rera_status_label || statusLabel(next?.rera_status || pick())}.`);
    try {
      await props.onDone(next);
    } finally {
      setBusy(false);
    }
  };

  const onKey = (e) => {
    const action = keyAction(e, { busy: busy(), fromList: !!props.fromList });
    if (action === "save" && !pick()) return;               // nothing is chosen: Enter does nothing
    if (!action) return;
    e.preventDefault();
    if (action === "save") save();
    else props.onSkip();
  };
  onMount(() => {
    window.addEventListener("keydown", onKey);
    if (root && root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: "start" });
    if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
      root?.animate?.([{ opacity: 0, transform: "translateX(28px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "ease-out" });
  });
  onCleanup(() => window.removeEventListener("keydown", onKey));

  const big = `${BOX} !text-[18px]`;
  const saveText = () => {
    if (busy()) return "Saving…";
    if (savingNumber()) return "Save the RERA number";
    if (pick() === "number_missing" && row().can_add_number) return "Save, add the number later";
    return "Save";
  };

  return (
    <div class="max-w-[1180px] mx-auto text-[18px] scroll-mt-24" ref={root}>
      <Show when={!props.fromList}><Progress counts={props.counts} /></Show>
      <Show when={props.skippedBefore}>
        <p class={`font-semibold mb-2 ${WARN}`}>You skipped this one earlier. It is back because the others are done.</p>
      </Show>

      <h1 class={`text-[34px] sm:text-[44px] leading-tight font-bold break-words ${INK}`}>{row().name}</h1>
      <div class="mt-2 flex flex-wrap items-center gap-3">
        <Show when={row().live_campaigns > 0} fallback={<Pill class="!text-[16px]">No campaign is live now</Pill>}>
          <Pill tone="green" class="!text-[16px]">{plural(row().live_campaigns, "campaign is", "campaigns are")} live now</Pill>
        </Show>
        <Pill tone={STATUS_TONE[row().rera_status]} class="!text-[16px]">{row().rera_status_label || statusLabel(row().rera_status)}</Pill>
      </div>
      <Show when={marked() && row().marked_at}>
        <p class={`mt-3 ${MUTED}`}>
          Marked by {row().marked_by || "somebody"} on {fmtDay(row().marked_at)}.
          <Show when={row().searched_on}> The state RERA website was searched on {fmtDay(row().searched_on)}.</Show>
          <Show when={row().note}> Note: <span class={INK}>{row().note}</span></Show>
        </p>
      </Show>

      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mt-7">
        <Tile label="Project type"><TypeEditor big row={row()} canEdit={maySetType(row())} onSaved={tookType} /></Tile>
        <Tile label="Developer"><DeveloperEditor big row={row()} canEdit={row().can_edit_developer} onSaved={took} /></Tile>
        <Tile label="City and locality"><Big>{[row().city, row().location].filter(Boolean).join(" · ") || "Not set"}</Big></Tile>
        <Tile label="State">
          <Big>{orNone(row().state)}</Big>
          <ReraSiteLink site={row().rera_site} class="text-[18px]" />
        </Tile>
        <Tile label="Clients">
          <Show when={row().clients?.length} fallback={<Big>None yet</Big>}>
            <p class={`text-[20px] font-semibold break-words ${INK}`}>{row().clients.map((c) => c.name).join(", ")}</p>
          </Show>
        </Tile>
        <Tile label="RERA number"><Big>{orNone(row().rera_number)}</Big></Tile>
      </div>

      <Show when={row().rera_status !== "registered"} fallback={
        <Note class="mt-8 text-[18px]">
          This project has its RERA number, so it is registered and the normal rules apply. There is nothing to mark.
        </Note>
      }>
        <Show when={canAnswer(row()) || row().can_add_number} fallback={
          <Note class="mt-8 text-[18px]">You can look at this project but not mark it.</Note>
        }>
          <fieldset class="mt-8 space-y-4 min-w-0">
            <legend class={`mb-3 text-[24px] font-bold ${INK}`}>What is true of this project?</legend>
            <Show when={blankType()}>
              <Note tone="gold" class="text-[18px]" role="status">Set the project type above first. It decides whether the RERA rule applies at all.</Note>
            </Show>
            <Choice value="number_missing" picked={pick() === "number_missing"} disabled={busy() || blankType() || !meta()} onPick={choose}
              title={statusLabel("number_missing") || "Loading…"}
              what="The project is registered with RERA, but we do not have the number yet. It can't be launched until the number is added.">
              <Show when={row().can_add_number} fallback={<p class={MUTED}>An admin or coordination adds the RERA number.</p>}>
                <Labelled label="Add RERA number" optional labelClass="text-[18px]" error={errors().rera_number}>
                  {(a) => (
                    <input id={a.id} aria-describedby={a.describedby} aria-invalid={a.invalid} class={`${big} max-w-[420px]`} maxLength={100}
                      autocomplete="off" value={number()} onInput={(e) => { setNumber(e.currentTarget.value); setError(""); }} />
                  )}
                </Labelled>
                <p class={`mt-1 ${MUTED}`}>With the number, the project becomes registered at once. Without it, only the mark is saved.</p>
              </Show>
            </Choice>
            <Choice value="awaited" picked={pick() === "awaited"} disabled={busy() || blankType() || !row().can_mark || !meta()} onPick={choose}
              title={statusLabel("awaited") || "Loading…"}
              what="Registration has not come yet. A normal launch stays blocked.">
              <div class="space-y-5">
                <Show when={row().rera_site} fallback={
                  <p class={MUTED}>We have no confirmed address of the RERA website for this state, so there is no link here.</p>
                }>
                  <p><ReraSiteLink site={row().rera_site} class="text-[18px]" /></p>
                </Show>
                <div>
                  <label class={`flex items-start gap-3 cursor-pointer ${INK}`}>
                    <input type="checkbox" class="mt-1 h-5 w-5 shrink-0 accent-brand-crimson" checked={tick()} disabled={!meta()?.searched_tick}
                      onChange={(e) => { setTick(e.currentTarget.checked); setError(""); }} />
                    <span>{meta()?.searched_tick || "Reading the words of this tick…"}</span>
                  </label>
                  <Show when={errors().searched_tick}><p class={`mt-1 ${BAD}`} role="alert">{errors().searched_tick}</p></Show>
                </div>
                <Labelled label="Date searched" labelClass="text-[18px]" error={errors().searched_on}>
                  {(a) => (
                    <input id={a.id} type="date" max={today()} aria-describedby={a.describedby} aria-invalid={a.invalid} class={`${big} max-w-[240px]`}
                      value={searchedOn()} onInput={(e) => { setSearchedOn(e.currentTarget.value); setError(""); }} />
                  )}
                </Labelled>
                <Labelled label="Short note" labelClass="text-[18px]" error={errors().note}>
                  {(a) => (
                    <textarea id={a.id} rows={2} maxLength={NOTE_MAX} aria-describedby={a.describedby} aria-invalid={a.invalid} class={`${big} max-w-[720px]`}
                      placeholder="What you searched for, and what you found"
                      value={note()} onInput={(e) => { setNote(e.currentTarget.value); setError(""); }} />
                  )}
                </Labelled>
              </div>
            </Choice>
          </fieldset>
        </Show>
      </Show>

      <Show when={error()}><p class={`mt-5 text-[18px] font-semibold ${BAD}`} role="alert">{error()}</p></Show>

      <div class="flex flex-wrap items-center gap-3 mt-6 pb-8">
        <Show when={row().rera_status !== "registered" && (canAnswer(row()) || row().can_add_number)}>
          <button type="button" onClick={save} disabled={busy() || !!problem()}
            class="px-8 py-4 rounded-2xl text-[22px] font-bold text-white bg-brand-crimson hover:bg-brand-crimson-dark disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-crimson/40">
            {saveText()}
          </button>
        </Show>
        <Show when={!props.fromList} fallback={
          <button type="button" onClick={() => props.onBack()} disabled={busy()}
            class={`px-6 py-4 rounded-2xl text-[20px] font-semibold border-2 border-brand-line dark:border-gray-700 ${MUTED}`}>
            Back to the list
          </button>
        }>
          <button type="button" onClick={() => props.onSkip()} disabled={busy()}
            class={`px-6 py-4 rounded-2xl text-[20px] font-semibold border-2 border-brand-line dark:border-gray-700 ${MUTED}`}>
            Skip
          </button>
        </Show>
        <Show when={pick() && problem() && !error()}><p class={MUTED} role="status">{problem()}</p></Show>
        <Show when={!pick() && !props.fromList}><p class={`hidden sm:block ${MUTED}`}>Enter saves · S skips</p></Show>
      </div>

      {/* Enter and S mean something else in here than Save and Skip on the card. */}
      <div class="space-y-4 pb-10" onKeyDown={(e) => e.stopPropagation()}>
        <Show when={row().rera_status !== "registered"}>
          <Fold title="Developer's letters">
            {() => <LetterBox projectId={row().id} projectName={row().name} developer={row().developer_name} />}
          </Fold>
        </Show>
        <ProjectHistory big projectId={row().id} version={saves()} />
      </div>
    </div>
  );
}

// ─── The list ─────────────────────────────────────────────────────────────────
function AllProjects(props) {
  const [sp, setSp] = useSearchParams();
  const status = () => sp.status || "unmarked";
  const page = () => Math.max(1, Number(sp.page) || 1);
  const [typed, setTyped] = createSignal(sp.q || "");
  const [data, setData] = createSignal(null);
  const [failed, setFailed] = createSignal(null);
  const [loading, setLoading] = createSignal(false);
  let asked = 0;
  let timer;
  onCleanup(() => clearTimeout(timer));
  const load = async () => {
    const mine = ++asked;
    setLoading(true);
    try {
      const r = await listReraProjects({
        status: status() === ALL ? undefined : status(), q: sp.q, live: sp.live, page: page(), page_size: PAGE_SIZE,
      });
      if (mine !== asked) return;                           // an older answer arriving late
      setData({ rows: rowsOf(r), counts: r?.meta?.counts ?? null, pagination: r?.meta?.pagination ?? {} });
      setFailed(null);
      if (r?.meta?.counts) props.onCounts(r.meta.counts);
    } catch (e) {
      if (mine === asked) setFailed(e);
    } finally {
      if (mine === asked) setLoading(false);
    }
  };
  createEffect(on(() => [status(), sp.q, sp.live, page(), scopeKey()], load));
  const search = (value) => {
    setTyped(value);
    clearTimeout(timer);
    timer = setTimeout(() => setSp({ q: value.trim() || undefined, page: undefined }), 350);
  };
  const rows = () => data()?.rows ?? [];
  const counts = () => data()?.counts ?? {};
  const pg = () => data()?.pagination ?? {};
  const pages = () => pg().total_pages ?? pg().pages ?? 1;
  // Labels from the server; the counts beside them too.
  const filters = () => [
    ...(meta()?.statuses ?? []).map((s) => ({ key: s.key, label: s.label })),
    { key: BLANK, label: "Project type not set" },
    { key: ALL, label: "All", count: counts().total },
  ].map((f) => ({ ...f, count: f.count ?? counts()[f.key] }));
  const th = "px-3 py-3 font-semibold whitespace-nowrap";
  const td = "px-3 py-3 align-top";
  return (
    <div class="text-[16px]">
      <Progress counts={data()?.counts} />
      <div class="flex flex-wrap items-center gap-2 mb-4" role="group" aria-label="RERA status">
        <For each={filters()}>
          {(f) => (
            <button type="button" aria-pressed={status() === f.key}
              class={`px-4 py-2 rounded-full text-[16px] font-semibold inline-flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson ${
                status() === f.key ? "bg-brand-ink text-white dark:bg-gray-100 dark:text-brand-ink"
                  : "bg-[#F1F4F9] text-brand-mute dark:bg-gray-800 dark:text-gray-300"}`}
              onClick={() => setSp({ status: f.key, page: undefined })}>
              {f.label}
              <Show when={f.count != null}>
                <span class={`rounded-full px-2 text-[14px] tabular-nums ${status() === f.key ? "bg-white/20 dark:bg-black/10" : "bg-white dark:bg-gray-700"}`}>{f.count}</span>
              </Show>
            </button>
          )}
        </For>
      </div>
      <div class="flex flex-wrap items-center gap-x-6 gap-y-3 mb-4">
        <input type="search" aria-label="Search projects" placeholder="Search a project, developer, city or RERA number" class={`${BOX} !w-full sm:!w-[380px]`}
          value={typed()} onInput={(e) => search(e.currentTarget.value)} />
        <label class={`inline-flex items-center gap-2 cursor-pointer ${INK}`}>
          <input type="checkbox" class="h-[18px] w-[18px] accent-brand-crimson" checked={sp.live === "1"}
            onChange={(e) => setSp({ live: e.currentTarget.checked ? "1" : undefined, page: undefined })} />
          Only with a live campaign
        </label>
        <Show when={loading() && data()}><span class={MUTED} role="status">Loading…</span></Show>
      </div>
      <Show when={!failed()} fallback={<Problem error={failed()} onRetry={load} />}>
        <Show when={data()} fallback={<Loading />}>
          <Show when={rows().length} fallback={<p class={`py-10 text-center text-[18px] ${MUTED}`}>No project matches.</p>}>
            <div class={`relative overflow-x-auto ${PANEL}`}>
              <table class={`min-w-full text-[15px] ${INK}`}>
                <thead>
                  <tr class={`text-left ${MUTED}`}>
                    <th scope="col" class={th}>Project</th>
                    <th scope="col" class={th}>RERA status</th>
                    <th scope="col" class={th}>Developer</th>
                    <th scope="col" class={th}>City, state</th>
                    <th scope="col" class={th}>Clients</th>
                    <th scope="col" class={th}>Live now</th>
                    <th scope="col" class={th}><span class="sr-only">Open</span></th>
                  </tr>
                </thead>
                <tbody>
                  <For each={rows()}>
                    {(r) => (
                      <tr class="border-t border-brand-line dark:border-gray-700">
                        <td class={`${td} min-w-[200px]`}>
                          <p class="font-semibold break-words">{r.name}</p>
                          <p class={r.property_type ? MUTED : BAD}>{r.property_type_label || r.property_type || "Project type not set"}</p>
                        </td>
                        <td class={td}>
                          <Pill tone={STATUS_TONE[r.rera_status]}>{r.rera_status_label}</Pill>
                          <Show when={r.rera_number}><p class={`mt-1 text-[14px] break-all ${MUTED}`}>{r.rera_number}</p></Show>
                          <Show when={r.marked_at}><p class={`mt-1 text-[14px] ${MUTED}`}>{[r.marked_by, fmtDay(r.marked_at)].filter(Boolean).join(", ")}</p></Show>
                        </td>
                        <td class={`${td} min-w-[140px]`}>{r.developer_name || <span class={MUTED}>Not set</span>}</td>
                        <td class={td}>{[r.city, r.state].filter(Boolean).join(", ") || <span class={MUTED}>Not set</span>}</td>
                        <td class={`${td} min-w-[160px]`}>{(r.clients || []).map((c) => c.name).join(", ") || <span class={MUTED}>None</span>}</td>
                        <td class={`${td} tabular-nums`}>{r.live_campaigns > 0 ? <b>{r.live_campaigns}</b> : <span class={MUTED}>No</span>}</td>
                        <td class={td}>
                          <Button kind={r.rera_status === "unmarked" && r.can_mark ? "primary" : "ghost"} aria-label={`Open ${r.name}`} onClick={() => props.onOpen(r)}>
                            {r.rera_status === "unmarked" && r.can_mark ? "Mark" : "Open"}
                          </Button>
                        </td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
            <div class={`flex flex-wrap items-center justify-end gap-3 pt-3 ${MUTED}`}>
              <span>{plural(pg().total ?? pg().count ?? rows().length, "project", "projects")} · page {page()} of {pages()}</span>
              <Button disabled={page() <= 1 || loading()} onClick={() => setSp({ page: page() - 1 > 1 ? page() - 1 : undefined })}>Previous</Button>
              <Button disabled={page() >= pages() || loading()} onClick={() => setSp({ page: page() + 1 })}>Next</Button>
            </div>
          </Show>
        </Show>
      </Show>
    </div>
  );
}

// ─── The page ─────────────────────────────────────────────────────────────────
export default function MarkRera() {
  const toast = useNotice();
  const [sp, setSp] = useSearchParams();
  const wanted = () => (/^\d+$/.test(String(sp.project_id ?? "")) ? Number(sp.project_id) : null);
  const tab = () => (wanted() || sp.status || sp.q || sp.live ? "all" : "one");
  let wrap;
  // The words of the statuses and of the tick come from the server: without them nothing can be marked.
  const [noWords, setNoWords] = createSignal(null);
  const readWords = () => getMeta().then(() => setNoWords(null), setNoWords);
  onMount(readWords);

  // ── One by one ──
  const [rows, setRows] = createSignal([]);
  const [card, setCard] = createSignal(null);                 // { row, skippedBefore }
  const [counts, setCounts] = createSignal(null);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal(null);
  const skipped = new Set();

  // The first project of one list that this person can answer and has not skipped, page after page.
  const firstOf = async (params) => {
    for (let page = 1; ; page++) {
      const r = await listReraProjects({ ...params, page, page_size: PAGE_SIZE });
      const got = rowsOf(r);
      if (r?.meta?.counts) setCounts(r.meta.counts);
      const row = nextInQueue(got, skipped);
      if (row) return { row, rows: got };
      if (page >= (r?.meta?.pagination?.total_pages ?? 1) || !got.length) return null;
    }
  };
  // Live campaigns first: the ones not marked, then the ones with no project type yet (the server lists
  // those apart, because nobody knows whether the RERA rule is for them). Then the rest, the same way.
  const pickNext = async () => {
    const unmarked = await firstOf({ status: "unmarked" });
    if (unmarked?.row.live_campaigns > 0) return unmarked;
    return (counts()?.blank_type_live > 0 && (await firstOf({ status: BLANK, live: 1 })))
      || unmarked || (counts()?.blank_type > 0 && (await firstOf({ status: BLANK }))) || null;
  };
  // When only skipped ones are left they come back, and the card says so.
  const findNext = async () => {
    let next = await pickNext();
    const skippedBefore = !next && skipped.size > 0;
    if (skippedBefore) {
      skipped.clear();
      next = await pickNext();
    }
    setRows(next?.rows ?? []);
    return next ? { row: next.row, skippedBefore } : null;
  };
  // `quiet`: the card on screen stays until the next one is here (after a Save or a Skip).
  const loadNext = async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    try {
      setCard(await findNext());
    } catch (e) {
      setCard(null);                                          // never "all marked" on a failed read
      setCounts(null);
      setError(e);
    } finally {
      setLoading(false);
    }
  };
  const skip = () => {
    const now = card()?.row;
    if (!now) return;
    skipped.add(now.id);
    const next = nextInQueue(rows(), skipped);
    if (next && (next.live_campaigns > 0 || !(counts()?.blank_type_live > 0))) setCard({ row: next, skippedBefore: false });
    else loadNext(true);
  };
  // Read once per opening of the tab, and again when a campaign manager switches whose clients they see.
  createEffect(on(() => [tab(), scopeKey()], ([t]) => { if (t === "one") { skipped.clear(); loadNext(); } }));

  // ── One project opened from the list, or by its address ──
  const [opened, setOpened] = createSignal(null);             // { row } | { error }
  createEffect(on(wanted, async (id) => {
    if (!id) return setOpened(null);
    if (opened()?.row?.id === id) return;
    setOpened(null);
    try {
      const row = await findReraProject(id);
      if (wanted() !== id) return;
      setOpened(row ? { row } : { error: { message: "This project is not one of yours, or it needs no RERA status." } });
    } catch (e) {
      if (wanted() === id) setOpened({ error: e });
    }
  }));
  const open = (row) => { setOpened({ row }); setSp({ project_id: row.id }); };
  const back = () => setSp({ project_id: undefined, status: sp.status || "unmarked" });
  const showTab = (key) => setSp({ project_id: undefined, q: undefined, live: undefined, page: undefined, status: key === "all" ? "unmarked" : undefined });

  // ── Full screen, as on Set ideal CPLs ──
  const [full, setFull] = createSignal(false);
  const toggleFull = () => {
    if (full()) {
      setFull(false);
      if (document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {});
      return;
    }
    setFull(true);
    wrap?.requestFullscreen?.()?.catch?.(() => {});
  };
  const onFullChange = () => { if (!document.fullscreenElement) setFull(false); };
  const onEsc = (e) => { if (e.key === "Escape" && !e.defaultPrevented && full() && !document.fullscreenElement) setFull(false); };
  onMount(() => {
    document.addEventListener("fullscreenchange", onFullChange);
    window.addEventListener("keydown", onEsc);
  });
  onCleanup(() => {
    document.removeEventListener("fullscreenchange", onFullChange);
    window.removeEventListener("keydown", onEsc);
    if (document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {});
  });

  return (
    <div ref={wrap} class={`px-4 sm:px-6 lg:px-8 py-6 text-[18px] ${full() ? "fixed inset-0 z-[60] overflow-y-auto bg-white dark:bg-gray-900" : ""}`}>
      <toast.View />
      <div class="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class={`text-[26px] font-bold ${INK}`}>RERA status</h2>
            <AboutChip />
          </div>
          <p class={`max-w-3xl ${MUTED}`}>
            A real-estate project with no RERA number can't be launched until somebody has marked its RERA status. Nothing is guessed here: check, then mark.
          </p>
        </div>
        <Btn onClick={toggleFull}>{full() ? "Leave full screen (Esc)" : "Full screen"}</Btn>
      </div>

      <div class="flex flex-wrap gap-2 border-b border-brand-line dark:border-gray-700 mb-6" role="tablist">
        <For each={[["one", "One by one"], ["all", "All projects"]]}>
          {([key, label]) => (
            <button type="button" role="tab" aria-selected={tab() === key} onClick={() => showTab(key)}
              class={`px-4 py-2 -mb-px text-[18px] font-semibold border-b-[3px] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson ${
                tab() === key ? "border-brand-crimson text-brand-crimson dark:text-red-300" : `border-transparent ${MUTED}`}`}>
              {label}
            </button>
          )}
        </For>
      </div>

      <Show when={noWords()}>
        <Note tone="crimson" role="alert" class="mb-6 text-[18px]">
          The words of this screen could not be read, so nothing can be marked yet. {noWords().message}{" "}
          <button type="button" class="font-semibold underline" onClick={readWords}>Try again</button>
        </Note>
      </Show>

      <Show when={tab() === "one"}>
        <Show when={!loading()} fallback={<Loading />}>
          <Show when={!error()} fallback={<Problem error={error()} onRetry={() => loadNext()} />}>
            <Show when={card()} keyed fallback={
              <div class="max-w-[1180px] mx-auto py-14 text-center">
                <Show when={counts()} fallback={<Problem error={{ message: "Could not read the projects." }} onRetry={() => loadNext()} />}>
                  <Show when={counts().unmarked === 0} fallback={
                    <>
                      <p class={`text-[30px] font-bold ${INK}`}>{plural(counts().unmarked, "project is", "projects are")} not marked yet.</p>
                      <p class={`text-[20px] mt-2 ${MUTED}`}>None of them is yours to mark.</p>
                    </>
                  }>
                    <p class={`text-[30px] font-bold ${INK}`}>Every project is marked.</p>
                    <p class={`text-[20px] mt-2 ${MUTED}`}>{counterText(counts())}. You can still change one.</p>
                  </Show>
                  <Show when={counts().blank_type > 0}>
                    <p class={`text-[18px] mt-3 ${MUTED}`}>
                      {plural(counts().blank_type, "project has", "projects have")} no project type.{" "}
                      <button type="button" class={`font-semibold ${LINK}`} onClick={() => setSp({ status: BLANK })}>See them</button>
                    </p>
                  </Show>
                  <div class="mt-6"><Btn kind="primary" onClick={() => showTab("all")}>See all projects</Btn></div>
                </Show>
              </div>
            }>
              {(c) => (
                <ProjectCard row={c.row} skippedBefore={c.skippedBefore} counts={counts()} toast={toast} onDone={() => loadNext(true)} onSkip={skip} />
              )}
            </Show>
          </Show>
        </Show>
      </Show>

      <Show when={tab() === "all"}>
        <Show when={wanted()} fallback={<AllProjects onOpen={open} onCounts={setCounts} />}>
          <Show when={!opened()?.error} fallback={
            <>
              <Problem error={opened()?.error} />
              <div class="text-center"><Btn onClick={back}>Back to the list</Btn></div>
            </>
          }>
            <Show when={opened()?.row} keyed fallback={<Loading />}>
              {(row) => <ProjectCard fromList row={row} toast={toast} onDone={back} onBack={back} onSkip={back} />}
            </Show>
          </Show>
        </Show>
      </Show>
    </div>
  );
}
