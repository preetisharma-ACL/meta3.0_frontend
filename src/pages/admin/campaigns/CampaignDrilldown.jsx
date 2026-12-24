import PilotBadge from "../../../components/common/PilotBadge";
import { For, Show, children, createEffect, createMemo, createResource, createSignal, on } from "solid-js";
import { A, useNavigate, useParams, useSearchParams } from "@solidjs/router";
import { Badge, Card, Empty, ErrorNote, Loading, fmtInt, fmtPct, fmtRs } from "../../../components/crm/ui";
import {
  dayLabel, isSwitchedOff, markStale, overviewClient, overviewProjectCampaigns, rangeOf,
  rangeQuery,
} from "../../../services/campaignsOverview";
import {
  BalanceCell, ColourLegend, CplBar, CplPill, QualityBadge, RangeChips, shortRs,
} from "../../../components/campaigns/bits";
import AskIdealCpl from "../../../components/cpl/AskIdealCpl";
import BulkBar, { canTickCampaigns } from "../../../components/campaigns/BulkBar";
import CampaignStatusControl from "../../../components/CampaignStatusControl";
import CampaignOwnershipControl from "../../../components/campaignOwnership/CampaignOwnershipControl";
import { scopeKey } from "../../../stores/cmScope";
import { campaignLine, countsAfter, tableTitle } from "./overviewLogic";
import AboutChip from "../../../components/kb/AboutChip";
import PreReraFilter from "../../../components/prerera/Filter";
import PreReraLabel from "../../../components/prerera/Label";
import SetType from "../../../components/prerera/SetType";
import { preReraOf } from "../../../components/prerera/preReraLogic";
import ProjectRera from "../../prerera/ProjectRera";

// Campaigns ▸ one client, or one project. Mock-up 2: a client header, a card per project, and
// the picked project's campaigns underneath with tick boxes, Pause/Resume, Move and History.
// The project route (/campaigns/project/:id) is the same table without the client header; it
// works with or without ?client=, and lists every client's campaigns when none is named.
//
// Every action here is the existing one: the Pause/Resume button, the Move and History boxes
// and the bulk calls are the same components and endpoints the old list uses.

const PAGE = 100;

function Crumbs(props) {
  const link = "hover:text-[#990010] font-semibold";
  return (
    <nav class="flex flex-wrap items-center gap-1.5 text-[13px] text-[#5d6478] dark:text-gray-400 mb-3">
      <A class={link} href={`/campaigns${rangeQuery(props.sp)}`}>Campaigns</A>
      <Show when={props.client}>
        <span>›</span>
        <Show when={props.project} fallback={
          <span class="text-[#141826] dark:text-gray-100 font-semibold">{props.client.name}</span>
        }>
          <A class={link} href={`/campaigns/client/${props.client.client_nomen_id}${rangeQuery(props.sp)}`}>
            {props.client.name}
          </A>
        </Show>
      </Show>
      <Show when={props.project}>
        <span>›</span>
        <span class="text-[#141826] dark:text-gray-100 font-semibold">{props.project.name}</span>
      </Show>
    </nav>
  );
}

function Stat(props) {
  const inner = children(() => props.children);
  return (
    <div>
      <p class="text-[12px] font-medium text-[#8f96ad]">{props.label}</p>
      <Show when={inner()} fallback={
        <p class="text-[17px] font-bold tabular-nums text-[#141826] dark:text-gray-50">{props.value}</p>
      }>{inner()}</Show>
      <Show when={props.sub}><p class="text-[12px] text-[#8f96ad]">{props.sub}</p></Show>
    </div>
  );
}

const BILLING = { cpl: "CPL", hybrid: "Hybrid", retainer: "Retainer" };

