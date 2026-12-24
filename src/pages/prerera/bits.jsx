import { For, Show, createResource, createSignal, createUniqueId, onCleanup, untrack } from "solid-js";
import { projectTypes } from "../../services/preRera";
import { FILE_TYPES } from "./preReraLogic";

// Small pieces shared by the pre-RERA screens: the marking screen, the admin settings and the
// letters. Nothing here is under 13px, and every box has a label a screen reader reads.

export const MUTED = "text-brand-mute dark:text-gray-400";
export const INK = "text-brand-ink dark:text-gray-100";
export const WARN = "text-[#8A5A00] dark:text-amber-300";
export const BAD = "text-brand-crimson dark:text-red-300";
export const GOOD = "text-[#0F7350] dark:text-green-300";
export const PANEL = "rounded-xl border border-brand-line dark:border-[#232a42] bg-white dark:bg-[#121729]";
export const LINK =
  "underline underline-offset-2 text-brand-crimson dark:text-red-300 hover:no-underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson disabled:opacity-50";
export const BOX =
  "w-full rounded-lg border border-brand-line dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-[15px] text-brand-ink dark:text-gray-100 placeholder:text-brand-grey focus:outline-none focus:border-brand-crimson focus:ring-2 focus:ring-brand-crimson/30 disabled:opacity-60 disabled:cursor-not-allowed";

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const orNone = (v) => (String(v ?? "").trim() ? v : "Not set");

// "2026-12-24" or a time from the server → "24 Dec 2026". A plain date is read as that day here,
// not as midnight in London.
export const fmtDay = (iso) => {
  if (!iso) return "";
  const s = String(iso);
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00` : s);
  return isNaN(d) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

const PILL = {
  crimson: "bg-brand-crimson-tint text-brand-crimson dark:bg-red-900/30 dark:text-red-300",
  green: "bg-[#E9F7F1] text-[#0F7350] dark:bg-green-900/30 dark:text-green-300",
  gold: "bg-[#FBF3E2] text-[#8A5A00] dark:bg-amber-900/30 dark:text-amber-300",
  navy: "bg-[#EEF2F7] text-brand-ink dark:bg-[#1A2B45] dark:text-[#A9C1E0]",
  slate: "bg-[#F1F4F9] text-brand-mute dark:bg-gray-700 dark:text-gray-300",
};
export const Pill = (props) => (
  <span class={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap ${PILL[props.tone ?? "slate"]} ${props.class ?? ""}`}>
    {props.children}
  </span>
);
export const STATUS_TONE = { unmarked: "crimson", number_missing: "gold", awaited: "navy", registered: "green" };

const NOTE = {
  gold: "border-[#F2DFB6] bg-[#FBF3E2] text-[#6d4b0c] dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200",
  crimson: "border-brand-crimson-pale bg-brand-crimson-tint text-brand-crimson dark:border-[#5a2630] dark:bg-red-900/20 dark:text-red-300",
  slate: "border-brand-line bg-[#F8F9FC] text-brand-ink dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200",
};
export const Note = (props) => (
  <div role={props.role} class={`rounded-xl border px-4 py-3 leading-relaxed ${NOTE[props.tone ?? "slate"]} ${props.class ?? "text-[15px]"}`}>
    {props.children}
  </div>
);

// One box with its label, its help line and its error, joined for a screen reader. `children` is
// called once with { id, describedby, invalid }.
export function Labelled(props) {
  const id = createUniqueId();
  const error = () => props.error;
  return (
    <div class={props.class}>
      <label for={id} class={`block mb-1 font-semibold ${INK} ${props.labelClass ?? "text-[14px]"}`}>
        {props.label}
        <Show when={props.optional}><span class={`font-normal ${MUTED}`}> (optional)</span></Show>
      </label>
      {untrack(() => props.children({ id, describedby: `${id}-more`, get invalid() { return !!error(); } }))}
      <div id={`${id}-more`}>
        <Show when={props.help}><p class={`mt-1 text-[13px] ${MUTED}`}>{props.help}</p></Show>
        <Show when={error()}><p class={`mt-1 text-[14px] font-medium ${BAD}`} role="alert">{error()}</p></Show>
      </div>
    </div>
  );
}

