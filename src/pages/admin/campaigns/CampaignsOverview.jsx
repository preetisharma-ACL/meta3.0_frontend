import { For, Show, createEffect, createMemo, createResource, createSignal, onCleanup } from "solid-js";
import { useNavigate, useSearchParams } from "@solidjs/router";
import {
  Badge, Card, Empty, ErrorNote, Loading, PageHeader, Tabs, ago, fmtInt, fmtPct, fmtRs,
} from "../../../components/crm/ui";
import {
  isSwitchedOff, overviewBalances, overviewClients, overviewHighlights, overviewManagers,
  overviewProjects, overviewSummary,
} from "../../../services/campaignsOverview";
import Campaigns from "./Campaigns";

// Campaigns ▸ the dashboard. Alok, 14 Dec 2026: "Instead of all 18,679 campaigns in a list, show
// them client-wise and project-wise, with how many campaigns are running for each. Load only the
// last 30 days by default."
//
// Two things this page must never do, because they are what made the old one slow:
//   * download every campaign and add it up here (Campaigns.jsx loadAll() fetched 10 pages of
//     1,000 at a time), or
//   * widen the range on its own. Older campaigns load when somebody picks a longer range.
//
// While CAMPAIGNS_OVERVIEW_ENABLED is off the endpoints 404 and this falls back to that old
// list, so /campaigns keeps working either way and there is no second switch on this side.

export const RANGES = [
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
  { key: "all", label: "All time" },
];

export const COLOURS = {
  green: "bg-[#E9F7F1] text-[#15966A] ring-1 ring-[#C6EBDB] dark:bg-emerald-900/30 dark:text-emerald-300",
  amber: "bg-[#FBF3E2] text-[#B07A14] ring-1 ring-[#F0DDB3] dark:bg-amber-900/30 dark:text-[#E9AE5C]",
  red: "bg-[#fbe9ea] text-[#990010] ring-1 ring-[#F3CBD1] dark:bg-red-900/30 dark:text-[#E4566A]",
  grey: "bg-[#F1F4F9] text-[#5d6478] ring-1 ring-[#e3e5ee] dark:bg-gray-800 dark:text-gray-400",
  too_early: "bg-[#F1F4F9] text-[#8f96ad] ring-1 ring-[#e3e5ee] dark:bg-gray-800 dark:text-gray-500",
};

// Indian short form, because a crore of spend in full digits is unreadable at a glance.
export const shortRs = (v) => {
  if (v == null || v === "") return "—";
  const n = Number(v);
  if (!isFinite(n)) return "—";
  if (Math.abs(n) >= 1e7) return `₹${(n / 1e7).toFixed(2)}Cr`;
  if (Math.abs(n) >= 1e5) return `₹${(n / 1e5).toFixed(2)}L`;
  return fmtRs(n);
};

