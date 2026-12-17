import { For, Show, createEffect, createSignal, onCleanup, splitProps } from "solid-js";
import { useLocation, useSearchParams } from "@solidjs/router";
import AboutChip from "../kb/AboutChip";
import { clearActiveTab, setActiveTab } from "../../services/kb";

// Small shared kit for the CRM and Automation pages. Same palette as the rest of
// the dashboard (src/styles/brand.js): crimson #990010, navy #141826, slate
// #5d6478, amber #B07A14 (status only), green #15966A, hairline #e3e5ee.

export const fmtInt = (n) => (n == null ? "—" : Number(n).toLocaleString("en-IN"));
export const fmtRs = (v) => {
  if (v == null || v === "") return "—";
  const n = Number(v);
  return isFinite(n) ? "₹" + Math.round(n).toLocaleString("en-IN") : "—";
};
export const fmtPct = (v) => (v == null ? "—" : `${Number(v).toFixed(1)}%`);
export const fmtWhen = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
};
export const ago = (iso) => {
  if (!iso) return "—";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
};
export const currentRole = () => {
  try {
    return JSON.parse(localStorage.getItem("auth") || "{}")?.role ?? null;
  } catch {
    return null;
  }
};

export function PageHeader(props) {
  return (
    <div class="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div>
        <div class="flex items-center gap-2 flex-wrap">
          <h1 class="text-[clamp(24px,3vw,30px)] leading-tight font-extrabold text-brand-ink dark:text-gray-50 tracking-tight">{props.title}</h1>
          <AboutChip />
        </div>
        <Show when={props.sub}>
          <p class="mt-1 text-sm text-brand-mute dark:text-gray-400 max-w-3xl">{props.sub}</p>
        </Show>
      </div>
      <Show when={props.actions}>
        <div class="flex flex-wrap items-center gap-2">{props.actions}</div>
      </Show>
    </div>
  );
}

export function Card(props) {
  return (
    <div
      class={`bg-white dark:bg-[#121729] rounded-[18px] border border-brand-line dark:border-[#232a42] shadow-[0_1px_2px_rgba(20,24,38,0.04)] ${props.class ?? ""}`}
    >
      {props.children}
    </div>
  );
}

const BTN = {
  primary: "bg-brand-crimson hover:bg-brand-crimson-dark text-white shadow-[0_8px_18px_-10px_rgba(153,0,16,.8)]",
  ghost: "bg-white dark:bg-gray-800 border border-brand-line dark:border-gray-600 text-brand-ink dark:text-gray-100 hover:bg-[#f3f4f8]",
  danger: "bg-white border border-brand-crimson-pale text-brand-crimson hover:bg-brand-crimson-tint",
  green: "bg-status-green hover:bg-[#117a56] text-white",
};
export function Button(props) {
  const [p, rest] = splitProps(props, ["kind", "class", "children"]);
  return (
    <button
      {...rest}
      class={`inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[40px] rounded-[10px] text-sm font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed ${BTN[p.kind ?? "ghost"]} ${p.class ?? ""}`}
    >
      {p.children}
    </button>
  );
}

const BADGE = {
  crimson: "bg-brand-crimson-tint text-brand-crimson dark:bg-red-900/30 dark:text-red-300",
  green: "bg-[#E9F7F1] text-status-green dark:bg-green-900/30 dark:text-green-300",
  gold: "bg-[#FBF3E2] text-status-amber dark:bg-amber-900/30 dark:text-amber-300",
  navy: "bg-[#EEF2F7] text-brand-ink dark:bg-[#1A2B45] dark:text-[#A9C1E0]",
  slate: "bg-[#F1F4F9] text-brand-mute dark:bg-gray-800 dark:text-gray-400",
};
export const Badge = (props) => (
  <span class={`inline-flex items-center px-2 py-0.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap ${BADGE[props.tone ?? "slate"]}`}>
    {props.children}
  </span>
);

export const Tile = (props) => (
  <Card class="px-4 py-3.5">
    <p class="text-[12.5px] font-medium text-brand-mute dark:text-gray-400">{props.label}</p>
    <p class={`mt-1 text-xl font-semibold tabular-nums ${props.valueClass ?? "text-brand-ink dark:text-gray-50"}`}>{props.value}</p>
    <Show when={props.sub}>
      <p class="mt-0.5 text-xs text-brand-grey">{props.sub}</p>
    </Show>
  </Card>
);

