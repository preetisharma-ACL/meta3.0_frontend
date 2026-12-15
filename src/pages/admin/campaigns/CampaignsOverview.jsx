import {
  For, Show, createEffect, createMemo, createResource, createSignal, on, onCleanup, untrack,
} from "solid-js";
import { A, useNavigate, useSearchParams } from "@solidjs/router";
import {
  Card, Empty, ErrorNote, Loading, PageHeader, Tabs, ago, currentRole, fmtInt, fmtPct, fmtRs,
  inputCls,
} from "../../../components/crm/ui";
import {
  dayLabel, isSwitchedOff, overviewBalances, overviewBalancesMissing, overviewClients,
  overviewHighlights, overviewManagers, overviewProjects, overviewSummary, rangeOf, rangeQuery,
} from "../../../services/campaignsOverview";
import {
  BalanceCell, CplBar, CplPill, QualityBadge, RangeChips, shortRs,
} from "../../../components/campaigns/bits";
import { scopeKey } from "../../../stores/cmScope";
import Campaigns from "./Campaigns";
import AllCampaigns from "./AllCampaigns";
import BulkCampaignOperations from "../cm/BulkCampaignOperations";

// Campaigns ▸ the dashboard. Alok, 14 Dec 2026: "Instead of all 18,679 campaigns in a list, show
// them client-wise and project-wise, with how many campaigns are running for each. Load only the
// last 30 days by default."
//
// Two things this page must never do, because they are what made the old one slow:
//   * download every campaign and add it up here, or
//   * widen the range on its own. Older campaigns load when somebody picks a longer range.
//
// While CAMPAIGNS_OVERVIEW_ENABLED is off the endpoints answer "feature_off" and this falls back
// to the old list, so /campaigns keeps working either way and there is no second switch here.

const GLOBAL_ROLES = ["admin", "coordination", "accounts"];
const BULK_ROLES = ["admin", "campaign_manager"];

