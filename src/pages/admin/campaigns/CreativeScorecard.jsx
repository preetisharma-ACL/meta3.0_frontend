import { For, Show, createEffect, createMemo, createResource, createSignal, on } from "solid-js";
import { A, useSearchParams } from "@solidjs/router";
import { scorecard, scorecardNext } from "../../../services/growth";
import { downloadCsv } from "../../../services/hdfcPay";
import { scopeKey } from "../../../stores/cmScope";
import PilotBadge from "../../../components/common/PilotBadge";
import FromHomeChip from "../../../components/common/FromHomeChip";
import {
  Badge, Button, Card, Empty, ErrorNote, Loading, PageHeader, Tile, currentRole, daysAgo, inputCls, isoDay,
} from "../../../components/crm/ui";
import {
  bandText, chips, costPerVisitText, count, cpqlText, csvName, gateNote, percent, rankText, rupees, scorecardCsv,
  tagLine, topLine, underTestedLine,
} from "../../../utils/scorecard";

// Campaigns ▸ Creative scorecard (Growth 2). AAJneeti staff only: admin, campaign manager,
// coordination. A client never sees this page or its numbers.
//
// Which creative, hook, format and language brings the cheapest QUALIFIED lead. Every sum and
// every rule is the server's (GET /api/growth/scorecard/): this page only shows them. A campaign
// manager sees the clients they look after (the "Viewing" switch applies). The numbers are the
// range's: Meta's spend and leads per ad, the leads in META 3.0 and what the clients said about
// them. "Too early", "Not available" and the ranks follow the rules printed under the table.

const GROUPS = [
  { key: "creative", label: "Creative" },
  { key: "hook_type", label: "Hook type" },
  { key: "format", label: "Format" },
  { key: "language", label: "Language" },
  { key: "property_type", label: "Property type" },
];
const PRESETS = [7, 30, 90];
const FILTER_KEYS = ["client", "project", "property_type", "city", "city_band", "kind", "hook_type", "format", "language"];
const CHIP = {
  gold: "bg-[#FBF3E2] text-[#B07A14] dark:bg-amber-900/30 dark:text-amber-300",
  crimson: "bg-[#fbe9ea] text-[#990010] dark:bg-red-900/30 dark:text-red-300",
  navy: "bg-[#EEF2F7] text-[#141826] dark:bg-[#1A2B45] dark:text-[#A9C1E0]",
  slate: "bg-[#F1F4F9] text-[#5d6478] dark:bg-gray-800 dark:text-gray-400",
};
const KIND_ICON = {
  video: "M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z",
  image: "M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z",
  carousel: "M4 6h16M4 12h16M4 18h7",
};

const th = "px-3 py-2.5 font-bold whitespace-nowrap";
const td = "px-3 py-2.5 align-top text-[#141826] dark:text-gray-200";
const num = `${td} text-right tabular-nums whitespace-nowrap`;

