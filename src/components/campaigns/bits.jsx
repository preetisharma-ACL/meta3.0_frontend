import { For, Show, createSignal } from "solid-js";
import { Badge, daysAgo, fmtInt, fmtPct, fmtRs, inputCls, isoDay } from "../crm/ui";
import { timeLabel } from "../../services/campaignsOverview";

// Small pieces the Campaigns dashboard, its drill-down and its All campaigns tab share, so a
// colour or a pill can never mean one thing on one screen and another on the next.

export const RANGES = [
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
  { key: "custom", label: "Custom" },
  { key: "all", label: "All time" },
];

export const COLOURS = {
  green: "bg-[#E9F7F1] text-status-green ring-1 ring-[#C6EBDB] dark:bg-emerald-900/30 dark:text-emerald-300",
  amber: "bg-[#FBF3E2] text-status-amber ring-1 ring-[#F0DDB3] dark:bg-amber-900/30 dark:text-status-amber-light",
  red: "bg-brand-crimson-tint text-brand-crimson ring-1 ring-brand-crimson-pale dark:bg-red-900/30 dark:text-brand-crimson-light",
  grey: "bg-[#F1F4F9] text-brand-mute ring-1 ring-brand-line dark:bg-gray-800 dark:text-gray-400",
  too_early: "bg-[#F1F4F9] text-brand-grey ring-1 ring-brand-line dark:bg-gray-800 dark:text-gray-500",
};

// Indian short form, because a crore of spend in full digits is unreadable at a glance.
export const shortRs = (v) => {
  if (v == null || v === "") return "—";
  const n = Number(v);
  if (!isFinite(n)) return "—";
  if (Math.abs(n) >= 1e7) return `₹${(n / 1e7).toFixed(2)}Cr`;
  if (Math.abs(n) >= 1e5) return `₹${(n / 1e5).toFixed(2)}L`;
  return fmtRs(n);
};

