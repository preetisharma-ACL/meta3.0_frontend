import { createSignal, createEffect, on, onMount, onCleanup, For, Show } from "solid-js";
import { A } from "@solidjs/router";
import { fetchHomeBrief, greetingWord } from "../../services/home";
import { fetchFundQueue } from "../../services/fundRequests";
import { Card, currentRole } from "../../components/crm/ui";
import { canUseCplSetup } from "../../stores/currentUser";
import { scopeKey } from "../../stores/cmScope";
import { loadErrorMessage } from "../../utils/apiErrors";
import AboutChip from "../../components/kb/AboutChip";
import {
  ALL_CLEAR, LEDGER_LINK, MUTED_LINE, NOT_AVAILABLE,
  bannerLines, eyebrow, headline, needsYou, setupModel, stripCells, tileModel,
} from "./homeBoard.js";

// ─── Home: the Section board (Batch 3 item 1; Alok picked version B on 16 Dec 2026) ──
//
// One tile per menu section, so nothing important is missed: Inbox (tall, two
// rows), then Leads, Campaigns, Money / Clients, Automation, Team. A tile is red
// (tinted) when a red item sits in it, carries an amber dot when only an amber
// one does, and otherwise shows its calm headline with a green dot and "All
// clear ✓". Above the board: the headline ("N things need you today"), a red
// banner for broken lead pipes, and the numbers strip; below it, for admins,
// the Setup strip. The words and the rules live in homeBoard.js (pure, tested
// by scripts/verify-home-board.mjs); this file only draws them.
//
// EVERY FIGURE IS THE SERVER'S (GET /api/home/brief/, the same read as the
// Morning brief). Refreshes every 60 s while the tab is visible, re-reads when
// the tab comes back after a while. HOME_LAYOUT=brief on the server brings the
// Morning brief back (App.jsx picks the screen from `layout`).

const REFRESH_MS = 60_000;

// ── palette: brand classes only (scripts/verify-colours.mjs) ─────────────────
const EYEBROW = "text-[11.5px] font-bold uppercase tracking-[0.12em] text-brand-mute dark:text-gray-400";
const INK = "text-brand-ink dark:text-gray-50";
const MUTED = "text-brand-mute dark:text-gray-400";
const CRIMSON = "text-brand-crimson dark:text-brand-crimson-light";
const CARD_WHITE =
  "rounded-[18px] border bg-white dark:bg-[#121729] border-brand-line dark:border-[#232a42] " +
  "shadow-[0_1px_2px_rgba(20,24,38,0.04),0_6px_18px_rgba(20,24,38,0.04)]";
// A red tile: pale crimson tint with a crimson hairline (dark: a wine surface).
const CARD_RED =
  "rounded-[18px] border bg-brand-crimson-tint border-brand-crimson-pale " +
  "dark:bg-[#1c1420] dark:border-[#5a2630] shadow-[0_1px_2px_rgba(20,24,38,0.04),0_6px_18px_rgba(153,0,16,0.08)]";
const BTN_PRIMARY =
  "inline-flex items-center justify-center gap-1 px-4 py-2.5 rounded-xl text-sm font-bold text-white " +
  "bg-brand-crimson hover:bg-brand-crimson-dark shadow-[0_8px_18px_-10px_rgba(153,0,16,.9)] transition whitespace-nowrap " +
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson/40";
const SELECT =
  "appearance-none pl-4 pr-9 py-2.5 rounded-xl text-sm font-bold bg-white dark:bg-[#121729] text-brand-ink dark:text-gray-100 " +
  "border border-brand-line dark:border-[#232a42] shadow-[0_1px_2px_rgba(20,24,38,0.05)] focus:outline-none focus:ring-2 focus:ring-brand-crimson/20 cursor-pointer";
const FOCUS = "focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson/40 rounded-md";

const BIG_TONE = {
  red: CRIMSON,
  amber: "text-status-amber dark:text-status-amber-light",
  green: "text-status-green dark:text-emerald-300",
  ink: INK,
  na: MUTED,
};
const DOT = {
  red: "bg-brand-crimson",
  amber: "bg-status-amber dark:bg-status-amber-light",
  green: "bg-status-green dark:bg-emerald-400",
  ink: "bg-brand-line dark:bg-gray-600",
  plain: "bg-brand-line dark:bg-gray-600",
  na: "bg-brand-line dark:bg-gray-600",
};
// A line's number: crimson for red; amber reads through its dot (the amber text
// colour is too light for AA at 15 px), everything else in ink.
const COUNT_TONE = { red: CRIMSON, amber: INK, ink: INK, plain: INK, na: MUTED };