// The dashboard is switched off: this page is what the menu's Campaigns entry used to open — the
// old list, with Bulk changes as the tab beside it for the people who may make changes.
function OldCampaignsPage(props) {
  const bulk = () => props.canBulk && props.view === "bulk";
  return (
    <div>
      <Show when={props.canBulk}>
        <div class="px-4 sm:px-6 lg:px-8 pt-4 bg-white/70 dark:bg-transparent border-b border-[#e3e5ee] dark:border-[#232a42]">
          <Tabs flush value={bulk() ? "bulk" : "all"} onChange={props.onView}
                tabs={[{ key: "all", label: "All campaigns" }, { key: "bulk", label: "Bulk changes" }]} />
        </div>
      </Show>
      <Show when={bulk()} fallback={<Campaigns />}>
        <BulkCampaignOperations />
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

function Box(props) {
  return (
    <Card class={`px-4 py-3.5 ${props.alert ? "ring-1 ring-[#990010]" : ""} ${props.active ? "bg-[#fbe9ea] dark:bg-red-900/20" : ""} ${props.onClick ? "cursor-pointer hover:shadow-md transition-shadow" : ""}`}>
      <div onClick={() => props.onClick?.()}>
        <p class="text-[12.5px] font-medium text-[#5d6478] dark:text-gray-400">{props.label}</p>
        <p class="mt-1 text-[23px] font-bold tabular-nums text-[#141826] dark:text-gray-50 leading-tight">
          {props.value}
        </p>
        <Show when={props.sub}>
          <p class="mt-0.5 text-[12.5px] text-[#8f96ad]">{props.sub}</p>
        </Show>
      </div>
      {props.children}
    </Card>
  );
}

function SummaryStrip(props) {
  const s = () => props.summary;
  const pct = () => s()?.pct_vs_ideal;
  const versus = () => (pct() == null ? "" : pct() > 0 ? ` · ${pct()}% over` : ` · ${Math.abs(pct())}% under`);
  return (
    <div class="grid gap-3 grid-cols-2 md:grid-cols-4 xl:grid-cols-8 mb-5">
      <Box label="Running campaigns" value={fmtInt(s()?.running)}
           sub={`${fmtInt(s()?.paused_in_period)} paused in period`} />
      <Box label="Active clients" value={fmtInt(s()?.active_clients)} />
      <Box label="Active projects" value={fmtInt(s()?.active_projects)} />
      <Box label="Spend" value={shortRs(s()?.spend)} sub={`${shortRs(s()?.spend_per_day)}/day`} />
      <Box label="Leads" value={fmtInt(s()?.leads)}
           sub={s()?.qualified_pct == null ? "no client feedback yet" : `${fmtPct(s()?.qualified_pct)} qualified`} />
      <Box label="Average CPL" value={fmtRs(s()?.avg_cpl)}
           sub={s()?.ideal_cpl == null ? "no ideal CPL set" : `ideal ${fmtRs(s()?.ideal_cpl)}${versus()}`} />
      <Box label="Need attention" value={fmtInt(s()?.attention)}
           alert={(s()?.attention ?? 0) + (s()?.attention_clients ?? 0) > 0} active={props.attentionOn}
           sub={`campaigns${s()?.low_balance_clients ? ` · ${fmtInt(s().low_balance_clients)} clients low on balance` : ""}`}
           onClick={() => props.onFilterAttention()} />
      <Box label="No ideal CPL" value={fmtInt(s()?.no_ideal_cpl)} sub="client-projects" active={props.noIdealOn}
           onClick={() => props.onFilterNoIdeal()}>
        <Show when={(s()?.no_ideal_cpl ?? 0) > 0}>
          <A class="text-[12.5px] font-semibold text-[#990010] hover:underline" href="/automation/ideal-cpl">
            Set ideal CPLs →
          </A>
        </Show>
      </Box>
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
        <h3 class="text-[14px] font-bold text-[#141826] dark:text-gray-100">
          {props.title}
          <Show when={props.total > 0}><span class="ml-1.5 text-[#8f96ad] tabular-nums">{fmtInt(props.total)}</span></Show>
        </h3>
        <Show when={props.total > (props.shown ?? 0)}>
          <button class="text-[12.5px] font-semibold text-[#990010] hover:underline"
                  onClick={() => props.onSeeAll?.()}>
            See all {fmtInt(props.total)} →
          </button>
        </Show>
      </div>
      {props.children}
    </Card>
  );
}

function Highlights(props) {
  const h = () => props.highlights;
  const open = (row) => props.navigate(row.project_id
    ? `/campaigns/project/${row.project_id}${rangeQuery(props.sp, { client: row.client_nomen_id })}`
    : `/campaigns/client/${row.client_nomen_id}${rangeQuery(props.sp)}`);
  const line = "py-2 border-b border-[#F0F3F8] dark:border-gray-800 last:border-0 cursor-pointer";
  return (
    <div class="space-y-3">
      <Panel title="🏆 Top performers" total={h()?.top_performers_total ?? 0}
             shown={h()?.top_performers?.length ?? 0} onSeeAll={() => props.onSeeTop()}>
        <Show when={h()?.top_performers?.length} fallback={<Empty>No campaign is at or under its ideal CPL with 5 leads yet.</Empty>}>
          <For each={h().top_performers}>
            {(t) => (
              <div class={line} onClick={() => open(t)}>
                <p class="text-[13.5px] font-semibold text-[#141826] dark:text-gray-100 truncate">{t.name}</p>
                <p class="text-[12.5px] text-[#5d6478] dark:text-gray-400 tabular-nums">
                  {fmtInt(t.leads)} leads · {fmtRs(t.cpl)} (ideal {fmtRs(t.ideal_cpl)})
                  {" · "}{t.qualified_pct != null ? `${fmtPct(t.qualified_pct)} qualified` : "no feedback"}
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
              <div class={line} onClick={() => open(a)}>
                <p class="text-[13.5px] font-semibold text-[#141826] dark:text-gray-100 truncate">{a.name}</p>
                <Show when={a.kind === "campaign"}>
                  <p class="text-[12px] text-[#8f96ad] truncate">{a.client_name}</p>
                </Show>
                <p class="text-[12.5px] text-[#990010] dark:text-red-300">{a.reason}</p>
              </div>
            )}
          </For>
        </Show>
      </Panel>

      <Show when={h()?.waiting_approval?.count}>
        <Panel title="⏳ Waiting for approval" total={h().waiting_approval.count} shown={h().waiting_approval.count}>
          <Show when={h().waiting_approval.newest}>
            <p class="text-[12.5px] text-[#5d6478] dark:text-gray-400">
              Newest: {h().waiting_approval.newest.project_nomen} · {h().waiting_approval.newest.created_by}
              {" · "}{ago(h().waiting_approval.newest.created_at)}
            </p>
          </Show>
          <A class="mt-2 inline-block text-[12.5px] font-semibold text-[#990010] hover:underline" href="/inbox/approvals">
            Open Inbox ▸ Approvals →
          </A>
        </Panel>
      </Show>
    </div>
  );
}

const HEAD = "text-[11.5px] font-bold uppercase tracking-wide text-[#8f96ad]";

function RowList(props) {
  const isProject = () => props.kind === "project";
  const href = (r) => (isProject()
    ? `/campaigns/project/${r.project_id}${rangeQuery(props.sp, { client: r.client_nomen_id })}`
    : `/campaigns/client/${r.client_nomen_id}${rangeQuery(props.sp)}`);
  return (
    <>
      <div class="flex items-center gap-3 px-2 pb-2 border-b border-[#e3e5ee] dark:border-gray-700">
        <span class="w-9 shrink-0" />
        <span class={`${HEAD} min-w-0 flex-1`}>{isProject() ? "Project" : "Client"}</span>
        <span class={`${HEAD} hidden sm:block w-32 shrink-0`}>Campaigns</span>
        <span class={`${HEAD} hidden md:block w-24 shrink-0`}>Leads</span>
        <span class={`${HEAD} hidden md:block w-28 shrink-0`}>Spend</span>
        <span class={`${HEAD} w-36 shrink-0`}>CPL vs ideal</span>
        <Show when={!isProject()}><span class={`${HEAD} hidden lg:block w-36 shrink-0`}>Balance</span></Show>
        <span class={`${HEAD} hidden lg:block w-28 shrink-0`}>Quality</span>
        <span class="w-3 shrink-0" />
      </div>
      <div class="divide-y divide-[#F0F3F8] dark:divide-gray-800">
        <For each={props.rows}>
          {(r) => (
            <div class="flex items-center gap-3 py-3 px-2 cursor-pointer hover:bg-[#F8FAFC] dark:hover:bg-gray-800/60 rounded-lg"
                 onClick={() => props.navigate(href(r))}>
              <Initials>{r.initials}</Initials>
              <div class="min-w-0 flex-1">
                <p class="text-[15px] font-bold text-[#141826] dark:text-gray-100 truncate">{r.name}</p>
                <p class="text-[12.5px] text-[#5d6478] dark:text-gray-400 truncate">
                  <Show when={isProject()} fallback={r.cms?.length ? `CM: ${r.cms.join(", ")}` : "No CM assigned"}>
                    {r.client_name}
                  </Show>
                </p>
                <Show when={r.attention}>
                  <p class="text-[12px] font-semibold text-[#990010] dark:text-red-300 truncate">⚠️ {r.attention}</p>
                </Show>
              </div>

              <div class="hidden sm:block w-32 shrink-0">
                <p class="text-[15px] font-bold tabular-nums text-[#141826] dark:text-gray-100">{fmtInt(r.running)} running</p>
                <p class="text-[12.5px] text-[#8f96ad] tabular-nums">
                  {fmtInt(r.paused)} paused<Show when={!isProject()}> · {fmtInt(r.projects)} projects</Show>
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

              <div class="w-36 shrink-0">
                <CplPill colour={r.colour} cpl={r.cpl} x={r.x} noIdeal={!r.ideal_cpl} />
                <Show when={r.ideal_cpl} fallback={
                  <A class="block mt-1 text-[12.5px] font-semibold text-[#990010] hover:underline"
                     href="/automation/ideal-cpl" onClick={(e) => e.stopPropagation()}>
                    Set ideal CPL →
                  </A>
                }>
                  <CplBar colour={r.colour} x={r.x} />
                </Show>
              </div>

              <Show when={!isProject()}>
                <div class="hidden lg:block w-36 shrink-0">
                  <BalanceCell b={props.balances()[String(r.client_nomen_id)] ?? r}
                               loading={props.balancesLoading()} />
                </div>
              </Show>

              <div class="hidden lg:block w-28 shrink-0"><QualityBadge quality={r.quality} /></div>
              <span class="w-3 text-[#c3c8d4] text-lg shrink-0">›</span>
            </div>
          )}
        </For>
      </div>
    </>
  );
}

function ManagerList(props) {
  const cell = "w-24 shrink-0 text-[15px] font-bold tabular-nums text-[#141826] dark:text-gray-100";
  return (
    <>
      <div class="flex items-center gap-3 px-2 pb-2 border-b border-[#e3e5ee] dark:border-gray-700">
        <span class={`${HEAD} min-w-0 flex-1`}>Campaign manager</span>
        <span class={`${HEAD} w-24 shrink-0`}>Running</span>
        <span class={`${HEAD} w-24 shrink-0`}>Leads</span>
        <span class={`${HEAD} w-24 shrink-0`}>Spend</span>
        <span class={`${HEAD} w-36 shrink-0`}>CPL vs ideal</span>
        <span class={`${HEAD} hidden md:block w-32 shrink-0`}>Need attention</span>
        <span class={`${HEAD} hidden md:block w-32 shrink-0`}>Top performers</span>
        <span class="w-3 shrink-0" />
      </div>
      <div class="divide-y divide-[#F0F3F8] dark:divide-gray-800">
        <For each={props.rows}>
          {(r) => (
            <div class="flex items-center gap-3 py-3 px-2 cursor-pointer hover:bg-[#F8FAFC] dark:hover:bg-gray-800/60 rounded-lg"
                 onClick={() => props.onPick(r)}>
              <div class="min-w-0 flex-1">
                <p class="text-[15px] font-bold text-[#141826] dark:text-gray-100 truncate">{r.name}</p>
                <p class="text-[12.5px] text-[#5d6478] dark:text-gray-400">{fmtInt(r.clients)} clients</p>
              </div>
              <div class={cell}>{fmtInt(r.running)}</div>
              <div class={cell}>{fmtInt(r.leads)}</div>
              <div class={cell}>{shortRs(r.spend)}</div>
              <div class="w-36 shrink-0"><CplPill colour={r.colour} cpl={r.cpl} x={r.x} noIdeal={!r.ideal_cpl} /></div>
              <div class={`hidden md:block w-32 shrink-0 text-[14px] font-semibold tabular-nums ${r.attention ? "text-[#990010] dark:text-red-300" : "text-[#8f96ad]"}`}>
                {fmtInt(r.attention)} campaigns
              </div>
              <div class={`hidden md:block w-32 shrink-0 text-[14px] font-semibold tabular-nums ${r.top_performers ? "text-[#15966A]" : "text-[#8f96ad]"}`}>
                🏆 {fmtInt(r.top_performers)}
              </div>
              <span class="w-3 text-[#c3c8d4] text-lg shrink-0">›</span>
            </div>
          )}
        </For>
      </div>
    </>
  );
}

export default function CampaignsOverview() {
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const [offline, setOffline] = createSignal(false);   // the dashboard is switched off
  const [nonce, setNonce] = createSignal(0);           // bumped to read the numbers again

  const role = currentRole();
  const isGlobal = GLOBAL_ROLES.includes(role);
  const view = () => sp.view || "client";
  const isList = () => view() === "client" || view() === "project";
  const set = (patch) => setSp({ ...sp, ...patch });

  const guard = (fn) => async (p) => {
    try {
      return await fn(p);
    } catch (e) {
      if (isSwitchedOff(e)) { setOffline(true); return null; }
      throw e;
    }
  };
  const bare = ({ _k, ...p }) => p;

  // The strip and the panels follow the range and the viewer only. Typing in the search box or
  // changing the sort must not send them back to the server.
  const base = createMemo(() => ({ ...rangeOf(sp), _k: `${scopeKey()}|${nonce()}` }));
  const [summary] = createResource(base, guard((p) => overviewSummary(bare(p))));
  const [highlights] = createResource(
    () => (isList() || view() === "manager" ? base() : null),
    guard((p) => overviewHighlights({ ...bare(p), limit: 3 })));
  const [managers] = createResource(
    () => (view() === "manager" || (isGlobal && isList()) ? base() : null),
    guard((p) => overviewManagers(bare(p))));

  // The rows: page one from the server, later pages added underneath as you scroll.
  const listKey = createMemo(() => (isList() ? {
    ...base(), view: view(), sort: sp.sort, status: sp.status, search: sp.search, cm: sp.cm,
    attention: sp.attention, no_ideal: sp.no_ideal,
  } : null));
  const fetchList = ({ view: v, ...p }, page) =>
    (v === "client" ? overviewClients : overviewProjects)({ ...bare(p), page });
  const [firstPage] = createResource(listKey, guard((p) => fetchList(p, 1)));
  const [extra, setExtra] = createSignal([]);
  const [lastMeta, setLastMeta] = createSignal(null);
  const [loadingMore, setLoadingMore] = createSignal(false);
  createEffect(on(listKey, () => { setExtra([]); setLastMeta(null); }));

  const rows = () => [...(firstPage()?.data ?? []), ...extra()];
  const meta = () => lastMeta() ?? firstPage()?.meta;
  const loadMore = async () => {
    const key = listKey();
    if (!key || loadingMore() || !meta()?.has_next) return;
    setLoadingMore(true);
    try {
      const got = await fetchList(key, (meta()?.page ?? 1) + 1);
      if (listKey() !== key) return;                 // the list changed while this was loading
      setExtra((prev) => [...prev, ...(got?.data ?? [])]);
      setLastMeta(got?.meta ?? null);
    } catch (e) {
      if (isSwitchedOff(e)) setOffline(true);
    } finally {
      setLoadingMore(false);
    }
  };
  let sentinel;
  createEffect(() => {
    if (!sentinel || !meta()?.has_next) return;
    const watcher = new IntersectionObserver((hits) => hits[0]?.isIntersecting && loadMore());
    watcher.observe(sentinel);
    onCleanup(() => watcher.disconnect());
  });

  // Balances. Each one is worked out from our own billing tables at about 0.2 s a client, so the
  // rows never wait for them: the clients on screen are filled in first, twelve at a time, then
  // the rest of the viewer's clients in the background, so "Low balance" sorting and the
  // under-3-days warning cover everybody. When that turns up a client who is nearly out, the
  // strip, the panel and the rows are read once more to show it.
  const [balances, setBalances] = createSignal({});
  const [balancesLoading, setBalancesLoading] = createSignal(false);
  let warnedFor = null;
  let foundFor = null;                               // the range + viewer a low balance turned up for
  createEffect(() => {
    const key = listKey();
    const first = firstPage()?.data;
    if (!key || key.view !== "client" || !first?.length) return;
    const stamp = JSON.stringify(rangeOf(sp)) + scopeKey();
    const have = untrack(balances);                  // filling them in must not restart this
    const onScreen = [...first, ...extra()]
      .filter((r) => (!r.balance_known || r.balance_stale) && !have[String(r.client_nomen_id)])
      .map((r) => r.client_nomen_id);
    let live = true;
    onCleanup(() => { live = false; });
    const low = (got) => {
      if (Object.values(got?.data ?? {}).some((b) => b.attention)) foundFor = stamp;
    };
    (async () => {
      setBalancesLoading(true);
      try {
        for (let i = 0; i < onScreen.length && live; i += 12) {
          const got = await overviewBalances(onScreen.slice(i, i + 12));
          low(got);
          if (!live) return;
          setBalances((prev) => ({ ...prev, ...(got?.data ?? {}) }));
        }
        for (let loop = 0; loop < 60 && live; loop += 1) {
          const got = await overviewBalancesMissing();
          low(got);
          if (!live) return;
          if (!got?.meta?.remaining) break;
        }
      } catch (e) {
        if (isSwitchedOff(e)) setOffline(true);    // any other failure leaves those rows on "—"
      } finally {
        if (live) setBalancesLoading(false);
      }
      if (live && foundFor === stamp && warnedFor !== stamp) {
        warnedFor = stamp;
        setNonce(untrack(nonce) + 1);
      }
    })();
  });

  // Search as you type, but ask the server only once the typing stops.
  const [term, setTerm] = createSignal(sp.search ?? "");
  let typing;
  onCleanup(() => clearTimeout(typing));
  const onSearch = (value) => {
    setTerm(value);
    clearTimeout(typing);
    typing = setTimeout(() => set({ search: value.trim() || undefined }), 350);
  };

  const err = () => summary.error || firstPage.error || managers.error || highlights.error;
  const subtitle = () => {
    const r = summary()?.meta?.range;
    const s = summary()?.data;
    if (!r || !s) return "";
    return `Campaigns that ran at any time from ${dayLabel(r.from)} to ${dayLabel(r.to)} · `
      + `${fmtInt(s.campaigns_in_range)} of ${fmtInt(s.campaigns_total)} loaded`;
  };
  const tabs = () => [
    { key: "client", label: summary()?.data ? `By client · ${fmtInt(summary().data.active_clients)}` : "By client" },
    { key: "project", label: summary()?.data ? `By project · ${fmtInt(summary().data.active_projects)}` : "By project" },
    { key: "manager", label: "By campaign manager" },
    { key: "all", label: "All campaigns" },
    ...(BULK_ROLES.includes(role) ? [{ key: "bulk", label: "Bulk changes" }] : []),
  ];
  const noClients = () => summary()?.data?.clients_in_scope === 0;
  const select = `${inputCls} !w-auto`;

  return (
    <Show when={!offline()}
          fallback={<OldCampaignsPage view={view()} canBulk={BULK_ROLES.includes(role)} onView={(v) => set({ view: v })} />}>
      <div class="p-4 md:p-6 max-w-[1500px] mx-auto">
        <PageHeader title="Campaigns" sub={subtitle()} />

        <div class="flex flex-wrap items-start justify-between gap-3 mb-2">
          <Tabs flush value={view()} tabs={tabs()} onChange={(v) => set({ view: v === "client" ? undefined : v })} />
          <Show when={view() !== "bulk"}>
            <RangeChips sp={sp} onRange={(patch) => set({ ...patch, lpage: undefined })} />
          </Show>
        </div>
        <Show when={view() !== "bulk"}>
          <p class="text-[12.5px] text-[#8f96ad] mb-4">Older campaigns load only when you pick a longer range.</p>
        </Show>

        <ErrorNote error={err()} />

        <Show when={view() === "bulk"}>
          <BulkCampaignOperations />
        </Show>

        <Show when={view() === "all"}>
          <AllCampaigns sp={sp} setSp={setSp} />
        </Show>

        <Show when={isList() || view() === "manager"}>
          <Show when={summary()} fallback={<Show when={!summary.error}><Loading /></Show>}>
            <SummaryStrip
              summary={summary().data}
              attentionOn={sp.attention === "1"} noIdealOn={sp.no_ideal === "1"}
              onFilterAttention={() => set({ view: isList() ? sp.view : undefined, attention: sp.attention === "1" ? undefined : "1" })}
              onFilterNoIdeal={() => set({ view: isList() ? sp.view : undefined, no_ideal: sp.no_ideal === "1" ? undefined : "1" })}
            />
          </Show>

          <Show when={!noClients()} fallback={<Card class="p-6"><Empty>No clients are assigned to you yet.</Empty></Card>}>
            <div class="grid gap-5 lg:grid-cols-[1fr_320px]">
              <Card class="p-3 min-w-0">
                <Show when={isList()}>
                  <div class="flex flex-wrap items-center gap-2 px-1 pb-3">
                    <input class={`${inputCls} flex-1 min-w-[200px]`} value={term()}
                           placeholder="Search client, project, campaign or ID"
                           onInput={(e) => onSearch(e.currentTarget.value)} />
                    <Show when={isGlobal && (managers()?.data?.length ?? 0) > 0}>
                      <select class={select} value={sp.cm ?? ""}
                              onChange={(e) => set({ cm: e.currentTarget.value || undefined })}>
                        <option value="">Every campaign manager</option>
                        <For each={managers().data}>{(m) => <option value={String(m.user_id)}>{m.name}</option>}</For>
                      </select>
                    </Show>
                    <select class={select} value={sp.status ?? ""}
                            onChange={(e) => set({ status: e.currentTarget.value || undefined })}>
                      <option value="">Running and paused</option>
                      <option value="running">Running</option>
                      <option value="paused">Paused only</option>
                    </select>
                  </div>
                  <div class="flex flex-wrap items-center gap-1.5 px-1 pb-3">
                    <span class="text-[12.5px] text-[#8f96ad] mr-1">Sort</span>
                    <For each={SORTS.filter((s) => view() === "client" || s.key !== "balance")}>
                      {(s) => (
                        <button
                          onClick={() => set({ sort: s.key === "attention" ? undefined : s.key })}
                          class={`px-2.5 py-1 rounded-full text-[12.5px] font-semibold ${
                            (sp.sort || "attention") === s.key
                              ? "bg-[#fbe9ea] text-[#990010] dark:bg-red-900/30 dark:text-red-300"
                              : "text-[#5d6478] hover:text-[#141826] dark:text-gray-400 dark:hover:text-gray-100"}`}
                        >
                          {s.label}
                        </button>
                      )}
                    </For>
                    <Show when={sp.attention === "1" || sp.no_ideal === "1" || sp.cm}>
                      <button class="ml-auto text-[12.5px] font-semibold text-[#990010] hover:underline"
                              onClick={() => set({ attention: undefined, no_ideal: undefined, cm: undefined })}>
                        {sp.attention === "1" ? "Showing: needs attention · " : ""}
                        {sp.no_ideal === "1" ? "Showing: no ideal CPL · " : ""}Clear filters
                      </button>
                    </Show>
                  </div>

                  <Show when={firstPage()} fallback={<Show when={!firstPage.error}><Loading /></Show>}>
                    <Show when={rows().length} fallback={
                      <Empty>
                        {sp.search || sp.status || sp.cm || sp.attention || sp.no_ideal
                          ? "Nothing matches. Clear the search or a filter."
                          : "No campaigns ran in this period. Try 90 days or All time."}
                      </Empty>
                    }>
                      <RowList rows={rows()} kind={view()} sp={sp} navigate={navigate}
                               balances={balances} balancesLoading={balancesLoading} />
                      <div ref={sentinel} class="pt-3 text-center text-[12.5px] text-[#8f96ad] tabular-nums">
                        Showing {fmtInt(rows().length)} of {fmtInt(meta()?.count ?? rows().length)}
                        <Show when={meta()?.has_next}>
                          {" · "}
                          <button class="font-semibold text-[#990010] hover:underline" disabled={loadingMore()}
                                  onClick={loadMore}>
                            {loadingMore() ? "Loading…" : "Show more"}
                          </button>
                        </Show>
                      </div>
                    </Show>
                  </Show>
                </Show>

                <Show when={view() === "manager"}>
                  <Show when={managers()} fallback={<Show when={!managers.error}><Loading /></Show>}>
                    <Show when={managers().data?.length} fallback={<Empty>No campaign manager has a client with campaigns in this period.</Empty>}>
                      <ManagerList rows={managers().data}
                                   onPick={(r) => set({ view: undefined, cm: String(r.user_id) })} />
                    </Show>
                  </Show>
                </Show>
              </Card>

              <Show when={highlights()} fallback={<Show when={!highlights.error}><Loading /></Show>}>
                <Highlights
                  highlights={highlights().data} sp={sp} navigate={navigate}
                  onSeeTop={() => set({ view: "all", top: "1", attention: undefined, lpage: undefined })}
                  onSeeAttention={() => set({ view: undefined, attention: "1" })}
                />
              </Show>
            </div>
          </Show>
        </Show>
      </div>
    </Show>
  );
}