export function Tabs(props) {
  // props.tabs: [{key,label,count?}], props.value, props.onChange
  // props.pills: the Approvals mock-up's pill tabs (a white pill with a hairline
  // and a soft shadow for the open tab, plain text for the rest). Opt-in, so
  // the other hubs keep their underline tabs.
  return (
    <div class={`flex flex-wrap gap-1 ${props.flush || props.pills ? "" : "border-b border-brand-line dark:border-gray-700 mb-4"}`}>
      <For each={props.tabs}>
        {(t) => (
          <button
            onClick={() => props.onChange(t.key)}
            class={
              props.pills
                ? `px-4 py-2 rounded-full text-[14px] font-semibold transition ${
                    props.value === t.key
                      ? "bg-white dark:bg-[#121729] text-brand-ink dark:text-gray-50 border border-brand-line dark:border-[#232a42] shadow-[0_1px_2px_rgba(20,24,38,0.06),0_4px_12px_rgba(20,24,38,0.05)]"
                      : "border border-transparent text-brand-mute hover:text-brand-ink dark:text-gray-400 dark:hover:text-gray-100"
                  }`
                : `px-3.5 py-2 -mb-px text-sm font-semibold border-b-2 transition ${
                    props.value === t.key
                      ? "border-brand-crimson text-brand-crimson dark:text-red-300"
                      : "border-transparent text-brand-mute hover:text-brand-ink dark:text-gray-400 dark:hover:text-gray-100"
                  }`
            }
          >
            {t.label}
            <Show when={t.count != null && t.count > 0}>
              <span class="ml-1.5 inline-flex min-w-[20px] justify-center rounded-full bg-brand-crimson px-1.5 text-[11px] text-white">
                {t.count}
              </span>
            </Show>
          </button>
        )}
      </For>
    </div>
  );
}

export const Empty = (props) => (
  <div class="py-12 text-center text-sm text-brand-grey dark:text-gray-500">{props.children ?? "Nothing here yet."}</div>
);

export const Loading = () => (
  <div class="py-12 flex justify-center">
    <div class="w-7 h-7 border-[3px] border-brand-crimson-pale border-t-brand-crimson rounded-full animate-spin" />
  </div>
);

export const ErrorNote = (props) => (
  <Show when={props.error}>
    <div class="mb-4 rounded-lg border border-brand-crimson-pale bg-brand-crimson-tint px-4 py-3 text-sm text-brand-crimson">
      {String(props.error?.message ?? props.error)}
    </div>
  </Show>
);

export function Modal(props) {
  return (
    <Show when={props.open}>
      <div class="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-brand-ink/40" onClick={() => props.onClose?.()}>
        <div
          class={`w-full ${props.wide ? "max-w-3xl" : "max-w-lg"} max-h-[90vh] overflow-y-auto bg-white dark:bg-gray-900 rounded-2xl shadow-2xl p-5`}
          onClick={(e) => e.stopPropagation()}
        >
          <div class="flex items-start justify-between gap-3 mb-4">
            <h2 class="text-lg font-bold text-brand-ink dark:text-gray-50">{props.title}</h2>
            <button class="text-brand-grey hover:text-brand-ink text-xl leading-none" onClick={() => props.onClose?.()}>
              ×
            </button>
          </div>
          {props.children}
        </div>
      </div>
    </Show>
  );
}

export function Drawer(props) {
  return (
    <Show when={props.open}>
      <div class="fixed inset-0 z-[70] bg-brand-ink/30" onClick={() => props.onClose?.()} />
      <aside class="fixed right-0 top-0 bottom-0 z-[75] w-full sm:w-[520px] bg-white dark:bg-gray-900 shadow-2xl overflow-y-auto">
        {props.children}
      </aside>
    </Show>
  );
}

export const Field = (props) => (
  <label class="block mb-3">
    <span class="block text-[12.5px] font-semibold text-brand-mute dark:text-gray-400 mb-1">{props.label}</span>
    {props.children}
  </label>
);
export const inputCls =
  "w-full rounded-lg border border-brand-line dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-brand-ink dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-crimson/30";

export function DateRange(props) {
  return (
    <div class="flex items-center gap-2 text-sm">
      <input type="date" class={inputCls + " !w-auto"} value={props.start} onInput={(e) => props.onChange(e.currentTarget.value, props.end)} />
      <span class="text-brand-grey">to</span>
      <input type="date" class={inputCls + " !w-auto"} value={props.end} onInput={(e) => props.onChange(props.start, e.currentTarget.value)} />
    </div>
  );
}
export const isoDay = (d) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
export const daysAgo = (n) => isoDay(new Date(Date.now() - n * 86400000));

