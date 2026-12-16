import { createSignal, createEffect, on, onMount, onCleanup, For, Show } from "solid-js";
import { fetchFundRequest, updateFundRequest } from "../../services/fundRequests";
import { showNotice } from "../common/NoticeToast";
import { loadErrorMessage } from "../../utils/apiErrors";
import {
  money,
  fmtHours,
  fmtWhen,
  agoText,
  clientNames,
  joinList,
  priorityOf,
  openedByMe,
  claimedByOther,
  claimerName,
  isNum,
  reportError,
  EYEBROW,
  INPUT,
  BTN_DARK,
  BTN_GREEN,
  BTN_GHOST,
  LINK_GHOST,
} from "./checkoutBits";

// ─── Checkout: the right panel ────────────────────────────────────────────────
// The selected request, top to bottom: status line, account name, three stat
// tiles, the ask in very large type (tap to change), then the two steps —
//   1  Pay in Ads Manager ↗   (never blocks; opens Meta, claims with the saved payer)
//   2  Paid? Mark it done     (one click, the saved payer, Undo for ten seconds)
// — and an expandable "More" with everything the old table showed.

const EVENT_LABEL = {
  created: "Created",
  merged: "Ask merged in",
  amount_updated: "Amount updated",
  priority_changed: "Priority changed",
  note: "Note",
  paid_detected: "Paid (detected from Meta)",
  marked_paid: "Marked paid",
  paid_undone: "Mark paid undone",
  cancelled: "Cancelled",
  auto_closed: "Auto-closed",
};

function Tile(props) {
  return (
    <div class="rounded-2xl bg-[#f3f4f8] dark:bg-[#0f1424] px-5 py-4">
      <p class="text-xs font-semibold text-[#5d6478] dark:text-gray-400">{props.label}</p>
      <p class={`mt-1 text-[22px] leading-tight font-extrabold tabular-nums ${props.red ? "text-[#990010] dark:text-[#E4566A]" : "text-[#141826] dark:text-gray-50"}`}>
        {props.value}
      </p>
    </div>
  );
}

// The ask, editable in place. Same rule as Edit: a number above zero.
function AskAmount(props) {
  const [editing, setEditing] = createSignal(false);
  const [val, setVal] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  let input;
  const start = () => {
    if (!props.canEdit) return;
    setVal(isNum(props.amount) ? String(Number(props.amount)) : "");
    setEditing(true);
    queueMicrotask(() => {
      input?.focus();
      input?.select();
    });
  };
  const bad = () => !(isNum(val()) && Number(val()) > 0);
  const save = async () => {
    if (bad() || busy()) return;
    if (Number(val()) === Number(props.amount)) return setEditing(false);
    setBusy(true);
    try {
      await updateFundRequest(props.id, { amount: Number(val()) });
      showNotice("Ask updated");
      setEditing(false);
      props.onSaved();
    } catch (err) {
      reportError(err, "Couldn't change the ask.", props.reload);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <p class={EYEBROW}>Top up</p>
      <Show
        when={editing()}
        fallback={
          <button
            type="button"
            onClick={start}
            disabled={!props.canEdit}
            class="mt-1 block text-left text-[56px] leading-none font-extrabold tabular-nums tracking-tight text-[#141826] dark:text-gray-50 disabled:cursor-default rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-crimson/30"
            title={props.canEdit ? "Tap to change" : undefined}
          >
            {money(props.amount)}
          </button>
        }
      >
        <div class="mt-2 flex items-center gap-2 flex-wrap">
          <span class="text-[32px] font-extrabold text-[#141826] dark:text-gray-50">₹</span>
          <input
            ref={input}
            type="number"
            min="1"
            step="any"
            value={val()}
            onInput={(e) => setVal(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                save();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setEditing(false);
              }
            }}
            class={`${INPUT} !w-[200px] !text-[28px] !font-extrabold !py-1 tabular-nums`}
          />
          <button type="button" disabled={bad() || busy()} onClick={save} class={BTN_DARK}>
            {busy() ? "Saving…" : "Save"}
          </button>
          <button type="button" disabled={busy()} onClick={() => setEditing(false)} class={LINK_GHOST}>
            Cancel
          </button>
        </div>
        <Show when={val() !== "" && bad()}>
          <p class="mt-1 text-xs text-[#990010] dark:text-[#E4566A]">Enter an amount above zero.</p>
        </Show>
      </Show>
      <p class="mt-2 text-sm text-[#8f96ad] dark:text-gray-500">
        {props.canEdit ? "Suggested from budget and spend · tap to change" : "Suggested from budget and spend"}
      </p>
    </div>
  );
}

