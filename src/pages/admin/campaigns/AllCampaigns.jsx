import PilotBadge from "../../../components/common/PilotBadge";
import { audiencePath } from "../../../components/audiences/shared/words";
import WearingOutChip from "../../../components/growth/WearingOutChip";
import { For, Show, createEffect, createMemo, createResource, createSignal, on, onCleanup } from "solid-js";
import { A } from "@solidjs/router";
import { Badge, Empty, ErrorNote, Loading, fmtInt, fmtRs, inputCls } from "../../../components/crm/ui";
import {
  dayLabel, fetchCampaignPage, markStale, overviewFilterOptions,
} from "../../../services/campaignsOverview";
import { SearchableSelect } from "../../../components/campaigns/bits";
import PreReraLabel from "../../../components/prerera/Label";
import SetType from "../../../components/prerera/SetType";
import BulkBar, { canTickCampaigns } from "../../../components/campaigns/BulkBar";
import CampaignStatusControl from "../../../components/CampaignStatusControl";
import CampaignOwnershipControl from "../../../components/campaignOwnership/CampaignOwnershipControl";
import {
  canChatOnCampaign, canReassignCampaigns, canSeeOwnershipHistory, canWriteCampaigns,
} from "../../../stores/currentUser";
import { scopeKey } from "../../../stores/cmScope";
import {
  CLEARED, NAME_COL, SIZES, STARTED, STATUS, accountOptions, activeFilters, audienceOf, audienceOptions, canSort,
  clientOptions, columnsFor, dragWidth, listParams, nameWidth, nextSort, optionParams, premiumHeader,
  premiumNote, showingLine, showsAudiences, sizeOf, sortArrow, sortOf, startedOf, toggleWidth,
} from "./allCampaignsLogic";

