import { createSignal, createEffect, on, onMount, onCleanup, For, Show } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import {
  fetchBudgetControlLog,
  undoAdjustment,
  applyAdjustment,
  runBudgetControl,
  KIND_LABEL,
  RESULT_LABEL,
  rupees,
  clock24,
  whenText,
  isNum,
} from "../../services/budgetControl";
import { fetchFundQueue } from "../../services/fundRequests";
import { fetchAllowedBudgetClients } from "../../services/allowedBudget";
import { currentRole } from "../../components/crm/ui";
import { showNotice } from "../../components/common/NoticeToast";
import { errorMessage, loadErrorMessage } from "../../utils/apiErrors";
import AboutChip from "../../components/kb/AboutChip";

// ─── Automation ▸ Budget control: the log (Step 2g) ──────────────────────────
// Every change the hourly job made, or would have made in a test run, newest
// first: time, client, account, campaign, before → after, why, who and the
// result. An admin can undo a change for 24 hours, apply a suggested change by
// hand (a switched-off account, or today's test-run rows) and run the job once
// now. A campaign manager sees only their own clients; Apply shows for them
// where the server says can_apply.
//
// EVERY FIGURE IS THE SERVER'S: the mode, the times, the budgets, the why line
// and the result are printed as sent. Nothing is recomputed here. Same v3 style
// as the Budget Guard risk board and the Fund requests checkout: eyebrow, one
// big headline, white space, cards rather than a dense table.

const REFRESH_MS = 60_000;
const PAGE_SIZE = 25;
const KINDS = ["", "overspend", "funds", "restore", "undo", "apply"];

// ── palette (same tokens as the 2d/2e screens) ────────────────────────────────
const EYEBROW = "text-[11px] font-bold uppercase tracking-[0.12em] text-brand-grey dark:text-gray-500";
const INK = "text-brand-ink dark:text-gray-50";
const MUTED = "text-brand-mute dark:text-gray-400";
const FAINT = "text-brand-grey dark:text-gray-500";
const GRADIENT_TEXT =
  "text-brand-crimson dark:text-brand-crimson-light";
const CARD =
  "rounded-[18px] border bg-white dark:bg-[#121729] border-brand-line dark:border-[#232a42] " +
  "shadow-[0_1px_2px_rgba(20,24,38,0.04),0_6px_18px_rgba(20,24,38,0.04)]";
const CARD_AMBER =
  "rounded-[18px] border bg-[#FBF3E2] dark:bg-yellow-900/20 border-status-amber-light/60 dark:border-yellow-700/60";
const CARD_GREY = "rounded-[18px] border bg-[#f3f4f8] dark:bg-brand-navy border-brand-line dark:border-[#232a42]";
const CARD_RED = "rounded-[18px] border border-[#F0C2C9] bg-[#FDF2F4] dark:border-red-900/50 dark:bg-red-950/25";
const BTN_DARK =
  "inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-brand-ink hover:bg-[#1f2740] dark:bg-gray-50 dark:text-brand-ink dark:hover:bg-white disabled:opacity-50 transition-colors";
const BTN_GHOST =
  "inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold border border-brand-line dark:border-[#2a3350] text-brand-ink dark:text-gray-100 bg-white dark:bg-transparent hover:bg-[#f3f4f8] dark:hover:bg-[#1a2138] disabled:opacity-50 transition-colors";
const BTN_GRADIENT =
  "inline-flex items-center justify-center gap-1 px-4 py-2.5 rounded-xl text-sm font-bold text-white " +
  "bg-brand-crimson hover:bg-brand-crimson-dark shadow-[0_8px_18px_-10px_rgba(153,0,16,.9)] disabled:opacity-50 transition whitespace-nowrap";
const LINK_GHOST =
  "inline-flex items-center gap-1 text-sm font-semibold text-brand-mute hover:text-brand-ink dark:text-gray-400 dark:hover:text-gray-100 disabled:opacity-50 transition-colors";
const SELECT =
  "appearance-none pl-4 pr-9 py-2.5 rounded-xl text-sm font-bold bg-white dark:bg-[#121729] text-brand-ink dark:text-gray-100 border border-brand-line dark:border-[#232a42] shadow-[0_1px_2px_rgba(20,24,38,0.05)] focus:outline-none focus:ring-2 focus:ring-brand-crimson/20 cursor-pointer max-w-[240px] truncate";

