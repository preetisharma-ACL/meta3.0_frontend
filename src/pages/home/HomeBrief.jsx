import { createSignal, createEffect, on, onMount, onCleanup, For, Show } from "solid-js";
import { A } from "@solidjs/router";
import {
  fetchHomeBrief,
  fmtMoneyShort,
  fmtBig,
  notifiedLine,
  greetingWord,
  eyebrowDate,
  overspendRows,
  myOverspends,
  budgetControlLink,
} from "../../services/home";
import { fetchFundQueue } from "../../services/fundRequests";
import { currentRole } from "../../components/crm/ui";
import { canUseCplSetup } from "../../stores/currentUser";
import { scopeKey } from "../../stores/cmScope";
import { loadErrorMessage } from "../../utils/apiErrors";
import AboutChip from "../../components/kb/AboutChip";

// ─── Home: the Morning brief (Step 2e; Alok picked direction A2 on 15 Dec 2026) ──
//
// One screen that says what needs a person today, and nothing else. Two groups:
//   Fix now    money or leads are being lost (red dot, tinted card, gradient button)
//   Do today   amber dot, white card, outline button
// One row per KIND of problem ("3 campaigns with no lead for 6 hours" is one row,
// not three); the details are behind the button. A row disappears on its own
// once its count is 0: the server leaves it out and lists it under "Also
// checked" instead, which is how the reader knows nothing was skipped.
//
// EVERY FIGURE IS THE SERVER'S. Title, why line, big number, its label, the
// button text and the link are printed as sent; nothing is recomputed here.
// An admin sees all clients and may narrow to one CM; a CM sees their own
// clients and the server already swaps the admin-only rows for theirs (Add
// note ›, Chase top-up ›). Client roles never reach this page (RoleHome).
//
// Refreshes every 60 s while the tab is visible. No tables, KPI boxes or charts.
//
// Budget control (Step 2g) adds, in the right rail: "Overspends this month" for
// admin and coordination (one line per CM: events, ₹ over, auto-cuts, a red dot
// at 3+ in the last 7 days; click opens the Budget control log filtered to that
// CM; hidden when empty) and, for a campaign manager, one line under Today so
// far: "You went over budget N times this month" (hidden at 0). Its new Fix now /
// Do today rows arrive as ordinary items and need nothing here.

const REFRESH_MS = 60_000;
const STAFF_WITH_RAIL_CARD = new Set(["admin", "coordination", "accounts"]);
const OVERSPEND_CARD_ROLES = new Set(["admin", "coordination"]);

// ── palette (same tokens as the Budget Guard risk board) ──────────────────────
const EYEBROW = "text-[11px] font-bold uppercase tracking-[0.12em] text-brand-grey dark:text-gray-500";
const INK = "text-brand-ink dark:text-gray-50";
const MUTED = "text-brand-mute dark:text-gray-400";
const FAINT = "text-brand-grey dark:text-gray-500";
const GRADIENT_TEXT =
  "text-brand-crimson dark:text-brand-crimson-light";

const CARD =
  "rounded-[18px] border bg-white dark:bg-[#121729] border-brand-line dark:border-[#232a42] " +
  "shadow-[0_1px_2px_rgba(20,24,38,0.04),0_6px_18px_rgba(20,24,38,0.04)]";
// Fix now rows carry a rose tint and a soft crimson outline, so the group that
// loses money reads differently from the one that only needs a look.
const CARD_RED =
  "rounded-[18px] border bg-gradient-to-b from-white to-[#FDF2F4] border-brand-crimson-pale " +
  "dark:from-[#121729] dark:to-[#1c1420] dark:border-[#5a2630] " +
  "shadow-[0_1px_2px_rgba(20,24,38,0.04),0_6px_18px_rgba(153,0,16,0.08)]";

const BTN_GRADIENT =
  "inline-flex items-center justify-center gap-1 px-5 py-2.5 rounded-xl text-sm font-bold text-white " +
  "bg-brand-crimson hover:bg-brand-crimson-dark shadow-[0_8px_18px_-10px_rgba(153,0,16,.9)] transition whitespace-nowrap";
const BTN_OUTLINE =
  "inline-flex items-center justify-center gap-1 px-5 py-2.5 rounded-xl text-sm font-bold " +
  "border border-brand-line dark:border-[#2a3350] text-brand-ink dark:text-gray-100 bg-white dark:bg-transparent " +
  "hover:bg-[#f3f4f8] dark:hover:bg-[#1a2138] transition whitespace-nowrap";
