import { For, Show, createEffect, createMemo, createResource, createSignal } from "solid-js";
import { useNavigate, useParams, useSearchParams } from "@solidjs/router";
import {
  Badge, Button, Card, Empty, ErrorNote, Loading, fmtInt, fmtPct, fmtRs,
} from "../../../components/crm/ui";
import {
  isSwitchedOff, overviewClient, overviewProjectCampaigns,
} from "../../../services/campaignsOverview";
import { CplBar, CplPill, RangeChips, shortRs } from "./CampaignsOverview";

// Campaigns ▸ one client, or one project. Mock-up 2: a client header, a card per project, and
// the selected project's campaigns underneath. The project route is the same page with the
// client header hidden and one card selected.
//
// Everything here is a read. Pause/Resume and the bulk actions stay on the All campaigns page
// until that code is lifted out of it — a half-moved action is worse than one place to find it.

const dateish = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

function Crumbs(props) {
  return (
    <nav class="flex flex-wrap items-center gap-1.5 text-[13px] text-[#5d6478] dark:text-gray-400 mb-3">
      <button class="hover:text-[#990010] font-semibold" onClick={() => props.navigate("/campaigns")}>
        Campaigns
      </button>
      <Show when={props.client}>
        <span>›</span>
        <button class="hover:text-[#990010] font-semibold"
                onClick={() => props.navigate(`/campaigns/client/${props.client.client_nomen_id}`)}>
          {props.client.name || "Client"}
        </button>
      </Show>
      <Show when={props.project}>
        <span>›</span>
        <span class="text-[#141826] dark:text-gray-100 font-semibold">{props.project.name}</span>
      </Show>
    </nav>
  );
}

function ClientHeader(props) {
  const c = () => props.client;
  return (
    <Card class="p-4 mb-4">
      <div class="flex flex-wrap items-start gap-4">
        <span class="inline-flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[#990010] to-[#e8571c] text-[15px] font-bold text-white">
          {c().initials}
        </span>
        <div class="min-w-0 flex-1">
          <h2 class="text-[20px] font-bold text-[#141826] dark:text-gray-50 truncate">{c().name}</h2>
          <p class="text-[13px] text-[#5d6478] dark:text-gray-400">
            {c().cms?.length ? `CM: ${c().cms.join(", ")}` : "No CM assigned"}
            {" · "}{c().billing_model || "—"}
            {" · "}{fmtInt(c().projects)} projects
            {" · "}{fmtInt(c().running)} running, {fmtInt(c().paused)} paused
          </p>
        </div>
        <div class="flex flex-wrap gap-5">
          <Stat label="Leads" value={fmtInt(c().leads)} sub={`${c().leads_per_day ?? 0}/day`} />
          <Stat label="Spend" value={shortRs(c().spend)} />
          <Stat label="CPL vs ideal" node={<><CplPill colour={c().colour} cpl={c().cpl} x={c().x} />
            <CplBar colour={c().colour} x={c().x} /></>} />
          <Stat label="Quality"
                node={c().quality
                  ? <Badge tone={c().quality.qualified_pct >= 50 ? "green" : "gold"}>
                      {fmtPct(c().quality.qualified_pct)} qualified</Badge>
                  : <Badge tone="slate">No feedback</Badge>} />
          <Stat label="Balance" value={shortRs(c().balance)}
                sub={c().leads_left != null
                  ? `≈ ${fmtInt(c().leads_left)} leads · ${c().days_left ?? "—"} days`
                  : "balance only"} />
        </div>
      </div>
      <Show when={c().attention}>
        <p class="mt-3 rounded-lg bg-[#fbe9ea] px-3 py-2 text-[13px] font-semibold text-[#990010]">
          ⚠️ {c().attention}
        </p>
      </Show>
    </Card>
  );
}

function Stat(props) {
  return (
    <div>
      <p class="text-[12px] font-medium text-[#8f96ad]">{props.label}</p>
      <Show when={props.node} fallback={
        <p class="text-[17px] font-bold tabular-nums text-[#141826] dark:text-gray-50">{props.value}</p>
      }>{props.node}</Show>
      <Show when={props.sub}><p class="text-[12px] text-[#8f96ad]">{props.sub}</p></Show>
    </div>
  );
}