export default function CreativeScorecard() {
  const [sp, setSp] = useSearchParams();
  const [nonce, setNonce] = createSignal(0);
  const [panelType, setPanelType] = createSignal("");
  const [brief, setBrief] = createSignal(null);
  const [briefBusy, setBriefBusy] = createSignal(false);
  // "Refresh" bumps the nonce; each read then asks the server to skip its 10-minute cache once.
  const seen = { data: 0, next: 0 };
  const fresh = (which, n) => {
    const yes = n > seen[which];
    seen[which] = n;
    return yes ? 1 : undefined;
  };

  const groupBy = () => sp.group_by || "creative";
  // ?ids=… (Home's "See ›" on ad fatigue): only the rows whose ad or creative is named.
  const onlyIds = () => {
    const raw = String(sp.ids ?? "").trim();
    if (!raw) return null;
    const set = new Set(raw.split(",").map((s) => s.trim()).filter(Boolean));
    return set.size ? set : null;
  };
  const rowIds = (r) =>
    [r.ad_id, r.meta_ad_id, r.creative_id, r.id, ...(Array.isArray(r.ad_ids) ? r.ad_ids : []), ...(Array.isArray(r.meta_ad_ids) ? r.meta_ad_ids : [])]
      .filter((v) => v != null && v !== "")
      .map(String);
  const shownRows = () => {
    const all = d()?.rows ?? [];
    const set = onlyIds();
    return set ? all.filter((r) => rowIds(r).some((id) => set.has(id))) : all;
  };
  const range = () => ({ from: sp.from || daysAgo(29), to: sp.to || isoDay(new Date()) });
  const filters = createMemo(() => {
    const f = { ...range() };
    for (const k of FILTER_KEYS) if (sp[k]) f[k] = sp[k];
    return f;
  });
  const set = (patch) => setSp({ ...patch });

  const [data] = createResource(
    () => ({ ...filters(), group_by: groupBy(), _k: scopeKey(), _n: nonce() }),
    ({ _k, _n, ...f }) => scorecard({ ...f, refresh: fresh("data", _n) }).then((r) => r?.data),
  );
  // "What to make next": the same filters, except that it picks its own property type.
  const [next] = createResource(
    () => {
      const { property_type, hook_type, format, language, ...f } = filters();
      return { ...f, property_type: panelType() || property_type || undefined, _k: scopeKey(), _n: nonce() };
    },
    ({ _k, _n, ...f }) => scorecardNext({ ...f, refresh: fresh("next", _n) }).then((r) => {
      setBrief(r?.data?.brief ?? null);
      return r?.data;
    }),
  );
  // A new property type in the filters wins over the one picked in the panel.
  createEffect(on(() => sp.property_type, () => setPanelType(""), { defer: true }));

  const d = () => (data.error ? null : data());
  const n = () => (next.error ? null : next());
  const off = () => data.error?.code === "feature_off" || data.error?.status === 404;
  const isAdmin = () => currentRole() === "admin";
  const options = () => d()?.options ?? {};
  const choices = () => ({ hook_types: options().hook_types, formats: options().formats, languages: options().languages });
  const filtersOn = () => FILTER_KEYS.some((k) => sp[k]);

  const refresh = () => setNonce(nonce() + 1);
  const exportCsv = () => {
    const rows = d()?.rows ?? [];
    downloadCsv(csvName(d()?.range, groupBy()), scorecardCsv(rows, groupBy()));
  };
  const askBrief = async () => {
    setBriefBusy(true);
    try {
      const { property_type, hook_type, format, language, ...f } = filters();
      const r = await scorecardNext({ ...f, property_type: n()?.property_type, brief: 1 });
      setBrief(r?.data?.brief ? r.data.brief : { error: r?.data?.brief_error || "No brief came back." });
    } catch (e) {
      setBrief({ error: e?.message || "Claude could not write the brief." });
    } finally {
      setBriefBusy(false);
    }
  };

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader
        title="Creative scorecard"
        sub="Which creative, hook and format brings the cheapest qualified lead. For AAJneeti staff only: clients never see this page."
        actions={
          <>
            <Button onClick={refresh} disabled={data.loading}>Refresh</Button>
            <Show when={isAdmin() && d()?.rows?.length}>
              <Button onClick={exportCsv} title="The rows on the screen. No lead's name, phone or email is in it.">
                Export CSV
              </Button>
            </Show>
          </>
        }
      />

      <Show when={!off()} fallback={
        <Card><Empty>The creative scorecard is switched off on the server (SCORECARD_ENABLED).</Empty></Card>
      }>
        <Filters sp={sp} set={set} range={range()} options={options()} filtersOn={filtersOn()} />

        <div class="flex flex-wrap items-center gap-2 mb-4" role="tablist" aria-label="Group by">
          <span class="text-xs font-semibold text-[#8f96ad] mr-1">Group by</span>
          <For each={GROUPS}>
            {(g) => (
              <button
                type="button"
                role="tab"
                aria-selected={groupBy() === g.key}
                onClick={() => set({ group_by: g.key === "creative" ? undefined : g.key })}
                class={`px-3 py-1.5 rounded-full text-[13px] font-semibold border transition ${
                  groupBy() === g.key
                    ? "bg-[#990010] border-[#990010] text-white"
                    : "bg-white dark:bg-gray-800 border-[#e3e5ee] dark:border-gray-600 text-[#5d6478] dark:text-gray-300 hover:text-[#141826]"
                }`}
              >
                {g.label}
              </button>
            )}
          </For>
        </div>

        <ErrorNote error={off() ? null : data.error} />

        <div class="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px] items-start">
          <div class="min-w-0">
            <Show when={d()} fallback={data.loading ? <Card><Loading /></Card> : null}>
              <Totals d={d()} />
              <Coverage d={d()} />
              <Show when={onlyIds()}>
                <FromHomeChip label={`Showing ${shownRows().length} from Home`} onClear={() => set({ ids: undefined })} />
              </Show>
              <Card class="overflow-hidden">
                <Show when={shownRows().length} fallback={
                  <Empty>
                    {onlyIds()
                      ? "None of the ads named by Home is in this range or grouping."
                      : <>No spend on a coded creative in this range{filtersOn() ? " with these filters" : ""}.</>}
                  </Empty>
                }>
                  <ScoreTable rows={shownRows()} groupBy={d().group_by} choices={choices()} rules={d().rules} />
                </Show>
              </Card>
              <Rules d={d()} />
            </Show>
          </div>

          <NextPanel
            next={n()}
            loading={next.loading}
            error={next.error}
            onType={setPanelType}
            brief={brief()}
            briefBusy={briefBusy()}
            onBrief={askBrief}
          />
        </div>
      </Show>
    </div>
  );
}