const BTN_DARK =
  "inline-flex items-center gap-1 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-brand-ink hover:bg-[#1f2740] " +
  "dark:bg-gray-50 dark:text-brand-ink dark:hover:bg-white transition";

const BIG_COLOUR = {
  red: "text-brand-crimson dark:text-brand-crimson-light",
  amber: "text-status-amber dark:text-status-amber-light",
};
const DOT = { red: "bg-brand-crimson", amber: "bg-status-amber-light" };

const text = (v) => (v == null ? "" : String(v));
const num = (v) => {
  const n = Number(v);
  return v == null || v === "" || !Number.isFinite(n) ? null : n;
};
const pct = (v) => {
  const n = num(v);
  return n == null ? null : `${Math.round(n)}%`;
};
// A row is shown only when it has a count. The server omits count-0 rows; this
// is the guard for a stray one.
const hasCount = (it) => {
  if (it == null) return false;
  if (typeof it.big === "string") return it.big.trim() !== "" && !/^₹?\s*0(\.0+)?$/.test(it.big.trim());
  const n = num(it.big);
  return n == null ? true : n !== 0;
};
const weekdayShort = (d = new Date()) => d.toLocaleDateString("en-IN", { weekday: "short" });

// ── one row ───────────────────────────────────────────────────────────────────
function Row(props) {
  const it = () => props.item;
  const red = () => it().level === "red";
  const told = () => notifiedLine(it().notified);
  return (
    <article class={`${red() ? CARD_RED : CARD} px-5 py-4 flex items-start gap-4`}>
      <span class={`mt-[7px] w-2 h-2 rounded-full flex-none ${DOT[red() ? "red" : "amber"]}`} aria-hidden="true" />
      <div class="min-w-0 flex-1">
        <p class={EYEBROW}>{text(it().source)}</p>
        <h3 class={`mt-0.5 text-[17px] leading-snug font-bold ${INK}`}>{text(it().title)}</h3>
        <Show when={text(it().why)}>
          <p class={`mt-0.5 text-sm ${MUTED}`}>{text(it().why)}</p>
        </Show>
        <Show when={told()}>
          <p class={`mt-1 text-xs ${FAINT}`}>{told()}</p>
        </Show>
      </div>
      <div class="flex items-center gap-5 flex-none">
        <div class="text-right">
          <p class={`text-[28px] leading-none font-extrabold tabular-nums ${BIG_COLOUR[red() ? "red" : "amber"]}`}>
            {fmtBig(it().big)}
          </p>
          <p class={`mt-1 text-xs font-semibold ${FAINT}`}>{text(it().big_label)}</p>
        </div>
        <Show when={text(it().link)} fallback={<span class={red() ? BTN_GRADIENT : BTN_OUTLINE}>{text(it().button_label) || "Open ›"}</span>}>
          <A href={it().link} class={red() ? BTN_GRADIENT : BTN_OUTLINE}>
            {text(it().button_label) || "Open ›"}
          </A>
        </Show>
      </div>
    </article>
  );
}

// ── one group ─────────────────────────────────────────────────────────────────
function Group(props) {
  return (
    <Show when={props.items.length}>
      <section class="mb-8">
        <header class="flex items-center gap-2 mb-3 px-1">
          <span class={`w-2 h-2 rounded-full flex-none ${DOT[props.level]}`} aria-hidden="true" />
          <h2 class={EYEBROW}>{props.title}</h2>
        </header>
        <div class="space-y-3">
          <For each={props.items}>{(it) => <Row item={it} />}</For>
        </div>
      </section>
    </Show>
  );
}

// ── the right rail ────────────────────────────────────────────────────────────
function Stat(props) {
  return (
    <div class="px-5 py-4">
      <p class={`text-[13px] font-semibold ${MUTED}`}>{props.label}</p>
      <p class="mt-0.5 flex items-baseline gap-2 flex-wrap">
        <span class={`text-[26px] leading-none font-extrabold tabular-nums ${INK}`}>{props.value}</span>
        <Show when={props.sub}>
          <span class={`text-[13px] font-semibold ${props.subClass ?? FAINT}`}>{props.sub}</span>
        </Show>
      </p>
    </div>
  );
}