function ProjectCard(props) {
  const p = () => props.project;
  return (
    <button
      onClick={() => props.onPick(p().project_id)}
      class={`text-left rounded-xl border px-4 py-3 transition w-full ${
        props.selected
          ? "border-[#990010] ring-1 ring-[#990010] bg-white dark:bg-gray-900"
          : "border-[#e3e5ee] dark:border-gray-700 bg-white dark:bg-gray-900 hover:shadow-md"
      }`}
    >
      <p class="text-[14.5px] font-bold text-[#141826] dark:text-gray-100 truncate">{p().name}</p>
      <p class="text-[12.5px] text-[#5d6478] dark:text-gray-400 tabular-nums">
        {fmtInt(p().running)} running · {fmtInt(p().leads)} leads · {shortRs(p().spend)}
      </p>
      <div class="mt-1.5 flex items-center gap-2">
        <CplPill colour={p().colour} cpl={p().cpl} x={p().x} />
        <Show when={p().quality}>
          <span class="text-[12px] text-[#5d6478]">{fmtPct(p().quality.qualified_pct)} qualified</span>
        </Show>
      </div>
      <Show when={!p().ideal_cpl}>
        <p class="mt-1 text-[12px] font-semibold text-[#990010]">No ideal CPL set</p>
      </Show>
    </button>
  );
}