function ClientHeader(props) {
  const c = () => props.client;
  return (
    <Card class="p-4 mb-4">
      <div class="flex flex-wrap items-start gap-4">
        <span class="inline-flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-brand-crimson to-brand-crimson-dark text-[15px] font-bold text-white">
          {c().initials}
        </span>
        <div class="min-w-0 flex-1">
          <h2 class="text-[20px] font-bold text-[#141826] dark:text-gray-50 truncate">{c().name}</h2>
          <p class="text-[13px] text-[#5d6478] dark:text-gray-400">
            {c().cms?.length ? `CM: ${c().cms.join(", ")}` : "No CM assigned"}
            {" · "}{BILLING[c().billing_model] ?? c().billing_model ?? "—"}
            {" · "}{fmtInt(c().projects)} projects
            {" · "}{fmtInt(c().running)} running, {fmtInt(c().paused)} paused
          </p>
        </div>
        <div class="flex flex-wrap gap-6">
          <Stat label="Leads" value={fmtInt(c().leads)} sub={`${c().leads_per_day ?? 0}/day`} />
          <Stat label="Spend" value={shortRs(c().spend)} />
          <Stat label="CPL vs ideal">
            <CplPill colour={c().colour} cpl={c().cpl} x={c().x} noIdeal={!c().ideal_cpl} />
            <CplBar colour={c().colour} x={c().x} />
          </Stat>
          <Stat label="Quality"><QualityBadge quality={c().quality} /></Stat>
          <Stat label="Balance"><BalanceCell b={c()} /></Stat>
        </div>
      </div>
      <Show when={c().attention}>
        <p class="mt-3 rounded-lg bg-[#fbe9ea] dark:bg-red-900/30 px-3 py-2 text-[13px] font-semibold text-[#990010] dark:text-red-300">
          ⚠️ {c().attention}
        </p>
      </Show>
    </Card>
  );
}

function Mini(props) {
  return (
    <div>
      <p class="text-[11.5px] text-[#8f96ad]">{props.label}</p>
      <p class="text-[14px] font-bold tabular-nums text-[#141826] dark:text-gray-100">{props.value}</p>
    </div>
  );
}

function ProjectCard(props) {
  const p = () => props.project;
  return (
    <div class="min-w-0">
    <button
      onClick={() => props.onPick(p().project_id)}
      class={`text-left rounded-xl border px-4 py-3 transition w-full ${
        props.selected
          ? "border-[#990010] ring-1 ring-[#990010] bg-white dark:bg-gray-900"
          : "border-[#e3e5ee] dark:border-gray-700 bg-white dark:bg-gray-900 hover:shadow-md"
      }`}
    >
      <div class="flex items-start justify-between gap-2">
        <p class="text-[14.5px] font-bold text-[#141826] dark:text-gray-100 truncate">{p().name}</p>
        <CplPill colour={p().colour} cpl={p().cpl} x={p().x} noIdeal={!p().ideal_cpl} />
      </div>
      <div class="mt-2 grid grid-cols-3 gap-x-3 gap-y-1.5">
        <Mini label="Running" value={fmtInt(p().running)} />
        <Mini label="Leads" value={fmtInt(p().leads)} />
        <Mini label="Spend" value={shortRs(p().spend)} />
        <Mini label="Qualified" value={p().quality ? fmtPct(p().quality.qualified_pct) : "No feedback"} />
        <Mini label="Ideal CPL" value={p().ideal_cpl ? `${fmtRs(p().ideal_cpl)}${p().ideal_cpl_source === "client_exception" ? " · this client only" : ""}` : "Not set"} />
        <Mini label="Paused" value={fmtInt(p().paused)} />
      </div>
      <Show when={p().attention}>
        <p class="mt-2 text-[12px] font-semibold text-[#990010]">⚠️ {p().attention}</p>
      </Show>
    </button>
    {/* No ideal CPL: ask for one (or set it, for those who can). The card is a button, so the
        ask box sits under it, not inside it. */}
    <Show when={!p().ideal_cpl && p().project_id != null}>
      <AskIdealCpl projectId={p().project_id} clientId={p().client_id} class="mt-1.5 px-1" />
    </Show>
    </div>
  );
}

