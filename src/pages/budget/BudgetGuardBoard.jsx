import { createSignal, createEffect, on, onMount, onCleanup, For, Show } from "solid-js";
import { useNavigate, useSearchParams, A } from "@solidjs/router";
import {
  fetchBudgetGuardWatch,
  approveBudgetGuardEntry,
  rejectBudgetGuardEntry,
  pauseWatchCampaign,
  raiseWatchLimit,
  REASON_CHIPS,
  fmtClock,
} from "../../services/budgetGuard";
import { currentRole } from "../../components/crm/ui";
import { canUseCplSetup } from "../../stores/currentUser";
import { setBudgetGuardPendingCount } from "../../stores/budgetGuardPending";
import { showNotice } from "../../components/common/NoticeToast";
import { errorMessage, loadErrorMessage } from "../../utils/apiErrors";
import BudgetGuardHistory from "./BudgetGuardHistory";
import AboutChip from "../../components/kb/AboutChip";

// ─── Budget Guard: today's risk board ─────────────────────────────────────────
// (Approvals redesign; Alok picked version B on 15 Dec 2026.)
//
// The guard is the overspend fire alarm, and most days nothing trips, which is
// why the old screen looked empty. This one adds the LIVE WATCH LIST: running
// campaigns that are risky on money or on CPL, so the tab is worth opening
// every day. Three columns, and the columns are the only grouping:
//   Decide now   the guard stopped these (an admin must let it run or keep it)
//   Act today    losing money (red)
//   Keep an eye  not urgent yet (amber)
// Old decisions and paused campaigns are not here; they live in History
// (?view=history). Every card moves out on its own once it is fixed or paused.
//
// EVERY FIGURE IS THE SERVER'S. The headline value, its label, the bar, the why
// sentence, the ratio: all printed as sent. Nothing is recomputed here.
//
// A reason is still required for every action (it is the audit trail). The
// buttons open a small inline row in the card: three one-tap chips, a text box
// and Confirm. No modal.

const REFRESH_MS = 5 * 60_000;
const COLUMN_LIMIT = 5;

// ── palette ───────────────────────────────────────────────────────────────────
const HEAD_COLOUR = {
  red: "text-brand-crimson dark:text-brand-crimson-light",
  amber: "text-status-amber dark:text-status-amber-light",
  green: "text-status-green dark:text-emerald-300",
  grey: "text-brand-ink dark:text-gray-50",
};
const BAR_COLOUR = { red: "#990010", amber: "#C4802B", green: "#15966A", grey: "#c3c8d4" };

const CARD =
  "rounded-[18px] border bg-white dark:bg-[#121729] border-brand-line dark:border-[#232a42] " +
  "shadow-[0_1px_2px_rgba(20,24,38,0.04),0_6px_18px_rgba(20,24,38,0.04)]";
// Decide now cards carry a rose tint and a soft crimson outline, so the column
// that needs a decision reads differently from the two that only need a look.
const CARD_DECIDE =
  "rounded-[18px] border bg-gradient-to-b from-white to-[#FDF2F4] border-brand-crimson-pale " +
  "dark:from-[#121729] dark:to-[#1c1420] dark:border-[#5a2630] " +
  "shadow-[0_1px_2px_rgba(20,24,38,0.04),0_6px_18px_rgba(153,0,16,0.06)]";

const BTN_GREEN =
  "inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-status-green hover:bg-[#127d58] shadow-[0_2px_8px_rgba(21,150,106,.28)] disabled:opacity-50 transition-colors";
const BTN_DARK =
  "inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-brand-ink hover:bg-[#1f2740] dark:bg-gray-50 dark:text-brand-ink dark:hover:bg-white disabled:opacity-50 transition-colors";
const BTN_GHOST =
  "inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold border border-brand-line dark:border-[#2a3350] text-brand-ink dark:text-gray-100 bg-white dark:bg-transparent hover:bg-[#f3f4f8] dark:hover:bg-[#1a2138] disabled:opacity-50 transition-colors";
const LINK_GHOST =
  "inline-flex items-center gap-1 text-sm font-semibold text-brand-mute hover:text-brand-ink dark:text-gray-400 dark:hover:text-gray-100 transition-colors";
const WAITING = "text-sm font-semibold text-brand-grey dark:text-gray-500";

