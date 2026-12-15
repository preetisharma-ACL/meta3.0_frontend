import { For, Show, createEffect, createMemo, createResource, createSignal, on, onCleanup } from "solid-js";
import { A } from "@solidjs/router";
import { Badge, Empty, ErrorNote, Loading, fmtInt, fmtRs, inputCls } from "../../../components/crm/ui";
import { dayLabel, fetchCampaignPage, markStale, rangeOf } from "../../../services/campaignsOverview";
import BulkBar, { canTickCampaigns } from "../../../components/campaigns/BulkBar";
import CampaignStatusControl from "../../../components/CampaignStatusControl";
import CampaignOwnershipControl from "../../../components/campaignOwnership/CampaignOwnershipControl";
import {
  canReassignCampaigns, canSeeOwnershipHistory, canWriteCampaigns,
} from "../../../stores/currentUser";
import { scopeKey } from "../../../stores/cmScope";

// Campaigns ▸ All campaigns: the flat list, with the columns and row actions it always had.
//
// What changed is where the work happens. The old list downloaded every campaign (pages of
// 1,000) and searched, sorted and paged them in the browser. This one asks the server for one
// page of 50 for the dashboard's date range, and the server searches and sorts. Spend, leads and
// CPL are the range's figures, so "30 days" means the same thirty dates here as in By client.
//
// Its own URL names (lq, lstatus, lsort, lpage) so they never collide with the other tabs'.

const SIZES = [50, 100, 200];

const COLUMNS = [
  { key: "id", label: "ID", sort: "id" },
  { key: "name", label: "Campaign", sort: "name" },
  { key: "client", label: "Client" },
  { key: "project", label: "Project" },
  { key: "account", label: "Ad account" },
  { key: "status", label: "Status", sort: "status" },
  { key: "start", label: "Start", sort: "start" },
  { key: "stop", label: "Stop", sort: "stop" },
  { key: "cpl", label: "CPL", sort: "cpl", right: true },
  { key: "pcpl", label: "Premium CPL", right: true },
  { key: "rule", label: "Rule" },
  { key: "spend", label: "Spend", sort: "spend", right: true },
  { key: "pspend", label: "Premium spend", right: true },
  { key: "leads", label: "Leads", sort: "leads", right: true },
];

const STATUS = { active: "Running", paused: "Paused", completed: "Completed", draft: "Draft" };

