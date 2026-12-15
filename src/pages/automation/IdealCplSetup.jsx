import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import FromHomeChip from "../../components/common/FromHomeChip";
import {
  getCard, listPairs, nextCard, pairHistory, saveIdealCpl, skipPair,
} from "../../services/cplSetup";
import { Button, Loading, fmtWhen } from "../../components/crm/ui";
import { setCplSetupLeft } from "../../stores/cplSetupLeft";
import {
  cleanCplInput, cplWarning, isConflict, keyAction, num, queueState, rupees, waitingLine, waitingTitle,
} from "./cplSetupLogic";

// Automation ▸ Set ideal CPLs. Automation skips every campaign whose client + project has no
// ideal CPL, and on 9 Dec 2026 that was 145 of 146 pairs. This screen clears that backlog.
//
// Alok asked for one project on the whole screen, big fonts, easy to read, and the next one
// appearing the moment this one is saved. So: NOTHING on this page is under 18px (which is why
// the tabs, the table and the message here are this page's own and not the small ones from the
// UI kit), a Full screen button, Enter to save and S to skip.
//
// What it never does: save a suggestion by itself. A number reaches the database because
// somebody clicked a suggestion or typed one and then pressed Save.

// The decisions with a right and a wrong answer (which key does what, when the page may say
// "all done", what counts as "somebody else set it") live in ./cplSetupLogic.js, where
// `npm run verify:cpl-setup` checks them.

const lakh = (v) => `₹${num(v, 2)} lakh${Number(v) >= 100 ? ` (₹${num(Number(v) / 100, 2)} Cr)` : ""}`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const firstOf = (x) => (Array.isArray(x) ? x[0] : x) || "";

const MUTED = "text-[#5d6478] dark:text-gray-400";
const INK = "text-[#141826] dark:text-gray-100";
const WARN = "text-[#8A5A00] dark:text-amber-300";
const BAD = "text-[#990010] dark:text-red-300";
const LABEL = `text-[18px] font-semibold ${MUTED}`;
const BOX =
  "w-full rounded-lg border-2 border-[#e3e5ee] dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-[20px] text-[#141826] dark:text-gray-100 focus:outline-none focus:border-[#990010]";

// The kit's Button at this page's size.
const Btn = (props) => (
  <Button {...props} class={`!text-[18px] !min-h-[48px] !px-5 ${props.class ?? ""}`} />
);

// The tiles, in the order Alok listed them. `edit` names the project detail a person may type
// or correct; the server checks each one and ignores anything that is not one of these.
const TILES = [
  { key: "type", label: "Type",
    get: (c) => c.project.property_type_label || c.project.property_type || "Not set" },
  { key: "where", label: "City and locality",
    get: (c) => [c.project.city, c.project.location].filter(Boolean).join(" · ") || "Not set" },
  { key: "starting_price_lakh", label: "Starting price", edit: "starting_price_lakh", price: true,
    placeholder: "85", get: (c) => (c.project.starting_price_lakh != null ? lakh(c.project.starting_price_lakh) : null) },
  { key: "top_price_lakh", label: "Top price", edit: "top_price_lakh", price: true,
    placeholder: "240", get: (c) => (c.project.top_price_lakh != null ? lakh(c.project.top_price_lakh) : null) },
  { key: "configurations", label: "Configurations", edit: "configurations",
    placeholder: "2, 3 BHK", get: (c) => c.project.configurations || null },
  { key: "unit_sizes", label: "Sizes", edit: "unit_sizes",
    placeholder: "1,150 to 2,400 sq ft", get: (c) => c.project.unit_sizes || null },
  { key: "possession", label: "Possession", edit: "possession",
    placeholder: "Dec 2028 or Ready to move", get: (c) => c.project.possession || null },
  { key: "rera", label: "RERA", get: (c) => c.project.rera_number || "Not set" },
];

const CLIENT_TYPE = { cpl: "CPL client", retainer: "Retainer client", hybrid: "Hybrid client" };
const SOURCE = { history: "From past campaigns", ai: "AI estimate", both: "Past campaigns and AI" };
const DID = { set: "Set", changed: "Changed", skipped: "Skipped" };