const KIND_TONE = {
  overspend: "bg-brand-crimson-tint text-brand-crimson dark:bg-red-900/30 dark:text-red-300",
  funds: "bg-[#FBF3E2] text-status-amber dark:bg-amber-900/30 dark:text-amber-300",
  restore: "bg-[#E9F7F1] text-status-green dark:bg-green-900/30 dark:text-green-300",
  undo: "bg-[#EEF2F7] text-brand-ink dark:bg-[#1A2B45] dark:text-[#A9C1E0]",
  apply: "bg-[#EEF2F7] text-brand-ink dark:bg-[#1A2B45] dark:text-[#A9C1E0]",
};
const RESULT_TONE = {
  done: "text-status-green dark:text-emerald-300",
  dry_run: "text-status-amber dark:text-status-amber-light",
  blocked: "text-status-amber dark:text-status-amber-light",
  failed: "text-brand-crimson dark:text-brand-crimson-light",
  skipped: "text-brand-grey dark:text-gray-500",
};
const MODE_WORD = { off: "Switched off", dry_run: "Test run: nothing was changed", live: "Live" };

const text = (v) => (v == null ? "" : String(v));
const Pill = (props) => (
  <span class={`inline-flex items-center px-2 py-0.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap ${props.cls}`}>
    {props.children}
  </span>
);

// "₹1,200 → ₹900" / "active → paused" / "₹1,200 → paused" in one line.
const changeText = (r) => {
  const parts = [];
  const b = isNum(r.before_budget) ? rupees(r.before_budget) : null;
  const a = isNum(r.after_budget) ? rupees(r.after_budget) : null;
  if (b || a) parts.push(`${b ?? "—"} → ${a ?? "—"}`);
  if (r.before_status && r.after_status && r.before_status !== r.after_status) {
    parts.push(`${r.before_status} → ${r.after_status}`);
  }
  return parts.join(" · ");
};