const EYEBROW = "text-[11px] font-bold uppercase tracking-[0.12em] text-brand-grey dark:text-gray-500";

const text = (v) => (v == null || v === "" ? "" : String(v));
const ratioText = (r) => {
  const n = Number(r);
  if (r == null || r === "" || !Number.isFinite(n)) return "";
  return `${n.toFixed(1).replace(/\.0$/, "")}× ideal`;
};

const TITLES = {
  let_it_run: "Why let it run?",
  restore: "Why restore the budget?",
  keep_stopped: "Why keep it stopped?",
  pause: "Why pause it?",
  raise_limit: "Why raise the limit?",
};
const FALLBACK_LABEL = { let_it_run: "Let it run", restore: "Restore", pause: "Pause", raise_limit: "Raise limit" };

// ── the inline reason row ─────────────────────────────────────────────────────
// Three chips + a text box + Confirm. A chip fills the box, so two taps are
// enough; a typed reason works too. Confirm stays off until something is
// written, because the backend 422s a blank reason anyway.
function ReasonRow(props) {
  const [reason, setReason] = createSignal("");
  const chips = () => REASON_CHIPS[props.mode] ?? [];
  let input;
  onMount(() => queueMicrotask(() => input?.focus()));
  const ok = () => reason().trim().length > 0 && !props.busy;
  const submit = (e) => {
    e?.preventDefault?.();
    if (ok()) props.onConfirm(reason().trim());
  };
  return (
    <form
      onSubmit={submit}
      onClick={(e) => e.stopPropagation()}
      class="mt-3 rounded-xl border border-brand-line dark:border-[#2a3350] bg-[#f8f9fb] dark:bg-brand-navy p-3"
    >
      <p class={EYEBROW}>{props.title}</p>
      <div class="mt-2 flex flex-wrap gap-1.5">
        <For each={chips()}>
          {(c) => (
            <button
              type="button"
              onClick={() => setReason(c)}
              class={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                reason() === c
                  ? "bg-brand-ink text-white border-brand-ink dark:bg-gray-50 dark:text-brand-ink dark:border-gray-50"
                  : "bg-white dark:bg-[#121729] text-brand-mute dark:text-gray-300 border-brand-line dark:border-[#2a3350] hover:border-brand-ink/40"
              }`}
            >
              {c}
            </button>
          )}
        </For>
      </div>
      <input
        ref={input}
        type="text"
        value={reason()}
        onInput={(e) => setReason(e.currentTarget.value)}
        placeholder="Reason (required)"
        class="mt-2 w-full px-3 py-2 text-sm rounded-lg border border-brand-line dark:border-[#2a3350] bg-white dark:bg-[#121729] text-brand-ink dark:text-gray-100 placeholder:text-brand-grey focus:outline-none focus:ring-2 focus:ring-brand-crimson/20 focus:border-brand-crimson"
      />
      <div class="mt-2 flex items-center gap-3">
        <button type="submit" disabled={!ok()} class={props.tone === "green" ? BTN_GREEN : BTN_DARK}>
          {props.busy ? "Saving…" : "Confirm"}
        </button>
        <button type="button" disabled={props.busy} onClick={props.onCancel} class={LINK_GHOST}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// ── one card ──────────────────────────────────────────────────────────────────
function RiskCard(props) {
  const c = () => props.card;
  const [mode, setMode] = createSignal(null); // which action is asking for a reason
  const [busy, setBusy] = createSignal(false);

  const decide = () => c().kind === "stopped";
  const head = () => c().headline ?? {};
  const headColour = () => HEAD_COLOUR[head().colour] ?? HEAD_COLOUR.grey;
  const barPct = () => {
    const n = Number(head().bar_pct);
    return head().bar_pct == null || !Number.isFinite(n) ? null : Math.max(0, Math.min(100, n));
  };
  const primary = () => c().actions?.primary ?? null;
  const primaryLabel = () => text(c().actions?.primary_label) || FALLBACK_LABEL[primary()] || "";
  const secondary = () => c().actions?.secondary ?? null;
  const isDecision = () => primary() === "let_it_run" || primary() === "restore";

  // The right to act comes from the server's flags, never from the role alone.
  const mayPrimary = () => {
    const p = primary();
    if (p === "let_it_run" || p === "restore") return props.canDecide;
    if (p === "pause") return props.canPause;
    if (p === "raise_limit") return props.canRaiseLimit && !props.raiseUnsupported();
    return false;
  };
  const showOpenInstead = () => primary() === "raise_limit" && props.canRaiseLimit && props.raiseUnsupported();

  const confirm = async (reason) => {
    const m = mode();
    if (!m || busy()) return;
    setBusy(true);
    try {
      if (m === "let_it_run" || m === "restore") await approveBudgetGuardEntry(c().event_id, reason);
      else if (m === "keep_stopped") await rejectBudgetGuardEntry(c().event_id, reason);
      else if (m === "pause") await pauseWatchCampaign(c().campaign_id, reason);
      else if (m === "raise_limit") await raiseWatchLimit(c().campaign_id, reason);
      const name = c().campaign_name || c().client || "The campaign";
      showNotice(
        {
          let_it_run: `${name} is running again.`,
          restore: `${name} is back on its original budget.`,
          keep_stopped: `${name} stays stopped.`,
          pause: `${name} is paused.`,
          raise_limit: `Today's limit for ${name} was raised.`,
        }[m],
      );
      setMode(null);
      props.onChanged();
    } catch (err) {
      if (m === "raise_limit" && err?.status === 501) {
        // The server has no clean way to pre-approve the spend; from now on the
        // card offers "Open ›" (the campaign page) instead of a button that
        // cannot work.
        props.setRaiseUnsupported(true);
        showNotice("Raising the limit isn't available here yet. Open the campaign instead.", "warn");
        setMode(null);
      } else {
        showNotice(errorMessage(err, "That didn't go through."), "warn");
        // 409 = somebody decided first; re-read so the stale card leaves.
        if (err?.status === 409) props.onChanged();
      }
    } finally {
      setBusy(false);
    }
  };

  const openDetail = () => props.onOpen(c());
  const stop = (fn) => (e) => {
    e.stopPropagation();
    fn();
  };
  const toggle = (m) => setMode(mode() === m ? null : m);

  return (
    <div
      role="link"
      tabIndex="0"
      onClick={openDetail}
      onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && openDetail()}
      class={`${decide() ? CARD_DECIDE : CARD} p-5 cursor-pointer hover:shadow-[0_8px_24px_rgba(20,24,38,0.08)] transition-shadow`}
    >
      {/* client over project · CM */}
      <p class="text-[15px] font-bold text-brand-ink dark:text-gray-50 leading-snug break-words">
        {text(c().client) || text(c().campaign_name) || "Campaign"}
      </p>
      <p class="mt-0.5 text-[13px] text-brand-mute dark:text-gray-400 break-words">
        {[text(c().project), text(c().cm)].filter(Boolean).join(" · ") || text(c().campaign_name)}
      </p>

      {/* one big number with a small muted label after it */}
      <Show when={text(head().value)}>
        <p class="mt-4 flex items-baseline gap-2 flex-wrap">
          <span class={`text-[30px] leading-none font-extrabold tabular-nums tracking-tight ${headColour()}`}>
            {head().value}
          </span>
          <span class="text-xs font-medium text-brand-grey dark:text-gray-500">{text(head().label)}</span>
        </p>
      </Show>
      <Show when={barPct() != null}>
        <div class="mt-3 h-1 w-full rounded-full bg-[#eef0f5] dark:bg-[#1f2740] overflow-hidden">
          <div
            class="h-full rounded-full"
            style={{ width: `${barPct()}%`, background: BAR_COLOUR[head().colour] ?? BAR_COLOUR.grey }}
          />
        </div>
      </Show>

      <Show when={text(c().why)}>
        <p class="mt-3 text-[13.5px] text-brand-ink dark:text-gray-200 leading-relaxed break-words">{c().why}</p>
      </Show>

      {/* footer: main action left, ghost Details › (or Keep stopped) right */}
      <div
        class="mt-4 pt-4 border-t border-[#eef0f5] dark:border-[#232a42] flex items-center justify-between gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div class="min-w-0">
          <Show
            when={primary()}
            fallback={
              <button type="button" onClick={stop(openDetail)} class={LINK_GHOST}>
                Details ›
              </button>
            }
          >
            <Show
              when={mayPrimary()}
              fallback={
                <Show
                  when={showOpenInstead()}
                  fallback={<span class={WAITING}>{decide() ? "Waiting for an admin" : ""}</span>}
                >
                  <button type="button" onClick={stop(openDetail)} class={LINK_GHOST}>
                    Open ›
                  </button>
                </Show>
              }
            >
              <button
                type="button"
                disabled={busy()}
                onClick={stop(() => toggle(primary()))}
                class={isDecision() ? BTN_GREEN : primary() === "pause" ? BTN_DARK : BTN_GHOST}
              >
                {primaryLabel()}
              </button>
            </Show>
          </Show>
        </div>
        <div class="flex items-center gap-3 flex-none">
          {/* Amber High CPL: no button, only Details › and a muted "1.3× ideal". */}
          <Show when={!primary() && c().severity === "amber" && ratioText(c().window?.ratio)}>
            <span class="text-xs text-brand-grey dark:text-gray-500">{ratioText(c().window?.ratio)}</span>
          </Show>
          <Show
            when={secondary() === "keep_stopped" && primary()}
            fallback={
              <Show when={primary()}>
                <button type="button" onClick={stop(openDetail)} class={LINK_GHOST}>
                  Details ›
                </button>
              </Show>
            }
          >
            <Show when={props.canDecide} fallback={<button type="button" onClick={stop(openDetail)} class={LINK_GHOST}>Details ›</button>}>
              <button type="button" disabled={busy()} onClick={stop(() => toggle("keep_stopped"))} class={LINK_GHOST}>
                Keep stopped
              </button>
            </Show>
          </Show>
        </div>
      </div>

      <Show when={mode()}>
        <ReasonRow
          mode={mode()}
          title={TITLES[mode()] ?? "Reason"}
          tone={mode() === "let_it_run" || mode() === "restore" ? "green" : "dark"}
          busy={busy()}
          onConfirm={confirm}
          onCancel={() => setMode(null)}
        />
      </Show>
    </div>
  );
}