// The kit's toast is 14px, sits in a corner, and was never put on this page at all — so "Saved"
// and "somebody else already set it" were never seen. This one has the same show(message, tone),
// is big, and is drawn inside the page so it is still there in full screen.
function useBigToast() {
  const [msg, setMsg] = createSignal(null);
  let timer;
  const show = (m, tone = "green") => {
    clearTimeout(timer);
    setMsg({ m, tone });
    timer = setTimeout(() => setMsg(null), tone === "crimson" ? 7000 : 4000);
  };
  onCleanup(() => clearTimeout(timer));
  const View = () => (
    <div aria-live="polite" class="fixed top-5 inset-x-0 z-[90] flex justify-center px-4 pointer-events-none">
      <Show when={msg()}>
        <div class={`pointer-events-auto max-w-[760px] rounded-2xl px-6 py-4 text-[20px] font-semibold text-white shadow-xl ${
          msg().tone === "crimson" ? "bg-[#990010]" : "bg-[#15805B]"}`}>
          {msg().m}
        </div>
      </Show>
    </div>
  );
  return { show, View };
}

function Problem(props) {
  return (
    <div class="max-w-[1100px] mx-auto py-12 text-center" role="alert">
      <p class={`text-[24px] font-bold ${BAD}`}>{props.error?.message || "Something went wrong."}</p>
      <Show when={props.onRetry}>
        <div class="mt-5"><Btn onClick={props.onRetry}>Try again</Btn></div>
      </Show>
    </div>
  );
}

function Progress(props) {
  const p = () => props.progress || { done: 0, total: 0, left: 0 };
  const pctDone = () => (p().total ? Math.round((100 * p().done) / p().total) : 0);
  return (
    <div class="mb-6">
      <div class={`flex flex-wrap items-baseline justify-between gap-x-6 text-[18px] ${MUTED}`}>
        <span><b class={INK}>{p().done} of {p().total}</b> done</span>
        <span>
          <Show when={p().skipped > 0}>{p().skipped} skipped, back at the end</Show>
          <Show when={p().skipped > 0 && p().with_others > 0}> · </Show>
          <Show when={p().with_others > 0}>{p().with_others} open with a colleague</Show>
        </span>
      </div>
      <div class="h-2 mt-2 rounded-full bg-[#F1F4F9] dark:bg-gray-700 overflow-hidden">
        <div class="h-full rounded-full bg-gradient-to-r from-[#990010] to-[#E8630A]"
          style={{ width: `${pctDone()}%` }} />
      </div>
    </div>
  );
}

