import { For, Show, createEffect, createResource, createSignal } from "solid-js";
import { creativeTags, dismissTagSuggestion, saveCreativeTags, suggestCreativeTags } from "../../services/growth";
import { FIELD, GHOST_BTN, LABEL, PRIMARY_BTN } from "../creatives/CreativeUI";
import { errorMessage } from "../../utils/apiErrors";

// ─── "Tags" side panel on a creative (Growth 2) ──────────────────────────────
// Hook type, format, language, length, price on screen, presenter and notes, for the
// creative scorecard. The video team, coordination and admins tag; a campaign manager
// reads. A save confirms the tags: only confirmed tags count on the scorecard.
//
// With the server's AI tags on (SCORECARD_AI_TAGS, off by default), "Suggest with
// Claude" fills the boxes from the creative's title, notes and ad text. The tags then
// read "Suggested" until a person saves (confirms) or dismisses them.
const READ_ROLES = ["admin", "campaign_manager", "coordination", "creative"];
const BLANK = { hook_type: "", format: "", language: "", length_sec: "", has_price_on_screen: "", presenter: "", notes: "" };

const role = () => {
  try {
    return JSON.parse(localStorage.getItem("auth") || "null")?.role ?? null;
  } catch {
    return null;
  }
};

const formOf = (t) => ({
  hook_type: t?.hook_type || "",
  format: t?.format || "",
  language: t?.language || "",
  length_sec: t?.length_sec ?? "",
  has_price_on_screen: t?.has_price_on_screen == null ? "" : t.has_price_on_screen ? "yes" : "no",
  presenter: t?.presenter || "",
  notes: t?.notes || "",
});

const when = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