// ─── Filters ──────────────────────────────────────────────────────────────────
function Filters(props) {
  const sel = (key, list, all, value = (o) => o.value, label = (o) => o.label) => (
    <label class="block min-w-0">
      <span class="block text-xs font-semibold text-[#8f96ad] mb-1">{all.title}</span>
      <select class={inputCls} value={props.sp[key] ?? ""} onChange={(e) => props.set({ [key]: e.currentTarget.value || undefined })}>
        <option value="">{all.any}</option>
        <For each={list ?? []}>{(o) => <option value={String(value(o))}>{label(o)}</option>}</For>
      </select>
    </label>
  );
  const preset = (days) => props.set({ from: daysAgo(days - 1), to: isoDay(new Date()) });
  return (
    <Card class="p-4 mb-4">
      <div class="flex flex-wrap items-end gap-3 mb-3">
        <label class="block">
          <span class="block text-xs font-semibold text-[#8f96ad] mb-1">From</span>
          <input type="date" class={inputCls + " !w-auto"} value={props.range.from}
                 onChange={(e) => props.set({ from: e.currentTarget.value || undefined })} />
        </label>
        <label class="block">
          <span class="block text-xs font-semibold text-[#8f96ad] mb-1">To</span>
          <input type="date" class={inputCls + " !w-auto"} value={props.range.to}
                 onChange={(e) => props.set({ to: e.currentTarget.value || undefined })} />
        </label>
        <div class="flex gap-1.5">
          <For each={PRESETS}>
            {(days) => (
              <button type="button" onClick={() => preset(days)}
                      class="px-2.5 py-2 rounded-lg border border-[#e3e5ee] dark:border-gray-600 text-[13px] font-semibold text-[#5d6478] dark:text-gray-300 hover:bg-[#f3f4f8] dark:hover:bg-gray-800">
                {days} days
              </button>
            )}
          </For>
        </div>
        <Show when={props.filtersOn}>
          <button type="button" class="ml-auto text-[13px] font-semibold text-[#990010] dark:text-red-300 hover:underline"
                  onClick={() => props.set(Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined])))}>
            Clear filters
          </button>
        </Show>
      </div>
      <div class="grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
        {sel("client", props.options.clients, { title: "Client", any: "All clients" }, (o) => o.id, (o) => o.name)}
        {sel("project", props.options.projects, { title: "Project", any: "All projects" }, (o) => o.id, (o) => o.name)}
        {sel("property_type", props.options.property_types, { title: "Property type", any: "All types" })}
        {sel("city", (props.options.cities ?? []).map((c) => ({ value: c, label: c })), { title: "City", any: "All cities" })}
        {sel("city_band", props.options.city_bands, { title: "City band", any: "Metro and other" })}
        {sel("kind", props.options.kinds, { title: "Kind", any: "All kinds" })}
        {sel("hook_type", [...(props.options.hook_types ?? []), { value: "untagged", label: "Not tagged" }], { title: "Hook type", any: "All hooks" })}
        {sel("format", [...(props.options.formats ?? []), { value: "untagged", label: "Not tagged" }], { title: "Format", any: "All formats" })}
        {sel("language", [...(props.options.languages ?? []), { value: "untagged", label: "Not tagged" }], { title: "Language", any: "All languages" })}
      </div>
    </Card>
  );
}

