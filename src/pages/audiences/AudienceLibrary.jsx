import { For, Show, createEffect, createResource, createSignal, createUniqueId, on, onCleanup } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import { Button, Card, Loading, PageHeader, currentRole } from "../../components/crm/ui";
import { BOX, Fold, INK, LINK, Labelled, MUTED, useNotice } from "../prerera/bits";
import { addToLibrary, listAudiences, listUncoded } from "../../services/audiences";
import { scopeKey } from "../../stores/cmScope";
import { AudienceChips, CodeLink, CompareChip } from "../../components/audiences/shared/bits";
import { audienceRules, productTypes } from "../../components/audiences/shared/feature";
import {
  cplText, cpqlText, errorWords, howMany, known, lastUsed, money, newAudiencePath, noResults, plural, projectsText, qualifiedPctText,
} from "../../components/audiences/shared/words.js";
import {
  KINDS, LABELS, STATES, coverageDetail, coverageText, filtersOn, listParams, moreOn, nextSort, noFilters, pagesOf, rulesText, sortState,
} from "./audienceLogic";
import { Choose, Failed, Gate, Period, PrimaryLink, ProductType } from "./parts";
import MetaReading from "./MetaReading";

// Campaigns ▸ Audiences: the library. Admin, coordination and campaign managers (the route, the menu and the server).
// Every number, order and name is the server's; a campaign manager reads "Another client" where the server put it.
// The filters are in the address, so a list can be sent to a colleague and Back works.
export default () => <Gate><Library /></Gate>;

function Library() {
  const [sp, setSp] = useSearchParams();
  // A filter starts again on page 1. Changing the page itself does not.
  const set = (patch) => setSp({ page: undefined, ...patch });
  const [data, { refetch }] = createResource(
    () => ({ ...listParams(sp), _k: scopeKey() }),
    ({ _k, ...p }) => listAudiences(p).then((r) => (r?.data ? { ...r.data } : { error: new Error("") }), (e) => ({ error: e })),
  );
  const d = () => data.latest;
  const rows = () => d()?.rows ?? [];
  const options = () => d()?.options ?? {};
  const past = () => sp.past === "1";
  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="Audiences" sub="Every audience has one code. Use a good one again, or make a new one."
        actions={<PrimaryLink href={newAudiencePath()}>New audience</PrimaryLink>} />
      <Filters sp={sp} set={set} options={options()} />
      <div class="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <Show when={d() && !d().error}>
          <p class={`text-[14px] max-w-3xl ${MUTED}`} title={coverageDetail(d().coverage)}>{coverageText(d().coverage)}</p>
        </Show>
        <PastSwitch on={past()} hidden={d()?.past_hidden} onChange={(v) => set({ past: v ? "1" : undefined })} />
      </div>
      <Show when={d()?.error}><Failed class="mt-4" error={d().error} fallback="Could not read the audiences." onRetry={refetch} /></Show>
      <div class={`mt-3 transition-opacity ${data.loading && d() ? "opacity-60" : ""}`} aria-busy={data.loading}>
        <Show when={d()} fallback={<Card><Loading /></Card>}>
          <Show when={rows().length} fallback={<Show when={!d().error}><Nothing hidden={d().past_hidden} filtered={filtersOn(sp)} past={past()} onClear={() => set(noFilters())} onPast={() => set({ past: "1" })} /></Show>}>
            <Card class="hidden lg:block overflow-hidden"><Table rows={rows()} sort={sp.sort} onSort={(k) => set({ sort: nextSort(sp.sort, k) })} /></Card>
            <div class="lg:hidden">
              <SortOnPhone sort={sp.sort} onSort={(v) => set({ sort: v || undefined })} />
              <ul class="space-y-3"><For each={rows()}>{(a) => <li><PhoneCard a={a} /></li>}</For></ul>
            </div>
            <Pager page={d().page ?? 1} total={d().total ?? rows().length} size={d().page_size} onPage={(page) => { setSp({ page: page > 1 ? page : undefined }); window.scrollTo?.({ top: 0 }); }} />
          </Show>
        </Show>
      </div>
      <Show when={past()}><Uncoded q={sp.q} onAdded={refetch} /></Show>
      <div class="mt-6 space-y-4">
        <Fold class="text-[15px] [&>summary]:py-2.5" title="What the words mean">
          {() => <ul class={`list-disc pl-5 space-y-1 text-[14px] ${MUTED}`}><For each={rulesText(audienceRules())}>{(r) => <li>{r}</li>}</For></ul>}
        </Fold>
        <Show when={["admin", "coordination"].includes(currentRole())}><MetaReading /></Show>
      </div>
    </div>
  );
}

