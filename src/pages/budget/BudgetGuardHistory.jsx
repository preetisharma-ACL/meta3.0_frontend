import { createSignal, createResource, For, Show } from "solid-js";
import { A } from "@solidjs/router";
import {
  fetchBudgetGuardHistory,
  guardEventSentence,
  triggerLabel,
  stateLabel,
  STATE_PILL,
  STATE_PENDING,
  fmtDateTime,
} from "../../services/budgetGuard";
import { loadErrorMessage } from "../../utils/apiErrors";
import AboutChip from "../../components/kb/AboutChip";

// ─── Budget Guard: History ────────────────────────────────────────────────────
// Where the old "Recent decisions" cards went (?section=guard&view=history).
// A compact list, newest first, 25 a page, with a date filter: client /
// campaign, rule, decision, who decided, when, and the reason. Nothing old is
// on the board itself.

const PAGE_SIZE = 25;
const EYEBROW = "text-[11px] font-bold uppercase tracking-[0.12em] text-brand-grey dark:text-gray-500";
const INPUT =
  "px-3 py-2 text-sm rounded-xl border border-brand-line dark:border-[#232a42] bg-white dark:bg-[#121729] text-brand-ink dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-crimson/20";

export default function BudgetGuardHistory(props) {
  const [page, setPage] = createSignal(1);
  const [from, setFrom] = createSignal("");
  const [to, setTo] = createSignal("");

  const [res] = createResource(
    () => ({ page: page(), from: from(), to: to() }),
    (q) => fetchBudgetGuardHistory({ ...q, pageSize: PAGE_SIZE }),
  );

  const rows = () => res()?.rows ?? [];
  const total = () => res()?.total ?? 0;
  const pages = () => Math.max(1, Math.ceil(total() / PAGE_SIZE));
  const resetPage = (fn) => (e) => {
    fn(e.currentTarget.value);
    setPage(1);
  };

  return (
    <div class="font-sans min-h-screen bg-gray-50 dark:bg-gray-900 px-6 lg:px-14 pt-8 pb-16">
      <div class="flex flex-wrap items-end justify-between gap-4 mb-7">
        <div>
          <p class={EYEBROW}>Budget Guard · History</p>
          <div class="flex items-center gap-2 flex-wrap">
          <h1 class="mt-1.5 text-[34px] leading-[1.1] font-extrabold tracking-tight text-brand-ink dark:text-gray-50">
            Past{" "}
            <span class="text-brand-crimson dark:text-brand-crimson-light">
              decisions
            </span>
          </h1>
          <AboutChip />
        </div>
          <p class="mt-2 text-[15px] text-brand-mute dark:text-gray-400">Newest first. What the guard stopped, and what was decided.</p>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <label class="flex items-center gap-2 text-xs font-semibold text-brand-mute dark:text-gray-400">
            From
            <input type="date" class={INPUT} value={from()} onChange={resetPage(setFrom)} />
          </label>
          <label class="flex items-center gap-2 text-xs font-semibold text-brand-mute dark:text-gray-400">
            To
            <input type="date" class={INPUT} value={to()} onChange={resetPage(setTo)} />
          </label>
          <A
            href="/inbox/approvals?section=guard"
            onClick={(e) => {
              if (props.onBack) {
                e.preventDefault();
                props.onBack();
              }
            }}
            class="inline-flex items-center gap-1 px-2 py-2 text-sm font-semibold text-brand-mute hover:text-brand-ink dark:text-gray-400 dark:hover:text-gray-100"
          >
            ← Board
          </A>
        </div>
      </div>

      <Show when={res.error}>
        <div role="alert" class="mb-6 rounded-[18px] border border-[#F0C2C9] bg-[#FDF2F4] dark:border-red-900/50 dark:bg-red-950/25 px-5 py-4 text-sm text-[#8C1F2C] dark:text-red-200">
          {loadErrorMessage(res.error, "Couldn't load the history.")}
        </div>
      </Show>

      <div class="rounded-[18px] border border-brand-line dark:border-[#232a42] bg-white dark:bg-[#121729] shadow-[0_1px_2px_rgba(20,24,38,0.04)] divide-y divide-[#eef0f5] dark:divide-[#232a42]">
        <Show when={!res.loading || rows().length} fallback={<p class="px-5 py-8 text-sm text-brand-grey dark:text-gray-500">Loading…</p>}>
          <For each={rows()} fallback={<p class="px-5 py-8 text-sm text-brand-grey dark:text-gray-500">No decisions in this range.</p>}>
            {(row) => (
              <div class="px-5 py-4 grid gap-x-6 gap-y-1 md:grid-cols-[1.4fr_1fr_1fr] items-start">
                <div class="min-w-0">
                  <p class="text-sm font-bold text-brand-ink dark:text-gray-50 break-words">
                    {[row.client, row.campaign_name].filter(Boolean).join(" · ") || "Unnamed campaign"}
                  </p>
                  <p class="mt-0.5 text-xs text-brand-mute dark:text-gray-400 break-words">{guardEventSentence(row)}</p>
                </div>
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-xs font-semibold text-brand-mute dark:text-gray-400">{triggerLabel(row)}</span>
                  <span class={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${STATE_PILL[row.state] ?? STATE_PILL[STATE_PENDING]}`}>
                    {stateLabel(row.state)}
                  </span>
                </div>
                <div class="min-w-0 text-xs text-brand-mute dark:text-gray-400">
                  <p>
                    <span class="font-semibold text-brand-ink dark:text-gray-100">{row.decided_by || "—"}</span> · {fmtDateTime(row.decided_at)}
                  </p>
                  <Show when={row.reason}>
                    <p class="mt-0.5 break-words">“{row.reason}”</p>
                  </Show>
                </div>
              </div>
            )}
          </For>
        </Show>
      </div>

      <Show when={pages() > 1}>
        <div class="mt-4 flex items-center justify-between text-sm text-brand-mute dark:text-gray-400">
          <button type="button" disabled={page() <= 1 || res.loading} onClick={() => setPage((p) => p - 1)} class="font-semibold hover:text-brand-ink dark:hover:text-gray-100 disabled:opacity-40">
            ← Newer
          </button>
          <span class="tabular-nums">
            Page {page()} of {pages()} · {total().toLocaleString("en-IN")} decisions
          </span>
          <button type="button" disabled={page() >= pages() || res.loading} onClick={() => setPage((p) => p + 1)} class="font-semibold hover:text-brand-ink dark:hover:text-gray-100 disabled:opacity-40">
            Older →
          </button>
        </div>
      </Show>
    </div>
  );
}