export default function CheckoutPanel(props) {
  const r = () => props.row || {};
  const [menu, setMenu] = createSignal(false);
  const [more, setMore] = createSignal(false);
  const [detail, setDetail] = createSignal(null);
  const [detailError, setDetailError] = createSignal(null);
  const [utrOpen, setUtrOpen] = createSignal(false);
  const [utr, setUtr] = createSignal("");

  const mine = () => openedByMe(r());
  const other = () => claimedByOther(r()) || !!props.conflict;
  const pr = () => priorityOf(r());
  const hoursZero = () => isNum(r().hours_left) && Number(r().hours_left) <= 0;
  const walletZero = () => isNum(r().wallet) && Number(r().wallet) <= 0;
  const payerName = () => props.myPayer?.()?.display_name || "";

  // A new selection starts clean: menu shut, More folded, the UTR box empty.
  createEffect(
    on(
      () => r().id,
      () => {
        setMenu(false);
        setMore(false);
        setDetail(null);
        setDetailError(null);
        setUtrOpen(false);
        setUtr("");
      },
    ),
  );

  // The event history is read only when More is opened, and again whenever
  // the row changes under it (a mark, an edit) while it is open.
  createEffect(
    on([more, () => r().id, () => r().updated_at ?? r().amount_requested], async ([open, id]) => {
      if (!open || id == null) return;
      try {
        setDetail(await fetchFundRequest(id));
        setDetailError(null);
      } catch (err) {
        setDetailError(loadErrorMessage(err, "Couldn't load the history."));
      }
    }),
  );

  onMount(() => {
    const onDoc = (e) => menu() && !e.target.closest?.("[data-panel-menu]") && setMenu(false);
    document.addEventListener("pointerdown", onDoc);
    onCleanup(() => document.removeEventListener("pointerdown", onDoc));
  });

  const menuItem = (label, fn, danger) => (
    <button
      type="button"
      onClick={() => {
        setMenu(false);
        fn();
      }}
      class={`w-full text-left px-3 py-2 text-sm font-semibold hover:bg-[#f3f4f8] dark:hover:bg-[#1a2138] ${
        danger ? "text-[#990010] dark:text-[#E4566A]" : "text-[#141826] dark:text-gray-100"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div class="rounded-[18px] bg-white dark:bg-[#121729] border border-[#e3e5ee] dark:border-[#232a42] shadow-[0_1px_2px_rgba(20,24,38,0.04),0_8px_24px_rgba(20,24,38,0.05)] px-6 py-6 lg:px-10 lg:py-9">
      {/* status line + ⋯ menu */}
      <div class="flex items-start justify-between gap-4">
        <p class={`flex items-center gap-2 text-xs font-bold uppercase tracking-wide ${pr().text}`}>
          <span class={`w-2 h-2 rounded-full ${pr().dot}`} aria-hidden="true" />
          {pr().status}
        </p>
        <div class="flex items-center gap-1 flex-none">
          <div class="relative" data-panel-menu>
            <button
              type="button"
              aria-label="More actions"
              aria-expanded={menu()}
              onClick={() => setMenu((v) => !v)}
              class="w-8 h-8 rounded-lg flex items-center justify-center text-[#5d6478] hover:text-[#141826] hover:bg-[#f3f4f8] dark:text-gray-400 dark:hover:text-gray-100 dark:hover:bg-[#1a2138]"
            >
              ⋯
            </button>
            <Show when={menu()}>
              <div class="absolute right-0 mt-1 w-44 rounded-xl border border-[#e3e5ee] dark:border-[#232a42] bg-white dark:bg-[#121729] shadow-xl py-1 z-30">
                <Show when={r().can_edit}>{menuItem("Edit", () => props.onEdit(r()))}</Show>
                <Show when={other() && r().can_claim}>{menuItem("Pay anyway", () => props.onPay(r(), true))}</Show>
                {menuItem("History", () => setMore(true))}
                <Show when={r().can_cancel}>{menuItem("Cancel request", () => props.onCancel(r()), true)}</Show>
              </div>
            </Show>
          </div>
          <Show when={props.onClose}>
            <button type="button" aria-label="Close" onClick={props.onClose} class="w-8 h-8 rounded-lg flex items-center justify-center text-[#5d6478] hover:text-[#141826] hover:bg-[#f3f4f8] dark:text-gray-400 dark:hover:bg-[#1a2138]">
              ✕
            </button>
          </Show>
        </div>
      </div>

      <h2 class="mt-2 text-[30px] leading-tight font-extrabold tracking-tight text-[#141826] dark:text-gray-50 break-words">
        {r().ad_account?.name || "—"}
      </h2>
      <p class="mt-1 text-sm text-[#5d6478] dark:text-gray-400 break-words">
        {[clientNames(r().clients), r().ad_account?.id].filter(Boolean).join(" · ") || "—"}
      </p>

      {/* three soft stat tiles */}
      <div class="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Tile label="Wallet" value={money(r().wallet)} red={walletZero()} />
        <Tile label="Budget / day" value={money(r().daily_budget)} />
        <Tile label="Hours left" value={fmtHours(r().hours_left)} red={hoursZero()} />
      </div>

      <div class="mt-7">
        <AskAmount id={r().id} amount={r().amount_requested} canEdit={!!r().can_edit} onSaved={props.reload} reload={props.reload} />
      </div>

      {/* step 1 */}
      <div class="mt-7 space-y-3">
        <div class="flex items-center gap-4 rounded-2xl border border-[#e3e5ee] dark:border-[#232a42] px-5 py-4">
          <span
            class={`w-9 h-9 rounded-full flex-none flex items-center justify-center text-sm font-extrabold ${
              mine()
                ? "bg-[#E9F7F1] text-[#15966A] dark:bg-emerald-900/40 dark:text-emerald-300"
                : other()
                  ? "bg-[#FBF3E2] text-[#B07A14] dark:bg-amber-900/30 dark:text-[#E9AE5C]"
                  : "bg-[#f3f4f8] text-[#141826] dark:bg-[#0f1424] dark:text-gray-100"
            }`}
          >
            {mine() ? "✓" : "1"}
          </span>
          <div class="min-w-0 flex-1">
            <Show
              when={!other()}
              fallback={
                <>
                  <p class="text-[15px] font-bold text-[#141826] dark:text-gray-50">
                    {claimerName(r())} is paying
                    <Show when={agoText(r().claimed_at)}> ({agoText(r().claimed_at)})</Show>
                  </p>
                  <p class="text-[13px] text-[#5d6478] dark:text-gray-400">{props.conflict || "Wait for them, or pay anyway if you know they haven't."}</p>
                </>
              }
            >
              <p class="text-[15px] font-bold text-[#141826] dark:text-gray-50">Pay in Ads Manager {mine() ? "" : "↗"}</p>
              <p class="text-[13px] text-[#5d6478] dark:text-gray-400">
                <Show when={mine()} fallback="Opens Meta's payment page in a new tab and tells the team you're on it.">
                  Opened {agoText(r().opened_by_me_at)}
                  <Show when={payerName() || r().claim_payer}> · others see "{(r().claim_payer || payerName()).split(" ")[0]} is paying"</Show>
                </Show>
              </p>
            </Show>
          </div>
          {/* "Open again" stays while my claim holds, whatever can_claim says now. */}
          <Show when={r().can_claim || mine()}>
            <Show
              when={!other()}
              fallback={
                <button type="button" onClick={() => props.onPay(r(), true)} class={BTN_GHOST}>
                  Pay anyway
                </button>
              }
            >
              <Show
                when={mine()}
                fallback={
                  <button type="button" onClick={() => props.onPay(r(), false)} class={BTN_DARK}>
                    Pay in Ads Manager ↗
                  </button>
                }
              >
                <button type="button" onClick={() => props.onPay(r(), false)} class={LINK_GHOST}>
                  Open again ↗
                </button>
              </Show>
            </Show>
          </Show>
        </div>

        {/* step 2: only for people the server lets mark paid */}
        <Show when={r().can_pay}>
          <div
            class={`rounded-2xl border px-5 py-4 transition-colors ${
              mine()
                ? "bg-[#E9F7F1]/60 border-[#C6EBDB] dark:bg-emerald-900/15 dark:border-emerald-900/50"
                : "border-[#e3e5ee] dark:border-[#232a42]"
            }`}
          >
            <div class="flex items-center gap-4">
              <span class={`w-9 h-9 rounded-full flex-none flex items-center justify-center text-sm font-extrabold ${mine() ? "bg-[#15966A] text-white" : "bg-[#f3f4f8] text-[#141826] dark:bg-[#0f1424] dark:text-gray-100"}`}>
                2
              </span>
              <div class="min-w-0 flex-1">
                <p class="text-[15px] font-bold text-[#141826] dark:text-gray-50">Paid? Mark it done</p>
                <p class="text-[13px] text-[#5d6478] dark:text-gray-400">
                  <Show when={payerName()} fallback="Pick who is paying once; we'll remember it. Meta will also confirm it on its own.">
                    Saved as paid by {payerName()}. Meta will also confirm it on its own.
                  </Show>
                </p>
              </div>
              <button type="button" disabled={props.busy} onClick={() => props.onMark(r(), utr().trim())} class={BTN_GREEN}>
                {props.busy ? "Saving…" : `✓ Mark ${money(r().amount_requested)} paid`}
              </button>
            </div>
            <div class="mt-2 pl-[52px]">
              <Show
                when={utrOpen()}
                fallback={
                  <button type="button" onClick={() => setUtrOpen(true)} class="text-xs font-semibold text-[#5d6478] hover:text-[#141826] dark:text-gray-400 dark:hover:text-gray-100">
                    Add UTR
                  </button>
                }
              >
                <input
                  type="text"
                  class={`${INPUT} !w-[260px] !py-1.5 !text-xs`}
                  placeholder="UTR / reference (optional)"
                  value={utr()}
                  onInput={(e) => setUtr(e.currentTarget.value)}
                  autofocus
                />
              </Show>
            </div>
          </div>
        </Show>
      </div>

      {/* More: everything the old table showed */}
      <div class="mt-6">
        <button
          type="button"
          aria-expanded={more()}
          onClick={() => setMore((v) => !v)}
          class="text-sm font-semibold text-[#5d6478] hover:text-[#141826] dark:text-gray-400 dark:hover:text-gray-100"
        >
          {more() ? "Less ▴" : "More ▾"}
        </button>
        <Show when={more()}>
          <dl class="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4 text-sm">
            <div>
              <dt class={EYEBROW}>Spent today</dt>
              <dd class="mt-1 text-[#141826] dark:text-gray-100 tabular-nums">{money(r().spent_today)}</dd>
            </div>
            <div>
              <dt class={EYEBROW}>Raised by</dt>
              <dd class="mt-1 text-[#141826] dark:text-gray-100">
                {r().requested_by || "—"}
                <Show when={r().created_at}>
                  <span class="block text-xs text-[#8f96ad]">{fmtWhen(r().created_at)}</span>
                </Show>
              </dd>
            </div>
            <div>
              <dt class={EYEBROW}>Campaign managers</dt>
              <dd class="mt-1 text-[#141826] dark:text-gray-100 break-words">{joinList(r().campaign_managers) || "—"}</dd>
            </div>
            <div>
              <dt class={EYEBROW}>Loaded since request</dt>
              <dd class="mt-1 text-[#141826] dark:text-gray-100 tabular-nums">{money(r().loaded_since_request)}</dd>
            </div>
            <div>
              <dt class={EYEBROW}>Budget incl. GST</dt>
              <dd class="mt-1 text-[#141826] dark:text-gray-100 tabular-nums">{money(r().daily_budget_inc_gst)}</dd>
            </div>
            <div>
              <dt class={EYEBROW}>Wallet updated</dt>
              <dd class="mt-1 text-[#141826] dark:text-gray-100">{r().wallet_synced_at ? agoText(r().wallet_synced_at) : "—"}</dd>
            </div>
          </dl>
          <Show when={r().note}>
            <div class="mt-4">
              <p class={EYEBROW}>Note</p>
              <p class="mt-1 text-sm whitespace-pre-line text-[#141826] dark:text-gray-200">{r().note}</p>
            </div>
          </Show>
          <div class="mt-5">
            <p class={EYEBROW}>History</p>
            <Show when={detailError()}>
              <p class="mt-1 text-xs text-[#990010] dark:text-[#E4566A]">{detailError()}</p>
            </Show>
            <Show when={detail()} fallback={<Show when={!detailError()}><p class="mt-1 text-sm text-[#8f96ad]">Loading…</p></Show>}>
              <Show when={(detail().events || []).length} fallback={<p class="mt-1 text-sm text-[#8f96ad]">No events.</p>}>
                <ol class="mt-2 relative border-l border-[#e3e5ee] dark:border-[#2a3350] ml-1.5 space-y-3">
                  <For each={detail().events}>
                    {(ev) => (
                      <li class="pl-4 relative">
                        <span class="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full bg-[#990010]" />
                        <p class="text-sm font-semibold text-[#141826] dark:text-gray-100">{EVENT_LABEL[ev.kind] ?? ev.kind}</p>
                        <p class="text-xs text-[#8f96ad]">
                          {ev.by || "System"} · {fmtWhen(ev.at)}
                        </p>
                      </li>
                    )}
                  </For>
                </ol>
              </Show>
            </Show>
          </div>
        </Show>
      </div>
    </div>
  );
}