const Dot = (props) => <span class={`w-2 h-2 rounded-full flex-none ${DOT[props.tone] ?? DOT.ink}`} aria-hidden="true" />;

// ── one line in a tile: "number + words + ›", a link to the exact screen ─────
function Line(props) {
  const l = () => props.line;
  const inner = () => (
    <>
      <Show when={props.dots}>
        <Dot tone={l().tone} />
      </Show>
      <Show when={l().count != null}>
        <b class={`min-w-[56px] flex-none text-[15px] font-bold tabular-nums ${COUNT_TONE[l().tone] ?? INK}`}>{l().count}</b>
      </Show>
      <span class={`min-w-0 flex-1 text-sm ${l().tone === "na" ? MUTED : INK}`}>{l().text}</span>
      <Show when={l().link}>
        <span class={`flex-none text-sm font-bold ${MUTED}`} aria-hidden="true">›</span>
      </Show>
    </>
  );
  const cls = "flex items-center gap-2.5 py-2.5 border-t border-brand-line/70 dark:border-[#232a42]";
  return (
    <Show when={l().link} fallback={<div class={cls}>{inner()}</div>}>
      <A href={l().link} class={`${cls} hover:bg-white/60 dark:hover:bg-white/5 -mx-2 px-2 transition-colors ${FOCUS}`}>
        {inner()}
      </A>
    </Show>
  );
}

// The ideal-CPL coverage line carries a thin bar (Automation tile).
function BarLine(props) {
  const l = () => props.line;
  const href = () => (canUseCplSetup() ? l().link : "/cpl-rules");
  return (
    <A href={href()} class={`block py-2.5 border-t border-brand-line/70 dark:border-[#232a42] -mx-2 px-2 hover:bg-white/60 dark:hover:bg-white/5 transition-colors ${FOCUS}`}>
      <span class={`text-sm ${INK}`}>
        <b class="font-bold tabular-nums">{l().count}</b> {l().text}
        <span class={`ml-1 font-bold ${MUTED}`} aria-hidden="true">›</span>
      </span>
      <span class="mt-2 block h-1.5 rounded-full bg-brand-line dark:bg-[#232a42] overflow-hidden" aria-hidden="true">
        <span class="block h-full rounded-full bg-brand-crimson" style={{ width: `${l().bar.pct}%`, "min-width": l().bar.done > 0 ? "6px" : "0" }} />
      </span>
    </A>
  );
}

// ── one tile ─────────────────────────────────────────────────────────────────
function Tile(props) {
  const t = () => props.tile;
  const health = () => (t().sub && typeof t().sub === "object" ? t().sub.health : null);
  return (
    <section
      class={`${t().tint ? CARD_RED : CARD_WHITE} px-6 py-5 flex flex-col ${t().tall ? "md:row-span-2" : ""}`}
      aria-labelledby={`tile-${t().key}`}
    >
      <A href={t().link} class={`flex items-center gap-2 ${FOCUS} -mx-1 px-1`} id={`tile-${t().key}`}>
        <Dot tone={t().dot} />
        <span class={`text-[15px] font-extrabold ${INK}`}>{t().label}</span>
        <span class={`ml-auto text-sm font-semibold ${MUTED}`}>{t().go}</span>
      </A>

      {/* The big number: 34 px, weight 800, the colour of its item. */}
      <Show when={t().big}>
        <p class="mt-3 flex items-baseline gap-2 flex-wrap">
          <Show
            when={t().big.link}
            fallback={
              <span class={`${t().big.text ? "text-[26px]" : "text-[34px]"} leading-[1.1] font-extrabold tracking-tight tabular-nums ${BIG_TONE[t().big.tone] ?? INK}`}>
                {t().big.value}
              </span>
            }
          >
            <A href={t().big.link} class={`${t().big.text ? "text-[26px]" : "text-[34px]"} leading-[1.1] font-extrabold tracking-tight tabular-nums ${BIG_TONE[t().big.tone] ?? INK} ${FOCUS} hover:underline`}>
              {t().big.value}
            </A>
          </Show>
          <Show when={t().big.label}>
            <span class={`text-sm font-semibold ${MUTED}`}>{t().big.label}</span>
          </Show>
        </p>
      </Show>

      {/* The grey line naming the biggest case (or the health split). */}
      <Show when={health()} fallback={<Show when={t().sub}><p class={`mt-1 text-sm ${MUTED}`}>{t().sub}</p></Show>}>
        <p class={`mt-1 text-sm ${MUTED}`}>
          Health: <b class={`font-bold ${health().red > 0 ? CRIMSON : INK}`}>{health().red} red</b> ·{" "}
          <b class={`font-bold ${INK}`}>
            <Show when={health().amber > 0}><Dot tone="amber" /> </Show>
            {health().amber} amber
          </b>{" "}
          · {health().good} good
        </p>
      </Show>

      <Show when={t().lines.length}>
        <div class="mt-3">
          <For each={t().lines}>{(l) => (l.bar ? <BarLine line={l} /> : <Line line={l} dots={t().key === "inbox"} />)}</For>
        </div>
      </Show>
      <Show when={t().more > 0}>
        <A href={t().moreLink} class={`mt-1 pt-2.5 border-t border-brand-line/70 dark:border-[#232a42] text-sm font-semibold ${MUTED} hover:text-brand-ink dark:hover:text-gray-100 ${FOCUS}`}>
          + {t().more} more ›
        </A>
      </Show>

      <Show when={t().calm}>
        <p class={`mt-auto pt-3 text-sm font-semibold ${MUTED}`}>
          {ALL_CLEAR.replace(" ✓", "")} <span class="text-status-green dark:text-emerald-300 font-bold">✓</span>
        </p>
      </Show>
    </section>
  );
}