// ── one column ────────────────────────────────────────────────────────────────
function Column(props) {
  const [expanded, setExpanded] = createSignal(false);
  const all = () => (Array.isArray(props.cards) ? props.cards : []);
  const shown = () => (expanded() ? all() : all().slice(0, COLUMN_LIMIT));
  const more = () => Math.max(0, all().length - shown().length);
  return (
    <section class="min-w-0" id={props.anchor}>
      <header class="flex items-center justify-between gap-3 mb-3 px-1">
        <div class="flex items-center gap-2 min-w-0">
          <span class={`w-2 h-2 rounded-full flex-none ${props.dot}`} aria-hidden="true" />
          <h2 class="text-[15px] font-bold text-brand-ink dark:text-gray-50 truncate">{props.title}</h2>
          <span class="text-[13px] font-semibold text-brand-grey dark:text-gray-500 tabular-nums">{all().length}</span>
        </div>
        <span class="text-xs text-brand-grey dark:text-gray-500 truncate">{props.hint}</span>
      </header>
      <Show
        when={all().length}
        fallback={<div class={`${CARD} px-5 py-6 text-sm text-brand-grey dark:text-gray-500`}>Nothing here ✓</div>}
      >
        <div class="space-y-4">
          <For each={shown()}>{(card) => props.render(card)}</For>
        </div>
        <Show when={more() > 0}>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            class="mt-3 w-full text-center text-sm font-semibold text-brand-grey hover:text-brand-ink dark:text-gray-500 dark:hover:text-gray-100 transition-colors"
          >
            + {more()} more
          </button>
        </Show>
      </Show>
    </section>
  );
}