// ─── Totals and the coverage line ─────────────────────────────────────────────
function Totals(props) {
  const t = () => props.d.totals ?? {};
  return (
    <div class="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 mb-4">
      <Tile label="Spend" value={rupees(t().spend)} sub={`${count(t().creatives)} creatives`} />
      <Tile label="Meta leads" value={count(t().leads)} sub={`CPL ${rupees(t().cpl)}`} />
      <Tile label="Leads in META 3.0" value={count(t().crm_leads)} sub={`${percent(t().feedback_pct, 0)} with feedback`} />
      <Tile label="Qualified" value={count(t().qualified)} sub={`CPQL ${cpqlText(t())}`} />
      <Tile label="Site visits" value={count(t().visits)} sub={`Cost per visit ${costPerVisitText(t())}`} />
      <Tile label="Bookings" value={count(t().bookings)} sub={`Broker ${percent(t().broker_pct, 0)}`} />
    </div>
  );
}

function Coverage(props) {
  const c = () => props.d.coverage ?? {};
  const low = () => c().pct != null && c().pct < 50;
  return (
    <p class={`mb-3 text-[13px] ${low() ? "text-[#B07A14] dark:text-amber-300 font-semibold" : "text-[#5d6478] dark:text-gray-400"}`}>
      {rupees(c().spend_with_code)} of {rupees(c().spend_all)} spend ({percent(c().pct, 0)}) is on ads whose Meta name
      carries a creative code ({count(c().ads_with_code)} of {count(c().ads_all)} ads). Ads without a code are not in
      this table{low() ? ": most of the spend is missing, so start ad names with the library code." : "."}
    </p>
  );
}

