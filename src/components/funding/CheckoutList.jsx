import { createSignal, For, Show } from "solid-js";
import {
  money,
  fmtHours,
  clientList,
  priorityOf,
  openedByMe,
  claimedByOther,
  claimerName,
  isNum,
  EYEBROW,
  PayerPopover,
} from "./checkoutBits";

// ─── Checkout: the left list ──────────────────────────────────────────────────
// Soft rows with no borders, most urgent first (the server's order; never
// re-sorted here). The selected item is a white card with a soft orange
// outline. A green ✓ by the amount means I opened Pay in the last hour; the
// second line turns into "Rishabh is paying…" when somebody else did.
// At the bottom: "✓ Paid today · N · ₹X ›", which expands today's paid
// requests with Undo where the server allows it.

function Row(props) {
  const r = () => props.row;
  const pr = () => priorityOf(r());
  const other = () => claimedByOther(r());
  const mine = () => openedByMe(r());
  const clients = () => clientList(r().clients).length;
  const stopped = () => isNum(r().hours_left) && Number(r().hours_left) <= 0;
  return (
    <button
      type="button"
      data-row-id={r().id}
      aria-current={props.selected ? "true" : undefined}
      onClick={() => props.onSelect(r().id)}
      class={`w-full text-left flex items-center gap-3 px-4 py-3 rounded-2xl border transition-all ${
        props.selected
          ? "bg-white dark:bg-[#121729] border-brand-crimson-pale dark:border-[#5a2630] shadow-[0_1px_2px_rgba(20,24,38,0.05),0_6px_18px_rgba(153,0,16,0.08)]"
          : "border-transparent hover:bg-white/70 dark:hover:bg-[#121729]/60"
      }`}
    >
      <span class={`w-2 h-2 rounded-full flex-none ${pr().dot}`} aria-hidden="true" />
      <span class="min-w-0 flex-1">
        <span class="block text-[15px] font-bold text-[#141826] dark:text-gray-50 truncate">{r().ad_account?.name || "—"}</span>
        <span class={`block text-[13px] truncate ${other() ? "text-[#8f96ad] dark:text-gray-500 italic" : "text-[#5d6478] dark:text-gray-400"}`}>
          <Show when={other()} fallback={<>{pr().label} · {clients()} {clients() === 1 ? "client" : "clients"}</>}>
            {claimerName(r())} is paying…
          </Show>
        </span>
      </span>
      <span class="text-right flex-none">
        <span class={`flex items-center justify-end gap-1.5 text-[15px] font-bold tabular-nums ${other() ? "text-[#c3c8d4] dark:text-gray-600" : "text-[#141826] dark:text-gray-50"}`}>
          <Show when={mine()}>
            <span class="w-4 h-4 rounded-full bg-[#E9F7F1] dark:bg-emerald-900/40 text-[#15966A] dark:text-emerald-300 text-[10px] font-extrabold flex items-center justify-center" title="You opened Pay for this">
              ✓
            </span>
          </Show>
          {money(r().amount_requested)}
        </span>
        <span class={`block text-xs tabular-nums ${stopped() ? "text-[#990010] dark:text-[#E4566A] font-semibold" : "text-[#8f96ad] dark:text-gray-500"}`}>
          {fmtHours(r().hours_left)} left
        </span>
      </span>
    </button>
  );
}

// One paid request in the "Paid today" expander.
function PaidRow(props) {
  const r = () => props.row;
  const [picking, setPicking] = createSignal(false);
  const via = () => (r().paid_via === "meta" ? "Meta confirmed" : r().paid_via === "manual" ? "marked by hand" : "");
  return (
    <li class="flex items-center gap-3 px-4 py-2.5 text-sm">
      <span class="min-w-0 flex-1">
        <span class="block font-semibold text-[#141826] dark:text-gray-100 truncate">{r().ad_account?.name || "—"}</span>
        <span class="block text-xs text-[#8f96ad] dark:text-gray-500 truncate">
          <Show
            when={r().paid_by}
            fallback={
              <span class="relative inline-block">
                Who paid?{" "}
                <button type="button" onClick={() => setPicking(true)} class="font-bold text-[#B07A14] dark:text-[#E9AE5C] hover:underline">
                  Set
                </button>
                <Show when={picking()}>
                  <PayerPopover
                    align="left"
                    payers={props.payers}
                    title="Who paid this?"
                    onPick={(p) => {
                      setPicking(false);
                      props.onSetPayer(r(), p);
                    }}
                    onClose={() => setPicking(false)}
                  />
                </Show>
              </span>
            }
          >
            {r().paid_by}
            <Show when={via()}> · {via()}</Show>
          </Show>
        </span>
      </span>
      <span class="flex-none text-right">
        <span class="block font-bold tabular-nums text-[#15966A] dark:text-emerald-300">{money(r().paid_amount ?? r().amount_requested)}</span>
        <Show when={r().can_undo}>
          <button type="button" onClick={() => props.onUndo(r())} class="text-xs font-semibold text-[#5d6478] hover:text-[#141826] dark:text-gray-400 dark:hover:text-gray-100">
            Undo
          </button>
        </Show>
      </span>
    </li>
  );
}

export default function CheckoutList(props) {
  const [paidOpen, setPaidOpen] = createSignal(false);
  const rows = () => (Array.isArray(props.rows) ? props.rows : []);
  const paid = () => (Array.isArray(props.paidToday) ? props.paidToday : []);
  const paidTotal = () => paid().reduce((s, r) => s + (isNum(r.paid_amount) ? Number(r.paid_amount) : isNum(r.amount_requested) ? Number(r.amount_requested) : 0), 0);

  return (
    <div class="min-w-0">
      <div class="flex items-center justify-between gap-3 px-4 mb-2">
        <p class={EYEBROW}>
          {rows().length} {rows().length === 1 ? "account" : "accounts"} · most urgent first
        </p>
        {/* Several at once: only when two or more rows carry my green ✓. */}
        <Show when={props.openedCount >= 2}>
          <button
            type="button"
            disabled={props.busy}
            onClick={props.onMarkAll}
            class="text-xs font-bold text-[#15966A] dark:text-emerald-300 hover:underline disabled:opacity-50 whitespace-nowrap"
          >
            Mark all {props.openedCount} opened as paid
          </button>
        </Show>
      </div>

      <Show when={rows().length} fallback={<p class="px-4 py-8 text-sm text-[#8f96ad] dark:text-gray-500">Nothing waiting ✓</p>}>
        <div class="space-y-1">
          <For each={rows()}>{(r) => <Row row={r} selected={props.selectedId === r.id} onSelect={props.onSelect} />}</For>
        </div>
      </Show>

      <Show when={paid().length}>
        <div class="mt-5 px-4">
          <button
            type="button"
            aria-expanded={paidOpen()}
            onClick={() => setPaidOpen((v) => !v)}
            class="text-[13px] font-bold text-[#15966A] dark:text-emerald-300 hover:underline"
          >
            ✓ Paid today · {paid().length} · {money(paidTotal())} {paidOpen() ? "▾" : "›"}
          </button>
          <Show when={paidOpen()}>
            <ul class="mt-2 rounded-2xl bg-white dark:bg-[#121729] border border-[#e3e5ee] dark:border-[#232a42] divide-y divide-[#eef0f5] dark:divide-[#232a42]">
              <For each={paid()}>{(r) => <PaidRow row={r} payers={props.payers} onUndo={props.onUndo} onSetPayer={props.onSetPayer} />}</For>
            </ul>
          </Show>
        </div>
      </Show>
    </div>
  );
}