// ── one change ────────────────────────────────────────────────────────────────
function ChangeRow(props) {
  const r = () => props.row;
  const [confirming, setConfirming] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const adsets = () => (Array.isArray(r().adsets) ? r().adsets : []);
  const failed = () => r().result === "failed";
  const isUndoRow = () => r().kind === "undo";

  const undo = async () => {
    setBusy(true);
    try {
      const d = await undoAdjustment(r().id);
      showNotice(`${text(r().campaign_name) || "The campaign"} is back to ${rupees(r().before_budget)}${r().before_status ? ` and ${r().before_status}` : ""}.`);
      setConfirming(false);
      props.onChanged(d?.row);
    } catch (err) {
      if (err?.status === 409 && (err?.code === "too_late" || /too_late/.test(text(err?.message)))) {
        showNotice("Too late: a change can be undone for 24 hours only.", "warn");
      } else if (err?.status === 409) {
        showNotice("This was already undone.", "warn");
      } else {
        showNotice(errorMessage(err, "The undo didn't go through."), "warn");
      }
      if (err?.status === 409) props.onChanged();
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    setBusy(true);
    try {
      const d = await applyAdjustment(r().id);
      showNotice(`Applied: ${text(r().campaign_name) || "the campaign"} ${changeText(r()) || "changed"}.`);
      props.onChanged(d?.row);
    } catch (err) {
      showNotice(errorMessage(err, "Couldn't apply this change."), "warn");
      if (err?.status === 409) props.onChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <article class={`${failed() ? CARD_RED : CARD} px-5 py-4`}>
      <div class="flex flex-wrap items-start gap-x-5 gap-y-3">
        {/* when · what · result */}
        <div class="w-[120px] flex-none">
          <p class={`text-[13px] font-semibold tabular-nums ${INK}`}>{whenText(r().at) || "—"}</p>
          <p class="mt-1.5 flex flex-col items-start gap-1">
            <Pill cls={KIND_TONE[r().kind] ?? KIND_TONE.apply}>{KIND_LABEL[r().kind] ?? text(r().kind)}</Pill>
            <span class={`text-xs font-bold ${RESULT_TONE[r().result] ?? FAINT}`}>{RESULT_LABEL[r().result] ?? text(r().result)}</span>
          </p>
        </div>

        {/* client · account · campaign · before → after · why · who */}
        <div class="min-w-0 flex-1">
          <p class={`text-[15px] font-bold leading-snug break-words ${INK}`}>
            {text(r().client) || "—"}
            <Show when={text(r().account)}>
              <span class={`font-semibold ${MUTED}`}> · {r().account}</span>
            </Show>
          </p>
          <p class={`mt-0.5 text-sm break-words ${MUTED}`}>{text(r().campaign_name) || (r().campaign_id != null ? `Campaign ${r().campaign_id}` : "")}</p>
          <Show when={changeText(r())}>
            <p class={`mt-2 text-[17px] font-extrabold tabular-nums tracking-tight ${INK}`}>{changeText(r())}</p>
          </Show>
          <Show when={adsets().length}>
            <ul class={`mt-1 text-xs ${FAINT} space-y-0.5`}>
              <For each={adsets()}>
                {(a) => (
                  <li>
                    Ad set {text(a.id)}: {rupees(a.before)} → {rupees(a.after)}
                  </li>
                )}
              </For>
            </ul>
          </Show>
          <Show when={text(r().why)}>
            <p class={`mt-2 text-sm leading-relaxed break-words ${INK}`}>{r().why}</p>
          </Show>
          <p class={`mt-1 text-xs ${FAINT}`}>
            by {text(r().who) || "Budget control"}
            <Show when={r().run_id}> · run {r().run_id}</Show>
            <Show when={r().undone_at}> · undone {whenText(r().undone_at)}</Show>
            <Show when={r().restored_at}> · restored {whenText(r().restored_at)}</Show>
          </p>
          <Show when={failed() && text(r().error)}>
            <p class="mt-2 text-sm font-semibold text-brand-crimson dark:text-brand-crimson-light break-words">Meta said: {r().error}</p>
          </Show>
          <Show when={!failed() && text(r().error)}>
            <p class={`mt-1 text-xs ${MUTED} break-words`}>{r().error}</p>
          </Show>
        </div>

        {/* actions */}
        <div class="flex-none flex flex-col items-end gap-2">
          <Show when={props.isAdmin && r().can_undo && !isUndoRow()}>
            <button type="button" disabled={busy()} onClick={() => setConfirming((v) => !v)} class={BTN_GHOST}>
              Undo
            </button>
          </Show>
          <Show when={isUndoRow()}>
            <span class={`text-xs font-semibold ${FAINT}`}>Undo of an undo isn't offered</span>
          </Show>
          <Show when={r().can_apply}>
            <button type="button" disabled={busy()} onClick={apply} class={BTN_DARK}>
              {busy() && !confirming() ? "Applying…" : "Apply"}
            </button>
          </Show>
        </div>
      </div>

      <Show when={confirming()}>
        <div class="mt-3 rounded-xl border border-brand-line dark:border-[#2a3350] bg-[#f8f9fb] dark:bg-brand-navy p-3">
          <p class={EYEBROW}>Undo this change?</p>
          <p class={`mt-1 text-sm ${INK}`}>
            {text(r().campaign_name) || "The campaign"} goes back to {rupees(r().before_budget)}
            {r().before_status ? ` and ${r().before_status}` : ""} on Meta.{" "}
            {r().kind === "overspend"
              ? "The client is skipped for the rest of today, so the next run doesn't cut it again."
              : r().kind === "funds"
                ? "The account is skipped for the rest of today."
                : ""}
          </p>
          <div class="mt-2 flex items-center gap-3">
            <button type="button" disabled={busy()} onClick={undo} class={BTN_DARK}>
              {busy() ? "Undoing…" : "Yes, undo it"}
            </button>
            <button type="button" disabled={busy()} onClick={() => setConfirming(false)} class={LINK_GHOST}>
              Cancel
            </button>
          </div>
        </div>
      </Show>
    </article>
  );
}

// ── the Run now summary ───────────────────────────────────────────────────────
function RunSummary(props) {
  const s = () => props.summary;
  const o = () => s().overspend ?? {};
  const f = () => s().funds ?? {};
  const skipped = () => (Array.isArray(s().skipped) ? s().skipped : []);
  return (
    <div class={`${CARD} px-5 py-4 mb-6`}>
      <div class="flex items-start justify-between gap-3">
        <p class={EYEBROW}>
          Run {text(s().run_id)} · {text(s().mode)}
          <Show when={s().mode === "dry_run"}> · nothing was changed</Show>
        </p>
        <button type="button" onClick={props.onClose} class={LINK_GHOST} aria-label="Close summary">✕</button>
      </div>
      <div class="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <p class={`text-[26px] leading-none font-extrabold tabular-nums ${INK}`}>{text(o().clients ?? 0)}</p>
          <p class={`mt-1 text-sm font-semibold ${MUTED}`}>{Number(o().clients) === 1 ? "client" : "clients"} cut</p>
          <p class={`mt-0.5 text-xs ${FAINT}`}>
            {text(o().campaigns ?? 0)} campaigns · {rupees(o().rupees_cut)} cut · {text(o().paused ?? 0)} paused
            <Show when={Number(o().could_not) > 0}> · {o().could_not} could not be fixed</Show>
          </p>
        </div>
        <div>
          <p class={`text-[26px] leading-none font-extrabold tabular-nums ${INK}`}>{text(f().accounts ?? 0)}</p>
          <p class={`mt-1 text-sm font-semibold ${MUTED}`}>{Number(f().accounts) === 1 ? "account" : "accounts"} stretched</p>
          <p class={`mt-0.5 text-xs ${FAINT}`}>
            {text(f().campaigns ?? 0)} campaigns · {rupees(f().rupees_topup)} to top up · {text(f().paused ?? 0)} paused
          </p>
        </div>
        <div>
          <p class={`text-[26px] leading-none font-extrabold tabular-nums ${INK}`}>{text(s().restore?.campaigns ?? 0)}</p>
          <p class={`mt-1 text-sm font-semibold ${MUTED}`}>campaigns restored</p>
        </div>
      </div>
      <Show when={skipped().length}>
        <p class={`mt-3 text-xs font-bold ${FAINT}`}>Skipped</p>
        <ul class={`mt-1 text-xs ${MUTED} space-y-0.5 max-h-32 overflow-y-auto`}>
          <For each={skipped()}>{(k) => <li>{text(k.what)} — {text(k.why)}</li>}</For>
        </ul>
      </Show>
    </div>
  );
}

// ── the page ──────────────────────────────────────────────────────────────────
export default function BudgetControlPage() {
  const [sp, setSp] = useSearchParams();
  const role = currentRole();
  const isAdmin = role === "admin";
  const canFilterCm = role === "admin" || role === "coordination";

  const [kind, setKind] = createSignal("");
  // Home's "Overspends this month" card lands here with ?cm=<id>.
  const [cm, setCm] = createSignal(sp.cm ? String(sp.cm) : "");
  const [clientId, setClientId] = createSignal("");
  const [page, setPage] = createSignal(1);
  const [cms, setCms] = createSignal([]);
  const [clients, setClients] = createSignal([]);
  const [data, setData] = createSignal(null);
  const [error, setError] = createSignal(null);
  const [loading, setLoading] = createSignal(false);
  const [running, setRunning] = createSignal(false);
  const [summary, setSummary] = createSignal(null);

  let seq = 0;
  const load = async () => {
    const mine = ++seq;
    setLoading(true);
    try {
      const d = await fetchBudgetControlLog({ page: page(), pageSize: PAGE_SIZE, kind: kind(), cm: cm(), clientId: clientId() });
      if (mine !== seq) return;
      setData(d);
      setError(null);
    } catch (err) {
      if (mine === seq) setError(loadErrorMessage(err, "Couldn't load the budget control log."));
    } finally {
      if (mine === seq) setLoading(false);
    }
  };

  // The CM list is the one Home and the Fund requests checkout use (meta.cms of
  // the fund queue); the client list is the Allowed budget page's (already
  // scoped to the person's own clients for a CM).
  const loadFilters = async () => {
    if (canFilterCm) {
      try {
        const res = await fetchFundQueue();
        const list = res?.meta?.cms;
        if (Array.isArray(list)) setCms(list.filter((m) => m?.id != null).map((m) => ({ id: m.id, name: m.name || `#${m.id}` })));
      } catch {
        /* no CM filter, nothing else lost */
      }
    }
    try {
      const res = await fetchAllowedBudgetClients({ includeInactive: true });
      const rows = Array.isArray(res?.data) ? res.data : [];
      setClients(
        rows
          .filter((c) => c?.client_id != null)
          .map((c) => ({ id: c.client_id, name: c.name || `#${c.client_id}` }))
          .sort((a, b) => String(a.name).localeCompare(String(b.name))),
      );
    } catch {
      /* no client filter, nothing else lost */
    }
  };

  createEffect(on([kind, cm, clientId], () => { setPage(1); load(); }, { defer: true }));
  createEffect(on(page, () => load(), { defer: true }));
  // Keep ?cm= in the address so the filter survives a refresh and a shared link.
  createEffect(on(cm, (v) => setSp({ cm: v || undefined }), { defer: true }));

  onMount(() => {
    load();
    loadFilters();
    const t = setInterval(() => {
      if (!document.hidden) load();
    }, REFRESH_MS);
    onCleanup(() => clearInterval(t));
  });

  const d = () => data() ?? {};
  const rows = () => (Array.isArray(d().rows) ? d().rows : []);
  const total = () => Number(d().total) || 0;
  const pageSize = () => Number(d().page_size) || PAGE_SIZE;
  const pages = () => Math.max(1, Math.ceil(total() / pageSize()));
  const mode = () => text(d().mode) || (data() ? "off" : "");
  const lastRun = () => clock24(d().last_run_at);

  const runNow = async () => {
    if (running()) return;
    setRunning(true);
    try {
      const s = await runBudgetControl();
      setSummary(s);
      showNotice(s?.mode === "dry_run" ? "Test run finished. Nothing was changed." : "Run finished.");
      setPage(1);
      load();
    } catch (err) {
      showNotice(errorMessage(err, "The run didn't start."), "warn");
    } finally {
      setRunning(false);
    }
  };

  // A row Undo/Apply gave back replaces the one on screen until the next read.
  const replaceRow = (row) => {
    if (row?.id == null) return load();
    setData((old) => (old ? { ...old, rows: old.rows.map((r) => (r.id === row.id ? row : r)) } : old));
    load();
  };

  return (
    <div class="font-sans min-h-screen bg-gray-50 dark:bg-gray-900 px-6 lg:px-14 pt-8 pb-16">
      {/* ── Header ────────────────────────────────────────────────────────── */}
      <div class="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div class="min-w-0">
          <p class={EYEBROW}>
            Automation · Budget control
            <Show when={d().next_run_at}> · next run {clock24(d().next_run_at)}</Show>
          </p>
          <div class="flex items-center gap-2 flex-wrap">
          <h1 class={`mt-1.5 text-[34px] leading-[1.1] font-extrabold tracking-tight ${INK}`}>
            Budget control
            <Show when={mode()}>
              {" · "}
              <span class={GRADIENT_TEXT}>{mode()}</span>
            </Show>
            <Show when={data()}>
              {" · "}
              <span class={MUTED}>{lastRun() ? `last run ${lastRun()}` : "not run yet"}</span>
            </Show>
          </h1>
          <AboutChip />
        </div>
          <p class={`mt-2 text-[15px] ${MUTED}`}>
            Every change the hourly job made, newest first. Overspend cuts come back only through an approved budget request or an admin's undo; funds stretches come back on their own once the top-up lands.
          </p>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <Show when={isAdmin}>
            <button type="button" disabled={running() || mode() === "off"} onClick={runNow} class={BTN_GRADIENT}
              title={mode() === "off" ? "Switched off on this server (BUDGET_CONTROL_MODE=off)." : "Run the hourly job once now. It respects the mode."}>
              {running() ? "Running…" : "Run now"}
            </button>
          </Show>
          <button type="button" disabled={loading()} onClick={load} class={`${LINK_GHOST} px-2 py-2.5`}>
            {loading() ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {/* ── Mode banner ───────────────────────────────────────────────────── */}
      <Show when={data() && mode() !== "live"}>
        <div class={`${mode() === "off" ? CARD_GREY : CARD_AMBER} px-5 py-3 mb-6 flex items-center gap-3`}>
          <span class={`w-2 h-2 rounded-full flex-none ${mode() === "off" ? "bg-brand-grey" : "bg-status-amber-light"}`} aria-hidden="true" />
          <p class={`text-sm font-bold ${INK}`}>
            {MODE_WORD[mode()] ?? mode()}
            <span class={`font-semibold ${MUTED}`}>
              {mode() === "off"
                ? " · The job is not running. The rows below are history."
                : " · Each row says what the job would have done. No Meta writes, no tasks."}
            </span>
          </p>
        </div>
      </Show>
      <Show when={data() && mode() === "live" && d().writes_enabled === false}>
        <div class={`${CARD_AMBER} px-5 py-3 mb-6 flex items-center gap-3`}>
          <span class="w-2 h-2 rounded-full flex-none bg-status-amber-light" aria-hidden="true" />
          <p class={`text-sm font-bold ${INK}`}>
            Meta changes are switched off on this server
            <span class={`font-semibold ${MUTED}`}> · every change is logged as blocked until META_WRITES_ENABLED is on.</span>
          </p>
        </div>
      </Show>

      <Show when={summary()}>
        <RunSummary summary={summary()} onClose={() => setSummary(null)} />
      </Show>

      {/* ── Filters ───────────────────────────────────────────────────────── */}
      <div class="flex flex-wrap items-center gap-2 mb-5">
        <div class="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#121729] border border-brand-line dark:border-[#232a42]">
          <For each={KINDS}>
            {(k) => (
              <button
                type="button"
                onClick={() => setKind(k)}
                class={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                  kind() === k
                    ? "bg-brand-ink text-white dark:bg-gray-50 dark:text-brand-ink"
                    : "text-brand-mute dark:text-gray-400 hover:text-brand-ink dark:hover:text-gray-100"
                }`}
              >
                {k ? KIND_LABEL[k] : "All"}
              </button>
            )}
          </For>
        </div>
        <Show when={canFilterCm && cms().length}>
          <label class="relative">
            <span class="sr-only">Campaign manager</span>
            <select value={cm()} onChange={(e) => setCm(e.currentTarget.value)} class={SELECT}>
              <option value="">All CMs</option>
              <For each={cms()}>{(m) => <option value={String(m.id)}>{m.name}</option>}</For>
            </select>
            <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-brand-mute dark:text-gray-400">▾</span>
          </label>
        </Show>
        <Show when={clients().length}>
          <label class="relative">
            <span class="sr-only">Client</span>
            <select value={clientId()} onChange={(e) => setClientId(e.currentTarget.value)} class={SELECT}>
              <option value="">All clients</option>
              <For each={clients()}>{(c) => <option value={String(c.id)}>{c.name}</option>}</For>
            </select>
            <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-brand-mute dark:text-gray-400">▾</span>
          </label>
        </Show>
        <Show when={data()}>
          <span class={`ml-auto text-sm ${FAINT} tabular-nums`}>
            {total() ? `${(page() - 1) * pageSize() + 1}–${Math.min(page() * pageSize(), total())} of ${total()}` : "0 changes"}
          </span>
        </Show>
      </div>

      {/* A failed read is said out loud: an empty log here would mean "nothing
          happened", and that is the one thing a failed request must not say. */}
      <Show when={error()}>
        <div role="alert" class={`${CARD_RED} px-5 py-4 mb-6 text-sm text-[#8C1F2C] dark:text-red-200`}>{error()}</div>
      </Show>

      <Show when={data()} fallback={<Show when={!error()}><p class={`text-sm ${FAINT}`}>Loading the log…</p></Show>}>
        <Show
          when={rows().length}
          fallback={
            <div class={`${CARD} px-5 py-6 text-sm ${MUTED}`}>
              <span class="text-status-green dark:text-emerald-300 font-bold">✓</span>{" "}
              {kind() || cm() || clientId()
                ? "No changes match these filters."
                : mode() === "dry_run"
                  ? "Nothing to change yet. When a client runs over its allowed budget, or an account's balance won't last until the top-up, a Test run row appears here within the hour."
                  : "Nothing has been changed yet."}
            </div>
          }
        >
          <div class="space-y-3">
            <For each={rows()}>{(row) => <ChangeRow row={row} isAdmin={isAdmin} onChanged={replaceRow} />}</For>
          </div>
          <Show when={pages() > 1}>
            <div class="mt-6 flex items-center justify-between gap-3">
              <button type="button" disabled={page() <= 1 || loading()} onClick={() => setPage(page() - 1)} class={BTN_GHOST}>
                ‹ Newer
              </button>
              <span class={`text-sm ${FAINT} tabular-nums`}>Page {page()} of {pages()}</span>
              <button type="button" disabled={page() >= pages() || loading()} onClick={() => setPage(page() + 1)} class={BTN_GHOST}>
                Older ›
              </button>
            </div>
          </Show>
        </Show>
      </Show>
    </div>
  );
}