// ── the page ──────────────────────────────────────────────────────────────────
// props.initial / props.initialError come from the fallback wrapper's probe
// (see components/common/withFallback), so the first paint costs no second read.
export default function BudgetGuardBoard(props) {
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const role = currentRole();
  const canFilterCm = () => role === "admin" || role === "coordination";

  const [cm, setCm] = createSignal("");
  const [data, setData] = createSignal(props.initial ?? null);
  // Home's "Review ›" arrives with ?col=act: bring the "Act today" column into
  // view once the board has data (on a wide screen it is already visible).
  let colScrolled = false;
  createEffect(() => {
    if (colScrolled || sp.col !== "act" || !data()) return;
    colScrolled = true;
    queueMicrotask(() => document.getElementById("col-act")?.scrollIntoView?.({ block: "start", behavior: "smooth" }));
  });
  const [error, setError] = createSignal(props.initialError ? loadErrorMessage(props.initialError) : null);
  const [loading, setLoading] = createSignal(false);
  const [menu, setMenu] = createSignal(false);
  // Set the first time raise-limit answers 501; every spend-limit card then
  // shows "Open ›" instead of a button that cannot work.
  const [raiseUnsupported, setRaiseUnsupported] = createSignal(false);

  let seq = 0;
  const load = async () => {
    const mine = ++seq;
    setLoading(true);
    try {
      const d = await fetchBudgetGuardWatch({ cm: cm() });
      if (mine !== seq) return;
      setData(d);
      setError(null);
      // The sidebar badge counts what this board calls Decide now.
      setBudgetGuardPendingCount(d.counts?.decide_now ?? d.stopped.length);
    } catch (err) {
      if (mine === seq) setError(loadErrorMessage(err, "Couldn't load the risk board."));
    } finally {
      if (mine === seq) setLoading(false);
    }
  };

  // The probe already fetched the unfiltered board; only a filter change or
  // the clock triggers another read.
  createEffect(on(cm, () => load(), { defer: true }));
  onMount(() => {
    if (!props.initial) load();
    const tick = () => {
      if (!document.hidden) load();
    };
    const t = setInterval(tick, REFRESH_MS);
    const onDoc = (e) => menu() && !e.target.closest?.("[data-guard-menu]") && setMenu(false);
    document.addEventListener("pointerdown", onDoc);
    onCleanup(() => {
      clearInterval(t);
      document.removeEventListener("pointerdown", onDoc);
    });
  });

  const d = () => data() ?? {};
  const stopped = () => d().stopped ?? [];
  const actToday = () => (d().watch ?? []).filter((c) => c.severity === "red");
  const keepAnEye = () => (d().watch ?? []).filter((c) => c.severity !== "red");
  const canDecide = () => (data() ? !!d().can_decide : role === "admin");

  // The existing campaign detail page (/campaign/:id, the app's own id).
  const openDetail = (card) => {
    if (card?.campaign_id == null || card.campaign_id === "") return;
    navigate(`/campaign/${encodeURIComponent(card.campaign_id)}`);
  };

  // Set ideal CPLs (Step 2b) for those the server lets in; the CPL alert rules
  // page for everyone else.
  const idealHref = () => (canUseCplSetup() ? "/automation/ideal-cpl" : "/cpl-rules");

  const render = (card) => (
    <RiskCard
      card={card}
      canDecide={canDecide()}
      canPause={!!d().can_pause}
      canRaiseLimit={!!d().can_raise_limit}
      raiseUnsupported={raiseUnsupported}
      setRaiseUnsupported={setRaiseUnsupported}
      onChanged={load}
      onOpen={openDetail}
    />
  );

  return (
    <Show when={sp.view !== "history"} fallback={<BudgetGuardHistory onBack={() => setSp({ view: undefined })} />}>
      <div class="font-sans min-h-screen bg-gray-50 dark:bg-gray-900 px-6 lg:px-14 pt-8 pb-16">
        {/* ── Header ──────────────────────────────────────────────────────── */}
        <div class="flex flex-wrap items-end justify-between gap-4 mb-7">
          <div class="min-w-0">
            <p class={EYEBROW}>
              Budget Guard · Live
              <Show when={fmtClock(d().refreshed_at)}> · {fmtClock(d().refreshed_at)}</Show>
            </p>
            <div class="flex items-center gap-2 flex-wrap">
          <h1 class="mt-1.5 text-[34px] leading-[1.1] font-extrabold tracking-tight text-brand-ink dark:text-gray-50">
              Today's{" "}
              <span class="text-brand-crimson dark:text-brand-crimson-light">
                risk board
              </span>
            </h1>
          <AboutChip />
        </div>
            <p class="mt-2 text-[15px] text-brand-mute dark:text-gray-400">
              Only live campaigns. Each card moves out on its own once it's fixed or paused.
            </p>
          </div>
          <div class="flex items-center gap-2 flex-wrap">
            <Show when={canFilterCm() && (d().cms ?? []).length}>
              <label class="relative">
                <span class="sr-only">Campaign manager</span>
                <select
                  value={cm()}
                  onChange={(e) => setCm(e.currentTarget.value)}
                  class="appearance-none pl-4 pr-9 py-2.5 rounded-xl text-sm font-bold bg-white dark:bg-[#121729] text-brand-ink dark:text-gray-100 border border-brand-line dark:border-[#232a42] shadow-[0_1px_2px_rgba(20,24,38,0.05)] focus:outline-none focus:ring-2 focus:ring-brand-crimson/20 cursor-pointer"
                >
                  <option value="">All CMs</option>
                  <For each={d().cms}>{(m) => <option value={String(m.id)}>{m.name || `#${m.id}`}</option>}</For>
                </select>
                <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-brand-mute dark:text-gray-400">▾</span>
              </label>
            </Show>
            <A href="/inbox/approvals?section=guard&view=history" class={`${LINK_GHOST} px-2 py-2.5`}>
              History →
            </A>
            <div class="relative" data-guard-menu>
              <button
                type="button"
                aria-label="More"
                aria-expanded={menu()}
                onClick={() => setMenu((v) => !v)}
                class="w-9 h-9 rounded-xl flex items-center justify-center text-brand-mute hover:text-brand-ink hover:bg-white dark:text-gray-400 dark:hover:text-gray-100 dark:hover:bg-[#121729] border border-transparent hover:border-brand-line dark:hover:border-[#232a42] transition-colors"
              >
                ⋯
              </button>
              <Show when={menu()}>
                <div class="absolute right-0 mt-1 w-44 rounded-xl border border-brand-line dark:border-[#232a42] bg-white dark:bg-[#121729] shadow-xl py-1 z-30">
                  <button
                    type="button"
                    disabled={loading()}
                    onClick={() => {
                      setMenu(false);
                      load();
                    }}
                    class="w-full text-left px-3 py-2 text-sm font-semibold text-brand-ink dark:text-gray-100 hover:bg-[#f3f4f8] dark:hover:bg-[#1a2138] disabled:opacity-50"
                  >
                    {loading() ? "Refreshing…" : "Refresh"}
                  </button>
                  <A
                    href="/inbox/approvals?section=guard&view=history"
                    onClick={() => setMenu(false)}
                    class="block px-3 py-2 text-sm font-semibold text-brand-ink dark:text-gray-100 hover:bg-[#f3f4f8] dark:hover:bg-[#1a2138]"
                  >
                    History
                  </A>
                </div>
              </Show>
            </div>
          </div>
        </div>

        {/* A failed read is said out loud: an empty board here means "nothing
            is at risk", and that is the one thing a failed request must not say. */}
        <Show when={error()}>
          <div role="alert" class="mb-6 rounded-[18px] border border-[#F0C2C9] bg-[#FDF2F4] dark:border-red-900/50 dark:bg-red-950/25 px-5 py-4 text-sm text-[#8C1F2C] dark:text-red-200">
            {error()}
          </div>
        </Show>

        <Show when={data() || error()} fallback={<p class="text-sm text-brand-grey dark:text-gray-500">Loading the board…</p>}>
          {/* ── Board: three columns, stacked below 1200px ─────────────────── */}
          <div class="grid grid-cols-1 min-[1200px]:grid-cols-3 gap-6">
            <Column
              title="Decide now"
              hint="guard stopped these"
              dot="bg-gradient-to-br from-brand-crimson to-brand-crimson-dark"
              cards={stopped()}
              render={render}
            />
            <Column title="Act today" hint="losing money" dot="bg-brand-crimson" cards={actToday()} render={render} anchor="col-act" />
            <Column title="Keep an eye" hint="not urgent yet" dot="bg-status-amber-light" cards={keepAnEye()} render={render} />
          </div>

          {/* ── Footer ─────────────────────────────────────────────────────── */}
          <Show when={(d().no_ideal_count ?? 0) > 0}>
            <p class="mt-10 text-sm text-brand-grey dark:text-gray-500">
              {Number(d().no_ideal_count).toLocaleString("en-IN")} live campaigns have no ideal CPL, so they can't be judged.{" "}
              <A href={idealHref()} class="font-bold text-brand-ink dark:text-gray-100 hover:underline">
                Set ideal CPLs →
              </A>
            </p>
          </Show>
        </Show>
      </div>
    </Show>
  );
}
