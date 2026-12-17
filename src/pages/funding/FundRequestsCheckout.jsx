import { createSignal, createMemo, createEffect, on, onMount, onCleanup, For, Show } from "solid-js";
import { Portal } from "solid-js/web";
import { useSearchParams } from "@solidjs/router";
import {
  fetchFundQueue,
  fetchFundAccounts,
  fetchFundPayers,
  fetchFundRequest,
  fetchMyPayer,
  saveMyPayer,
  claimWithSavedPayer,
  markPaidWithSavedPayer,
  undoFundRequestPaid,
  setTopupPayer,
  fundScope,
  setFundScope,
} from "../../services/fundRequests";
import { scopeKey, isSwitched } from "../../stores/cmScope";
import { refreshFundRequestsBadge } from "../../stores/fundRequestsBadge";
import { showNotice } from "../../components/common/NoticeToast";
import UndoToast, { showUndo } from "../../components/common/UndoToast";
import { errorMessage, loadErrorMessage } from "../../utils/apiErrors";
import PayingAsPill from "../../components/funding/PayingAsPill";
import CheckoutList from "../../components/funding/CheckoutList";
import CheckoutPanel from "../../components/funding/CheckoutPanel";
import { money, isNum, openedByMe, claimedByOther, EditModal, CancelModal, RaiseModal, BTN_PRIMARY, EYEBROW } from "../../components/funding/checkoutBits";
import AboutChip from "../../components/kb/AboutChip";

// ─── Fund requests: the two-pane checkout ─────────────────────────────────────
// (Approvals redesign; Alok picked version B on 15 Dec 2026.)
//
// "It should not restrict at the very first stage. Click Pay in Ads Manager,
// pay, come back and mark paid easily. Select one time who is paying, and all
// payments are marked under that person."
//
// Left: the open requests, most urgent first (the server's order). Right: the
// selected one with two steps. The "Paying as" pill at the top is the one
// place the payer is chosen; it is saved on the server and every Pay and Mark
// paid carries it. Pay in Ads Manager never asks anything: the Meta tab is
// opened synchronously inside the click (so pop-up blockers stay quiet), the
// claim goes up, and the tab is sent to the payment page. Mark paid is one
// click with a ten-second Undo.
//
// The queue is re-read every 30 s and on focus, because the server raises and
// closes requests on its own (Meta's top-up closes a request within about ten
// minutes whether or not anybody clicks Mark paid).
//
// The old FundRequests page is untouched; it renders instead of this one when
// the server has the redesign switched off (my-payer answers 404).

const QUEUE_POLL_MS = 30_000;
const NARROW = "(max-width: 1099px)";

const fetchKey = () => `${scopeKey()}|${fundScope() ?? "all"}`;

// Holding text for the tab opened before the claim answers. A text node, never
// HTML, so whatever the message says cannot become markup.
const holdTab = (w, text) => {
  try {
    const doc = w.document;
    doc.title = "Ads Manager";
    const p = doc.createElement("p");
    p.style.cssText = "font:15px system-ui,sans-serif;color:#333;margin:40px";
    p.textContent = text;
    doc.body.textContent = "";
    doc.body.appendChild(p);
  } catch {}
};

const inField = (el) => {
  const tag = el?.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el?.isContentEditable;
};

// The old top-up payer endpoint takes { paid_by_user_id } | { paid_by_name }.
const topupPayerBody = (p) => (p?.payer_id != null ? { paid_by_user_id: p.payer_id } : { paid_by_name: p?.payer_name || p?.display_name || "" });