// "₹412 · 1.2×" in the row's colour. With no ideal CPL there is nothing to compare against, so
// the pill is grey and says so; under five leads a campaign row says "too early" instead.
export function CplPill(props) {
  const colour = () => COLOURS[props.colour] ?? COLOURS.grey;
  return (
    <span class={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-semibold tabular-nums whitespace-nowrap ${colour()}`}>
      <Show when={props.colour === "too_early"} fallback={<>{props.cpl == null ? "No leads" : fmtRs(props.cpl)}</>}>
        too early
      </Show>
      <Show when={props.x != null} fallback={
        <Show when={props.noIdeal}><span class="opacity-75">· no ideal</span></Show>
      }>
        <span class="opacity-75">· {props.x}×</span>
      </Show>
    </span>
  );
}

// The bar under a CPL pill, with a mark where the ideal sits. Capped at 2x so a runaway campaign
// cannot squash every other bar on the page to nothing.
export function CplBar(props) {
  const pct = () => Math.min(((props.x ?? 0) / 2) * 100, 100);
  const tone = () => ({ green: "#15966A", amber: "#C4802B", red: "#990010" }[props.colour] ?? "#c3c8d4");
  return (
    <Show when={props.x != null}>
      <div class="mt-1 h-1 w-24 rounded-full bg-[#F1F4F9] dark:bg-gray-700 relative overflow-visible">
        <div class="h-full rounded-full" style={{ width: `${pct()}%`, background: tone() }} />
        <span class="absolute top-[-2px] h-2 w-px bg-brand-mute dark:bg-gray-400" style={{ left: "50%" }} />
      </div>
    </Show>
  );
}

export function QualityBadge(props) {
  return (
    <Show when={props.quality} fallback={<Badge tone="slate">No feedback</Badge>}>
      <Badge tone={props.quality.qualified_pct >= 50 ? "green" : "gold"}>
        {fmtPct(props.quality.qualified_pct)} qualified
      </Badge>
    </Show>
  );
}

// 7 days · 30 days · 90 days · Custom · All time. props.sp is the page's search params;
// props.onRange(patch) writes range/from/to back to the URL.
export function RangeChips(props) {
  const active = () => (props.sp.from || props.sp.to ? "custom" : props.sp.range || "30d");
  const [open, setOpen] = createSignal(false);
  const [from, setFrom] = createSignal(props.sp.from || daysAgo(29));
  const [to, setTo] = createSignal(props.sp.to || isoDay(new Date()));
  const pick = (key) => {
    if (key === "custom") { setOpen(true); return; }
    setOpen(false);
    props.onRange({ range: key, from: undefined, to: undefined });
  };
  const valid = () => from() && to() && from() <= to();
  return (
    <div class="flex flex-col items-end gap-2">
      <div class="flex flex-wrap items-center gap-1.5">
        <For each={RANGES}>
          {(r) => (
            <button
              onClick={() => pick(r.key)}
              class={`px-3 py-1.5 rounded-full text-[13px] font-semibold transition ${
                active() === r.key
                  ? "bg-brand-ink text-white dark:bg-gray-100 dark:text-gray-900"
                  : "bg-white text-brand-mute ring-1 ring-brand-line hover:text-brand-ink dark:bg-gray-900 dark:text-gray-400 dark:ring-gray-700"
              }`}
            >
              {r.label}
            </button>
          )}
        </For>
      </div>
      <Show when={open() || active() === "custom"}>
        <div class="flex flex-wrap items-center gap-2 text-[13px] text-brand-mute dark:text-gray-400">
          <span>From</span>
          <input type="date" class={`${inputCls} !w-auto`} value={from()} max={to()}
                 onInput={(e) => setFrom(e.currentTarget.value)} />
          <span>to</span>
          <input type="date" class={`${inputCls} !w-auto`} value={to()} min={from()}
                 max={isoDay(new Date())} onInput={(e) => setTo(e.currentTarget.value)} />
          <button
            disabled={!valid()}
            class="px-3 py-1.5 rounded-lg text-[13px] font-semibold text-white bg-brand-crimson disabled:opacity-50"
            onClick={() => props.onRange({ range: undefined, from: from(), to: to() })}
          >
            Show
          </button>
        </div>
      </Show>
    </div>
  );
}

// A client's balance with what it buys. `b` carries balance, leads_left, days_left,
// balance_known, balance_stale, balance_as_of. A figure older than ten minutes always says when
// it was worked out — never an old number dressed as a current one.
export function BalanceCell(props) {
  const b = () => props.b;
  const tone = () =>
    b()?.days_left != null && b().days_left < 3 ? "text-brand-crimson dark:text-brand-crimson-light font-semibold"
      : b()?.days_left != null && b().days_left < 7 ? "text-status-amber" : "text-brand-grey";
  return (
    <Show when={b()?.balance != null} fallback={
      <Show when={props.loading} fallback={<span class="text-brand-grey" title="The balance could not be worked out">—</span>}>
        <div class="h-4 w-20 rounded bg-[#F1F4F9] dark:bg-gray-800 animate-pulse" />
      </Show>
    }>
      <p class="text-[15px] font-bold tabular-nums text-brand-ink dark:text-gray-100">{shortRs(b().balance)}</p>
      <p class={`text-[12.5px] tabular-nums ${tone()}`}>
        <Show when={b().leads_left != null} fallback="balance only">
          ≈ {fmtInt(b().leads_left)} leads · {b().days_left ?? "—"} day{b().days_left === 1 ? "" : "s"} left
        </Show>
      </p>
      <Show when={b().balance_stale && b().balance_as_of}>
        <p class="text-[11.5px] text-brand-grey">as of {timeLabel(b().balance_as_of)}</p>
      </Show>
    </Show>
  );
}

// A drop-down with a search box, for lists too long to scroll through (clients, ad accounts).
// props.options: [{ id, name, count? }]; props.value: the picked id, or "" for none;
// props.placeholder: what it says with nothing picked ("Every client"); props.onChange(id | "").
export function SearchableSelect(props) {
  const [open, setOpen] = createSignal(false);
  const [query, setQuery] = createSignal("");
  let box;
  const shown = () => {
    const q = query().trim().toLowerCase();
    return q ? props.options.filter((o) => o.name.toLowerCase().includes(q)) : props.options;
  };
  const picked = () => props.options.find((o) => o.id === props.value);
  const close = () => { setOpen(false); setQuery(""); };
  const choose = (id) => { props.onChange(id); close(); };
  const toggle = () => {
    if (open()) { close(); return; }
    setOpen(true);
    queueMicrotask(() => box?.focus());
  };
  const row = "px-3 py-2 text-[13.5px] cursor-pointer truncate flex items-center justify-between gap-3 hover:bg-brand-crimson-tint dark:hover:bg-red-900/20";
  const on = "text-brand-crimson dark:text-red-300 font-semibold bg-brand-crimson-tint/60 dark:bg-red-900/20";
  const off = "text-brand-ink dark:text-gray-100";
  return (
    <div class="relative">
      <button
        type="button" onClick={toggle} aria-haspopup="listbox" aria-expanded={open()}
        class={`${inputCls} !w-auto min-w-[170px] max-w-[260px] flex items-center justify-between gap-2 text-left ${
          props.value ? "!border-brand-crimson dark:!border-red-400" : ""}`}
      >
        <span class="truncate">{picked()?.name ?? (props.value ? props.loadingLabel ?? props.placeholder : props.placeholder)}</span>
        <span class={`text-brand-grey text-[11px] transition-transform ${open() ? "rotate-180" : ""}`}>▼</span>
      </button>
      <Show when={open()}>
        <div class="fixed inset-0 z-40" onClick={close} />
        <div class="absolute z-50 mt-1 w-[300px] max-w-[85vw] rounded-xl border border-brand-line dark:border-gray-600 bg-white dark:bg-gray-800 shadow-xl overflow-hidden">
          <div class="p-2 border-b border-[#F0F3F8] dark:border-gray-700">
            <input
              ref={box} class={inputCls} value={query()} placeholder="Type to search"
              onInput={(e) => setQuery(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") close();
                if (e.key === "Enter" && shown().length === 1) choose(shown()[0].id);
              }}
            />
          </div>
          <ul class="max-h-64 overflow-y-auto" role="listbox">
            <li role="option" aria-selected={!props.value} class={`${row} ${props.value ? off : on}`}
                onClick={() => choose("")}>
              {props.placeholder}
            </li>
            <For each={shown()}>
              {(o) => (
                <li role="option" aria-selected={props.value === o.id} title={o.name}
                    class={`${row} ${props.value === o.id ? on : off}`} onClick={() => choose(o.id)}>
                  <span class="truncate">{o.name}</span>
                  <Show when={o.count != null}>
                    <span class="shrink-0 text-[12px] tabular-nums text-brand-grey">{fmtInt(o.count)}</span>
                  </Show>
                </li>
              )}
            </For>
            <Show when={!shown().length}>
              <li class="px-3 py-4 text-center text-[13px] text-brand-grey">
                {props.options.length ? "Nothing matches" : props.emptyLabel ?? "Nothing to choose from"}
              </li>
            </Show>
          </ul>
        </div>
      </Show>
    </div>
  );
}

// What the four CPL colours mean, in one line, wherever the pills are shown.
export function ColourLegend() {
  const chip = "inline-flex items-center rounded-full px-2 py-0.5 text-[12px] font-semibold";
  return (
    <p class="flex flex-wrap items-center gap-1.5 text-[12.5px] text-brand-grey">
      <span>CPL against the ideal CPL:</span>
      <span class={`${chip} ${COLOURS.green}`}>at or under ideal</span>
      <span class={`${chip} ${COLOURS.amber}`}>up to 1.5×</span>
      <span class={`${chip} ${COLOURS.red}`}>over 1.5×</span>
      <span class={`${chip} ${COLOURS.grey}`}>no ideal set</span>
    </p>
  );
}