function CampaignsTable(props) {
  const navigate = props.navigate;
  return (
    <div class="overflow-x-auto">
      <table class="min-w-full text-[14px]">
        <thead>
          <tr class="text-left text-[11.5px] uppercase tracking-wide text-[#8f96ad] border-b border-[#e3e5ee] dark:border-gray-700">
            <th class="px-3 py-2.5 font-bold">Campaign</th>
            <th class="px-3 py-2.5 font-bold">Status</th>
            <th class="px-3 py-2.5 font-bold text-right">Budget/day</th>
            <th class="px-3 py-2.5 font-bold text-right">Spend</th>
            <th class="px-3 py-2.5 font-bold text-right">Leads</th>
            <th class="px-3 py-2.5 font-bold">CPL vs ideal</th>
            <th class="px-3 py-2.5 font-bold">Qualified</th>
            <th class="px-3 py-2.5 font-bold">Best ad</th>
          </tr>
        </thead>
        <tbody>
          <For each={props.rows}>
            {(r) => (
              <tr class={`border-b border-[#F0F3F8] dark:border-gray-800 ${
                r.is_top ? "bg-[#F2FBF7] dark:bg-emerald-900/10" : ""}`}>
                <td class="px-3 py-2.5">
                  <button class="text-left font-semibold text-[#141826] dark:text-gray-100 hover:text-[#990010]"
                          onClick={() => navigate(`/campaigns/${r.id}`)}>
                    <Show when={r.is_top}><span class="mr-1">🏆</span></Show>{r.name}
                  </button>
                  <p class="text-[12px] text-[#8f96ad]">
                    {r.meta_campaign_id}
                    <Show when={r.paused_at} fallback={
                      <Show when={r.start_date}> · started {dateish(r.start_date)}</Show>
                    }> · paused {dateish(r.paused_at)}</Show>
                  </p>
                </td>
                <td class="px-3 py-2.5">
                  <Badge tone={r.status === "active" ? "green" : "slate"}>{r.status}</Badge>
                </td>
                <td class="px-3 py-2.5 text-right tabular-nums">{fmtRs(r.daily_budget)}</td>
                <td class="px-3 py-2.5 text-right tabular-nums font-semibold">{shortRs(r.spend)}</td>
                <td class="px-3 py-2.5 text-right tabular-nums font-semibold">{fmtInt(r.leads)}</td>
                <td class="px-3 py-2.5"><CplPill colour={r.colour} cpl={r.cpl} x={r.x} /></td>
                <td class="px-3 py-2.5">
                  <Show when={r.quality} fallback={<span class="text-[#8f96ad]">—</span>}>
                    {fmtPct(r.quality.qualified_pct)}
                  </Show>
                </td>
                <td class="px-3 py-2.5">
                  <Show when={r.best_ad} fallback={<span class="text-[#8f96ad]">—</span>}>
                    <span class="text-[13px]">{r.best_ad.name}</span>
                    <p class="text-[12px] text-[#8f96ad] tabular-nums">
                      {fmtRs(r.best_ad.cpl)} · {fmtInt(r.best_ad.leads)} leads
                    </p>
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

  const isProjectRoute = () => props.mode === "project";
  const nomenId = () => (isProjectRoute() ? sp.client : params.clientNomenId);
  const range = createMemo(() => ({
    range: sp.from || sp.to ? undefined : (sp.range || "30d"),
    from: sp.from, to: sp.to,
  }));

  const guard = (fn) => async (a) => {
    try { return await fn(a); } catch (e) {
      if (isSwitchedOff(e)) { setOffline(true); return null; }
      throw e;
    }
  };

  const [client] = createResource(
    () => (nomenId() ? { id: nomenId(), ...range() } : null),
    guard(({ id, ...p }) => overviewClient(id, p)));

  // The first card is selected by default, and the cards arrive sorted by spend.
  createEffect(() => {
    if (isProjectRoute()) { setPicked(Number(params.projectId)); return; }
    const first = client()?.data?.projects?.[0]?.project_id;
    if (picked() == null && first != null) setPicked(first);
  });

  const [campaigns] = createResource(
    () => (picked() == null ? null : { id: picked(), client: nomenId(), ...range() }),
    guard(({ id, ...p }) => overviewProjectCampaigns(id, p)));

  const projects = () => client()?.data?.projects ?? [];
  const selected = () => projects().find((p) => p.project_id === picked());

  return (
    <Show when={!offline()} fallback={
      <div class="p-6 text-[14px] text-[#5d6478]">
        The campaigns dashboard is switched off. <a class="text-[#990010] font-semibold" href="/campaigns">Open the campaigns list →</a>
      </div>
    }>
      <div class="p-4 md:p-6 max-w-[1500px] mx-auto">
        <Crumbs navigate={navigate} client={client()?.data?.client} project={selected()} />

        <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h1 class="text-[22px] font-bold text-[#141826] dark:text-gray-50">
            <Show when={isProjectRoute()} fallback={client()?.data?.client?.name || "Client"}>
              {selected()?.name || "Project"}
            </Show>
          </h1>
          <RangeChips value={sp.from || sp.to ? "custom" : (sp.range || "30d")}
                      onPick={(k) => setSp({ ...sp, range: k, from: undefined, to: undefined })} />
        </div>

        <ErrorNote error={client.error || campaigns.error} />

        <Show when={client()} fallback={<Loading />}>
          <Show when={!isProjectRoute() && client().data?.client}>
            <ClientHeader client={client().data.client} />
          </Show>

          <Show when={projects().length} fallback={
            <Empty>No campaigns ran in this period. Try 90 days or All time.</Empty>
          }>
            <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-5">
              <For each={projects()}>
                {(p) => (
                  <ProjectCard project={p} selected={p.project_id === picked()}
                               onPick={(id) => setPicked(id)} />
                )}
              </For>
              <button
                class="rounded-xl border border-dashed border-[#F3CBD1] px-4 py-3 text-left hover:bg-[#fbe9ea] transition"
                onClick={() => navigate(`/campaigns/launch?client=${client().data.client.client_id ?? ""}`)}
              >
                <p class="text-[14.5px] font-bold text-[#990010]">+ Launch campaign for this client</p>
                <p class="text-[12.5px] text-[#5d6478]">Opens Campaigns ▸ Launch campaign</p>
              </button>
            </div>
          </Show>
        </Show>

        <Show when={picked() != null}>
          <Card class="p-3">
            <Show when={campaigns()} fallback={<Loading />}>
              <Show when={campaigns().data?.length} fallback={
                <Empty>No campaigns ran for this project in this period.</Empty>
              }>
                <CampaignsTable rows={campaigns().data} navigate={navigate} />
              </Show>
            </Show>
          </Card>
        </Show>
      </div>
    </Show>
  );
}