// ─── Filters ──────────────────────────────────────────────────────────────────
const named = (list) => (list ?? []).map((o) => (typeof o === "object" ? { value: o.value ?? o.id, label: o.label ?? o.name } : { value: o, label: o }));
function Filters(props) {
  const [open, setOpen] = createSignal(moreOn(props.sp) > 0);
  const [q, setQ] = createSignal(props.sp.q ?? "");
  createEffect(on(() => props.sp.q, (v) => { if ((v ?? "") !== q().trim()) setQ(v ?? ""); }, { defer: true }));
  let timer;
  onCleanup(() => clearTimeout(timer));
  const pick = (key) => (v) => props.set({ [key]: v || undefined });
  const more = createUniqueId();
  const n = () => filtersOn(props.sp);
  return (
    <Card class="p-4">
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Labelled label="Search" labelClass="text-[13px]" class="min-w-0">
          {(a) => (
            <input id={a.id} type="search" autocomplete="off" class={`${BOX} min-h-[40px]`} placeholder="Code, name or interest" value={q()}
              onInput={(e) => { const v = e.currentTarget.value; setQ(v); clearTimeout(timer); timer = setTimeout(() => props.set({ q: v.trim() || undefined }), 350); }} />
          )}
        </Labelled>
        {/* On a phone only the search shows at first, so the list is on the screen. */}
        <div class={open() ? "contents" : "hidden sm:contents"}>
          <ProductType any="All types" value={props.sp.property_type} onChange={pick("property_type")} />
          <Choose label="City" any="All cities" list={named(props.options.cities)} value={props.sp.city} onChange={pick("city")} />
          <Period sp={props.sp} set={props.set} rules={audienceRules()} />
        </div>
        <Show when={open()}>
          <div id={more} class="contents">
            <Choose label="Project" any="All projects" list={named(props.options.projects)} value={props.sp.project} valueLabel="Chosen project" onChange={pick("project")} />
            <Choose label="Client" any="All clients" list={named(props.options.clients)} value={props.sp.client} valueLabel="Chosen client" onChange={pick("client")} />
            <Choose label="Made by" any="Anyone" list={named(props.options.makers)} value={props.sp.made_by} valueLabel="Chosen person" onChange={pick("made_by")} />
            <Choose label="Result" any="All results" list={LABELS} value={props.sp.label} onChange={pick("label")} />
            <Choose label="In use" any="All" list={STATES} value={props.sp.state} onChange={pick("state")} />
            <Choose label="Kind" any="All kinds" list={KINDS} value={props.sp.kind} onChange={pick("kind")} />
          </div>
        </Show>
      </div>
      <div class="mt-2 flex flex-wrap items-center gap-x-5">
        <button type="button" class={`min-h-[40px] text-[14px] font-semibold ${LINK}`} aria-expanded={open()} aria-controls={more} onClick={() => setOpen(!open())}>
          {open() ? "Fewer filters" : "More filters"}
          <Show when={!open() && moreOn(props.sp)}><span class="hidden sm:inline"> ({moreOn(props.sp)} on)</span></Show>
          <Show when={!open() && n() - (props.sp.q ? 1 : 0)}><span class="sm:hidden"> ({n() - (props.sp.q ? 1 : 0)} on)</span></Show>
        </button>
        <Show when={n()}><button type="button" class={`min-h-[40px] text-[14px] font-semibold ${LINK}`} onClick={() => props.set(noFilters())}>Clear filters</button></Show>
      </div>
    </Card>
  );
}