// A private file to upload: a PDF, a picture or a Word document.
export const FileBox = (props) => (
  <input id={props.id} type="file" accept={FILE_TYPES.join(",")} aria-describedby={props.describedby} aria-invalid={props.invalid}
    class={`${BOX} file:mr-3 file:rounded-md file:border-0 file:bg-[#F1F4F9] file:px-3 file:py-1.5 file:text-[14px] file:font-semibold file:text-brand-ink dark:file:bg-gray-700 dark:file:text-gray-100`}
    onChange={(e) => props.onFile(e.currentTarget.files?.[0] ?? null)} />
);

// The server's list of project types, grouped by industry. Until it is here (or when it could not be
// read) the box still shows the type that is saved.
export function TypeSelect(props) {
  const [types] = createResource(() => projectTypes().catch(() => null));
  const list = () => types()?.types ?? [];
  const known = () => list().some((t) => t.value === props.value);
  return (
    <select id={props.id} aria-describedby={props.describedby} class={props.class ?? BOX} disabled={props.disabled}
      onChange={(e) => props.onChange(e.currentTarget.value, list())}>
      <option value="" selected={!props.value}>{props.blank ?? "Not set"}</option>
      <Show when={props.value && !known()}>
        <option value={props.value} selected>{props.valueLabel || props.value}</option>
      </Show>
      <For each={types()?.industries ?? []}>
        {(industry) => (
          <optgroup label={industry}>
            <For each={list().filter((t) => t.industry === industry)}>
              {(t) => <option value={t.value} selected={t.value === props.value}>{t.label}</option>}
            </For>
          </optgroup>
        )}
      </For>
    </select>
  );
}

// A part that opens when it is asked for. What is in it (and any request it makes) starts only then:
// `children` is a function, called the first time it opens.
export function Fold(props) {
  const [seen, setSeen] = createSignal(false);
  return (
    <details class={props.class} onToggle={(e) => { if (e.currentTarget.open) setSeen(true); }}>
      <summary class={`cursor-pointer font-semibold ${INK} rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson`}>
        {props.title}
      </summary>
      <Show when={seen()}><div class="mt-3">{untrack(() => props.children())}</div></Show>
    </details>
  );
}

// "Open the letter": fetches the private file with the login's token. onOpened runs after it opened.
export function OpenFile(props) {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const run = async (e) => {
    e.stopPropagation();
    if (busy()) return;
    setBusy(true);
    setError("");
    try {
      await props.open();
      props.onOpened?.();
    } catch (err) {
      setError(err?.message || "The file could not be opened.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <span class="inline-flex flex-wrap items-center gap-x-2">
      <button type="button" class={`font-semibold ${LINK} ${props.class ?? "text-[14px]"}`} disabled={busy()} onClick={run}>
        {busy() ? "Opening…" : props.children}
      </button>
      <Show when={error()}><span role="alert" class={`text-[13px] ${BAD}`}>{error()}</span></Show>
    </span>
  );
}

// "Saved" and "could not save": big enough to read, read out by a screen reader, and drawn inside the
// page, so it is still there in full screen.
export function useNotice() {
  const [msg, setMsg] = createSignal(null);
  let timer;
  const show = (m, tone = "green") => {
    clearTimeout(timer);
    setMsg({ m, tone });
    timer = setTimeout(() => setMsg(null), tone === "crimson" ? 8000 : 4000);
  };
  onCleanup(() => clearTimeout(timer));
  const View = () => (
    <div aria-live="polite" class="fixed top-5 inset-x-0 z-[90] flex justify-center px-4 pointer-events-none">
      <Show when={msg()}>
        <div class={`pointer-events-auto max-w-[760px] rounded-2xl px-6 py-4 text-[17px] font-semibold text-white shadow-xl ${
          msg().tone === "crimson" ? "bg-brand-crimson" : "bg-[#0F7350]"}`}>
          {msg().m}
        </div>
      </Show>
    </div>
  );
  return { show, View };
}

// { field: "message" } from an API error, whichever way the server sent the fields.
export const fieldErrors = (e) => {
  const f = e?.fields ?? e?.data?.error?.fields;
  if (!f || typeof f !== "object") return {};
  return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(Array.isArray(v) ? v[0] : v)]));
};