// One project. Made afresh for every card (see the keyed <Show> below), so nothing typed for
// the last project can be left behind in the boxes of the next one.
function BigCard(props) {
  const card = props.card;
  const fromList = () => !!props.fromList;
  const toast = props.toast;
  const suggestion = card.suggestion;
  const likely = suggestion?.likely;

  const [cpl, setCpl] = createSignal(card.ideal_cpl != null ? String(card.ideal_cpl) : "");
  const [picked, setPicked] = createSignal("typed");
  // Only the boxes that are open: an empty detail, one prefilled from a launch or the ad text,
  // or one the person pressed Change on. What is in here is what Save sends.
  const [details, setDetails] = createSignal(Object.fromEntries(
    Object.entries(card.prefilled || {}).map(([k, v]) => [k, String(v.value)])));
  const [fieldErrors, setFieldErrors] = createSignal({});
  const [confirming, setConfirming] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  let root, cplBox;

  const setDetail = (field, value) => {
    setDetails({ ...details(), [field]: value });
    if (fieldErrors()[field]) setFieldErrors({ ...fieldErrors(), [field]: undefined });
  };
  const closeDetail = (field) => {
    const { [field]: _dropped, ...rest } = details();
    setDetails(rest);
    setFieldErrors({ ...fieldErrors(), [field]: undefined });
  };

  const warning = () => cplWarning(cpl(), likely);

  const pick = (which) => {
    const v = suggestion?.[which];
    if (v == null) return;
    setCpl(String(v));
    setPicked(which);
    setConfirming("");
    setFieldErrors({ ...fieldErrors(), ideal_cpl: undefined });
    cplBox?.focus();          // so Enter saves, and the number can still be adjusted first
  };

  const body = () => ({
    client_id: card.client.id,
    project_id: card.project.id,
    ideal_cpl: cpl(),
    picked: picked(),
    details: details(),
    suggestion: suggestion || {},
    ai_call_ids: card.ai_call_ids || [],
    // What this card showed. The server refuses the Save if the ideal CPL is no longer that.
    previous_cpl: card.ideal_cpl != null ? Number(card.ideal_cpl).toFixed(2) : null,
    ...(fromList() ? { next: false } : {}),
  });

  const save = async () => {
    if (busy()) return;
    if (!cpl() || !(Number(cpl()) > 0)) {
      setFieldErrors({ ...fieldErrors(), ideal_cpl: "Type the ideal CPL first." });
      cplBox?.focus();
      return;
    }
    if (warning() && confirming() !== cpl()) { setConfirming(cpl()); return; }
    setBusy(true);
    let r;
    try {
      r = await saveIdealCpl(body());
    } catch (e) {
      if (isConflict(e)) {
        // Somebody else set it while this card was open. Their number stands; move on.
        toast.show(e.message, "crimson");
        props.onConflict();
      } else if (e.status === 400 && e.fields) {
        // Nothing was saved. Show which box is wrong, right at the box.
        setFieldErrors(Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k, firstOf(v)])));
        toast.show(e.message, "crimson");
      } else {
        toast.show(e.message || "Could not save. Check your connection and try again.", "crimson");
      }
      return;
    } finally {
      setBusy(false);
    }
    toast.show(r.message || "Saved.");
    props.onMoved(r.data || {});
  };

  const skip = async () => {
    if (busy() || fromList()) return;
    setBusy(true);
    let r;
    try {
      r = await skipPair({ client_id: card.client.id, project_id: card.project.id,
                           suggestion: suggestion || {} });
    } catch (e) {
      toast.show(e.message || "Could not skip.", "crimson");
      return;
    } finally {
      setBusy(false);
    }
    toast.show(r.message || "Skipped.");
    props.onMoved(r.data || {});
  };

  // Enter saves, S skips — see keyAction for when they do not.
  const onKey = (e) => {
    const action = keyAction(e, { busy: busy(), fromList: fromList() });
    if (!action) return;
    e.preventDefault();
    if (action === "save") save();
    else skip();
  };
  onMount(() => {
    window.addEventListener("keydown", onKey);
    // The next project comes in from the right. After a Save pressed at the bottom of a long
    // card, bring its top (the project's name) back into view.
    if (root && root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: "start" });
    if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
      root?.animate?.([{ opacity: 0, transform: "translateX(28px)" }, { opacity: 1, transform: "none" }],
                      { duration: 200, easing: "ease-out" });
  });
  onCleanup(() => window.removeEventListener("keydown", onKey));

  const numbers = card.numbers || {};

  return (
    <div class="max-w-[1100px] mx-auto text-[18px] scroll-mt-24" ref={root}>
      <Show when={!fromList()}>
        <Progress progress={props.progress} />
      </Show>

      <Show when={card.skipped_before}>
        <p class={`text-[18px] font-semibold mb-2 ${WARN}`}>You skipped this one earlier. It is back because the others are done.</p>
      </Show>

      <h1 class={`text-[40px] sm:text-[46px] leading-tight font-bold ${INK}`}>{card.project.name}</h1>
      <p class={`text-[22px] mt-1 ${MUTED}`}>
        {card.client.name}
        <Show when={card.client.client_type}>
          <span class="text-[18px] ml-2">({CLIENT_TYPE[card.client.client_type] || card.client.client_type})</span>
        </Show>
      </p>
      <Show when={card.client.cms?.length}>
        <p class={`text-[18px] mt-1 ${MUTED}`}>Managed by {card.client.cms.join(", ")}</p>
      </Show>
      <Show when={card.ideal_cpl != null}>
        <p class={`text-[20px] mt-3 ${INK}`}>
          Ideal CPL now: <b>{rupees(card.ideal_cpl, 2)}</b>
          <Show when={card.ideal_cpl_set_by}>
            <span class={MUTED}> · set by {card.ideal_cpl_set_by}
              <Show when={card.ideal_cpl_set_at}>, {fmtWhen(card.ideal_cpl_set_at)}</Show>
            </span>
          </Show>
        </p>
      </Show>

      {/* Facts. An empty one is a box right in the tile, and a filled one can be corrected, so
          the person setting the CPL is the person who fixes what the project actually is. */}
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mt-7">
        <For each={TILES}>
          {(t) => {
            const saved = t.get(card);
            const open = () => t.edit && (saved == null || t.edit in details());
            const pre = card.prefilled?.[t.edit];
            const raw = () => (card.project[t.edit] == null ? "" : String(card.project[t.edit]));
            return (
              <div class="rounded-xl bg-[#F8F9FC] dark:bg-gray-800 p-4">
                <p class={LABEL}>{t.label}{t.price ? " (₹ lakh)" : ""}</p>
                <Show
                  when={open()}
                  fallback={
                    <div>
                      <p class={`text-[26px] font-semibold mt-1 break-words ${INK}`}>{saved}</p>
                      <Show when={t.edit}>
                        <button type="button" class={`text-[18px] underline mt-1 ${MUTED}`}
                          onClick={() => setDetail(t.edit, raw())}>
                          Change
                        </button>
                      </Show>
                    </div>
                  }
                >
                  <input
                    class={`${BOX} mt-1 ${fieldErrors()[t.edit] ? "!border-[#990010]" : ""}`}
                    placeholder={t.placeholder}
                    aria-label={t.label}
                    inputmode={t.price ? "decimal" : "text"}
                    value={details()[t.edit] ?? ""}
                    onInput={(e) => setDetail(t.edit, e.currentTarget.value)}
                  />
                  <Show when={fieldErrors()[t.edit]}>
                    <p class={`text-[18px] mt-1 ${BAD}`} role="alert">{fieldErrors()[t.edit]}</p>
                  </Show>
                  <Show when={pre && !fieldErrors()[t.edit]}>
                    <p class={`text-[18px] mt-1 ${WARN}`}>{pre.label}</p>
                  </Show>
                  <Show when={saved != null}>
                    <button type="button" class={`text-[18px] underline mt-1 ${MUTED}`}
                      onClick={() => closeDetail(t.edit)}>
                      Keep {saved}
                    </button>
                  </Show>
                </Show>
              </div>
            );
          }}
        </For>
      </div>

      {/* What this client is already doing on this project — its own numbers, never folded
          into the suggestion. */}
      <div class="mt-7 rounded-xl border border-[#e3e5ee] dark:border-gray-700 p-4">
        <p class={LABEL}>This client on this project</p>
        <Show when={numbers.campaigns}
          fallback={<p class={`text-[20px] mt-1 ${INK}`}>No Meta campaigns yet.</p>}>
          <div class={`flex flex-wrap gap-x-8 gap-y-2 mt-2 text-[20px] ${INK}`}>
            <span>Last 30 days: <b>{rupees(numbers.last_30?.spend)}</b> spent</span>
            <span><b>{numbers.last_30?.leads ?? 0}</b> leads</span>
            <span>CPL <b>{rupees(numbers.last_30?.cpl)}</b></span>
            <span class={MUTED}>90-day CPL {rupees(numbers.last_90?.cpl)}</span>
            <span class={MUTED}>
              {numbers.qualified_pct == null
                ? "Qualified: not available (no lead feedback yet)"
                : `Qualified ${num(numbers.qualified_pct, 1)}% of ${plural(numbers.feedback_leads, "lead", "leads")} with feedback`}
            </span>
            <span class={MUTED}>{plural(numbers.active ?? 0, "campaign", "campaigns")} running</span>
          </div>
        </Show>
      </div>

      {/* The suggestion. Three buttons, nothing chosen until a person presses one. */}
      <div class="mt-7">
        <Show when={suggestion}
          fallback={<p class={`text-[20px] ${WARN}`}>{card.no_suggestion_note}</p>}>
          <div class="flex flex-wrap gap-3">
            <For each={[["low", "Low"], ["likely", "Likely"], ["high", "High"]]}>
              {([key, label]) => (
                <button
                  type="button"
                  onClick={() => pick(key)}
                  aria-pressed={picked() === key}
                  class={`px-6 py-4 rounded-2xl border-2 text-left transition ${
                    picked() === key
                      ? "border-[#990010] bg-[#990010]/5 dark:bg-[#990010]/20"
                      : key === "likely"
                        ? "border-[#141826] dark:border-gray-300"
                        : "border-[#e3e5ee] dark:border-gray-700"
                  }`}
                >
                  <span class={`block ${LABEL}`}>{label}</span>
                  <span class={`block text-[32px] font-bold ${INK}`}>{rupees(suggestion[key])}</span>
                </button>
              )}
            </For>
          </div>
          <p class={`text-[18px] mt-3 ${MUTED}`}>
            <b class={INK}>{SOURCE[suggestion.source] || suggestion.source}.</b> {suggestion.reason}
          </p>
          <Show when={suggestion.peers?.length}>
            <details class="mt-2 text-[18px]">
              <summary class={`cursor-pointer ${MUTED}`}>
                Based on {plural(suggestion.peers.length, "past campaign", "past campaigns")}
                <Show when={suggestion.level_text}> — {suggestion.level_text}</Show>
              </summary>
              <ul class="mt-2 space-y-1">
                <For each={suggestion.peers}>
                  {(p) => (
                    <li class={MUTED}>
                      {p.label}: CPL {rupees(p.cpl)}, {p.leads} leads, {rupees(p.spend)} spent
                    </li>
                  )}
                </For>
              </ul>
            </details>
          </Show>
        </Show>
      </div>

      {/* The number itself. */}
      <div class="mt-8">
        <label for="ideal-cpl-box" class={`block mb-2 ${LABEL}`}>Ideal CPL for this project</label>
        <div class="flex items-center gap-3">
          <span class={`text-[40px] font-bold ${MUTED}`}>₹</span>
          <input
            id="ideal-cpl-box"
            ref={cplBox}
            class={`w-[260px] max-w-full text-[40px] font-bold px-4 py-2 rounded-xl border-2 bg-white dark:bg-gray-900 ${INK} focus:outline-none focus:border-[#990010] ${
              fieldErrors().ideal_cpl ? "border-[#990010]" : "border-[#e3e5ee] dark:border-gray-700"}`}
            inputmode="decimal"
            autocomplete="off"
            value={cpl()}
            onInput={(e) => {
              const clean = cleanCplInput(e.currentTarget.value);
              e.currentTarget.value = clean;
              setCpl(clean);
              setPicked("typed");
              setConfirming("");
              setFieldErrors({ ...fieldErrors(), ideal_cpl: undefined });
            }}
          />
        </div>
        <Show when={fieldErrors().ideal_cpl}>
          <p class={`text-[18px] mt-3 ${BAD}`} role="alert">{fieldErrors().ideal_cpl}</p>
        </Show>
        <Show when={warning()}>
          <p class={`text-[18px] mt-3 ${WARN}`} role="alert">
            {warning()}{" "}
            <Show when={confirming() === cpl()}>
              <b>Press Save again if it is right.</b>
            </Show>
          </p>
        </Show>
      </div>

      <div class="flex flex-wrap items-center gap-3 mt-8 pb-10">
        <button
          type="button"
          onClick={save}
          disabled={busy()}
          class="px-8 py-4 rounded-2xl text-[22px] font-bold text-white bg-gradient-to-r from-[#990010] to-[#E8630A] disabled:opacity-60"
        >
          {busy() ? "Saving…" : fromList() ? "Save" : "Save and next"}
        </button>
        <Show
          when={!fromList()}
          fallback={
            <button type="button" onClick={props.onBack} disabled={busy()}
              class={`px-6 py-4 rounded-2xl text-[20px] font-semibold border-2 border-[#e3e5ee] dark:border-gray-700 ${MUTED}`}>
              Back to the list
            </button>
          }
        >
          <button type="button" onClick={skip} disabled={busy()}
            class={`px-6 py-4 rounded-2xl text-[20px] font-semibold border-2 border-[#e3e5ee] dark:border-gray-700 ${MUTED}`}>
            Skip
          </button>
        </Show>
        <p class={`text-[18px] ${MUTED}`}>{fromList() ? "Enter saves" : "Enter saves · S skips"}</p>
      </div>
    </div>
  );
}