// ─── The table ────────────────────────────────────────────────────────────────
function ScoreTable(props) {
  const isCreative = () => props.groupBy === "creative";
  return (
    <div class="overflow-x-auto">
      <table class="min-w-full text-sm">
        <thead>
          <tr class="text-left text-[11.5px] uppercase tracking-wide text-[#8f96ad] border-b border-[#e3e5ee] dark:border-gray-700">
            <th class={th}>{isCreative() ? "Creative" : GROUPS.find((g) => g.key === props.groupBy)?.label}</th>
            <Show when={isCreative()}><th class={th}>Tags</th></Show>
            <th class={`${th} text-right`}>Spend</th>
            <th class={`${th} text-right`}>Leads</th>
            <th class={`${th} text-right`}>CPL</th>
            <th class={`${th} text-right`}>Qualified</th>
            <th class={`${th} text-right`}>CPQL</th>
            <th class={`${th} text-right`}>Visits</th>
            <th class={`${th} text-right`}>Cost / visit</th>
            <th class={`${th} text-right`}>Broker</th>
            <th class={`${th} text-right`} title="3-second plays per impression (video stats sync)">Hook rate</th>
            <th class={th}>Rank</th>
          </tr>
        </thead>
        <tbody>
          <For each={props.rows}>
            {(r) => (
              <tr class="border-b border-[#F0F3F8] dark:border-gray-800 hover:bg-[#F8FAFC] dark:hover:bg-gray-800/60">
                <td class={`${td} min-w-[220px]`}>
                  <Show when={isCreative()} fallback={<GroupCell r={r} />}>
                    <CreativeCell r={r} />
                  </Show>
                </td>
                <Show when={isCreative()}>
                  <td class={`${td} text-[13px] min-w-[150px]`}>
                    <span class={r.tags?.status === "none" ? "text-[#8f96ad]" : ""}>{tagLine(r.tags, props.choices)}</span>
                  </td>
                </Show>
                <td class={`${num} font-semibold`}>{rupees(r.spend)}</td>
                <td class={num}>{count(r.leads)}</td>
                <td class={num}>{rupees(r.cpl)}</td>
                <td class={num} title={`${count(r.crm_leads)} leads in META 3.0, ${percent(r.feedback_pct, 0)} with feedback`}>
                  {count(r.qualified)}
                  <span class="block text-[11px] text-[#8f96ad]">{percent(r.feedback_pct, 0)} told</span>
                </td>
                <td class={`${num} ${r.cpql_state === "ok" ? "font-semibold" : "text-[#8f96ad]"}`} title={gateNote(r, props.rules?.min_coverage_pct)}>
                  {cpqlText(r)}
                </td>
                <td class={num}>{count(r.visits)}</td>
                <td class={`${num} ${r.cost_per_visit_state === "ok" ? "" : "text-[#8f96ad]"}`}>{costPerVisitText(r)}</td>
                <td class={num}>{percent(r.broker_pct, 0)}</td>
                <td class={num} title={r.hold_rate != null ? `Hold rate ${percent(r.hold_rate)}` : "No video stats for this range"}>
                  {percent(r.hook_rate)}
                </td>
                <td class={`${td} whitespace-nowrap`}>
                  <Show when={!r.too_early}>
                    <span class="text-[13px] font-semibold">{rankText(r)}</span>
                  </Show>
                  <div class="flex flex-wrap gap-1 mt-0.5">
                    <For each={chips(r)}>
                      {(c) => (
                        <span class={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${CHIP[c.tone]}`}>
                          {c.text}
                        </span>
                      )}
                    </For>
                  </div>
                </td>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </div>
  );
}

function CreativeCell(props) {
  const r = () => props.r;
  return (
    <div class="flex items-start gap-2.5">
      <Show when={r().onedrive_url} fallback={
        <span class="shrink-0 w-10 h-10 rounded-lg bg-[#F1F4F9] dark:bg-gray-800 grid place-items-center text-[#8f96ad]">
          <KindIcon kind={r().kind} />
        </span>
      }>
        <a href={r().onedrive_url} target="_blank" rel="noopener noreferrer" title="Open in OneDrive"
           class="shrink-0 w-10 h-10 rounded-lg bg-gradient-to-br from-brand-crimson to-brand-crimson-dark grid place-items-center text-white hover:brightness-110">
          <KindIcon kind={r().kind} />
        </a>
      </Show>
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-x-2">
          <Show when={r().creative_id} fallback={<span class="font-mono font-semibold">{r().code}</span>}>
            <A href={`/creatives/${r().creative_id}`} class="font-mono font-semibold hover:text-[#990010]">{r().code}</A>
          </Show>
        </div>
        <div class="text-[13px] text-[#5d6478] dark:text-gray-400 max-w-[260px] truncate" title={r().title}>
          {r().title || "Not in the Creative Library"}
        </div>
        <div class="text-[11.5px] text-[#8f96ad]">
          {r().client || "—"}
          <PilotBadge clientId={r().client_id} nomenId={r().nomen_id} name={r().client} />
          <span> · {bandText(r())}</span>
        </div>
      </div>
    </div>
  );
}

function GroupCell(props) {
  const r = () => props.r;
  return (
    <div>
      <div class={`font-semibold ${r().value === "untagged" ? "text-[#8f96ad]" : ""}`}>{r().label}</div>
      <div class="text-[11.5px] text-[#8f96ad]">
        <Show when={r().city_band}>{bandText(r())} · </Show>
        {count(r().creatives)} creative{r().creatives === 1 ? "" : "s"}
      </div>
    </div>
  );
}

function KindIcon(props) {
  return (
    <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d={KIND_ICON[props.kind] ?? KIND_ICON.video} />
    </svg>
  );
}

function Rules(props) {
  const r = () => props.d.rules ?? {};
  const sw = () => props.d.switches ?? {};
  const onOff = (v) => (v ? "on" : "off");
  return (
    <div class="mt-3 space-y-1.5 text-xs text-[#8f96ad] dark:text-gray-500">
      <p>
        "Too early": under {rupees(r().min_spend)} spend or {count(r().min_leads)} Meta leads in the range; never ranked.
        CPQL and cost per visit read "Not available" until {count(r().min_coverage_pct)}% of the leads have feedback, and
        "None yet" when nobody has qualified or visited so far. Qualified means a site visit, a meeting or a booking, and
        stays so unless the lead finally turns out to be a broker, fake or a wrong number.
      </p>
      <p>
        Ranks compare only rows of the same property type and city band (metro: {(r().metro_cities ?? []).join(", ") || "—"}),
        by CPQL when every row in the band has one, otherwise by CPL. Tags count once a person has confirmed them.
      </p>
      <p>
        Video stats: {onOff(sw().video_sync)} · "Wearing out" alerts: {onOff(sw().fatigue_alerts)} · AI tag
        suggestions: {onOff(sw().ai_tags)} · AI brief: {onOff(sw().ai_summary)}. Updated {props.d.cached ? "from the 10-minute cache" : "just now"}.
      </p>
    </div>
  );
}

// ─── "What to make next" ──────────────────────────────────────────────────────
function NextPanel(props) {
  const n = () => props.next;
  const p = () => n()?.panel;
  return (
    <Card class="p-4 xl:sticky xl:top-4">
      <h2 class="text-base font-bold text-[#141826] dark:text-gray-50">What to make next</h2>
      <p class="text-xs text-[#8f96ad] mt-0.5 mb-3">For the script and video team: the hooks and formats that brought the cheapest leads, per property type.</p>
      <ErrorNote error={props.error?.status === 404 ? null : props.error} />
      <Show when={n()} fallback={props.loading ? <Loading /> : null}>
        <Show when={(n().property_types ?? []).length} fallback={<Empty>No spend in this range.</Empty>}>
          <label class="block mb-3">
            <span class="block text-xs font-semibold text-[#8f96ad] mb-1">Property type</span>
            <select class={inputCls} value={n().property_type ?? ""} onChange={(e) => props.onType(e.currentTarget.value)}>
              <For each={n().property_types}>{(t) => <option value={t.value}>{t.label}</option>}</For>
            </select>
          </label>
          <Show when={p()}>
            <p class="text-xs text-[#5d6478] dark:text-gray-400 mb-3">
              {count(p().creatives)} creatives, {count(p().totals?.leads)} Meta leads, {count(p().totals?.crm_leads)} in
              META 3.0 ({percent(p().totals?.feedback_pct, 0)} with feedback).
            </p>
            <Side title="Hooks" block={p().hook_types} />
            <Side title="Formats" block={p().formats} />
          </Show>
          <Brief next={n()} brief={props.brief} busy={props.briefBusy} onBrief={props.onBrief} />
        </Show>
      </Show>
    </Card>
  );
}

function Side(props) {
  const b = () => props.block ?? {};
  return (
    <div class="mb-4">
      <div class="flex items-baseline justify-between gap-2">
        <h3 class="text-sm font-bold text-[#141826] dark:text-gray-100">{props.title} that work</h3>
        <Badge tone={b().metric === "cpql" ? "green" : "slate"}>{b().metric === "cpql" ? "by CPQL" : "by CPL"}</Badge>
      </div>
      <Show when={b().metric !== "cpql"}>
        <p class="text-[11px] text-[#8f96ad]">Not enough feedback on the leads for CPQL, so by cost per lead.</p>
      </Show>
      <Show when={(b().top ?? []).length} fallback={<p class="text-[13px] text-[#8f96ad] mt-1">Nothing has enough data yet.</p>}>
        <ol class="mt-1.5 space-y-1 list-decimal list-inside text-[13px] text-[#141826] dark:text-gray-200">
          <For each={b().top}>{(t) => <li>{topLine(t, b().metric)}</li>}</For>
        </ol>
      </Show>
      <p class="mt-1.5 text-[12px] text-[#5d6478] dark:text-gray-400">
        <span class="font-semibold">Hardly tried</span> (fewer than 3 creatives): {underTestedLine(b().under_tested)}
      </p>
      <Show when={(b().too_early ?? []).length}>
        <p class="mt-1 text-[12px] text-[#8f96ad]">Too early to judge: {(b().too_early ?? []).map((x) => x.label).join(", ")}</p>
      </Show>
      <Show when={b().untagged_creatives}>
        <p class="mt-1 text-[12px] text-[#B07A14] dark:text-amber-300">
          {count(b().untagged_creatives)} creative{b().untagged_creatives === 1 ? "" : "s"} ({rupees(b().untagged_spend)}) not
          tagged yet: tag them in the Creative Library so they count here.
        </p>
      </Show>
    </div>
  );
}

function Brief(props) {
  const on = () => !!props.next?.switches?.ai_summary;
  const b = () => props.brief;
  return (
    <div class="mt-2 pt-3 border-t border-[#e3e5ee] dark:border-gray-700">
      <Show when={on()} fallback={<p class="text-[12px] text-[#8f96ad]">AI brief for the script team: off on the server.</p>}>
        <Show when={b()?.lines?.length} fallback={
          <>
            <Show when={b()?.error}><p class="text-[12px] text-[#990010] dark:text-red-300 mb-2">{b().error}</p></Show>
            <Button kind="primary" onClick={props.onBrief} disabled={props.busy}>
              {props.busy ? "Writing…" : "Write a 5-line brief"}
            </Button>
            <p class="mt-1.5 text-[11px] text-[#8f96ad]">Claude writes it from the numbers above only (no lead, no client). Made once a day.</p>
          </>
        }>
          <h3 class="text-sm font-bold text-[#141826] dark:text-gray-100 mb-1">Brief for the script team</h3>
          <ol class="space-y-1 list-decimal list-inside text-[13px] text-[#141826] dark:text-gray-200">
            <For each={b().lines}>{(line) => <li>{line}</li>}</For>
          </ol>
          <p class="mt-1.5 text-[11px] text-[#8f96ad]">Written by Claude from the panel's numbers. Check it before you pass it on.</p>
        </Show>
      </Show>
    </div>
  );
}