export default function CreativeTagsPanel(props) {
  const [res, { mutate }] = createResource(
    () => (READ_ROLES.includes(role()) && props.code ? props.code : false),
    (code) => creativeTags(code).then((r) => r?.data),
  );
  const [form, setForm] = createSignal({ ...BLANK });
  const [busy, setBusy] = createSignal("");
  const [note, setNote] = createSignal({ text: "", bad: false });

  const d = () => (res.error ? null : res());
  const tag = () => d()?.tag;
  const status = () => tag()?.status ?? "none";
  const canEdit = () => !!d()?.can_edit;
  const hidden = () => res.error && [403, 404].includes(res.error?.status);

  createEffect(() => {
    const t = tag();
    if (t) setForm(formOf(t));
  });

  const set = (k, v) => setForm({ ...form(), [k]: v });
  const changed = () => JSON.stringify(form()) !== JSON.stringify(formOf(tag()));

  // The list's choices, plus the row's own value if the list no longer has it.
  const opts = (field, value) => {
    const list = d()?.choices?.[field] ?? [];
    return value && !list.some((c) => c.value === value) ? [...list, { value, label: value.replace(/_/g, " ") }] : list;
  };

  const run = async (what, call, okText) => {
    setBusy(what);
    setNote({ text: "", bad: false });
    try {
      const r = await call();
      if (r?.data) mutate(r.data);
      setNote({ text: r?.message || okText, bad: false });
      props.onChange?.(r?.data?.tag);
    } catch (e) {
      setNote({ text: errorMessage(e, "That did not work. Try again."), bad: true });
    } finally {
      setBusy("");
    }
  };

  const save = () => {
    const f = form();
    const body = {
      hook_type: f.hook_type, format: f.format, language: f.language,
      length_sec: f.length_sec === "" || f.length_sec == null ? null : Number(f.length_sec),
      has_price_on_screen: f.has_price_on_screen || null,
      presenter: f.presenter, notes: f.notes,
    };
    return run("save", () => saveCreativeTags(props.code, body), "Tags saved.");
  };
  const dismiss = () => run("dismiss", () => dismissTagSuggestion(props.code, ""), "Claude's suggestion was dismissed.");
  const suggest = () => run("suggest", () => suggestCreativeTags(props.code), "Claude suggested tags. Check them and save.");

  const select = (field, label, key = field) => (
    <label class="block">
      <span class={LABEL}>{label}</span>
      <select class={FIELD} value={form()[key]} disabled={!canEdit() || !!busy()} onChange={(e) => set(key, e.currentTarget.value)}>
        <option value="">Not set</option>
        <For each={opts(field, form()[key])}>{(c) => <option value={c.value}>{c.label}</option>}</For>
      </select>
    </label>
  );

  return (
    <Show when={!hidden() && READ_ROLES.includes(role())}>
      <aside class={`${props.class ?? ""} rounded-xl border border-[#e3e5ee] dark:border-gray-700 bg-white dark:bg-gray-800 p-5 text-sm`} aria-label="Tags">
        <div class="flex items-start justify-between gap-2 mb-1">
          <h2 class="text-base font-bold text-[#141826] dark:text-white">Tags</h2>
          <StatusChip status={status()} source={tag()?.source} />
        </div>
        <p class="text-xs text-[#8f96ad] dark:text-gray-400 mb-4">
          For the creative scorecard: which hook, format and language bring the cheapest qualified lead. Only saved
          (confirmed) tags count there.
        </p>

        <Show when={!res.loading || d()} fallback={<p class="py-6 text-center text-[#8f96ad]">Loading…</p>}>
          <Show when={res.error && !hidden()}>
            <p class="mb-3 text-[13px] text-[#990010] dark:text-red-300">{errorMessage(res.error, "Could not load the tags.")}</p>
          </Show>
          <Show when={d()}>
            <Show when={status() === "suggested"}>
              <div class="mb-4 rounded-lg border border-[#C9D6E8] dark:border-[#2A3F5F] bg-[#EEF2F7] dark:bg-[#1A2B45] px-3 py-2.5 text-[13px] text-[#141826] dark:text-[#A9C1E0]">
                <p class="font-semibold">Suggested by Claude: not counted until a person saves them.</p>
                <Show when={tag()?.ai_reason}>
                  <p class="mt-1">{tag().ai_reason}</p>
                </Show>
              </div>
            </Show>
            <Show when={(d().wearing_out_ads ?? []).length}>
              <p class="mb-4 rounded-lg bg-[#fbe9ea] dark:bg-red-900/30 px-3 py-2 text-[13px] text-[#990010] dark:text-red-300">
                Wearing out on {d().wearing_out_ads.length} ad{d().wearing_out_ads.length === 1 ? "" : "s"} (frequency high, results
                worse than the ad's best week). Consider a fresh version.
              </p>
            </Show>

            <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {select("hook_type", "Hook type")}
              {select("format", "Format")}
              {select("language", "Language")}
              <label class="block">
                <span class={LABEL}>Length (seconds)</span>
                <input type="number" min="0" max="3600" inputmode="numeric" class={FIELD} value={form().length_sec}
                       disabled={!canEdit() || !!busy()} placeholder={tag()?.kind === "video" ? "e.g. 30" : "Videos only"}
                       onInput={(e) => set("length_sec", e.currentTarget.value)} />
              </label>
              <label class="block">
                <span class={LABEL}>Price on screen</span>
                <select class={FIELD} value={form().has_price_on_screen} disabled={!canEdit() || !!busy()}
                        onChange={(e) => set("has_price_on_screen", e.currentTarget.value)}>
                  <option value="">Not known</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </label>
              <label class="block">
                <span class={LABEL}>Presenter</span>
                <input type="text" maxlength="120" class={FIELD} value={form().presenter} disabled={!canEdit() || !!busy()}
                       placeholder="Optional" onInput={(e) => set("presenter", e.currentTarget.value)} />
              </label>
            </div>
            <label class="block mt-3">
              <span class={LABEL}>Notes</span>
              <textarea rows="2" maxlength="2000" class={FIELD} value={form().notes} disabled={!canEdit() || !!busy()}
                        onInput={(e) => set("notes", e.currentTarget.value)} />
            </label>

            <Show when={note().text}>
              <p class={`mt-3 text-[13px] ${note().bad ? "text-[#990010] dark:text-red-300" : "text-[#15966A] dark:text-green-300"}`} role="status">
                {note().text}
              </p>
            </Show>

            <Show when={canEdit()} fallback={<p class="mt-3 text-xs text-[#8f96ad]">The video team, coordination and admins can change tags.</p>}>
              <div class="mt-4 flex flex-wrap gap-2">
                <button type="button" class={PRIMARY_BTN} disabled={!!busy() || ((status() === "confirmed" || status() === "none") && !changed())} onClick={save}>
                  {busy() === "save" ? "Saving…" : status() === "suggested" ? "Confirm tags" : "Save tags"}
                </button>
                <Show when={status() === "suggested"}>
                  <button type="button" class={GHOST_BTN} disabled={!!busy()} onClick={dismiss}>
                    {busy() === "dismiss" ? "Dismissing…" : "Dismiss suggestion"}
                  </button>
                </Show>
                <Show when={d().ai_tags && status() !== "confirmed" && status() !== "suggested"}>
                  <button type="button" class={GHOST_BTN} disabled={!!busy()} onClick={suggest}>
                    {busy() === "suggest" ? "Asking Claude…" : "Suggest with Claude"}
                  </button>
                </Show>
              </div>
            </Show>

            <div class="mt-3 space-y-0.5 text-[11.5px] text-[#8f96ad] dark:text-gray-500">
              <Show when={tag()?.tagged_at}>
                <p>Tagged {tag().source === "ai" ? "by Claude, " : ""}{tag().tagged_by ? `by ${tag().tagged_by}, ` : ""}{when(tag().tagged_at)}</p>
              </Show>
              <Show when={tag()?.confirmed_at}>
                <p>Confirmed by {tag().confirmed_by || "—"}, {when(tag().confirmed_at)}</p>
              </Show>
            </div>
          </Show>
        </Show>
      </aside>
    </Show>
  );
}

function StatusChip(props) {
  const look = () => ({
    confirmed: ["Confirmed", "bg-[#E9F7F1] text-[#15966A] dark:bg-green-900/30 dark:text-green-300"],
    suggested: ["Suggested", "bg-[#EEF2F7] text-[#141826] dark:bg-[#1A2B45] dark:text-[#A9C1E0]"],
    draft: ["Not confirmed", "bg-[#FBF3E2] text-[#B07A14] dark:bg-amber-900/30 dark:text-amber-300"],
  }[props.status] ?? ["Not tagged", "bg-[#F1F4F9] text-[#5d6478] dark:bg-gray-700 dark:text-gray-300"]);
  return (
    <span class={`inline-flex items-center px-2 py-0.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap ${look()[1]}`}
          title={props.status === "confirmed" && props.source === "ai" ? "Claude's suggestion, accepted by a person" : undefined}>
      {look()[0]}
    </span>
  );
}