export default function FundRequestsCheckout(props) {
  const [queue, setQueue] = createSignal(null);
  const [loadError, setLoadError] = createSignal(props.initialError ? loadErrorMessage(props.initialError) : null);
  const [cmId, setCmId] = createSignal("");
  const [cms, setCms] = createSignal([]);
  const [payers, setPayers] = createSignal(null);
  const [accounts, setAccounts] = createSignal([]);
  const [accountsLoading, setAccountsLoading] = createSignal(false);
  // The saved payer; the probe (withFallback) already read it.
  const [myPayer, setMyPayer] = createSignal(props.initial ?? null);
  const [askPayer, setAskPayer] = createSignal(null); // the one-time "Who is paying?" line
  const [selectedId, setSelectedId] = createSignal(null);
  const [removed, setRemoved] = createSignal(new Set()); // marked paid, gone until the next read
  const [conflicts, setConflicts] = createSignal({}); // id → "X is paying" message from a 409
  const [modal, setModal] = createSignal(null); // { kind: "edit"|"cancel"|"raise", row? }
  const [busy, setBusy] = createSignal(false);
  const [narrow, setNarrow] = createSignal(false);
  const [panelOpen, setPanelOpen] = createSignal(false);

  // ── reads ──────────────────────────────────────────────────────────────────
  let seq = 0;
  const loadQueue = async () => {
    const mine = ++seq;
    try {
      const res = await fetchFundQueue({ cmId: cmId() });
      if (mine !== seq) return;
      setQueue(res);
      setRemoved(new Set());
      setLoadError(null);
      if (res?.meta?.scope_toggle !== true && fundScope() != null && !isSwitched()) setFundScope(null);
      const list = res?.meta?.cms;
      if (Array.isArray(list) && list.length) {
        setCms(list.filter((m) => m?.id != null).map((m) => ({ id: m.id, label: `${m.name || `#${m.id}`} (${Number(m.open) || 0})` })));
      }
    } catch (err) {
      if (mine === seq) setLoadError(loadErrorMessage(err, "Couldn't load fund requests."));
    }
  };
  const loadAccounts = async () => {
    setAccountsLoading(true);
    try {
      setAccounts(await fetchFundAccounts());
    } catch (err) {
      console.warn("[fundRequests] accounts failed:", err?.message);
    } finally {
      setAccountsLoading(false);
    }
  };

  createEffect(on([fetchKey, cmId], () => loadQueue()));
  createEffect(on(fundScope, () => refreshFundRequestsBadge(), { defer: true }));
  createEffect(
    on(scopeKey, async () => {
      try {
        setPayers(await fetchFundPayers());
      } catch (err) {
        console.warn("[fundRequests] payers failed:", err?.message);
      }
      if (!props.initial) {
        try {
          setMyPayer(await fetchMyPayer());
        } catch (err) {
          console.warn("[fundRequests] my-payer failed:", err?.message);
        }
      }
    }),
  );

  onMount(() => {
    const tick = () => {
      if (!document.hidden) loadQueue();
    };
    const timer = setInterval(tick, QUEUE_POLL_MS);
    const onFocus = () => loadQueue();
    window.addEventListener("focus", onFocus);
    const mq = window.matchMedia(NARROW);
    const onMq = () => setNarrow(mq.matches);
    onMq();
    mq.addEventListener?.("change", onMq);
    document.addEventListener("keydown", onKey);
    onCleanup(() => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      mq.removeEventListener?.("change", onMq);
      document.removeEventListener("keydown", onKey);
    });
  });

  // ── derived ────────────────────────────────────────────────────────────────
  const meta = () => queue()?.meta || {};
  const open = createMemo(() => {
    const list = Array.isArray(queue()?.data?.open) ? queue().data.open : [];
    const gone = removed();
    return gone.size ? list.filter((r) => !gone.has(r.id)) : list;
  });
  const paidToday = () => (Array.isArray(queue()?.data?.closed_today) ? queue().data.closed_today : []).filter((r) => r.status === "paid");
  const selected = createMemo(() => open().find((r) => r.id === selectedId()) ?? null);
  const openedMine = () => open().filter((r) => openedByMe(r) && r.can_pay);
  // The headline figure is the server's sum of open asks in scope; the list
  // total is only a stand-in when the meta carries none.
  const waiting = () => {
    if (isNum(meta().asked_open_amount)) return money(meta().asked_open_amount);
    return money(open().reduce((s, r) => s + (isNum(r.amount_requested) ? Number(r.amount_requested) : 0), 0));
  };

  // The first item is selected when the page opens, and the selection follows
  // the list: when the selected row leaves, the next one takes its place.
  // Home's "Pay now" button arrives with ?account=<id> (the ad account's own id
  // or its Meta id): that account is picked once, the first time it is in the list.
  const [sp] = useSearchParams();
  let fromHomeApplied = false;
  createEffect(() => {
    const list = open();
    if (!list.length) return setSelectedId(null);
    const want = sp.account ? String(sp.account) : "";
    if (want && !fromHomeApplied) {
      const hit = list.find((r) => String(r.ad_account?.pk ?? "") === want || String(r.ad_account?.id ?? "") === want);
      if (hit) {
        fromHomeApplied = true;
        setSelectedId(hit.id);
        if (narrow()) setPanelOpen(true);
        return;
      }
    }
    if (!list.some((r) => r.id === selectedId())) setSelectedId(list[0].id);
  });

  const select = (id) => {
    setSelectedId(id);
    if (narrow()) setPanelOpen(true);
    document.querySelector(`[data-row-id="${id}"]`)?.scrollIntoView?.({ block: "nearest" });
  };
  const selectNextAfter = (id) => {
    const list = open();
    const i = list.findIndex((r) => r.id === id);
    const next = list[i + 1] ?? list[i - 1] ?? null;
    if (next) setSelectedId(next.id);
  };

  // ── the saved payer ────────────────────────────────────────────────────────
  const pickPayer = async (p) => {
    try {
      const saved = await saveMyPayer(p);
      setMyPayer(saved);
      showNotice(`Paying as ${saved?.display_name || p.display_name}`);
      const resolve = askResolve;
      askResolve = null;
      setAskPayer(null);
      resolve?.(saved);
    } catch (err) {
      showNotice(errorMessage(err, "Couldn't save who is paying."), "warn");
      const resolve = askResolve;
      askResolve = null;
      setAskPayer(null);
      resolve?.(null);
    }
  };
  let askResolve = null;
  // Mark paid with nothing saved yet: open the pill's picker ONCE with the line
  // "Who is paying? We'll remember it.", then carry on with the mark.
  const ensurePayer = () => {
    if (myPayer()) return Promise.resolve(myPayer());
    return new Promise((resolve) => {
      askResolve = resolve;
      setAskPayer("Who is paying? We'll remember it.");
    });
  };
  const cancelAsk = () => {
    const resolve = askResolve;
    askResolve = null;
    setAskPayer(null);
    resolve?.(null);
  };

  // ── Pay in Ads Manager ─────────────────────────────────────────────────────
  // Called straight from the click: the blank tab is opened before any await,
  // so the browser treats it as the user's own tab and not as a pop-up.
  const pay = (row, force = false) => {
    if (!row?.id) return;
    let w = window.open("", "_blank");
    if (w) {
      try {
        w.opener = null;
      } catch {}
      holdTab(w, "Opening Ads Manager…");
    }
    (async () => {
      try {
        const res = await claimWithSavedPayer(row.id, myPayer(), force);
        const url = res?.data?.pay_url;
        if (!url) {
          w?.close();
          showNotice("No payment link came back for this account.", "warn");
        } else if (w && !w.closed) w.location = url;
        else window.open(url, "_blank", "noopener");
        setConflicts((c) => {
          const n = { ...c };
          delete n[row.id];
          return n;
        });
        // Show the ✓ at once; the next read carries the server's own timestamp.
        patchRow(row.id, { opened_by_me_at: new Date().toISOString(), claimed_at: new Date().toISOString(), claim_payer: myPayer()?.display_name || row.claim_payer });
        loadQueue();
      } catch (err) {
        w?.close();
        if (!force && err?.status === 409 && err?.code === "already_claimed") {
          setConflicts((c) => ({ ...c, [row.id]: errorMessage(err, "Someone is already paying this.") }));
          loadQueue();
        } else {
          showNotice(errorMessage(err, "Couldn't start the payment."), "warn");
          if (err?.status === 409) loadQueue();
        }
      }
    })();
  };

  const patchRow = (id, patch) => {
    setQueue((q) => {
      if (!q?.data?.open) return q;
      return { ...q, data: { ...q.data, open: q.data.open.map((r) => (r.id === id ? { ...r, ...patch } : r)) } };
    });
  };

  // ── Mark paid ──────────────────────────────────────────────────────────────
  const markOne = async (row, payer, reference) => {
    const amount = isNum(row.amount_requested) ? Number(row.amount_requested) : row.amount_requested;
    await markPaidWithSavedPayer(row.id, { amount, payer, reference });
  };

  const undoIds = async (ids) => {
    let any = false;
    for (const id of ids) {
      try {
        await undoFundRequestPaid(id);
        any = true;
      } catch (err) {
        if (err?.status === 409 || err?.code === "cannot_undo") showNotice("Can't undo. Ask accounts to fix it.", "warn");
        else showNotice(errorMessage(err, "Couldn't undo that."), "warn");
      }
    }
    await loadQueue();
    refreshFundRequestsBadge();
    if (any && ids.length === 1) setSelectedId(ids[0]);
  };

  const markPaid = async (row, reference = "") => {
    if (!row?.id || busy()) return;
    const payer = await ensurePayer();
    if (!payer) return;
    setBusy(true);
    try {
      await markOne(row, payer, reference);
      selectNextAfter(row.id);
      setRemoved((s) => new Set([...s, row.id]));
      showUndo({
        message: `✓ ${row.ad_account?.name || "Request"} marked paid · ${money(row.amount_requested)} · ${payer.display_name || ""}`.trim(),
        onUndo: () => undoIds([row.id]),
      });
      refreshFundRequestsBadge();
      loadQueue();
    } catch (err) {
      showNotice(errorMessage(err, "Couldn't mark this paid."), "warn");
      if (err?.status === 409) loadQueue();
    } finally {
      setBusy(false);
    }
  };

  // Several at once: every row with my green ✓, the ask amounts, the saved
  // payer, and ONE Undo for the lot.
  const markAllOpened = async () => {
    const rows = openedMine();
    if (rows.length < 2 || busy()) return;
    const payer = await ensurePayer();
    if (!payer) return;
    setBusy(true);
    const done = [];
    let total = 0;
    try {
      for (const row of rows) {
        try {
          await markOne(row, payer, "");
          done.push(row.id);
          total += isNum(row.amount_requested) ? Number(row.amount_requested) : 0;
        } catch (err) {
          showNotice(`${row.ad_account?.name || "One request"}: ${errorMessage(err, "couldn't mark paid.")}`, "warn");
        }
      }
      if (done.length) {
        setRemoved((s) => new Set([...s, ...done]));
        showUndo({
          message: `✓ ${done.length} marked paid · ${money(total)} · ${payer.display_name || ""}`.trim(),
          onUndo: () => undoIds(done),
        });
      }
      refreshFundRequestsBadge();
      loadQueue();
    } finally {
      setBusy(false);
    }
  };

  // "Who paid? Set" in the Paid today list: the existing top-up payer endpoint
  // needs the top-up's id, which the closed row carries or the detail does.
  const setPaidPayer = async (row, payer) => {
    try {
      let topupId = row.topup_id ?? (Array.isArray(row.topups) ? row.topups[0]?.id : null);
      if (topupId == null) {
        const d = await fetchFundRequest(row.id);
        const t = (d?.topups || []).find((x) => x?.can_set !== false) ?? (d?.topups || [])[0];
        topupId = t?.id ?? null;
      }
      if (topupId == null) {
        showNotice("No Meta top-up is linked to this yet. Set the payer from Funds added once it lands.", "warn");
        return;
      }
      await setTopupPayer(topupId, topupPayerBody(payer));
      showNotice("Payer saved");
      loadQueue();
    } catch (err) {
      showNotice(errorMessage(err, "Couldn't save the payer."), "warn");
    }
  };

  // ── keyboard: ↑/↓ select, P = Pay, M = Mark paid ──────────────────────────
  const onKey = (e) => {
    if (modal() || askPayer() || inField(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    const list = open();
    if (!list.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const i = Math.max(0, list.findIndex((r) => r.id === selectedId()));
      const n = e.key === "ArrowDown" ? Math.min(list.length - 1, i + 1) : Math.max(0, i - 1);
      select(list[n].id);
    } else if (e.key === "p" || e.key === "P") {
      const row = selected();
      if (row?.can_claim && !claimedByOther(row)) pay(row, false);
    } else if (e.key === "m" || e.key === "M") {
      const row = selected();
      if (row?.can_pay) markPaid(row);
    }
  };

  const afterWrite = () => {
    setModal(null);
    loadQueue();
    refreshFundRequestsBadge();
    loadAccounts();
  };
  const openRaise = () => {
    setModal({ kind: "raise" });
    if (!accounts().length) loadAccounts();
  };

  const panel = () => (
    <CheckoutPanel
      row={selected()}
      myPayer={myPayer}
      conflict={conflicts()[selected()?.id]}
      busy={busy()}
      onPay={pay}
      onMark={markPaid}
      onEdit={(row) => setModal({ kind: "edit", row })}
      onCancel={(row) => setModal({ kind: "cancel", row })}
      reload={loadQueue}
      onClose={narrow() ? () => setPanelOpen(false) : undefined}
    />
  );

  return (
    <div class="font-sans min-h-screen bg-gray-50 dark:bg-gray-900 px-6 lg:px-14 pt-8 pb-16">
      <UndoToast />

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div class="flex flex-wrap items-end justify-between gap-4 mb-7">
        <div class="min-w-0">
          <p class={EYEBROW}>Fund requests</p>
          <div class="flex items-center gap-2 flex-wrap">
          <h1 class="mt-1.5 text-[34px] leading-[1.1] font-extrabold tracking-tight text-[#141826] dark:text-gray-50">
            Top-ups ·{" "}
            <span class="text-brand-crimson dark:text-brand-crimson-light tabular-nums">
              {queue() ? waiting() : "…"}
            </span>{" "}
            waiting
          </h1>
          <AboutChip />
        </div>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <Show when={cms().length}>
            <label class="relative">
              <span class="sr-only">Campaign manager</span>
              <select
                value={cmId()}
                onChange={(e) => setCmId(e.currentTarget.value)}
                class="appearance-none pl-3 pr-8 py-2 rounded-xl text-[13px] font-semibold bg-white dark:bg-[#121729] text-[#5d6478] dark:text-gray-300 border border-[#e3e5ee] dark:border-[#232a42] focus:outline-none focus:ring-2 focus:ring-[#990010]/20 cursor-pointer max-w-[220px]"
              >
                <option value="">All campaign managers</option>
                <For each={cms()}>{(m) => <option value={String(m.id)}>{m.label}</option>}</For>
              </select>
              <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-[#5d6478] dark:text-gray-400">▾</span>
            </label>
          </Show>
          <Show when={meta().can_raise_any}>
            <button type="button" class={`${BTN_PRIMARY} !py-2 !text-[13px]`} onClick={openRaise}>
              + Raise request
            </button>
          </Show>
          <PayingAsPill payer={myPayer} payers={payers} ask={askPayer()} onPick={pickPayer} onCancelAsk={cancelAsk} />
        </div>
      </div>

      <Show when={loadError()}>
        <div role="alert" class="mb-6 rounded-[18px] border border-[#F0C2C9] bg-[#FDF2F4] dark:border-red-900/50 dark:bg-red-950/25 px-5 py-4 text-sm text-[#8C1F2C] dark:text-red-200">
          {loadError()}
        </div>
      </Show>

      {/* ── Two panes; the panel is a slide-over below 1100px ──────────────── */}
      <Show when={queue() || loadError()} fallback={<p class="text-sm text-[#8f96ad] dark:text-gray-500">Loading the queue…</p>}>
        <div class="grid grid-cols-1 min-[1100px]:grid-cols-[470px_minmax(0,1fr)] gap-8 items-start">
          <CheckoutList
            rows={open()}
            selectedId={selectedId()}
            onSelect={select}
            paidToday={paidToday()}
            payers={payers}
            openedCount={openedMine().length}
            onMarkAll={markAllOpened}
            onUndo={(row) => undoIds([row.id])}
            onSetPayer={setPaidPayer}
            busy={busy()}
          />
          <Show when={!narrow()}>
            <Show
              when={selected()}
              fallback={
                <div class="rounded-[18px] bg-white dark:bg-[#121729] border border-[#e3e5ee] dark:border-[#232a42] px-10 py-16 text-center text-sm text-[#8f96ad] dark:text-gray-500">
                  {open().length ? "Pick an account on the left." : "No top-ups are waiting right now."}
                </div>
              }
            >
              {panel()}
            </Show>
          </Show>
        </div>
      </Show>

      <Show when={narrow() && panelOpen() && selected()}>
        <Portal>
          <div class="fixed inset-0 z-[85] bg-black/30" onClick={() => setPanelOpen(false)} />
          <aside class="fixed top-0 right-0 bottom-0 z-[86] w-full sm:w-[560px] overflow-y-auto bg-gray-50 dark:bg-gray-900 p-4 shadow-2xl">
            {panel()}
          </aside>
        </Portal>
      </Show>

      {/* Modals */}
      <Show when={modal()?.kind === "edit" && modal()}>
        {(m) => <EditModal row={m().row} onClose={() => setModal(null)} onDone={afterWrite} reload={loadQueue} />}
      </Show>
      <Show when={modal()?.kind === "cancel" && modal()}>
        {(m) => <CancelModal row={m().row} onClose={() => setModal(null)} onDone={afterWrite} reload={loadQueue} />}
      </Show>
      <Show when={modal()?.kind === "raise"}>
        <RaiseModal accounts={accounts} accountsLoading={accountsLoading} onClose={() => setModal(null)} onDone={afterWrite} reload={loadQueue} />
      </Show>
    </div>
  );
}