function Rail(props) {
  const t = () => props.today ?? {};
  const change = () => {
    const n = num(t().spend_change_pct);
    if (n == null) return null;
    const up = n >= 0;
    return {
      label: `${up ? "▲" : "▼"} ${Math.abs(Math.round(n))}% vs last ${weekdayShort()}`,
      cls: up ? "text-status-green dark:text-emerald-300" : "text-brand-crimson dark:text-brand-crimson-light",
    };
  };
  const gap = () => props.idealGap ?? {};
  const barPct = () => {
    const total = num(gap().total) ?? 0;
    const missing = num(gap().missing) ?? 0;
    if (total <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round(((total - missing) / total) * 100)));
  };
  const idealHref = () => (canUseCplSetup() ? "/automation/ideal-cpl" : "/cpl-rules");
  const overspends = () => (Array.isArray(props.overspends) ? props.overspends : []);
  const mine = () => props.mine ?? null;
  return (
    <aside class="min-w-0">
      <p class={`${EYEBROW} mb-3 px-1`}>
        Today so far
        <Show when={props.cmView}> · your clients</Show>
      </p>
      <div class={`${CARD} divide-y divide-brand-line dark:divide-[#232a42]`}>
        <Stat label="Spend" value={fmtMoneyShort(t().spend ?? 0)} sub={change()?.label} subClass={change()?.cls} />
        <Stat
          label="Leads"
          value={fmtBig(t().leads ?? 0)}
          sub={pct(t().qualified_pct) ? `${pct(t().qualified_pct)} qualified` : ""}
        />
        <Stat
          label="Average CPL"
          value={t().avg_cpl == null ? "—" : fmtMoneyShort(t().avg_cpl)}
          sub={pct(t().within_ideal_pct) ? `${pct(t().within_ideal_pct)} within ideal` : ""}
        />
        <Stat
          label="Live campaigns"
          value={fmtBig(t().live_campaigns ?? 0)}
          sub={t().clients != null ? `${fmtBig(t().clients)} ${num(t().clients) === 1 ? "client" : "clients"}` : ""}
        />
        {/* A campaign manager's own overspend count this month (Budget control). Hidden at 0. */}
        <Show when={props.cmView && mine()}>
          <A href={budgetControlLink()} class="block px-5 py-3.5 hover:bg-[#f8f9fb] dark:hover:bg-[#161c30] transition-colors rounded-b-[18px]">
            <p class={`text-[13px] font-semibold ${INK}`}>
              <span class="inline-block w-2 h-2 rounded-full bg-[#e8352e] mr-2 align-middle" aria-hidden="true" />
              You went over budget {fmtBig(mine().events)} {mine().events === 1 ? "time" : "times"} this month
            </p>
            <p class={`mt-0.5 text-xs ${FAINT}`}>
              <Show when={mine().over_total != null}>{fmtMoneyShort(mine().over_total)} over in all · </Show>
              What was cut ›
            </p>
          </A>
        </Show>
      </div>

      {/* Overspends this month (Budget control): one line per CM, highest count
          first, a red dot at 3+ in the last 7 days. Hidden when nobody went over. */}
      <Show when={props.showOverspends && overspends().length}>
        <p class={`${EYEBROW} mt-8 mb-3 px-1`}>Overspends this month</p>
        <div class={`${CARD} divide-y divide-brand-line dark:divide-[#232a42]`}>
          <For each={overspends()}>
            {(r) => (
              <A href={budgetControlLink(r.cm_id)} class="flex items-center gap-3 px-5 py-3 hover:bg-[#f8f9fb] dark:hover:bg-[#161c30] transition-colors first:rounded-t-[18px] last:rounded-b-[18px]">
                <span class={`w-2 h-2 rounded-full flex-none ${r.red ? "bg-[#e8352e]" : "bg-[#c3c8d4] dark:bg-gray-600"}`} aria-hidden="true" title={r.red ? "3 or more in the last 7 days" : ""} />
                <div class="min-w-0 flex-1">
                  <p class={`text-[14px] font-bold truncate ${INK}`}>{text(r.cm) || `CM #${r.cm_id}`}</p>
                  <p class={`text-xs ${FAINT} tabular-nums`}>
                    {fmtBig(r.events)} {Number(r.events) === 1 ? "event" : "events"}
                    <Show when={r.over_total != null}> · {fmtMoneyShort(r.over_total)} over</Show>
                    <Show when={r.auto_cuts != null}> · {fmtBig(r.auto_cuts)} auto-{Number(r.auto_cuts) === 1 ? "cut" : "cuts"}</Show>
                  </p>
                </div>
                <span class={`text-[22px] leading-none font-extrabold tabular-nums flex-none ${r.red ? "text-brand-crimson dark:text-brand-crimson-light" : INK}`}>{fmtBig(r.events)}</span>
              </A>
            )}
          </For>
        </div>
      </Show>

      {/* The ideal-CPL gap blocks every automatic judgement. An admin sees it
          here; a CM gets it as a Do today row from the server instead. */}
      <Show when={props.showIdealCard && (num(gap().missing) ?? 0) > 0}>
        <p class={`${EYEBROW} mt-8 mb-3 px-1`}>Blocking automation</p>
        <div class={`${CARD} px-5 py-4`}>
          <p class={`text-[15px] font-bold ${INK}`}>
            {fmtBig(gap().missing)} of {fmtBig(gap().total)} projects have no ideal CPL
          </p>
          <p class={`mt-0.5 text-sm ${MUTED}`}>Until set, nothing can be auto-paused or judged.</p>
          <div class="mt-3 h-1 rounded-full bg-[#eef0f5] dark:bg-[#232a42] overflow-hidden" aria-hidden="true">
            <div class="h-full rounded-full bg-brand-crimson" style={{ width: `${barPct()}%` }} />
          </div>
          <A href={idealHref()} class={`${BTN_DARK} mt-4`}>
            Set ideal CPLs ›
          </A>
        </div>
      </Show>
    </aside>
  );
}