function History(props) {
  return (
    <div class="max-w-[1100px] mx-auto pb-10 text-[18px]">
      <p class={`mb-2 ${LABEL}`}>What was done before</p>
      <div class="overflow-x-auto rounded-xl border border-[#e3e5ee] dark:border-gray-700">
        <table class={`min-w-full text-[18px] ${INK}`}>
          <thead>
            <tr class={`text-left ${MUTED}`}>
              <For each={["When", "What", "From", "To", "By", "Note"]}>
                {(h) => <th class="px-3 py-2 font-semibold">{h}</th>}
              </For>
            </tr>
          </thead>
          <tbody>
            <For each={props.rows}>
              {(h) => (
                <tr class="border-t border-[#e3e5ee] dark:border-gray-700">
                  <td class="px-3 py-2">{fmtWhen(h.at)}</td>
                  <td class="px-3 py-2">{DID[h.action] || h.action}</td>
                  <td class="px-3 py-2">{rupees(h.previous_cpl, 2)}</td>
                  <td class="px-3 py-2">{rupees(h.chosen_cpl, 2)}</td>
                  <td class="px-3 py-2">{h.by || "—"}</td>
                  <td class="px-3 py-2">{h.note || "—"}</td>
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AllProjects(props) {
  // The filters live in the page, so coming back from a card finds the list as it was left.
  const { status, setStatus, q, setQ, page, setPage } = props.filters;
  // Home's "Set now ›" names the pairs (?ids=client:project,…); only those rows are shown.
  const only = () => props.only ?? null;
  const rows = () => {
    const all = data()?.data ?? [];
    const set = only();
    return set ? all.filter((r) => set.has(`${r.client_id}:${r.project_id}`)) : all;
  };
  const [typed, setTyped] = createSignal(q());
  let wait;
  const search = (v) => {
    setTyped(v);
    clearTimeout(wait);
    wait = setTimeout(() => { setQ(v.trim()); setPage(1); }, 300);
  };
  onCleanup(() => clearTimeout(wait));
  // The last good answer stays on screen while the next page loads, and a failed read shows
  // its message instead of an empty table.
  const [data, setData] = createSignal(null);
  const [failed, setFailed] = createSignal(null);
  const [loading, setLoading] = createSignal(false);
  let asked = 0;
  const load = async () => {
    const mine = ++asked;
    const params = { status: status(), q: q(), page: page() };
    setLoading(true);
    try {
      const r = await listPairs(params);
      if (mine !== asked) return;               // an older answer arriving late
      setData(r);
      setFailed(null);
      if (r.meta?.progress?.left != null) setCplSetupLeft(r.meta.progress.left);
    } catch (e) {
      if (mine === asked) setFailed(e);
    } finally {
      if (mine === asked) setLoading(false);
    }
  };
  createEffect(() => { status(); q(); page(); load(); });
  const pg = () => data()?.meta?.pagination || {};
  const th = "px-3 py-3 font-semibold whitespace-nowrap";
  const td = "px-3 py-3 align-top";
  return (
    <div class="text-[18px]">
      <div class="flex flex-wrap items-center gap-2 mb-4">
        <For each={[["missing", "Missing"], ["set", "Set"], ["all", "All"]]}>
          {([v, label]) => (
            <button
              type="button"
              aria-pressed={status() === v}
              class={`px-5 py-2 rounded-full text-[18px] font-semibold ${
                status() === v
                  ? "bg-[#141826] text-white dark:bg-gray-100 dark:text-[#141826]"
                  : "bg-[#F1F4F9] text-[#5d6478] dark:bg-gray-800 dark:text-gray-300"}`}
              onClick={() => { setStatus(v); setPage(1); }}
            >
              {label}
            </button>
          )}
        </For>
        <input class={`${BOX} !w-80 max-w-full`} placeholder="Search client, project or city"
          aria-label="Search client, project or city"
          value={typed()} onInput={(e) => search(e.currentTarget.value)} />
      </div>
      <Show when={only()}>
        <FromHomeChip label={`Showing ${rows().length} of ${only().size} projects from Home`} onClear={() => props.onClearOnly?.()} />
      </Show>
      <Show when={!failed()} fallback={<Problem error={failed()} onRetry={load} />}>
        <Show when={data()} fallback={<Loading />}>
          <Show when={rows().length}
            fallback={<p class={`py-10 text-center text-[20px] ${MUTED}`}>
              {only() ? "None of those projects is on this page of the list." : status() === "missing" && !q() ? "Every project has an ideal CPL." : "No project matches."}
            </p>}>
            <div class="overflow-x-auto rounded-xl border border-[#e3e5ee] dark:border-gray-700">
              <table class={`min-w-full text-[18px] ${INK}`}>
                <thead>
                  <tr class={`text-left ${MUTED}`}>
                    <th class={th}>Client</th>
                    <th class={th}>Project</th>
                    <th class={th}>Ideal CPL</th>
                    <th class={th}>CPL, last 30 days</th>
                    <th class={th}>Suggested</th>
                    <th class={th}>Spent, last 30 days</th>
                    <th class={th}>Set by</th>
                    <th class={th}></th>
                  </tr>
                </thead>
                <tbody>
                  <For each={rows()}>
                    {(r) => (
                      <tr class="border-t border-[#e3e5ee] dark:border-gray-700">
                        <td class={td}>
                          {r.client_name}
                          <PilotBadge clientId={r.client_id} name={r.client_name} />
                        </td>
                        <td class={td}>
                          <p class="font-semibold">{r.project_name}</p>
                          <p class={MUTED}>
                            {[r.property_type_label || r.property_type, r.city].filter(Boolean).join(" · ")}
                          </p>
                        </td>
                        <td class={td}>
                          {r.ideal_cpl == null
                            ? <span class={`font-semibold ${BAD}`}>Not set</span>
                            : <b>{rupees(r.ideal_cpl, 2)}</b>}
                        </td>
                        <td class={td}>{rupees(r.cpl_30d)}</td>
                        {/* The likely figure from the last time anybody opened this card (kept a
                            day). Blank until then: working it out for every row would take minutes. */}
                        <td class={td}>
                          {r.likely_suggestion == null
                            ? <span class={MUTED}>Open to see</span>
                            : rupees(r.likely_suggestion)}
                        </td>
                        <td class={td}>{rupees(r.spend_30d)}</td>
                        <td class={td}>
                          <Show when={r.set_by} fallback="—">
                            <p>{r.set_by}</p>
                            <p class={MUTED}>{fmtWhen(r.set_at)}</p>
                          </Show>
                        </td>
                        <td class={td}>
                          <Btn kind={r.ideal_cpl == null ? "primary" : "ghost"} onClick={() => props.onOpen(r)}>
                            {r.ideal_cpl == null ? "Set" : "Change"}
                          </Btn>
                        </td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
            <div class={`flex flex-wrap items-center justify-end gap-3 pt-3 ${MUTED}`}>
              <span>{plural(pg().total ?? data()?.data?.length ?? 0, "project", "projects")}</span>
              <Btn disabled={!pg().has_prev || loading()} onClick={() => setPage(page() - 1)}>Previous</Btn>
              <Btn disabled={!pg().has_next || loading()} onClick={() => setPage(page() + 1)}>Next</Btn>
            </div>
          </Show>
        </Show>
      </Show>
    </div>
  );
}

export default function IdealCplSetup() {
  const toast = useBigToast();
  const [sp, setSp] = useSearchParams();
  // ?ids=client_id:project_id,… (from Home) opens the All projects tab on those pairs.
  const onlyPairs = () => {
    const raw = String(sp.ids ?? "").trim();
    if (!raw) return null;
    const set = new Set(raw.split(",").map((s) => s.trim()).filter((s) => /^\d+:\d+$/.test(s)));
    return set.size ? set : null;
  };
  const [tab, setTab] = createSignal(onlyPairs() ? "all" : "one");
  let wrap;

  // ── One by one: the queue ──
  const [card, setCard] = createSignal(null);
  const [progress, setProgress] = createSignal(null);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal(null);

  const took = (data) => {
    // An answer without the counter is not an answer: ask again rather than guess "all done".
    if (!data?.progress) return loadNext();
    setCard(data.card || null);
    setProgress(data.progress);
    setCplSetupLeft(data.progress.left);
  };
  const loadNext = async () => {
    setLoading(true);
    setError(null);
    try {
      took((await nextCard()).data);
    } catch (e) {
      // Never "all done" on a failed read: show what went wrong and nothing else.
      setCard(null);
      setProgress(null);
      setError(e);
    } finally {
      setLoading(false);
    }
  };
  onMount(loadNext);

  // ── All projects: the list, and one card opened from it ──
  const [status, setStatus] = createSignal(onlyPairs() ? "all" : "missing");
  const [q, setQ] = createSignal("");
  const [page, setPage] = createSignal(1);
  const filters = { status, setStatus, q, setQ, page, setPage };
  const [opened, setOpened] = createSignal(null);     // { row, card?, history?, error? }

  const openPair = async (row) => {
    setOpened({ row });
    try {
      const r = await getCard(row.client_id, row.project_id);
      let history = [];
      try { history = (await pairHistory(row.client_id, row.project_id)).data || []; } catch { /* the card is enough */ }
      if (opened()?.row === row) setOpened({ row, card: r.data.card, history });
    } catch (e) {
      if (opened()?.row === row) setOpened({ row, error: e });
    }
  };
  const backToList = () => setOpened(null);

  const showTab = (key) => {
    setOpened(null);
    setTab(key);
    if (key === "one") loadNext();
  };

  // ── Full screen: this page alone, over the menu and the header. Esc leaves. ──
  // The page is laid over everything by itself, and the browser is asked to go full screen as
  // well. Where the browser will not (an iPhone, a blocked frame) the menu and header are still
  // hidden, and Esc still leaves.
  const [full, setFull] = createSignal(false);
  const leaveFull = () => {
    setFull(false);
    if (document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {});
  };
  const toggleFull = () => {
    if (full()) return leaveFull();
    setFull(true);
    wrap?.requestFullscreen?.()?.catch?.(() => {});
  };
  const onFullChange = () => { if (!document.fullscreenElement) setFull(false); };
  const onEsc = (e) => { if (e.key === "Escape" && full() && !document.fullscreenElement) setFull(false); };
  onMount(() => {
    document.addEventListener("fullscreenchange", onFullChange);
    window.addEventListener("keydown", onEsc);
  });
  onCleanup(() => {
    document.removeEventListener("fullscreenchange", onFullChange);
    window.removeEventListener("keydown", onEsc);
    if (document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {});
  });

  // No card: "done", "waiting" (some are left but none for this person now) or "unknown".
  const state = () => queueState(progress());

  return (
    <div
      ref={wrap}
      class={`px-4 sm:px-6 lg:px-8 py-6 text-[18px] ${
        full() ? "fixed inset-0 z-[60] overflow-y-auto bg-white dark:bg-gray-900" : ""}`}
    >
      <toast.View />

      <div class="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <h2 class={`text-[26px] font-bold ${INK}`}>Set ideal CPLs</h2>
          <p class={`text-[18px] ${MUTED}`}>
            Automation leaves a campaign alone until its project has an ideal CPL. Set them here, one project at a time.
          </p>
        </div>
        <Btn onClick={toggleFull}>{full() ? "Leave full screen (Esc)" : "Full screen"}</Btn>
      </div>

      <div class="flex flex-wrap gap-2 border-b border-[#e3e5ee] dark:border-gray-700 mb-6" role="tablist">
        <For each={[["one", "One by one"], ["all", "All projects"]]}>
          {([key, label]) => (
            <button
              type="button"
              role="tab"
              aria-selected={tab() === key}
              onClick={() => showTab(key)}
              class={`px-4 py-2 -mb-px text-[18px] font-semibold border-b-[3px] ${
                tab() === key
                  ? "border-[#990010] text-[#990010] dark:text-red-300"
                  : `border-transparent ${MUTED}`}`}
            >
              {label}
            </button>
          )}
        </For>
      </div>

      <Show when={tab() === "one"}>
        <Show when={!loading()} fallback={<Loading />}>
          <Show when={!error()} fallback={<Problem error={error()} onRetry={loadNext} />}>
            <Show
              when={card()}
              keyed
              fallback={
                <div class="max-w-[1100px] mx-auto py-14 text-center">
                  <Show when={state() === "done"}>
                    <p class={`text-[30px] font-bold ${INK}`}>Every project has an ideal CPL.</p>
                    <p class={`text-[20px] mt-2 ${MUTED}`}>Nothing is left to set. You can still change one.</p>
                    <div class="mt-6"><Btn kind="primary" onClick={() => showTab("all")}>See all projects</Btn></div>
                  </Show>
                  <Show when={state() === "waiting"}>
                    <p class={`text-[30px] font-bold ${INK}`}>{waitingTitle(progress())}</p>
                    <p class={`text-[20px] mt-2 ${MUTED}`}>{waitingLine(progress())}</p>
                    <div class="mt-6 flex flex-wrap justify-center gap-3">
                      <Btn kind="primary" onClick={loadNext}>Check again</Btn>
                      <Btn onClick={() => showTab("all")}>See all projects</Btn>
                    </div>
                  </Show>
                  <Show when={state() === "unknown"}>
                    <Problem error={{ message: "Could not read the projects." }} onRetry={loadNext} />
                  </Show>
                </div>
              }
            >
              {(c) => (
                <BigCard card={c} progress={progress()} toast={toast}
                  onMoved={took} onConflict={loadNext} />
              )}
            </Show>
          </Show>
        </Show>
      </Show>

      <Show when={tab() === "all"}>
        <Show when={opened()} fallback={<AllProjects filters={filters} onOpen={openPair} only={onlyPairs()} onClearOnly={() => setSp({ ids: undefined })} />}>
          <Show when={!opened()?.error}
            fallback={<Problem error={opened()?.error} onRetry={() => openPair(opened().row)} />}>
            <Show when={opened()?.card} keyed fallback={<Loading />}>
              {(c) => (
                <>
                  <BigCard card={c} fromList toast={toast}
                    onMoved={(data) => {
                      if (data.progress?.left != null) setCplSetupLeft(data.progress.left);
                      backToList();
                    }}
                    onConflict={() => openPair(opened().row)}
                    onBack={backToList} />
                  <Show when={opened()?.history?.length}>
                    <History rows={opened()?.history} />
                  </Show>
                </>
              )}
            </Show>
          </Show>
          <Show when={opened()?.error}>
            <div class="text-center"><Btn onClick={backToList}>Back to the list</Btn></div>
          </Show>
        </Show>
      </Show>
    </div>
  );
}