export default function AllCampaigns(props) {
  const sp = props.sp;
  const set = (patch) => props.setSp({ ...sp, ...patch });
  const [nonce, setNonce] = createSignal(0);
  const [patches, setPatches] = createSignal({});
  const [ticked, setTicked] = createSignal(new Set());
  const [term, setTerm] = createSignal(sp.lq ?? "");

  // Search as you type, but ask the server only once the typing stops.
  let typing;
  onCleanup(() => clearTimeout(typing));
  const onSearch = (value) => {
    setTerm(value);
    clearTimeout(typing);
    typing = setTimeout(() => set({ lq: value.trim() || undefined, lpage: undefined }), 350);
  };

  const size = () => (SIZES.includes(Number(sp.lsize)) ? Number(sp.lsize) : 50);
  const sort = () => sp.lsort || "spend";
  const key = createMemo(() => {
    const r = rangeOf(sp);
    return {
      ...(r.from || r.to ? r : { range: r.range || "30d" }),
      page: Number(sp.lpage) || 1, page_size: size(),
      q: sp.lq, status: sp.lstatus, sort: sort(),
      top: sp.top === "1" ? 1 : undefined, attention: sp.attention === "1" ? 1 : undefined,
      client_nomen_id: sp.client_nomen_id, ad_account: sp.ad_account,
      _k: `${scopeKey()}|${nonce()}`,
    };
  });
  const [page] = createResource(key, ({ _k, ...p }) => fetchCampaignPage(p));
  createEffect(on(key, () => { setPatches({}); setTicked(new Set()); }));

  const rows = () => (page()?.data ?? []).map((c) => (patches()[c.id] ? { ...c, ...patches()[c.id] } : c));
  const meta = () => page()?.meta?.pagination;
  const total = () => meta()?.total ?? 0;
  const first = () => (total() ? ((meta()?.page ?? 1) - 1) * size() + 1 : 0);
  const reload = () => { markStale(); setNonce(nonce() + 1); };

  const showActions = () => canWriteCampaigns() || canReassignCampaigns() || canSeeOwnershipHistory();
  const canTick = () => canTickCampaigns();
  const allTicked = () => rows().length > 0 && rows().every((c) => ticked().has(c.id));
  const tick = (id, yes) => {
    const next = new Set(ticked());
    if (yes) next.add(id); else next.delete(id);
    setTicked(next);
  };
  const tickedRows = () => rows().filter((c) => ticked().has(c.id)).map((c) => ({
    id: c.id, name: c.name, status: c.status,
    clientNomenId: c.client_nomen, clientNomenName: c.client_nomen_name,
  }));

  const sortBy = (col) => {
    if (!col.sort) return;
    set({ lsort: sort() === col.sort ? `-${col.sort}` : col.sort, lpage: undefined });
  };
  const arrow = (col) => (!col.sort ? "" : sort() === col.sort ? " ▾" : sort() === `-${col.sort}` ? " ▴" : "");

  const select = `${inputCls} !w-auto`;
  const cell = "px-3 py-2.5";

  return (
    <div>
      <div class="flex flex-wrap items-center gap-2 mb-3">
        <input class={`${inputCls} flex-1 min-w-[220px]`} value={term()}
               placeholder="Search campaign, Meta ID, project or client"
               onInput={(e) => onSearch(e.currentTarget.value)} />
        <select class={select} value={sp.lstatus ?? ""}
                onChange={(e) => set({ lstatus: e.currentTarget.value || undefined, lpage: undefined })}>
          <option value="">Any status</option>
          <For each={Object.entries(STATUS)}>{([v, l]) => <option value={v}>{l}</option>}</For>
        </select>
        <select class={select} value={String(size())}
                onChange={(e) => set({ lsize: e.currentTarget.value, lpage: undefined })}>
          <For each={SIZES}>{(n) => <option value={String(n)}>{n} a page</option>}</For>
        </select>
        <Show when={sp.top === "1"}>
          <button class="rounded-full bg-[#E9F7F1] px-3 py-1.5 text-[13px] font-semibold text-[#15966A]"
                  onClick={() => set({ top: undefined, lpage: undefined })}>
            🏆 Top performers only ✕
          </button>
        </Show>
        <Show when={sp.attention === "1"}>
          <button class="rounded-full bg-[#fbe9ea] px-3 py-1.5 text-[13px] font-semibold text-[#990010]"
                  onClick={() => set({ attention: undefined, lpage: undefined })}>
            ⚠️ Needs attention only ✕
          </button>
        </Show>
      </div>

      <Show when={tickedRows().length}>
        <BulkBar rows={tickedRows()} onClear={() => setTicked(new Set())}
                 onChanged={() => { setTicked(new Set()); reload(); }} />
      </Show>

      <ErrorNote error={page.error} />

      <Show when={page()} fallback={<Show when={!page.error}><Loading /></Show>}>
        <Show when={rows().length} fallback={
          <Empty>
            {sp.lq || sp.lstatus || sp.top || sp.attention
              ? "No campaigns match. Clear the search or a filter."
              : "No campaigns ran in this period. Try 90 days or All time."}
          </Empty>
        }>
          <div class={`overflow-x-auto rounded-xl ring-1 ring-[#e3e5ee] dark:ring-gray-700 bg-white dark:bg-gray-900 ${page.loading ? "opacity-60" : ""}`}>
            <table class="min-w-full text-[14px]">
              <thead>
                <tr class="text-left text-[11.5px] uppercase tracking-wide text-[#8f96ad] border-b border-[#e3e5ee] dark:border-gray-700">
                  <Show when={canTick()}>
                    <th class="pl-3 py-2.5 w-8">
                      <input type="checkbox" aria-label="Tick every campaign on this page" checked={allTicked()}
                             onChange={(e) => setTicked(e.currentTarget.checked ? new Set(rows().map((c) => c.id)) : new Set())} />
                    </th>
                  </Show>
                  <For each={COLUMNS}>
                    {(col) => (
                      <th class={`${cell} font-bold whitespace-nowrap ${col.right ? "text-right" : ""} ${col.sort ? "cursor-pointer hover:text-[#141826] dark:hover:text-gray-100" : ""}`}
                          onClick={() => sortBy(col)}
                          title={col.sort ? "Sort by this column" : undefined}>
                        {col.label}{arrow(col)}
                      </th>
                    )}
                  </For>
                  <Show when={showActions()}><th class={`${cell} font-bold`}>Actions</th></Show>
                </tr>
              </thead>
              <tbody>
                <For each={rows()}>
                  {(c) => {
                    const pm = c.premium_metrics;
                    return (
                      <tr class="border-b border-[#F0F3F8] dark:border-gray-800 align-top hover:bg-[#F8FAFC] dark:hover:bg-gray-800/60">
                        <Show when={canTick()}>
                          <td class="pl-3 py-3">
                            <input type="checkbox" aria-label={`Tick ${c.name}`} checked={ticked().has(c.id)}
                                   onChange={(e) => tick(c.id, e.currentTarget.checked)} />
                          </td>
                        </Show>
                        <td class={`${cell} tabular-nums text-[#8f96ad]`}>{c.id}</td>
                        <td class={`${cell} max-w-[360px]`}>
                          <A class="font-semibold text-[#141826] dark:text-gray-100 hover:text-[#990010] break-words"
                             href={`/campaign/${c.id}`}>{c.name}</A>
                        </td>
                        <td class={cell}>{c.client_nomen_name ?? "—"}</td>
                        <td class={cell}>{c.project_name ?? "—"}</td>
                        <td class={`${cell} text-[13px] text-[#5d6478] dark:text-gray-400`}>{c.ad_account_name ?? "—"}</td>
                        <td class={cell}>
                          <Badge tone={c.status === "active" ? "green" : "slate"}>
                            {STATUS[c.status] ?? c.status_label ?? c.status}
                          </Badge>
                        </td>
                        <td class={`${cell} whitespace-nowrap`}>{dayLabel(c.start_date) || "—"}</td>
                        <td class={`${cell} whitespace-nowrap`}>{dayLabel(c.stop_date) || "—"}</td>
                        <td class={`${cell} text-right tabular-nums font-semibold`}>{fmtRs(c.cpl)}</td>
                        <td class={`${cell} text-right tabular-nums`}>{fmtRs(pm?.cpl)}</td>
                        <td class={`${cell} text-[13px]`}>{pm?.markup_rule?.label ?? "—"}</td>
                        <td class={`${cell} text-right tabular-nums font-semibold`}>{fmtRs(c.spend)}</td>
                        <td class={`${cell} text-right tabular-nums`}>{fmtRs(pm?.spend)}</td>
                        <td class={`${cell} text-right tabular-nums font-semibold`}>{fmtInt(c.leads_count)}</td>
                        <Show when={showActions()}>
                          <td class={cell}>
                            <div class="flex flex-wrap items-center gap-1.5">
                              <CampaignStatusControl
                                campaignId={c.id} campaignName={c.name} status={c.status} size="sm"
                                onChanged={(s) => { markStale(); setPatches({ ...patches(), [c.id]: { status: s } }); }}
                              />
                              <CampaignOwnershipControl
                                size="sm"
                                campaign={{ id: c.id, name: c.name, clientNomenId: c.client_nomen, clientNomenName: c.client_nomen_name }}
                                onReassigned={reload}
                              />
                            </div>
                          </td>
                        </Show>
                      </tr>
                    );
                  }}
                </For>
              </tbody>
            </table>
          </div>

          <div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#5d6478] dark:text-gray-400 tabular-nums">
            <span>
              Showing {fmtInt(first())}–{fmtInt(first() + rows().length - 1)} of {fmtInt(total())} campaigns
            </span>
            <span class="flex items-center gap-2">
              <button class="px-3 py-1.5 rounded-lg ring-1 ring-[#e3e5ee] dark:ring-gray-700 font-semibold disabled:opacity-40"
                      disabled={!meta()?.has_prev}
                      onClick={() => set({ lpage: String((meta()?.page ?? 2) - 1) })}>
                ← Previous
              </button>
              <span>Page {fmtInt(meta()?.page ?? 1)} of {fmtInt(meta()?.total_pages ?? 1)}</span>
              <button class="px-3 py-1.5 rounded-lg ring-1 ring-[#e3e5ee] dark:ring-gray-700 font-semibold disabled:opacity-40"
                      disabled={!meta()?.has_next}
                      onClick={() => set({ lpage: String((meta()?.page ?? 1) + 1) })}>
                Next →
              </button>
            </span>
          </div>
        </Show>
      </Show>
    </div>
  );
}