function PastSwitch(props) {
  return (
    <button type="button" role="switch" aria-checked={props.on} onClick={() => props.onChange(!props.on)}
      class={`group inline-flex items-center gap-2.5 min-h-[40px] text-[14px] font-semibold focus:outline-none ${INK}`}>
      <span aria-hidden="true" class={`relative h-6 w-11 shrink-0 rounded-full transition-colors group-focus-visible:ring-4 group-focus-visible:ring-brand-crimson/40 ${props.on ? "bg-status-green" : "bg-brand-grey dark:bg-gray-600"}`}>
        <span class={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition-all ${props.on ? "left-6" : "left-1"}`} />
      </span>
      Past audiences{!props.on && props.hidden ? ` (${props.hidden})` : ""}
    </button>
  );
}

function Nothing(props) {
  return (
    <Card class="px-5 py-12 text-center">
      <p class={`text-[17px] font-semibold ${INK}`}>{props.filtered ? "No audience matches these filters." : "The library is empty."}</p>
      <p class={`mt-1 text-[14px] ${MUTED}`}>{props.filtered ? "Clear them, or make a new one." : "Make the first one with Claude, or look at the ones from past campaigns."}</p>
      <div class="mt-4 flex flex-wrap justify-center gap-2">
        <Show when={props.filtered}><Button type="button" onClick={() => props.onClear()}>Clear filters</Button></Show>
        <Show when={!props.past && props.hidden !== 0}><Button type="button" onClick={() => props.onPast()}>Show past audiences{props.hidden ? ` (${props.hidden})` : ""}</Button></Show>
      </div>
    </Card>
  );
}

// ─── The table (a wide screen) and the cards (a phone) ────────────────────────
const COLS = [
  { key: "code", label: "Audience" }, { label: "Projects" }, { key: "leads", label: "Leads", num: true }, { key: "cpl", label: "Cost per lead", num: true },
  { key: "qualified_pct", label: "Qualified", num: true }, { key: "cpql", label: "Cost per qualified lead", num: true }, { key: "last_used", label: "Last used" },
];
const td = "px-3 py-3 align-top";
const Num = (props) => <td class={`${td} text-right tabular-nums text-[14px] ${known(props.text) ? `font-semibold ${INK}` : MUTED}`}>{props.text}{props.children}</td>;
function Table(props) {
  return (
    <div class="overflow-x-auto">
      <table class="w-full text-left">
        <thead>
          <tr class={`border-b border-brand-line dark:border-gray-700 text-[13px] ${MUTED}`}>
            <For each={COLS}>
              {(c) => (
                <th scope="col" class={`px-3 py-2.5 font-semibold ${c.num ? "text-right" : ""}`} aria-sort={c.key ? sortState(props.sort, c.key) : undefined}>
                  <Show when={c.key} fallback={c.label}>
                    <button type="button" class="inline-flex items-center gap-1 rounded hover:text-brand-crimson dark:hover:text-red-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson" onClick={() => props.onSort(c.key)}>
                      <span class={c.num ? "text-right" : ""}>{c.label}</span>
                      <span aria-hidden="true" class={sortState(props.sort, c.key) === "none" ? "opacity-50" : "text-brand-crimson dark:text-red-300"}>
                        {{ ascending: "↑", descending: "↓", none: "↕" }[sortState(props.sort, c.key)]}
                      </span>
                    </button>
                  </Show>
                </th>
              )}
            </For>
          </tr>
        </thead>
        <tbody>
          <For each={props.rows}>
            {(a) => (
              <tr class="border-b last:border-0 border-brand-line/60 dark:border-gray-700/70 hover:bg-[#F8F9FC] dark:hover:bg-gray-800/40">
                <td class={`${td} min-w-[300px]`}>
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5"><CodeLink a={a} /><AudienceChips a={a} /></div>
                  <p class={`mt-1 text-[14px] font-semibold break-words ${INK}`}>{a.name}</p>
                  <p class={`text-[13px] break-words ${MUTED}`}>{a.line}</p>
                </td>
                <td class={`${td} text-[14px] max-w-[190px] break-words ${INK}`}>{projectsText(a)}</td>
                <Show when={!noResults(a.numbers)} fallback={<td colSpan={4} class={`${td} text-center text-[14px] ${MUTED}`}>{noResults(a.numbers)}</td>}>
                  <Num text={howMany(a.numbers.leads)} />
                  <Num text={cplText(a.numbers)}><div class="mt-1"><CompareChip n={a.numbers} metric="cpl" /></div></Num>
                  <Num text={qualifiedPctText(a.numbers)} />
                  <Num text={cpqlText(a.numbers)}><div class="mt-1"><CompareChip n={a.numbers} metric="cpql" /></div></Num>
                </Show>
                <td class={`${td} text-[14px] whitespace-nowrap ${MUTED}`}>{lastUsed(a.numbers)}</td>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </div>
  );
}

function SortOnPhone(props) {
  return (
    <Choose class="mb-3" label="Order" any="Usual order" value={props.sort} onChange={props.onSort}
      list={[{ value: "cpl", label: "Cheapest lead first" }, { value: "cpql", label: "Cheapest qualified lead first" }, { value: "-leads", label: "Most leads first" }, { value: "-last_used", label: "Last used first" }]} />
  );
}
const Fact = (props) => (
  <div>
    <dt class={`text-[13px] ${MUTED}`}>{props.label}</dt>
    <dd class={`text-[15px] ${known(props.text) ? `font-semibold ${INK}` : MUTED}`}>{props.text}</dd>
  </div>
);
function PhoneCard(props) {
  const a = () => props.a;
  return (
    <Card class="p-4">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5"><span class="inline-flex items-center min-h-[40px]"><CodeLink a={a()} /></span><AudienceChips a={a()} /></div>
      <p class={`text-[15px] font-semibold break-words ${INK}`}>{a().name}</p>
      <p class={`text-[14px] break-words ${MUTED}`}>{a().line}</p>
      <Show when={!noResults(a().numbers)} fallback={<p class={`mt-3 text-[14px] ${MUTED}`}>{noResults(a().numbers)}</p>}>
        <dl class="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
          <Fact label="Leads" text={howMany(a().numbers.leads)} />
          <Fact label="Cost per lead" text={cplText(a().numbers)} />
          <Fact label="Qualified" text={qualifiedPctText(a().numbers)} />
          <Fact label="Cost per qualified lead" text={cpqlText(a().numbers)} />
        </dl>
        <div class="mt-2"><CompareChip n={a().numbers} /></div>
      </Show>
      <p class={`mt-3 text-[13px] ${MUTED}`}>Projects: {projectsText(a())}</p>
      <p class={`text-[13px] ${MUTED}`}>Last used: {lastUsed(a().numbers)}</p>
    </Card>
  );
}

function Pager(props) {
  const pages = () => pagesOf(props.total, props.size);
  return (
    <div class="mt-3 flex flex-wrap items-center justify-between gap-3">
      <p class={`text-[14px] ${MUTED}`}>{Number(props.total).toLocaleString("en-IN")} audience{props.total === 1 ? "" : "s"}</p>
      <Show when={pages() > 1}>
        <div class="flex items-center gap-2">
          <Button type="button" disabled={props.page <= 1} onClick={() => props.onPage(props.page - 1)}>Back</Button>
          <span class={`text-[14px] tabular-nums ${INK}`}>Page {props.page} of {pages()}</span>
          <Button type="button" disabled={props.page >= pages()} onClick={() => props.onPage(props.page + 1)}>Next</Button>
        </div>
      </Show>
    </div>
  );
}

// ─── Past settings that have no code yet ──────────────────────────────────────
function Uncoded(props) {
  const toast = useNotice();
  const [page, setPage] = createSignal(1);
  const [busy, setBusy] = createSignal(null);
  createEffect(on(() => props.q, () => setPage(1), { defer: true }));
  const [data, { refetch }] = createResource(() => ({ q: props.q, page: page() }), (p) => listUncoded(p).then((r) => r?.data ?? { rows: [], total: 0 }, (e) => ({ error: e })));
  const add = async (row) => {
    if (busy()) return;
    setBusy(row.fingerprint);
    try {
      const r = await addToLibrary(row.fingerprint);
      toast.show(r?.data?.audience?.code || r?.data?.code ? `Added as ${r.data.audience?.code ?? r.data.code}.` : "Added to the library.");
      refetch();
      props.onAdded();
    } catch (e) {
      toast.show(errorWords(e, "Could not add it. Try again."), "crimson");
    } finally {
      setBusy(null);
    }
  };
  const d = () => data.latest;
  return (
    <section class="mt-8" aria-label="Past audiences without a code">
      <toast.View />
      <h2 class={`text-[18px] font-bold ${INK}`}>Past audiences without a code</h2>
      <p class={`text-[14px] ${MUTED}`}>Small ones from old campaigns. Add one to the library to give it a code; its results come with it.</p>
      <div class="mt-3">
        <Show when={d()} fallback={<Card><Loading /></Card>}>
          <Failed error={d().error} onRetry={refetch} />
          <Show when={d().rows?.length} fallback={<Show when={!d().error}><p class={`text-[14px] ${MUTED}`}>None{props.q ? " that match the search" : ""}.</p></Show>}>
            <Card>
              <ul class="divide-y divide-brand-line dark:divide-gray-700">
                <For each={d().rows}>
                  {(r) => (
                    <li class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div class="min-w-0 flex-1 basis-[260px]">
                        <p class={`text-[15px] font-semibold break-words ${INK}`}>{r.line}</p>
                        <p class={`text-[13px] break-words ${MUTED}`}>
                          {[r.spend != null && `${money(r.spend)} spent`, r.leads != null && plural(r.leads, "lead"), (r.projects?.length || r.more_projects) && projectsText({ project_names: r.projects, more_projects: r.more_projects })].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <Button type="button" disabled={!!busy()} aria-label={`Add to library: ${r.line}`} onClick={() => add(r)}>{busy() === r.fingerprint ? "Adding…" : "Add to library"}</Button>
                    </li>
                  )}
                </For>
              </ul>
            </Card>
            <Pager page={page()} total={d().total ?? 0} size={d().page_size} onPage={setPage} />
          </Show>
        </Show>
      </div>
    </section>
  );
}