function CampaignsTable(props) {
  const tickable = (r) => props.canTick && !r.moved_away;
  const allTicked = () => {
    const rows = props.rows.filter(tickable);
    return rows.length > 0 && rows.every((r) => props.ticked().has(r.id));
  };
  const th = "px-3 py-2.5 font-bold";
  return (
    <div class="overflow-x-auto">
      <table class="min-w-full text-[14px]">
        <thead>
          <tr class="text-left text-[11.5px] uppercase tracking-wide text-[#8f96ad] border-b border-[#e3e5ee] dark:border-gray-700">
            <Show when={props.canTick}>
              <th class="pl-3 py-2.5 w-8">
                <input type="checkbox" aria-label="Tick every campaign shown" checked={allTicked()}
                       onChange={(e) => props.onTickAll(e.currentTarget.checked)} />
              </th>
            </Show>
            <th class={th}>Campaign</th>
            <Show when={props.showClient}><th class={th}>Client</th></Show>
            <th class={th}>Status</th>
            <th class={`${th} text-right`}>Budget/day</th>
            <th class={`${th} text-right`}>Spend</th>
            <th class={`${th} text-right`}>Leads</th>
            <th class={th}>CPL vs ideal</th>
            <th class={th}>Qualified</th>
            <th class={th}>Best ad</th>
            <th class={th}>Actions</th>
          </tr>
        </thead>
        <tbody>
          <For each={props.rows}>
            {(r) => (
              <tr class={`border-b border-[#F0F3F8] dark:border-gray-800 align-top ${
                r.is_top ? "bg-[#F2FBF7] dark:bg-emerald-900/10" : ""} ${r.moved_away ? "opacity-70" : ""}`}>
                <Show when={props.canTick}>
                  <td class="pl-3 py-3">
                    <Show when={tickable(r)}>
                      <input type="checkbox" aria-label={`Tick ${r.name}`} checked={props.ticked().has(r.id)}
                             onChange={(e) => props.onTick(r.id, e.currentTarget.checked)} />
                    </Show>
                  </td>
                </Show>
                <td class="px-3 py-2.5 max-w-[340px]">
                  <Show when={!r.moved_away} fallback={
                    <span class="font-semibold text-[#5d6478] dark:text-gray-400">{r.name}</span>
                  }>
                    <A class="font-semibold text-[#141826] dark:text-gray-100 hover:text-[#990010] break-words"
                       href={`/campaign/${r.id}`}>
                      <Show when={r.is_top}><span class="mr-1" title="Top performer">🏆</span></Show>{r.name}
                    </A>
                  </Show>
                  <p class="text-[12px] text-[#8f96ad]"
                     title={r.meta_campaign_id ? `Meta ID ${r.meta_campaign_id}` : undefined}>
                    {campaignLine(r, dayLabel)}
                  </p>
                  <Show when={r.pre_rera && !r.moved_away}>
                    <div class="mt-1 flex flex-col items-start gap-1 sm:flex-row sm:flex-wrap sm:items-center">
                      <PreReraLabel preRera={r.pre_rera} />
                      <SetType campaignId={r.id} name={r.name} preRera={r.pre_rera} onSet={(v) => props.onType(r.id, v)} />
                    </div>
                  </Show>
                  <Show when={r.attention}>
                    <p class="text-[12px] font-semibold text-[#990010]">⚠️ {r.attention}</p>
                  </Show>
                </td>
                <Show when={props.showClient}>
                  <td class="px-3 py-2.5 text-[13px] text-[#5d6478] dark:text-gray-400">
                    {r.client_name}
                    <PilotBadge nomenId={r.client_nomen_id} name={r.client_name} />
                  </td>
                </Show>
                <td class="px-3 py-2.5">
                  <Show when={!r.moved_away} fallback={<span class="text-[#8f96ad]">—</span>}>
                    <Badge tone={r.status === "active" ? "green" : "slate"}>
                      {r.status === "active" ? "Running" : r.status === "paused" ? "Paused" : r.status}
                    </Badge>
                  </Show>
                </td>
                <td class="px-3 py-2.5 text-right tabular-nums">{r.moved_away ? "—" : fmtRs(r.daily_budget)}</td>
                <td class="px-3 py-2.5 text-right tabular-nums font-semibold">{shortRs(r.spend)}</td>
                <td class="px-3 py-2.5 text-right tabular-nums font-semibold">{fmtInt(r.leads)}</td>
                <td class="px-3 py-2.5">
                  <CplPill colour={r.colour} cpl={r.cpl} x={r.colour === "too_early" ? null : r.x}
                           noIdeal={!r.ideal_cpl && r.colour !== "too_early"} />
                  <Show when={r.ideal_cpl && r.ideal_cpl_source === "client_exception"}>
                    <p class="text-[11.5px] text-[#8f96ad]">this client only</p>
                  </Show>
                  {/* A campaign whose project has no ideal CPL: the button, by the grey mark. */}
                  <Show when={!r.ideal_cpl && !r.moved_away && props.projectId != null}>
                    <AskIdealCpl projectId={props.projectId} clientId={r.client_id} campaignId={r.id} class="mt-1" />
                  </Show>
                </td>
                <td class="px-3 py-2.5 tabular-nums">
                  <Show when={r.quality} fallback={<span class="text-[#8f96ad]" title="No feedback from the client yet">—</span>}>
                    {fmtPct(r.quality.qualified_pct)}
                  </Show>
                </td>
                <td class="px-3 py-2.5 max-w-[200px]">
                  <Show when={r.best_ad} fallback={<span class="text-[#8f96ad]">—</span>}>
                    <span class="text-[13px] break-words">{r.best_ad.name}</span>
                    <p class="text-[12px] text-[#8f96ad] tabular-nums">
                      {fmtRs(r.best_ad.cpl)} · {fmtInt(r.best_ad.leads)} leads
                    </p>
                  </Show>
                </td>
                <td class="px-3 py-2.5">
                  <Show when={!r.moved_away}>
                    <div class="flex flex-wrap items-center gap-1.5">
                      <CampaignStatusControl campaignId={r.id} campaignName={r.name} status={r.status}
                                             size="sm" onChanged={(s) => props.onStatus(r.id, s)} />
                      <CampaignOwnershipControl
                        size="sm"
                        campaign={{ id: r.id, name: r.name, clientNomenId: r.client_nomen_id, clientNomenName: r.client_name }}
                        onReassigned={() => props.onMoved()}
                      />
                    </div>
                  </Show>
                </td>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </div>
  );
}

export default function CampaignDrilldown(props) {
  const params = useParams();
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const [offline, setOffline] = createSignal(false);
  const [picked, setPicked] = createSignal(null);
  const [nonce, setNonce] = createSignal(0);            // bumped after an action, to read again
  const [more, setMore] = createSignal([]);             // pages after the first
  const [loadingMore, setLoadingMore] = createSignal(false);
  const [patches, setPatches] = createSignal({});       // optimistic status changes by id
  const [ticked, setTicked] = createSignal(new Set());

  const isProjectRoute = () => props.mode === "project";
  const nomenId = () => (isProjectRoute() ? sp.client : params.clientNomenId);
  const range = createMemo(() => rangeOf(sp));

  const guard = (fn) => async (a) => {
    try { return await fn(a); } catch (e) {
      if (isSwitchedOff(e)) { setOffline(true); return null; }
      throw e;
    }
  };

  const [client] = createResource(
    () => (nomenId() ? { id: nomenId(), ...range(), pre_rera: preReraOf(sp), _k: `${scopeKey()}|${nonce()}` } : null),
    guard(({ id, _k, ...p }) => overviewClient(id, p)));

  // The first card is picked by default, and the cards arrive sorted by spend.
  createEffect(() => {
    if (isProjectRoute()) { setPicked(Number(params.projectId)); return; }
    const cards = client()?.data?.projects ?? [];
    if (!cards.some((c) => c.project_id === picked())) setPicked(cards[0]?.project_id ?? null);
  });

  const tableKey = () => (picked() == null ? null
    : { id: picked(), client: nomenId(), ...range(), pre_rera: preReraOf(sp), _k: `${scopeKey()}|${nonce()}` });
  const [campaigns] = createResource(tableKey,
    guard(({ id, _k, ...p }) => overviewProjectCampaigns(id, { ...p, page_size: PAGE })));
  createEffect(on(tableKey, () => { setMore([]); setPatches({}); setTicked(new Set()); }));

  const rows = () => [...(campaigns()?.data ?? []), ...more()]
    .map((r) => (patches()[r.id] ? { ...r, ...patches()[r.id] } : r));
  const total = () => campaigns()?.meta?.count ?? rows().length;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const page = Math.floor(rows().length / PAGE) + 1;
      const { _k, id, ...p } = tableKey();
      const got = await overviewProjectCampaigns(id, { ...p, page_size: PAGE, page });
      setMore((prev) => [...prev, ...(got?.data ?? [])]);
    } finally {
      setLoadingMore(false);
    }
  };

  const projects = () => client()?.data?.projects ?? [];
  const projectInfo = () => campaigns()?.meta?.project
    ?? projects().find((p) => p.project_id === picked());
  // What the RERA panel looks the project up by. Kept as a plain text, and kept while the list is
  // read again, so a filter, a date or a pause does not make the panel ask the server a second time.
  const reraName = createMemo((was) => projectInfo()?.name ?? was);
  const sharedBy = () => campaigns()?.meta?.project?.clients ?? [];
  const tickedRows = () => rows().filter((r) => ticked().has(r.id)).map((r) => ({
    id: r.id, name: r.name, status: r.status,
    clientNomenId: r.client_nomen_id, clientNomenName: r.client_name,
  }));
  const reload = () => { markStale(); setNonce(nonce() + 1); };
  // "11 campaigns (9 running, 2 paused)", for the whole project. A pause or resume made on this
  // screen shows in it at once, as it does in the row.
  const title = () => tableTitle(countsAfter(
    campaigns()?.meta?.counts, [...(campaigns()?.data ?? []), ...more()], patches()));

  const onTick = (id, yes) => {
    const next = new Set(ticked());
    if (yes) next.add(id); else next.delete(id);
    setTicked(next);
  };
  const onTickAll = (yes) =>
    setTicked(yes ? new Set(rows().filter((r) => !r.moved_away).map((r) => r.id)) : new Set());

  return (
    <Show when={!offline()} fallback={
      <div class="p-6 text-[14px] text-[#5d6478]">
        The campaigns dashboard is switched off. <A class="text-[#990010] font-semibold" href="/campaigns">Open the campaigns list →</A>
      </div>
    }>
      <div class="p-4 md:p-6 max-w-[1500px] mx-auto">
        <Crumbs sp={sp} client={client()?.data?.client}
                project={isProjectRoute() || projects().length > 1 ? projectInfo() : null} />

        <div class="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <div class="flex items-center gap-2 flex-wrap">
          <h1 class="text-[22px] font-bold text-[#141826] dark:text-gray-50">
              <Show when={isProjectRoute()} fallback={client()?.data?.client?.name || "Client"}>
                {projectInfo()?.name || "Project"}
              </Show>
            </h1>
          <AboutChip />
        </div>
            <Show when={isProjectRoute() && !nomenId() && sharedBy().length > 1}>
              <p class="text-[13px] text-[#5d6478] dark:text-gray-400">
                Shared by {sharedBy().map((c) => c.name).join(", ")}. Each campaign shows its own client.
              </p>
            </Show>
          </div>
          <div class="flex flex-wrap items-start justify-end gap-2">
            <PreReraFilter />
            <RangeChips sp={sp} onRange={(patch) => setSp({ ...sp, ...patch })} />
          </div>
        </div>

        {/* The project's RERA status, developer and letters (AAJneeti staff only; the panel checks the
            role itself). Nothing for a project that is not real estate. */}
        <Show when={isProjectRoute() && reraName()}>
          <div class="mb-5 empty:hidden"><ProjectRera projectId={picked()} projectName={reraName()} /></div>
        </Show>

        <ErrorNote error={client.error || campaigns.error} />

        <Show when={nomenId()}>
          <Show when={client()} fallback={<Show when={!client.error}><Loading /></Show>}>
            <Show when={!isProjectRoute() && client().data?.client}>
              <ClientHeader client={client().data.client} />
              <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 mb-5">
                <For each={projects()}>
                  {(p) => (
                    <ProjectCard project={p} selected={p.project_id === picked()}
                                 onPick={(id) => setPicked(id)} />
                  )}
                </For>
                <button
                  class="rounded-xl border border-dashed border-[#F3CBD1] px-4 py-3 text-left hover:bg-[#fbe9ea] dark:hover:bg-red-900/20 transition"
                  onClick={() => navigate(`/campaigns/launch?client=${client().data.client.client_id ?? ""}`)}
                >
                  <p class="text-[14.5px] font-bold text-[#990010]">+ Launch campaign for this client</p>
                  <p class="text-[12.5px] text-[#5d6478]">Opens Launch campaign with this client chosen</p>
                </button>
              </div>
              <Show when={!projects().length}>
                <Empty>
                  {preReraOf(sp)
                    ? "No campaign of this client matches the pre-RERA filter. Set it to All to see the rest."
                    : "No campaigns ran for this client in this period. Try 90 days or All time."}
                </Empty>
              </Show>
            </Show>
          </Show>
        </Show>

        <Show when={picked() != null}>
          <Card class="p-3">
            {/* On the project's own page the heading above already names it. */}
            <Show when={campaigns() && (!isProjectRoute() || title().total)}>
              <h2 class="px-3 pt-1 pb-3 text-[15px] font-bold text-[#141826] dark:text-gray-100">
                <Show when={!isProjectRoute()}>{projectInfo()?.name || "Project"}</Show>
                <Show when={title().total}>
                  <Show when={!isProjectRoute()}>{" · "}</Show>
                  {title().total}{" "}
                  <span class="font-normal text-[#5d6478] dark:text-gray-400 tabular-nums">{title().split}</span>
                </Show>
              </h2>
            </Show>
            <Show when={tickedRows().length}>
              <BulkBar rows={tickedRows()} onClear={() => setTicked(new Set())}
                       onChanged={() => { setTicked(new Set()); reload(); }} />
            </Show>
            <Show when={campaigns()} fallback={<Show when={!campaigns.error}><Loading /></Show>}>
              <Show when={rows().length} fallback={
                <Empty>
                  {preReraOf(sp)
                    ? "No campaign of this project matches the pre-RERA filter. Set it to All to see the rest."
                    : "No campaigns ran for this project in this period. Try 90 days or All time."}
                </Empty>
              }>
                <CampaignsTable
                  rows={rows()} canTick={canTickCampaigns()} ticked={ticked} projectId={picked()}
                  showClient={!nomenId() && sharedBy().length > 1}
                  onTick={onTick} onTickAll={onTickAll}
                  onStatus={(id, status) => { markStale(); setPatches({ ...patches(), [id]: { ...patches()[id], status } }); }}
                  onType={(id, pre_rera) => setPatches({ ...patches(), [id]: { ...patches()[id], pre_rera } })}
                  onMoved={reload}
                />
                <p class="px-3 pt-3 text-[12.5px] text-[#8f96ad] tabular-nums">
                  Showing {fmtInt(rows().length)} of {fmtInt(total())}
                  <Show when={rows().length < total()}>
                    {" · "}
                    <button class="font-semibold text-[#990010] hover:underline" disabled={loadingMore()}
                            onClick={loadMore}>
                      {loadingMore() ? "Loading…" : "Show more"}
                    </button>
                  </Show>
                  {" · "}click a campaign name for Campaign Details
                </p>
                <div class="px-3 pt-2"><ColourLegend /></div>
              </Show>
            </Show>
          </Card>
        </Show>
      </div>
    </Show>
  );
}