// Campaigns ▸ All campaigns: the flat list, with the columns, filters and row actions it
// always had.
//
// What changed is where the work happens. The old list downloaded every campaign (pages of
// 1,000) and searched, filtered, sorted and paged them in the browser. This one asks the server
// for one page for the dashboard's date range, and the server does the rest. Spend, leads and
// CPL are the range's figures, so "30 days" means the same thirty dates here as in By client.
//
// The filters — search, status, start date, ad account, client — and the sort live in the URL
// (allCampaignsLogic.js turns the URL into the request), so a link or Back keeps them. So does the
// pre-RERA filter, which the dashboard draws beside the dates: its totals follow it too. The
// Client and Ad account drop-downs offer what this login can see: a campaign manager gets their
// own clients and those clients' ad accounts.
//
// The table keeps the old list's three habits: the header stays in view while the rows scroll,
// the Actions column stays in view while the columns scroll, and the Campaign column can be
// dragged wider or narrower (the width is remembered on this computer).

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

  const sort = () => sortOf(sp);
  const key = createMemo(() => ({ ...listParams(sp), _k: `${scopeKey()}|${nonce()}` }));
  const [page] = createResource(key, ({ _k, ...p }) => fetchCampaignPage(p));
  createEffect(on(key, () => { setPatches({}); setTicked(new Set()); }));

  // The two drop-downs' choices, for the range and the viewer. If they cannot be read the list
  // still works; the drop-downs are simply empty.
  const optionsKey = createMemo(() => ({ ...optionParams(sp), _k: `${scopeKey()}|${nonce()}` }));
  const [options] = createResource(optionsKey, async ({ _k, ...p }) => {
    try { return await overviewFilterOptions(p); } catch { return null; }
  });
  const clients = createMemo(() => clientOptions(options()?.data?.clients));
  const accounts = createMemo(() => accountOptions(options()?.data?.ad_accounts));
  const audiences = createMemo(() => showsAudiences(page()?.data, options()?.data));
  const startChoices = () => options()?.data?.started ?? STARTED;

  const rows = () => (page()?.data ?? []).map((c) => (patches()[c.id] ? { ...c, ...patches()[c.id] } : c));
  const meta = () => page()?.meta?.pagination;
  const premium = () => page()?.meta?.premium_sort;
  const total = () => meta()?.total ?? 0;
  const filtersOn = () => activeFilters(sp);
  const reload = () => { markStale(); setNonce(nonce() + 1); };
  const clearFilters = () => { clearTimeout(typing); setTerm(""); set(CLEARED); };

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
    if (!canSort(col, premium())) return;
    set({ lsort: nextSort(sort(), col), lpage: undefined });
  };
  const hint = (col) => (col.premium ? premiumHeader(premium()).why : col.sort ? "Sort by this column" : undefined);

  // The Campaign column's width: drag the line at its right edge, double-click it to switch.
  const stored = () => { try { return localStorage.getItem(NAME_COL.key); } catch { return null; } };
  const keep = (w) => { try { localStorage.setItem(NAME_COL.key, String(w)); } catch { /* not kept */ } };
  const [nameW, setNameW] = createSignal(nameWidth(stored()));
  const [dragging, setDragging] = createSignal(false);
  const startDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const w0 = nameW();
    setDragging(true);
    const move = (ev) => setNameW(dragWidth(w0, ev.clientX - x0));
    const up = () => {
      setDragging(false);
      keep(nameW());
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const switchWidth = (e) => {
    e.stopPropagation();
    const w = toggleWidth(nameW());
    setNameW(w);
    keep(w);
  };
  const nameStyle = () => ({ width: `${nameW()}px`, "min-width": `${nameW()}px`, "max-width": `${nameW()}px` });

  const select = `${inputCls} !w-auto`;
  const cell = "px-3 py-2.5";
  const pinned = "sticky right-0 bg-white dark:bg-gray-900 shadow-[-6px_0_8px_-6px_rgba(0,0,0,0.18)]";

  return (
    <div>
      <div class="flex flex-wrap items-center gap-2 mb-3">
        <input class={`${inputCls} flex-1 min-w-[220px]`} value={term()}
               placeholder="Search campaign, Meta ID, project or client"
               onInput={(e) => onSearch(e.currentTarget.value)} />
        <select class={select} value={sp.lstatus ?? ""} aria-label="Status"
                onChange={(e) => set({ lstatus: e.currentTarget.value || undefined, lpage: undefined })}>
          <option value="">Any status</option>
          <For each={Object.entries(STATUS)}>{([v, l]) => <option value={v}>{l}</option>}</For>
        </select>
        <select class={select} value={startedOf(sp) ?? ""} aria-label="Start date"
                title="When the campaign started"
                onChange={(e) => set({ lstart: e.currentTarget.value || undefined, lpage: undefined })}>
          <option value="">Any start date</option>
          {/* `selected` on the option, not only `value` on the select: the choices are drawn
              again when the server's list arrives, and the picked one must still show. */}
          <For each={startChoices()}>
            {(c) => <option value={c.key} selected={startedOf(sp) === c.key}>Started: {c.label}</option>}
          </For>
        </select>
        <SearchableSelect
          placeholder="Every ad account" loadingLabel="Ad account…" emptyLabel="No ad account ran in this period"
          value={sp.ad_account ?? ""} options={accounts()}
          onChange={(id) => set({ ad_account: id || undefined, lpage: undefined })}
        />
        <SearchableSelect
          placeholder="Every client" loadingLabel="Client…" emptyLabel="No client had a campaign in this period"
          value={sp.client_nomen_id ?? ""} options={clients()}
          onChange={(id) => set({ client_nomen_id: id || undefined, lpage: undefined })}
        />
        <Show when={audiences() || audienceOf(sp)}>
          <SearchableSelect
            placeholder="Every audience" loadingLabel="Audience…" emptyLabel="No audience is known for this period"
            value={audienceOf(sp) ?? ""} options={audienceOptions(options()?.data?.audiences, audienceOf(sp))}
            onChange={(code) => set({ audience: code || undefined, lpage: undefined })}
          />
        </Show>
        <select class={select} value={String(sizeOf(sp))} aria-label="Rows a page"
                onChange={(e) => set({ lsize: e.currentTarget.value, lpage: undefined })}>
          <For each={SIZES}>{(n) => <option value={String(n)}>{n} a page</option>}</For>
        </select>
      </div>

      <div class="flex flex-wrap items-center gap-2 mb-3 min-h-[30px]">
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
        <Show when={filtersOn().length}>
          <button class="rounded-full ring-1 ring-[#F3CBD1] dark:ring-red-900 px-3 py-1.5 text-[13px] font-semibold text-[#990010] dark:text-red-300 hover:bg-[#fbe9ea] dark:hover:bg-red-900/20"
                  onClick={clearFilters}>
            Clear filters · {filtersOn().length}
          </button>
        </Show>
        <span class="ml-auto text-[13px] text-[#5d6478] dark:text-gray-400 tabular-nums">
          <Show when={page()}>{fmtInt(total())} campaign{total() === 1 ? "" : "s"}</Show>
        </span>
      </div>

      <Show when={premiumNote(sort(), premium())}>
        <p class="mb-3 rounded-lg bg-[#FBF3E2] dark:bg-amber-900/20 px-3 py-2 text-[13px] text-[#8a5f10] dark:text-[#E9AE5C]">
          {premiumNote(sort(), premium())}
        </p>
      </Show>

      <Show when={tickedRows().length}>
        <BulkBar rows={tickedRows()} onClear={() => setTicked(new Set())}
                 onChanged={() => { setTicked(new Set()); reload(); }} />
      </Show>

      <ErrorNote error={page.error} />

      <Show when={page()} fallback={<Show when={!page.error}><Loading /></Show>}>
        <Show when={rows().length} fallback={
          <Empty>
            {filtersOn().length
              ? "No campaigns match. Clear the search or a filter."
              : "No campaigns ran in this period. Try 90 days or All time."}
          </Empty>
        }>
          <div class={`overflow-auto max-h-[calc(100vh-14rem)] rounded-xl ring-1 ring-[#e3e5ee] dark:ring-gray-700 bg-white dark:bg-gray-900 ${page.loading ? "opacity-60" : ""}`}>
            <table class="min-w-full text-[14px]">
              <thead class="sticky top-0 z-30 bg-white dark:bg-gray-900 shadow-[0_1px_0_0_#e3e5ee] dark:shadow-[0_1px_0_0_rgb(55,65,81)]">
                <tr class="text-left text-[11.5px] uppercase tracking-wide text-[#8f96ad]">
                  <Show when={canTick()}>
                    <th class="pl-3 py-2.5 w-8">
                      <input type="checkbox" aria-label="Tick every campaign on this page" checked={allTicked()}
                             onChange={(e) => setTicked(e.currentTarget.checked ? new Set(rows().map((c) => c.id)) : new Set())} />
                    </th>
                  </Show>
                  <For each={columnsFor(audiences())}>
                    {(col) => (
                      <th class={`${cell} font-bold whitespace-nowrap ${col.right ? "text-right" : ""} ${
                            col.key === "name" ? "relative" : ""} ${
                            canSort(col, premium()) ? "cursor-pointer hover:text-[#141826] dark:hover:text-gray-100"
                              : col.premium ? "cursor-help" : ""}`}
                          style={col.key === "name" ? nameStyle() : undefined}
                          onClick={() => sortBy(col)} title={hint(col)}>
                        {col.label}{sortArrow(sort(), col)}
                        <Show when={col.key === "name"}>
                          <span role="separator" aria-orientation="vertical"
                                title="Drag to make this column wider or narrower. Double-click to switch width."
                                class="absolute top-0 -right-1.5 h-full w-3 z-10 cursor-col-resize group flex justify-center"
                                onPointerDown={startDrag} onClick={(e) => e.stopPropagation()}
                                onDblClick={switchWidth}>
                            <span class={`h-full w-0.5 transition-colors ${
                              dragging() ? "bg-[#990010]" : "bg-[#e3e5ee] dark:bg-gray-700 group-hover:bg-[#990010]"}`} />
                          </span>
                        </Show>
                      </th>
                    )}
                  </For>
                  <Show when={showActions()}><th class={`${cell} font-bold ${pinned} z-20`}>Actions</th></Show>
                </tr>
              </thead>
              <tbody>
                <For each={rows()}>
                  {(c) => {
                    const pm = c.premium_metrics;
                    return (
                      <tr class="group border-b border-[#F0F3F8] dark:border-gray-800 align-top hover:bg-[#F8FAFC] dark:hover:bg-gray-800">
                        <Show when={canTick()}>
                          <td class="pl-3 py-3">
                            <input type="checkbox" aria-label={`Tick ${c.name}`} checked={ticked().has(c.id)}
                                   onChange={(e) => tick(c.id, e.currentTarget.checked)} />
                          </td>
                        </Show>
                        <td class={`${cell} tabular-nums text-[#8f96ad]`}>{c.id}</td>
                        <td class={cell} style={nameStyle()}>
                          <A class="font-semibold text-[#141826] dark:text-gray-100 hover:text-[#990010] break-words"
                             href={`/campaign/${c.id}`}>{c.name}</A>
                          <WearingOutChip campaignId={c.id} />
                          {/* The campaign's chat with Claude (B13), on its page. Only while the server has it on. */}
                          <Show when={canChatOnCampaign()}>
                            {" "}<A class="ml-1 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold text-purple-700 dark:text-purple-300 ring-1 ring-purple-200 dark:ring-purple-700 hover:bg-purple-50 dark:hover:bg-purple-900/20 whitespace-nowrap"
                                   href={`/campaign/${c.id}?chat=1`} title="Chat with Claude about this campaign">Chat</A>
                          </Show>
                          <Show when={c.pre_rera}>
                            <div class="mt-1 flex flex-col items-start gap-1 sm:flex-row sm:flex-wrap sm:items-center">
                              <PreReraLabel preRera={c.pre_rera} />
                              <SetType campaignId={c.id} name={c.name} preRera={c.pre_rera}
                                       onSet={(v) => setPatches({ ...patches(), [c.id]: { ...patches()[c.id], pre_rera: v } })} />
                            </div>
                          </Show>
                        </td>
                        <td class={`${cell} whitespace-nowrap`}>
                          {c.client_nomen_name ?? "—"}
                          <PilotBadge nomenId={c.client_nomen} name={c.client_nomen_name} />
                        </td>
                        <td class={`${cell} whitespace-nowrap`}>{c.project_name ?? "—"}</td>
                        <td class={`${cell} whitespace-nowrap text-[13px] text-[#5d6478] dark:text-gray-400`}>{c.ad_account_name ?? "—"}</td>
                        <Show when={audiences()}>
                          <td class={`${cell} whitespace-nowrap`}>
                            <For each={c.audiences} fallback={<span class="text-[#8f96ad]">—</span>}>
                              {(a) => <A class="block font-mono text-[13px] font-semibold text-[#990010] dark:text-red-300 hover:underline" href={audiencePath(a.code)} title={a.name}>{a.code}</A>}
                            </For>
                          </td>
                        </Show>
                        <td class={cell}>
                          <Badge tone={c.status === "active" ? "green" : "slate"}>
                            {STATUS[c.status] ?? c.status_label ?? c.status}
                          </Badge>
                        </td>
                        <td class={`${cell} whitespace-nowrap`}>{dayLabel(c.start_date) || "—"}</td>
                        <td class={`${cell} whitespace-nowrap`}>{dayLabel(c.stop_date) || "—"}</td>
                        <td class={`${cell} text-right tabular-nums font-semibold`}>{fmtRs(c.cpl)}</td>
                        <td class={`${cell} text-right tabular-nums`}>{fmtRs(pm?.cpl)}</td>
                        <td class={`${cell} whitespace-nowrap text-[13px]`}>{pm?.markup_rule?.label ?? "—"}</td>
                        <td class={`${cell} text-right tabular-nums font-semibold`}>{fmtRs(c.spend)}</td>
                        <td class={`${cell} text-right tabular-nums`}>{fmtRs(pm?.spend)}</td>
                        <td class={`${cell} text-right tabular-nums font-semibold`}>{fmtInt(c.leads_count)}</td>
                        <Show when={showActions()}>
                          <td class={`${cell} ${pinned} z-10 group-hover:bg-[#F8FAFC] dark:group-hover:bg-gray-800`}>
                            <div class="flex flex-wrap items-center gap-1.5">
                              <CampaignStatusControl
                                campaignId={c.id} campaignName={c.name} status={c.status} size="sm"
                                onChanged={(s) => { markStale(); setPatches({ ...patches(), [c.id]: { ...patches()[c.id], status: s } }); }}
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
            <span>{showingLine(meta(), rows().length)}</span>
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