// ── the page ──────────────────────────────────────────────────────────────────
// props.initial / props.initialError come from the fallback wrapper's probe
// (components/common/withFallback), so the first paint costs no second read.
export default function HomeBrief(props) {
  const role = currentRole();
  const isAdmin = role === "admin";
  const cmView = role === "campaign_manager";

  const [cm, setCm] = createSignal("");
  const [cms, setCms] = createSignal([]);
  const [data, setData] = createSignal(props.initial ?? null);
  const [error, setError] = createSignal(props.initialError ? loadErrorMessage(props.initialError) : null);
  const [loading, setLoading] = createSignal(false);
  const [refreshedAt, setRefreshedAt] = createSignal(props.initial ? new Date() : null);

  let seq = 0;
  const load = async () => {
    const mine = ++seq;
    setLoading(true);
    try {
      const d = await fetchHomeBrief({ cm: isAdmin ? cm() : "" });
      if (mine !== seq) return;
      setData(d);
      setError(null);
      setRefreshedAt(new Date());
    } catch (err) {
      if (mine === seq) setError(loadErrorMessage(err, "Couldn't load the morning brief."));
    } finally {
      if (mine === seq) setLoading(false);
    }
  };

  // The CM list is the one the Fund requests screen uses (meta.cms of the fund
  // queue), so Home and Approvals name the same people with the same ids.
  const loadCms = async () => {
    try {
      const res = await fetchFundQueue();
      const list = res?.meta?.cms;
      if (Array.isArray(list)) setCms(list.filter((m) => m?.id != null).map((m) => ({ id: m.id, name: m.name || `#${m.id}` })));
    } catch {
      /* no filter, nothing else lost */
    }
  };

  // The probe already fetched the unfiltered brief; a filter change, a "Viewing
  // as" switch, or the clock triggers another read.
  createEffect(on([cm, scopeKey], () => load(), { defer: true }));
  onMount(() => {
    if (!props.initial) load();
    if (isAdmin) loadCms();
    const tick = () => {
      if (!document.hidden) load();
    };
    const t = setInterval(tick, REFRESH_MS);
    // Coming back to the tab after a while: read straight away rather than wait
    // for the next tick.
    const onVisible = () => {
      if (!document.hidden && refreshedAt() && Date.now() - refreshedAt().getTime() > REFRESH_MS) load();
    };
    document.addEventListener("visibilitychange", onVisible);
    onCleanup(() => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    });
  });

  const d = () => data() ?? {};
  const fixNow = () => (Array.isArray(d().fix_now) ? d().fix_now : []).filter((it) => it?.level !== "amber" && hasCount(it));
  const doToday = () => (Array.isArray(d().do_today) ? d().do_today : []).filter(hasCount);
  const alsoChecked = () => (Array.isArray(d().also_checked) ? d().also_checked : []);
  const redCount = () => fixNow().length;
  const name = () => text(d().greeting_name).trim();
  const scopeLabel = () => text(d().scope?.label) || (cmView ? "your clients" : "all clients");

  return (
    <div class="font-sans min-h-screen bg-gray-50 dark:bg-gray-900 px-6 lg:px-14 pt-8 pb-16">
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div class="flex flex-wrap items-start justify-between gap-4 mb-7">
        <div class="min-w-0">
          <p class={EYEBROW}>
            {eyebrowDate(refreshedAt() ?? new Date())} · {scopeLabel()}
          </p>
          <div class="flex items-center gap-2 flex-wrap">
          <h1 class={`mt-1.5 text-[34px] leading-[1.1] font-extrabold tracking-tight ${INK}`}>
            <Show when={data()} fallback={`${greetingWord()}.`}>
              {greetingWord()}
              {name() ? `, ${name()}` : ""}.{" "}
              <Show
                when={redCount() > 0}
                fallback={
                  <>
                    Nothing to fix right now.
                    <Show when={doToday().length === 0}> All clear.</Show>
                  </>
                }
              >
                <span class={GRADIENT_TEXT}>
                  {redCount()} {redCount() === 1 ? "thing" : "things"}
                </span>{" "}
                to fix now.
              </Show>
            </Show>
          </h1>
          <AboutChip />
        </div>
          <p class={`mt-2 text-[15px] ${MUTED}`}>Only what needs someone today. A line disappears once it's handled.</p>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <Show when={isAdmin && cms().length}>
            <label class="relative">
              <span class="sr-only">Campaign manager</span>
              <select
                value={cm()}
                onChange={(e) => setCm(e.currentTarget.value)}
                class="appearance-none pl-4 pr-9 py-2.5 rounded-xl text-sm font-bold bg-white dark:bg-[#121729] text-brand-ink dark:text-gray-100 border border-brand-line dark:border-[#232a42] shadow-[0_1px_2px_rgba(20,24,38,0.05)] focus:outline-none focus:ring-2 focus:ring-brand-crimson/20 cursor-pointer"
              >
                <option value="">All CMs</option>
                <For each={cms()}>{(m) => <option value={String(m.id)}>{m.name}</option>}</For>
              </select>
              <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-brand-mute dark:text-gray-400">▾</span>
            </label>
          </Show>
          <button
            type="button"
            disabled={loading()}
            onClick={load}
            class={`text-sm font-semibold ${FAINT} hover:text-brand-ink dark:hover:text-gray-100 px-2 py-2.5 disabled:opacity-50 transition-colors`}
          >
            {loading() ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {/* A failed read is said out loud: an empty brief here would mean "all
          clear", and that is the one thing a failed request must not say. */}
      <Show when={error()}>
        <div role="alert" class="mb-6 rounded-[18px] border border-[#F0C2C9] bg-[#FDF2F4] dark:border-red-900/50 dark:bg-red-950/25 px-5 py-4 text-sm text-[#8C1F2C] dark:text-red-200">
          {error()}
        </div>
      </Show>

      <Show when={data()} fallback={<Show when={!error()}><p class={`text-sm ${FAINT}`}>Loading the brief…</p></Show>}>
        <div class="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-8 xl:gap-10">
          <div class="min-w-0">
            <Group level="red" title="Fix now · money or leads being lost" items={fixNow()} />
            <Group level="amber" title="Do today" items={doToday()} />

            <Show when={!fixNow().length && !doToday().length}>
              <div class={`${CARD} px-5 py-6 mb-8 text-sm ${MUTED}`}>
                <span class="text-status-green dark:text-emerald-300 font-bold">✓</span> Nothing needs anyone right now.
              </div>
            </Show>

            {/* Every check that ran and found nothing, so the reader knows what
                was looked at, not only what went wrong. */}
            <Show when={alsoChecked().length}>
              <div class={`${CARD} px-5 py-4 flex flex-wrap items-baseline gap-x-5 gap-y-1.5 text-sm`}>
                <span class={`font-bold ${INK}`}>Also checked</span>
                <For each={alsoChecked()}>
                  {(c) => (
                    <span class={MUTED} title={text(c.detail)}>
                      <span class="text-status-green dark:text-emerald-300 font-bold mr-1">✓</span>
                      {text(c.label)}
                      <Show when={text(c.detail)}>
                        <span class={FAINT}>, {text(c.detail)}</span>
                      </Show>
                    </span>
                  )}
                </For>
              </div>
            </Show>

            <p class={`mt-8 text-sm ${FAINT}`}>
              <A href="/performance/ledger" class={`font-bold ${INK} hover:underline`}>
                Project ledger ›
              </A>
              <span class="ml-3">The old Home, with every live project and its numbers.</span>
            </p>
          </div>

          <Rail
            today={d().today}
            idealGap={d().ideal_cpl_gap}
            cmView={cmView}
            showIdealCard={STAFF_WITH_RAIL_CARD.has(role)}
            showOverspends={OVERSPEND_CARD_ROLES.has(role)}
            overspends={overspendRows(d())}
            mine={cmView ? myOverspends(d()) : null}
          />
        </div>
      </Show>
    </div>
  );
}