// ── the page ──────────────────────────────────────────────────────────────────
// props.initial / props.initialError come from the fallback wrapper's probe
// (components/common/withFallback), so the first paint costs no second read.
export default function HomeBoard(props) {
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
      if (mine === seq) setError(loadErrorMessage(err, "Couldn't load Home."));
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

  createEffect(on([cm, scopeKey], () => load(), { defer: true }));
  onMount(() => {
    if (!props.initial) load();
    if (isAdmin) loadCms();
    const tick = () => {
      if (!document.hidden) load();
    };
    const t = setInterval(tick, REFRESH_MS);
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
  const name = () => String(d().greeting_name ?? "").trim();
  const n = () => needsYou(d());
  const head = () => headline(name(), n(), greetingWord());
  const tiles = () => tileModel(d(), role);
  const banner = () => bannerLines(d(), name());
  const cells = () => stripCells(d().today, refreshedAt() ?? new Date());
  const setup = () => (cmView ? null : setupModel(d(), refreshedAt() ?? new Date()));

  return (
    <div class="font-sans min-h-screen bg-gray-50 dark:bg-gray-900 px-6 lg:px-14 pt-8 pb-16">
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div class="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div class="min-w-0">
          <p class={EYEBROW}>{eyebrow(d(), role, refreshedAt() ?? new Date())}</p>
          <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 class={`text-[34px] leading-[1.1] font-extrabold tracking-tight ${INK}`}>
              <Show when={data()} fallback={`${greetingWord()}.`}>
                {head().before}
                <Show when={head().strong}>
                  <span class={CRIMSON}>{head().strong}</span>
                </Show>
                {head().after}
              </Show>
            </h1>
            <AboutChip />
          </div>
          <p class={`mt-2 text-[15px] ${MUTED}`}>{MUTED_LINE}</p>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <Show when={isAdmin && cms().length}>
            <label class="relative">
              <span class="sr-only">Campaign manager</span>
              <select value={cm()} onChange={(e) => setCm(e.currentTarget.value)} class={SELECT}>
                <option value="">All CMs</option>
                <For each={cms()}>{(m) => <option value={String(m.id)}>{m.name}</option>}</For>
              </select>
              <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-brand-mute dark:text-gray-400" aria-hidden="true">▾</span>
            </label>
          </Show>
          {/* The period chip is for the numbers strip only; today is the one period for now. */}
          <label class="relative" title="The numbers strip shows today. Other periods are not available yet.">
            <span class="sr-only">Period for the numbers strip</span>
            <select class={SELECT} aria-describedby="period-note">
              <option value="today">Today</option>
            </select>
            <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-brand-mute dark:text-gray-400" aria-hidden="true">▾</span>
            <span id="period-note" class="sr-only">Only today is available.</span>
          </label>
          <button
            type="button"
            disabled={loading()}
            onClick={load}
            class={`text-sm font-semibold ${MUTED} hover:text-brand-ink dark:hover:text-gray-100 px-2 py-2.5 disabled:opacity-50 transition-colors ${FOCUS}`}
          >
            {loading() ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {/* A failed read is said out loud: an empty board would mean "all clear". */}
      <Show when={error()}>
        <div role="alert" class="mb-6 rounded-[18px] border border-brand-crimson-pale bg-brand-crimson-tint dark:border-[#5a2630] dark:bg-[#1c1420] px-5 py-4 text-sm text-brand-crimson dark:text-brand-crimson-light">
          {error()}
        </div>
      </Show>

      <Show when={data()} fallback={<Show when={!error()}><p class={`text-sm ${MUTED}`}>Loading Home…</p></Show>}>
        {/* ── Red banner: broken lead pipes and system problems ─────────── */}
        <Show when={banner().lines.length}>
          <section aria-label="Needs you now" class={`${CARD_RED} mb-5 px-5 py-2 divide-y divide-brand-crimson-pale/70 dark:divide-[#5a2630]`}>
            <For each={banner().lines}>
              {(b) => (
                <div class="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <Dot tone="red" />
                  <p class="min-w-0 flex-1 text-[15px]">
                    <b class={`font-bold ${INK}`}>{b.title}</b>
                    <Show when={b.why}>
                      <span class={`ml-2 text-sm ${MUTED}`}>{b.why}</span>
                    </Show>
                  </p>
                  <Show when={b.link} fallback={<span class={BTN_PRIMARY}>{b.button}</span>}>
                    <A href={b.link} class={BTN_PRIMARY}>{b.button}</A>
                  </Show>
                </div>
              )}
            </For>
            <Show when={banner().more > 0}>
              <p class={`py-2.5 text-sm font-semibold ${MUTED}`}>+ {banner().more} more</p>
            </Show>
          </section>
        </Show>

        {/* ── Numbers strip ───────────────────────────────────────────────── */}
        <Card class="mb-5 grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-brand-line dark:divide-[#232a42]">
          <For each={cells()}>
            {(c) => (
              <div class="px-6 py-4">
                <p class={`text-sm font-semibold ${MUTED}`}>{c.label}</p>
                <p class="mt-0.5 flex items-baseline gap-2 flex-wrap">
                  <span class={`text-[26px] leading-none font-extrabold tracking-tight tabular-nums ${INK}`}>{c.value}</span>
                  <Show when={c.sub}>
                    <span class={`text-sm font-semibold ${MUTED}`}>
                      <Show when={c.tone}>
                        <span class={c.tone === "red" ? CRIMSON : "text-status-green dark:text-emerald-300"} aria-hidden="true">{c.sub.slice(0, 1)}</span>
                        {c.sub.slice(1)}
                      </Show>
                      <Show when={!c.tone}>{c.sub}</Show>
                    </span>
                  </Show>
                </p>
              </div>
            )}
          </For>
        </Card>

        {/* ── The board: 4 columns, 2 below 1280 px, 1 on a phone ─────────── */}
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
          <For each={tiles()}>{(t) => <Tile tile={t} />}</For>
        </div>

        {/* ── Setup strip (admins only; the server leaves it out otherwise) ── */}
        <Show when={setup()}>
          {(s) => (
            <Card class="mt-5 px-5 py-3.5 flex flex-wrap items-center gap-x-7 gap-y-2 text-sm">
              <b class={`font-extrabold ${INK}`}>Setup</b>
              <span class={MUTED}>
                <span class={s().sync.ok ? "text-status-green dark:text-emerald-300 font-bold" : `${CRIMSON} font-bold`} aria-hidden="true">{s().sync.ok ? "✓" : "✗"}</span>{" "}
                {s().sync.text}
              </span>
              <span class={MUTED}>
                <span class={s().tokens.ok ? "text-status-green dark:text-emerald-300 font-bold" : `${CRIMSON} font-bold`} aria-hidden="true">{s().tokens.ok ? "✓" : "✗"}</span>{" "}
                {s().tokens.text}
              </span>
              <span class={`inline-flex items-center gap-2 ${MUTED}`}>
                <Dot tone={s().pages.tone} />
                {s().pages.text}
              </span>
              <A href={s().link} class={`ml-auto font-semibold ${MUTED} hover:text-brand-ink dark:hover:text-gray-100 ${FOCUS}`}>
                Setup ›
              </A>
            </Card>
          )}
        </Show>

        <p class={`mt-8 text-sm ${MUTED}`}>
          <A href={LEDGER_LINK} class={`font-bold ${INK} hover:underline ${FOCUS}`}>
            Project ledger ›
          </A>
          <span class="ml-3">The old Home, with every live project and its numbers.</span>
        </p>

        <Show when={tiles().some((t) => t.notAvailable.length)}>
          <p class={`mt-2 text-sm ${MUTED}`}>"{NOT_AVAILABLE}" marks a figure whose source is not built on this server yet.</p>
        </Show>
      </Show>
    </div>
  );
}