export function Table(props) {
  // props.cols: [{key,label,class?,render?(row)}], props.rows, props.onRow?
  return (
    <div class="overflow-x-auto">
      <table class="min-w-full text-sm">
        <thead>
          <tr class="text-left text-[11.5px] uppercase tracking-wide text-brand-grey border-b border-brand-line dark:border-gray-700">
            <For each={props.cols}>{(c) => <th class={`px-3 py-2.5 font-bold ${c.class ?? ""}`}>{c.label}</th>}</For>
          </tr>
        </thead>
        <tbody>
          <For each={props.rows}>
            {(r) => (
              <tr
                class={`border-b border-[#F0F3F8] dark:border-gray-800 ${props.onRow ? "cursor-pointer hover:bg-[#F8FAFC] dark:hover:bg-gray-800/60" : ""}`}
                onClick={() => props.onRow?.(r)}
              >
                <For each={props.cols}>
                  {(c) => (
                    <td class={`px-3 py-2.5 text-brand-ink dark:text-gray-200 ${c.class ?? ""}`}>
                      {c.render ? c.render(r) : r[c.key] ?? "—"}
                    </td>
                  )}
                </For>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </div>
  );
}

// A page made of existing pages shown as tabs (the menu redesign's "one job, one
// place" merges). The tab lives in ?section= so links and refreshes keep it. Each
// tab carries its own roles / when gate; the component inside keeps its own guard.
export function TabbedPage(props) {
  const [sp, setSp] = useSearchParams();
  const role = currentRole();
  const visible = () => props.tabs.filter((t) => (!t.roles || t.roles.includes(role)) && (t.when ? t.when() : true));
  const current = () => {
    const v = visible();
    return v.find((t) => t.key === sp.section) ?? v[0];
  };
  // The "About this page" chip explains the tab on screen, also when the URL has
  // no ?section= (then that is the first tab this role can see).
  const here = useLocation().pathname;
  createEffect(() => setActiveTab(here, current()?.key ?? null));
  onCleanup(() => clearActiveTab(here));
  return (
    <div>
      <Show when={props.title}>
        <div class="px-4 sm:px-6 lg:px-8 pt-6 flex items-center gap-2 flex-wrap">
          <h1 class="text-[clamp(24px,3vw,30px)] font-extrabold text-brand-ink dark:text-gray-50 tracking-tight">{props.title}</h1>
          <AboutChip />
        </div>
      </Show>
      {/* An optional line under the title, the same on every tab (the Setup pages show the pilot list here). */}
      {props.note}
      <Show when={visible().length > 1}>
        <Show
          when={props.variant === "pills"}
          fallback={
            <div class="px-4 sm:px-6 lg:px-8 pt-4 bg-white/70 dark:bg-transparent border-b border-brand-line dark:border-[#232a42]">
              <Tabs tabs={visible()} value={current()?.key} onChange={(k) => setSp({ section: k })} flush />
            </div>
          }
        >
          {/* variant="pills" (Inbox ▸ Approvals only): no bar under the tabs, the
              page's own header follows straight after. Changing the tab drops
              every other query param (?view=history belongs to one tab). */}
          <div class="px-6 lg:px-14 pt-7 bg-gray-50 dark:bg-gray-900">
            <Tabs tabs={visible()} value={current()?.key} onChange={(k) => setSp({ section: k, view: undefined })} pills />
          </div>
        </Show>
      </Show>
      <Show when={current()} keyed fallback={<Empty>You don't have access to this page.</Empty>}>
        {(t) => <t.component />}
      </Show>
    </div>
  );
}

export function useToast() {
  const [msg, setMsg] = createSignal(null);
  const show = (m, tone = "green") => {
    setMsg({ m, tone });
    setTimeout(() => setMsg(null), 3500);
  };
  const View = () => (
    <Show when={msg()}>
      <div
        class={`fixed bottom-5 right-5 z-[90] rounded-xl px-4 py-3 text-sm font-semibold shadow-xl ${
          msg().tone === "crimson" ? "bg-brand-crimson text-white" : "bg-brand-ink text-white"
        }`}
      >
        {msg().m}
      </div>
    </Show>
  );
  return { show, View };
}