export function CplPill(props) {
  const colour = () => COLOURS[props.colour] ?? COLOURS.grey;
  return (
    <span class={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-semibold tabular-nums ${colour()}`}>
      <Show when={props.colour === "too_early"} fallback={<>{fmtRs(props.cpl)}</>}>too early</Show>
      <Show when={props.x != null}><span class="opacity-75">· {props.x}×</span></Show>
    </span>
  );
}

// The bar under a CPL pill, with a mark where the ideal sits. Capped at 2x so a runaway campaign
// cannot squash every other bar on the page to nothing.
export function CplBar(props) {
  const pct = () => Math.min(((props.x ?? 0) / 2) * 100, 100);
  const tone = () => ({ green: "#15966A", amber: "#C4802B", red: "#990010" }[props.colour] ?? "#c3c8d4");
  return (
    <Show when={props.x != null}>
      <div class="mt-1 h-1 w-24 rounded-full bg-[#F1F4F9] dark:bg-gray-700 relative overflow-visible">
        <div class="h-full rounded-full" style={{ width: `${pct()}%`, background: tone() }} />
        <span class="absolute top-[-2px] h-2 w-px bg-[#5d6478] dark:bg-gray-400" style={{ left: "50%" }} />
      </div>
    </Show>
  );
}

export function RangeChips(props) {
  return (
    <div class="flex flex-wrap items-center gap-1.5">
      <For each={RANGES}>
        {(r) => (
          <button
            onClick={() => props.onPick(r.key)}
            class={`px-3 py-1.5 rounded-full text-[13px] font-semibold transition ${
              props.value === r.key
                ? "bg-[#141826] text-white dark:bg-gray-100 dark:text-gray-900"
                : "bg-white text-[#5d6478] ring-1 ring-[#e3e5ee] hover:text-[#141826] dark:bg-gray-900 dark:text-gray-400 dark:ring-gray-700"
            }`}
          >
            {r.label}
          </button>
        )}
      </For>
    </div>
  );
}

function Box(props) {
  return (
    <Card class={`px-4 py-3.5 ${props.alert ? "ring-1 ring-[#990010]" : ""} ${props.onClick ? "cursor-pointer hover:shadow-md transition-shadow" : ""}`}>
      <div onClick={() => props.onClick?.()}>
        <p class="text-[12.5px] font-medium text-[#5d6478] dark:text-gray-400">{props.label}</p>
        <p class="mt-1 text-[23px] font-bold tabular-nums text-[#141826] dark:text-gray-50 leading-tight">
          {props.value}
        </p>
        <Show when={props.sub}>
          <p class="mt-0.5 text-[12.5px] text-[#8f96ad]">{props.sub}</p>
        </Show>
      </div>
    </Card>
  );
}

function SummaryStrip(props) {
  const s = () => props.summary;
  const pct = () => s()?.pct_vs_ideal;
  return (
    <div class="grid gap-3 grid-cols-2 md:grid-cols-4 xl:grid-cols-8 mb-5">
      <Box label="Running" value={fmtInt(s()?.running)}
           sub={`${fmtInt(s()?.paused_in_period)} paused in period`} />
      <Box label="Clients" value={fmtInt(s()?.active_clients)} />
      <Box label="Projects" value={fmtInt(s()?.active_projects)} />
      <Box label="Spend" value={shortRs(s()?.spend)} sub={`${shortRs(s()?.spend_per_day)}/day`} />
      <Box label="Leads" value={fmtInt(s()?.leads)}
           sub={s()?.qualified_pct == null ? "no feedback yet" : `${fmtPct(s()?.qualified_pct)} qualified`} />
      <Box label="Average CPL" value={fmtRs(s()?.avg_cpl)}
           sub={s()?.ideal_cpl == null
             ? "no ideal CPL set"
             : `ideal ${fmtRs(s()?.ideal_cpl)} · ${pct() == null ? "—" : `${pct() > 0 ? "+" : ""}${pct()}%`}`} />
      <Box label="Need attention" value={fmtInt(s()?.attention)} alert={(s()?.attention ?? 0) > 0}
           sub="click to filter" onClick={() => props.onFilterAttention()} />
      <Box label="No ideal CPL" value={fmtInt(s()?.no_ideal_cpl)} sub="client-projects"
           onClick={() => props.onFilterNoIdeal()} />
    </div>
  );
}

function Initials(props) {
  return (
    <span class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#990010] to-[#e8571c] text-[12.5px] font-bold text-white">
      {props.children}
    </span>
  );
}

function Panel(props) {
  return (
    <Card class="p-4">
      <div class="flex items-baseline justify-between gap-2 mb-3">
        <h3 class="text-[14px] font-bold text-[#141826] dark:text-gray-100">{props.title}</h3>
        <Show when={props.total > (props.shown ?? 0)}>
          <button class="text-[12.5px] font-semibold text-[#990010] hover:underline"
                  onClick={() => props.onSeeAll?.()}>
            See all {props.total} →
          </button>
        </Show>
      </div>
      {props.children}
    </Card>
  );
}

function Highlights(props) {
  const h = () => props.highlights;
  const go = (row) => props.navigate(`/campaigns/client/${row.client_nomen_id}`);
  return (
    <div class="space-y-3">
      <Panel title="🏆 Top performers" total={h()?.top_performers_total ?? 0}
             shown={h()?.top_performers?.length ?? 0}
             onSeeAll={() => props.onSeeTop()}>
        <Show when={h()?.top_performers?.length} fallback={<Empty>Nothing clears the bar in this period.</Empty>}>
          <For each={h().top_performers}>
            {(t) => (
              <div class="py-2 border-b border-[#F0F3F8] dark:border-gray-800 last:border-0 cursor-pointer"
                   onClick={() => go(t)}>
                <p class="text-[13.5px] font-semibold text-[#141826] dark:text-gray-100 truncate">{t.name}</p>
                <p class="text-[12.5px] text-[#5d6478] dark:text-gray-400 tabular-nums">
                  {fmtInt(t.leads)} leads · {fmtRs(t.cpl)} (ideal {fmtRs(t.ideal_cpl)})
                  <Show when={t.qualified_pct != null}> · {fmtPct(t.qualified_pct)} qualified</Show>
                </p>
                <Show when={t.cost_per_qualified}>
                  <p class="text-[12px] text-[#15966A]">{fmtRs(t.cost_per_qualified)} per qualified lead</p>
                </Show>
              </div>
            )}
          </For>
        </Show>
      </Panel>

      <Panel title="⚠️ Needs attention" total={h()?.attention_total ?? 0}
             shown={h()?.attention?.length ?? 0} onSeeAll={() => props.onSeeAttention()}>
        <Show when={h()?.attention?.length} fallback={<Empty>Nothing needs a look right now.</Empty>}>
          <For each={h().attention}>
            {(a) => (
              <div class="py-2 border-b border-[#F0F3F8] dark:border-gray-800 last:border-0 cursor-pointer"
                   onClick={() => go(a)}>
                <p class="text-[13.5px] font-semibold text-[#141826] dark:text-gray-100 truncate">{a.name}</p>
                <p class="text-[12.5px] text-[#990010]">{a.reason}</p>
              </div>
            )}
          </For>
        </Show>
      </Panel>

      <Show when={h()?.waiting_approval?.count}>
        <Panel title="⏳ Waiting for approval" total={0}>
          <p class="text-[13.5px] font-semibold text-[#141826] dark:text-gray-100">
            {h().waiting_approval.count} waiting
          </p>
          <Show when={h().waiting_approval.newest}>
            <p class="text-[12.5px] text-[#5d6478] dark:text-gray-400">
              Newest: {h().waiting_approval.newest.project_nomen} · {h().waiting_approval.newest.created_by}
              {" · "}{ago(h().waiting_approval.newest.created_at)}
            </p>
          </Show>
          <button class="mt-2 text-[12.5px] font-semibold text-[#990010] hover:underline"
                  onClick={() => props.navigate("/inbox?section=approvals")}>
            Open Inbox ▸ Approvals →
          </button>
        </Panel>
      </Show>
    </div>
  );
}

const SORTS = [
  { key: "attention", label: "Needs attention" },
  { key: "spend", label: "Spend" },
  { key: "leads", label: "Leads" },
  { key: "balance", label: "Low balance" },
  { key: "cpl", label: "Best CPL" },
];

function RowList(props) {
  const navigate = props.navigate;
  return (
    <div class="divide-y divide-[#F0F3F8] dark:divide-gray-800">
      <For each={props.rows}>
        {(r) => (
          <div
            class="flex items-center gap-3 py-3 px-2 cursor-pointer hover:bg-[#F8FAFC] dark:hover:bg-gray-800/60 rounded-lg"
            onClick={() => navigate(props.kind === "project"
              ? `/campaigns/project/${r.project_id}?client=${r.client_nomen_id}`
              : `/campaigns/client/${r.client_nomen_id}`)}
          >
            <Initials>{r.initials}</Initials>
            <div class="min-w-0 flex-1">
              <p class="text-[15px] font-bold text-[#141826] dark:text-gray-100 truncate">{r.name}</p>
              <p class="text-[12.5px] text-[#5d6478] dark:text-gray-400 truncate">
                <Show when={props.kind === "project"} fallback={
                  <>{r.cms?.length ? `CM: ${r.cms.join(", ")}` : "No CM assigned"}</>
                }>
                  {r.client_name}
                </Show>
              </p>
            </div>

            <div class="hidden sm:block w-28 shrink-0">
              <p class="text-[15px] font-bold tabular-nums text-[#141826] dark:text-gray-100">
                {fmtInt(r.running)} running
              </p>
              <p class="text-[12.5px] text-[#8f96ad] tabular-nums">
                {fmtInt(r.paused)} paused<Show when={props.kind !== "project"}> · {fmtInt(r.projects)} projects</Show>
              </p>
            </div>

            <div class="hidden md:block w-24 shrink-0">
              <p class="text-[15px] font-bold tabular-nums text-[#141826] dark:text-gray-100">{fmtInt(r.leads)}</p>
              <p class="text-[12.5px] text-[#8f96ad] tabular-nums">{r.leads_per_day}/day</p>
            </div>

            <div class="hidden md:block w-28 shrink-0">
              <p class="text-[15px] font-bold tabular-nums text-[#141826] dark:text-gray-100">{shortRs(r.spend)}</p>
              <p class="text-[12.5px] text-[#8f96ad] tabular-nums">{shortRs(r.daily_budget)}/day now</p>
            </div>

            <div class="w-32 shrink-0">
              <Show when={r.ideal_cpl} fallback={
                <button
                  class="text-[12.5px] font-semibold text-[#990010] hover:underline"
                  onClick={(e) => { e.stopPropagation(); navigate("/automation/ideal-cpl"); }}
                >
                  Set ideal CPL →
                </button>
              }>
                <CplPill colour={r.colour} cpl={r.cpl} x={r.x} />
                <CplBar colour={r.colour} x={r.x} />
              </Show>
            </div>

            <Show when={props.kind !== "project"}>
              <div class="hidden lg:block w-32 shrink-0">
                <Show when={props.balances?.()?.[String(r.client_nomen_id)] ?? (r.balance ? r : null)}
                      fallback={<div class="h-4 w-20 rounded bg-[#F1F4F9] dark:bg-gray-800 animate-pulse" />}>
                  {(b) => (
                    <>
                      <p class="text-[15px] font-bold tabular-nums text-[#141826] dark:text-gray-100">
                        {shortRs(b().balance)}
                      </p>
                      <p class={`text-[12.5px] tabular-nums ${
                        b().days_left != null && b().days_left < 3 ? "text-[#990010] font-semibold"
                        : b().days_left != null && b().days_left < 7 ? "text-[#B07A14]" : "text-[#8f96ad]"}`}>
                        <Show when={b().leads_left != null} fallback="balance only">
                          ≈ {fmtInt(b().leads_left)} leads · {b().days_left ?? "—"} days
                        </Show>
                      </p>
                    </>
                  )}
                </Show>
              </div>
            </Show>

            <div class="hidden lg:block w-28 shrink-0">
              <Show when={r.quality} fallback={<Badge tone="slate">No feedback</Badge>}>
                <Badge tone={r.quality.qualified_pct >= 50 ? "green" : "gold"}>
                  {fmtPct(r.quality.qualified_pct)} qualified
                </Badge>
              </Show>
            </div>

            <span class="text-[#c3c8d4] text-lg shrink-0">›</span>
          </div>
        )}
      </For>
    </div>
  );
}

function ManagerList(props) {
  return (
    <div class="divide-y divide-[#F0F3F8] dark:divide-gray-800">
      <For each={props.rows}>
        {(r) => (
          <div class="flex items-center gap-3 py-3 px-2 cursor-pointer hover:bg-[#F8FAFC] dark:hover:bg-gray-800/60 rounded-lg"
               onClick={() => props.onPick(r)}>
            <div class="min-w-0 flex-1">
              <p class="text-[15px] font-bold text-[#141826] dark:text-gray-100 truncate">{r.name}</p>
              <p class="text-[12.5px] text-[#5d6478] dark:text-gray-400">{fmtInt(r.clients)} clients</p>
            </div>
            <div class="w-24 text-[15px] font-bold tabular-nums">{fmtInt(r.running)} running</div>
            <div class="w-24 text-[15px] font-bold tabular-nums">{fmtInt(r.leads)} leads</div>
            <div class="w-28 text-[15px] font-bold tabular-nums">{shortRs(r.spend)}</div>
            <div class="w-32"><CplPill colour={r.colour} cpl={r.cpl} x={r.x} /></div>
            <div class="w-28 text-[12.5px]">
              <Show when={r.attention}><span class="text-[#990010] font-semibold">{r.attention} need attention</span></Show>
            </div>
            <span class="text-[#c3c8d4] text-lg">›</span>
          </div>
        )}
      </For>
    </div>
  );
}

export default function CampaignsOverview() {
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const [offline, setOffline] = createSignal(false);   // the dashboard is switched off

  const view = () => sp.view || "client";
  const range = () => (sp.from || sp.to ? "custom" : sp.range || "30d");
  const params = createMemo(() => ({
    range: sp.from || sp.to ? undefined : range(),
    from: sp.from, to: sp.to,
    sort: sp.sort, status: sp.status, search: sp.search, cm: sp.cm,
    attention: sp.attention, no_ideal: sp.no_ideal,
    page: sp.page,
  }));

  const guard = (fn) => async (p) => {
    try {
      return await fn(p);
    } catch (e) {
      if (isSwitchedOff(e)) { setOffline(true); return null; }
      throw e;
    }
  };

  const [summary] = createResource(params, guard((p) => overviewSummary(p)));
  const [highlights] = createResource(params, guard((p) => overviewHighlights({ ...p, limit: 3 })));
  const [clients] = createResource(
    () => (view() === "client" ? params() : null),
    guard((p) => overviewClients(p)));
  const [projects] = createResource(
    () => (view() === "project" ? params() : null),
    guard((p) => overviewProjects(p)));
  const [managers] = createResource(
    () => (view() === "manager" ? params() : null),
    guard((p) => overviewManagers(p)));

  // Balances load after the rows, for the clients on screen only, twelve at a time. Each one
  // walks back through that client's payment months — about 190 ms — so asking for all fifty in
  // one call means a nine-second request, and asking for them with the rows would make the whole
  // page wait on the slowest billing history. In chunks, the column fills from the top.
  const [balances, setBalances] = createSignal({});
  createEffect(() => {
    const rows = clients()?.data;
    const p = params();
    if (!rows?.length) return;
    let live = true;
    onCleanup(() => { live = false; });          // a range change abandons the walk
    setBalances({});
    (async () => {
      const ids = rows.map((r) => r.client_nomen_id);
      for (let i = 0; i < ids.length; i += 12) {
        if (!live) return;
        try {
          const got = await overviewBalances(ids.slice(i, i + 12), p);
          if (!live) return;
          setBalances((prev) => ({ ...prev, ...(got?.data ?? {}) }));
        } catch (e) {
          if (isSwitchedOff(e)) { setOffline(true); return; }
          return;                                // one bad chunk leaves those rows showing "—"
        }
      }
    })();
  });

  const set = (patch) => setSp({ ...sp, page: undefined, ...patch });
  const rows = () => (view() === "client" ? clients()?.data : projects()?.data) ?? [];
  const meta = () => (view() === "client" ? clients()?.meta : projects()?.meta);
  const err = () => summary.error || clients.error || projects.error || managers.error;

  const subtitle = () => {
    const r = summary()?.meta?.range;
    if (!r) return "";
    const loaded = meta()?.count;
    const when = `Campaigns that ran at any time from ${r.from} to ${r.to}`;
    return loaded == null ? when : `${when} · ${fmtInt(loaded)} rows`;
  };

  return (
    <Show when={!offline()} fallback={<Campaigns />}>
      <Show when={view() !== "all"} fallback={<AllCampaignsTab onBack={() => set({ view: "client" })} />}>
        <div class="p-4 md:p-6 max-w-[1500px] mx-auto">
          <PageHeader title="Campaigns" subtitle={subtitle()} />

          <div class="flex flex-wrap items-center justify-between gap-3 mb-2">
            <Tabs
              flush
              value={view()}
              onChange={(v) => set({ view: v })}
              tabs={[
                { key: "client", label: "By client" },
                { key: "project", label: "By project" },
                { key: "manager", label: "By campaign manager" },
                { key: "all", label: "All campaigns" },
              ]}
            />
            <RangeChips value={range()} onPick={(k) => setSp({ ...sp, range: k, from: undefined, to: undefined, page: undefined })} />
          </div>
          <p class="text-[12.5px] text-[#8f96ad] mb-4">
            Older campaigns load only when you pick a longer range.
          </p>

          <ErrorNote error={err()} />

          <Show when={summary()} fallback={<Loading />}>
            <SummaryStrip
              summary={summary().data}
              onFilterAttention={() => set({ attention: sp.attention === "1" ? undefined : "1" })}
              onFilterNoIdeal={() => set({ no_ideal: sp.no_ideal === "1" ? undefined : "1" })}
            />
          </Show>

          <div class="grid gap-5 lg:grid-cols-[1fr_320px]">
            <Card class="p-3">
              <div class="flex flex-wrap items-center gap-2 px-1 pb-3">
                <input
                  class="flex-1 min-w-[180px] rounded-lg border border-[#e3e5ee] dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-[14px]"
                  placeholder="Search client, project, campaign or ID"
                  value={sp.search ?? ""}
                  onInput={(e) => set({ search: e.currentTarget.value || undefined })}
                />
                <select
                  class="rounded-lg border border-[#e3e5ee] dark:border-gray-700 bg-white dark:bg-gray-900 px-2.5 py-2 text-[13.5px]"
                  value={sp.status ?? "all"}
                  onChange={(e) => set({ status: e.currentTarget.value === "all" ? undefined : e.currentTarget.value })}
                >
                  <option value="all">Running and paused</option>
                  <option value="running">Running</option>
                  <option value="paused">Paused</option>
                </select>
                <select
                  class="rounded-lg border border-[#e3e5ee] dark:border-gray-700 bg-white dark:bg-gray-900 px-2.5 py-2 text-[13.5px]"
                  value={sp.sort ?? "attention"}
                  onChange={(e) => set({ sort: e.currentTarget.value })}
                >
                  <For each={SORTS}>{(s) => <option value={s.key}>{s.label}</option>}</For>
                </select>
                <Show when={sp.attention === "1" || sp.no_ideal === "1"}>
                  <button class="text-[12.5px] font-semibold text-[#990010] hover:underline"
                          onClick={() => set({ attention: undefined, no_ideal: undefined })}>
                    Clear filter
                  </button>
                </Show>
              </div>

              <Show when={view() === "manager"}>
                <Show when={managers()} fallback={<Loading />}>
                  <Show when={managers().data?.length} fallback={<Empty>No campaign managers have clients in this period.</Empty>}>
                    <ManagerList rows={managers().data}
                                 onPick={(r) => set({ view: "client", cm: r.name })} />
                  </Show>
                </Show>
              </Show>

              <Show when={view() !== "manager"}>
                <Show when={view() === "client" ? clients() : projects()} fallback={<Loading />}>
                  <Show when={rows().length} fallback={
                    <Empty>No campaigns ran in this period. Try 90 days or All time.</Empty>
                  }>
                    <RowList rows={rows()} kind={view()} navigate={navigate}
                             balances={balances} />
                    <Show when={meta()?.has_next}>
                      <div class="pt-3 text-center">
                        <button
                          class="px-4 py-2 rounded-lg text-[13.5px] font-semibold text-[#990010] ring-1 ring-[#F3CBD1] hover:bg-[#fbe9ea]"
                          onClick={() => setSp({ ...sp, page: String((Number(sp.page) || 1) + 1) })}
                        >
                          Show more
                        </button>
                      </div>
                    </Show>
                  </Show>
                </Show>
              </Show>
            </Card>

            <Show when={highlights()}>
              <Highlights
                highlights={highlights().data}
                navigate={navigate}
                onSeeTop={() => navigate("/campaigns?view=all&top=1")}
                onSeeAttention={() => set({ attention: "1" })}
              />
            </Show>
          </div>
        </div>
      </Show>
    </Show>
  );
}

// "All campaigns" keeps today's page exactly as it is — its row actions, bulk selection and the
// Bulk changes tab. Only the way you get to it changed.
function AllCampaignsTab(props) {
  return (
    <div>
      <div class="px-4 md:px-6 pt-4">
        <button class="text-[13px] font-semibold text-[#990010] hover:underline"
                onClick={() => props.onBack()}>
          ← Back to the dashboard
        </button>
      </div>
      <Campaigns />
    </div>
  );
}
