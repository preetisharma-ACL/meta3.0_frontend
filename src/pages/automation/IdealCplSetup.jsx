import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import {
  addException, cplProgress, getCard, listProjects, nextCard, projectHistory, removeException,
  saveIdealCpl, skipProject,
} from "../../services/cplSetup";
import { Button, Loading, ago, fmtWhen } from "../../components/crm/ui";
import { setCplSetupLeft } from "../../stores/cplSetupLeft";
import { forgetIdealCplStatus } from "../../stores/idealCplStatus";
import AboutChip from "../../components/kb/AboutChip";
import {
  cardOf, changeNote, cleanCplInput, clientCounts, cplWarning, isConflict, keyAction, num,
  progressText, queueState, rupees, saveLabel, suggestionOf, waitingLine, waitingTitle,
} from "./cplSetupLogic";

// Automation ▸ Set ideal CPLs. Automation skips every campaign whose project has no ideal CPL.
// This screen clears that backlog, one PROJECT at a time: since Batch 2 item 1 (16 Dec 2026) an
// ideal CPL is set once per project and applies to every client selling it (Alok: five channel
// partners selling the same project should not mean typing it five times). A client may keep
// its own value as an exception, which is rare and kept out of the way.
//
// Alok asked for one project on the whole screen, big fonts, easy to read, and the next one
// appearing the moment this one is saved. So: NOTHING on this page is under 18px (which is why
// the tabs, the tables and the message here are this page's own and not the small ones from the
// UI kit), a Full screen button, Enter to save and S to skip.
//
// What it never does: save a suggestion by itself. A number reaches the database because
// somebody clicked a suggestion or typed one and then pressed Save.
//
// The decisions with a right and a wrong answer (which key does what, when the page may say
// "all done", what counts as "somebody else set it", who a change reaches) live in
// ./cplSetupLogic.js, where `npm run verify:cpl-setup` checks them.
//
// Opened with ?project_id=<id> (from a "Set ideal CPL: <project>" task or an "Ask for ideal CPL"
// button) it shows that project's card straight away; with ?filter=asked it opens the list on
// the projects somebody has asked about.

const lakh = (v) => `₹${num(v, 2)} lakh${Number(v) >= 100 ? ` (₹${num(Number(v) / 100, 2)} Cr)` : ""}`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const firstOf = (x) => (Array.isArray(x) ? x[0] : x) || "";

const MUTED = "text-brand-mute dark:text-gray-400";
const INK = "text-brand-ink dark:text-gray-100";
const WARN = "text-[#8A5A00] dark:text-amber-300";
const BAD = "text-brand-crimson dark:text-red-300";
const LABEL = `text-[18px] font-semibold ${MUTED}`;
const BOX =
  "w-full rounded-lg border-2 border-brand-line dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-[20px] text-brand-ink dark:text-gray-100 focus:outline-none focus:border-brand-crimson";
const SMALL_LINK = `text-[18px] underline ${MUTED} hover:text-brand-crimson dark:hover:text-red-300`;
const PANEL = "rounded-xl border border-brand-line dark:border-[#232a42] bg-white dark:bg-[#121729]";

// The kit's Button at this page's size.
const Btn = (props) => (
  <Button {...props} class={`!text-[18px] !min-h-[48px] !px-5 ${props.class ?? ""}`} />
);

// The project's facts. `edit` names a detail a person may type or correct; the server checks
// each one and ignores anything that is not one of these.
const TILES = [
  { key: "type", label: "Type",
    get: (c) => c.project.property_type_label || c.project.property_type || "Not set" },
  { key: "where", label: "City and locality",
    get: (c) => [c.project.city, c.project.location].filter(Boolean).join(" · ") || "Not set" },
  { key: "starting_price_lakh", label: "Starting price", edit: "starting_price_lakh", price: true,
    placeholder: "85", get: (c) => (c.project.starting_price_lakh != null ? lakh(c.project.starting_price_lakh) : null) },
  { key: "configurations", label: "Configurations", edit: "configurations",
    placeholder: "2, 3 BHK", get: (c) => c.project.configurations || null },
  { key: "unit_sizes", label: "Sizes", edit: "unit_sizes",
    placeholder: "1,150 to 2,400 sq ft", get: (c) => c.project.unit_sizes || null },
  { key: "possession", label: "Possession", edit: "possession",
    placeholder: "Dec 2028 or Ready to move", get: (c) => c.project.possession || null },
];

const SOURCE = { history: "From past campaigns", ai: "AI estimate", both: "Past campaigns and AI" };
const DID = {
  set: "Set", changed: "Changed", skipped: "Skipped",
  exception_added: "Own value for a client", exception_removed: "Back to the project value",
};
const REASONS = [
  "Different city or audience",
  "Much tighter budget",
  "Special rate agreed with client",
  "Other",
];
const FILTERS = [["missing", "Missing"], ["set", "Set"], ["asked", "Asked"], ["all", "All"]];
const PAGE_SIZE = 50;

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
          msg().tone === "crimson" ? "bg-brand-crimson" : "bg-[#15805B]"}`}>
          {msg().m}
        </div>
      </Show>
    </div>
  );
  return { show, View };
}

function Problem(props) {
  return (
    <div class="max-w-[1180px] mx-auto py-12 text-center" role="alert">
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
        <span><b class={INK}>{progressText(p())}</b></span>
        <span>
          <Show when={p().skipped > 0}>{p().skipped} skipped, back at the end</Show>
          <Show when={p().skipped > 0 && p().with_others > 0}> · </Show>
          <Show when={p().with_others > 0}>{p().with_others} open with a colleague</Show>
        </span>
      </div>
      <div class="h-2 mt-2 rounded-full bg-[#F1F4F9] dark:bg-gray-700 overflow-hidden">
        <div class="h-full rounded-full bg-brand-crimson"
          style={{ width: `${pctDone()}%` }} />
      </div>
    </div>
  );
}

// Somebody pressed "Ask for ideal CPL" on this project and is waiting.
function RequestBanner(props) {
  const r = () => props.request;
  return (
    <div class="mt-4 rounded-xl border border-brand-crimson-pale dark:border-[#5a2630] bg-gradient-to-b from-white to-[#FDF2F4] dark:from-[#121729] dark:to-[#1c1420] px-4 py-3 text-[18px]">
      <p class={INK}>
        <b>Asked by {r().asked_by || "a colleague"}</b>
        <Show when={r().asked_at}>, {ago(r().asked_at)}</Show>
        <Show when={r().note}>: <span class={MUTED}>{r().note}</span></Show>
      </p>
      <Show when={r().also_asked_by?.length}>
        <p class={`${MUTED} mt-0.5`}>Also waiting: {r().also_asked_by.join(", ")}.</p>
      </Show>
      <p class={`${MUTED} mt-0.5`}>Saving a value here closes the request and tells them.</p>
    </div>
  );
}

// One client selling the project: its own numbers and, if it has one, its own value. The row
// opens an inline box for "Use a different value for this client" — an input and a required
// reason — and never a browser dialog.
function ClientRow(props) {
  const c = () => props.client;
  const [editing, setEditing] = createSignal(false);
  const [value, setValue] = createSignal("");
  const [reason, setReason] = createSignal("");
  const [other, setOther] = createSignal("");
  const [err, setErr] = createSignal("");
  const td = "px-3 py-3 align-top";
  const finalReason = () => (reason() === "Other" ? other().trim() : reason());
  const submit = async () => {
    if (!(Number(value()) > 0)) return setErr("Type the ideal CPL for this client.");
    if (!finalReason()) return setErr(reason() === "Other" ? "Say why in a few words." : "Pick a reason.");
    setErr("");
    const ok = await props.onAdd(c().client_id, value(), finalReason());
    if (ok) { setEditing(false); setValue(""); setReason(""); setOther(""); }
  };
  return (
    <tr class={`border-t border-brand-line dark:border-gray-700 ${c().is_live ? "" : "opacity-80"}`}>
      <td class={td}>
        <p class="font-semibold">
          {c().client_name}
          <PilotBadge clientId={c().client_id} name={c().client_name} />
        </p>
        <p class={MUTED}>{c().is_live ? "Live" : "Not live"}</p>
      </td>
      <td class={td}>{c().cm || <span class={MUTED}>—</span>}</td>
      <td class={`${td} tabular-nums`}>{num(c().live_campaigns ?? 0)}</td>
      <td class={`${td} tabular-nums`}>{rupees(c().spend_30d)}</td>
      <td class={`${td} tabular-nums`}>{num(c().leads_30d ?? 0)}</td>
      <td class={`${td} tabular-nums`}>{rupees(c().meta_cpl)}</td>
      <td class={`${td} tabular-nums`}>
        {c().qualified_pct == null ? <span class={MUTED}>Not available</span> : `${num(c().qualified_pct, 1)}%`}
      </td>
      <td class={`${td} min-w-[260px]`}>
        <Show
          when={!c().exception}
          fallback={
            <div>
              <p class="font-semibold">
                {rupees(c().exception.value, 2)}, this client only
                <Show when={c().exception.reason}> <span class={`font-normal ${MUTED}`}>({c().exception.reason})</span></Show>
              </p>
              <Show when={c().exception.set_by}>
                <p class={MUTED}>by {c().exception.set_by}<Show when={c().exception.set_at}>, {fmtWhen(c().exception.set_at)}</Show></p>
              </Show>
              <button type="button" class={`${SMALL_LINK} mt-1`} disabled={props.busy}
                onClick={() => props.onRemove(c().client_id)}>
                Use project value
              </button>
            </div>
          }
        >
          <Show
            when={editing()}
            fallback={
              <div>
                <p class={MUTED}>{props.projectValue != null ? `Project value, ${rupees(props.projectValue, 2)}` : "Project value, once set"}</p>
                <Show when={props.projectValue != null}
                  fallback={<p class={`${MUTED} text-[18px]`}>Set the project value first to give this client its own.</p>}>
                  <button type="button" class={`${SMALL_LINK} mt-1`} onClick={() => setEditing(true)}>
                    Use a different value for this client
                  </button>
                </Show>
              </div>
            }
          >
            <div class="rounded-xl bg-[#F8F9FC] dark:bg-gray-800 p-3 space-y-2">
              <label class={`block ${LABEL}`}>
                Ideal CPL for {c().client_name} only
                <div class="flex items-center gap-2 mt-1">
                  <span class={`text-[22px] font-bold ${MUTED}`}>₹</span>
                  <input class={`${BOX} !w-[180px]`} inputmode="decimal" autocomplete="off" value={value()}
                    onInput={(e) => { const v = cleanCplInput(e.currentTarget.value); e.currentTarget.value = v; setValue(v); }}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); submit(); } }} />
                </div>
              </label>
              <label class={`block ${LABEL}`}>
                Why (required)
                <select class={`${BOX} mt-1`} value={reason()} onChange={(e) => setReason(e.currentTarget.value)}>
                  <option value="">Pick a reason</option>
                  <For each={REASONS}>{(r) => <option value={r}>{r}</option>}</For>
                </select>
              </label>
              <Show when={reason() === "Other"}>
                <input class={BOX} placeholder="Say why, in a few words" maxLength={200} value={other()}
                  onInput={(e) => setOther(e.currentTarget.value)} />
              </Show>
              <Show when={err()}><p class={`${BAD}`} role="alert">{err()}</p></Show>
              <div class="flex flex-wrap items-center gap-3 pt-1">
                <Btn kind="primary" disabled={props.busy} onClick={submit}>{props.busy ? "Saving…" : "Save for this client only"}</Btn>
                <Btn disabled={props.busy} onClick={() => { setEditing(false); setErr(""); }}>Cancel</Btn>
              </div>
            </div>
          </Show>
        </Show>
      </td>
    </tr>
  );
}

// One project. Made afresh for every card (see the keyed <Show> below), so nothing typed for
// the last project can be left behind in the boxes of the next one.
function BigCard(props) {
  // `live` is the card as the server last sent it for this project: an exception added or
  // removed brings a fresh copy without throwing away what is typed in the ₹ box.
  const [live, setLive] = createSignal(props.card);
  const card = () => live();
  const fromList = () => !!props.fromList;
  const toast = props.toast;
  const suggestion = suggestionOf(props.card);
  const likely = suggestion?.likely;
  const setValue = () => card().ideal_cpl?.value ?? null;

  const [cpl, setCpl] = createSignal(setValue() != null ? String(setValue()) : "");
  const [picked, setPicked] = createSignal("typed");
  // Only the boxes that are open: an empty detail, one prefilled from a launch or the ad text,
  // or one the person pressed Change on. What is in here is what Save sends.
  const [details, setDetails] = createSignal(Object.fromEntries(
    Object.entries(props.card.prefilled || {}).map(([k, v]) => [k, String(v.value)])));
  const [fieldErrors, setFieldErrors] = createSignal({});
  const [confirming, setConfirming] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [rowBusy, setRowBusy] = createSignal(false);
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
  const reach = () => changeNote(card(), cpl());
  const counts = () => clientCounts(card());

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
    project_id: card().project.id,
    ideal_cpl: cpl(),
    picked: picked(),
    details: details(),
    // What this card showed. The server refuses the Save (409 changed) if somebody else has set
    // the project's value since.
    version: card().version ?? null,
    // A card opened from the list goes back to the list: no next card, so none is held for
    // this person that a colleague could have had.
    ...(fromList() ? { next: false } : {}),
  });

  const save = async () => {
    if (busy() || rowBusy()) return;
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
        // Somebody else set it while this card was open. Their number stands; show it again.
        toast.show(e.message || "Someone set this project's ideal CPL a moment ago.", "crimson");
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
    const d = r?.data || {};
    const n = d.updated_clients ?? counts().updated;
    toast.show(r?.message || `Saved for ${plural(n, "client", "clients")}.${d.kept_exceptions ? ` ${plural(d.kept_exceptions, "client keeps", "clients keep")} their own value.` : ""}`);
    forgetIdealCplStatus(card().project.id);     // the "Ask for ideal CPL" buttons read again
    props.onMoved(d);
  };

  const skip = async () => {
    if (busy() || rowBusy() || fromList()) return;
    setBusy(true);
    let r;
    try {
      r = await skipProject({ project_id: card().project.id });
    } catch (e) {
      toast.show(e.message || "Could not skip.", "crimson");
      return;
    } finally {
      setBusy(false);
    }
    toast.show(r?.message || "Skipped.");
    props.onMoved(r?.data || {});
  };

  // A client's own value, added or removed. The server answers with the whole card again.
  const takeCard = (data) => {
    const next = data?.card ?? data;
    if (next?.project) setLive(next);
  };
  const addOwn = async (clientId, value, reason) => {
    if (rowBusy()) return false;
    setRowBusy(true);
    try {
      const r = await addException({ client_id: clientId, project_id: card().project.id, ideal_cpl: value, reason });
      takeCard(r?.data);
      toast.show(r?.message || "Saved for this client only.");
      forgetIdealCplStatus(card().project.id);
      return true;
    } catch (e) {
      toast.show(e.message || "Could not save this client's value.", "crimson");
      return false;
    } finally {
      setRowBusy(false);
    }
  };
  const removeOwn = async (clientId) => {
    if (rowBusy()) return;
    setRowBusy(true);
    try {
      const r = await removeException({ client_id: clientId, project_id: card().project.id });
      takeCard(r?.data);
      toast.show(r?.message || "Back on the project value.");
      forgetIdealCplStatus(card().project.id);
    } catch (e) {
      toast.show(e.message || "Could not remove this client's value.", "crimson");
    } finally {
      setRowBusy(false);
    }
  };

  // Enter saves, S skips — see keyAction for when they do not.
  const onKey = (e) => {
    const action = keyAction(e, { busy: busy() || rowBusy(), fromList: fromList() });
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

  const actual = () => card().project_actual_cpl;
  const clients = () => card().clients || [];
  const th = "px-3 py-2 font-semibold whitespace-nowrap";

  return (
    <div class="max-w-[1180px] mx-auto text-[18px] scroll-mt-24" ref={root}>
      <Show when={!fromList()}>
        <Progress progress={props.progress} />
      </Show>

      <Show when={card().skipped_before}>
        <p class={`text-[18px] font-semibold mb-2 ${WARN}`}>You skipped this one earlier. It is back because the others are done.</p>
      </Show>

      <h1 class={`text-[44px] sm:text-[48px] leading-tight font-bold ${INK}`}>{card().project.name}</h1>
      <p class={`text-[22px] mt-1 ${MUTED}`}>
        {[card().project.property_type_label || card().project.property_type, card().project.city].filter(Boolean).join(" · ")}
        <Show when={clients().length}>
          <span class="text-[18px] ml-2">· sold by {plural(clients().length, "client", "clients")}</span>
        </Show>
      </p>
      <Show when={setValue() != null}>
        <p class={`text-[20px] mt-3 ${INK}`}>
          Ideal CPL now: <b>{rupees(setValue(), 2)}</b> <span class={MUTED}>for every client selling it</span>
          <Show when={card().ideal_cpl?.set_by}>
            <span class={MUTED}> · set by {card().ideal_cpl.set_by}
              <Show when={card().ideal_cpl.set_at}>, {fmtWhen(card().ideal_cpl.set_at)}</Show>
            </span>
          </Show>
        </p>
      </Show>

      <Show when={card().request}>
        <RequestBanner request={card().request} />
      </Show>

      {/* Facts. An empty one is a box right in the tile, and a filled one can be corrected, so
          the person setting the CPL is the person who fixes what the project actually is. */}
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mt-7">
        <For each={TILES}>
          {(t) => {
            const saved = t.get(card());
            const open = () => t.edit && (saved == null || t.edit in details());
            const pre = card().prefilled?.[t.edit];
            const raw = () => (card().project[t.edit] == null ? "" : String(card().project[t.edit]));
            return (
              <div class="rounded-xl bg-[#F8F9FC] dark:bg-gray-800 p-4">
                <p class={LABEL}>{t.label}{t.price ? " (₹ lakh)" : ""}</p>
                <Show
                  when={open()}
                  fallback={
                    <div>
                      <p class={`text-[26px] font-semibold mt-1 break-words ${INK}`}>{saved}</p>
                      <Show when={t.edit}>
                        <button type="button" class={`${SMALL_LINK} mt-1`}
                          onClick={() => setDetail(t.edit, raw())}>
                          Change
                        </button>
                      </Show>
                    </div>
                  }
                >
                  <input
                    class={`${BOX} mt-1 ${fieldErrors()[t.edit] ? "!border-brand-crimson" : ""}`}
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
                    <button type="button" class={`${SMALL_LINK} mt-1`}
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

      {/* Every client selling this project: its own numbers, never folded into the suggestion,
          and its own value if it has one. Live clients first (the server's order). */}
      <div class={`mt-7 ${PANEL} p-4`}>
        <p class={LABEL}>Clients selling this project</p>
        <Show when={clients().length}
          fallback={<p class={`text-[20px] mt-1 ${INK}`}>No client has a campaign on this project yet.</p>}>
          <div class="overflow-x-auto mt-2 -mx-1">
            <table class={`min-w-full text-[18px] ${INK}`}>
              <thead>
                <tr class={`text-left ${MUTED}`}>
                  <th class={th}>Client</th>
                  <th class={th}>CM</th>
                  <th class={th}>Live campaigns</th>
                  <th class={th}>Spent, 30 days</th>
                  <th class={th}>Leads</th>
                  <th class={th}>Meta CPL</th>
                  <th class={th}>Qualified</th>
                  <th class={th}>Ideal CPL for this client</th>
                </tr>
              </thead>
              <tbody>
                <For each={clients()}>
                  {(c) => (
                    <ClientRow client={c} projectValue={setValue()} busy={rowBusy()}
                      onAdd={addOwn} onRemove={removeOwn} />
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </Show>
        <Show when={actual()}>
          <p class={`text-[20px] mt-3 ${INK}`}>
            This project's actual CPL: <b>{rupees(actual().value)}</b>
            <span class={MUTED}> · {plural(actual().leads ?? 0, "lead", "leads")} for {rupees(actual().spend)} across all its clients
              <Show when={actual().days}>, last {plural(actual().days, "day", "days")}</Show>
            </span>
          </p>
        </Show>
      </div>

      {/* The suggestion. Three buttons, nothing chosen until a person presses one. */}
      <div class="mt-7">
        <Show when={suggestion}
          fallback={<p class={`text-[20px] ${WARN}`}>{card().no_suggestion_note || "No suggestion for this project: no comparable past campaigns were found. Type the ideal CPL."}</p>}>
          <div class="flex flex-wrap gap-3">
            <For each={[["low", "Low"], ["likely", "Likely"], ["high", "High"]].filter(([k]) => suggestion[k] != null)}>
              {([key, label]) => (
                <button
                  type="button"
                  onClick={() => pick(key)}
                  aria-pressed={picked() === key}
                  class={`px-6 py-4 rounded-2xl border-2 text-left transition ${
                    picked() === key
                      ? "border-brand-crimson bg-brand-crimson/5 dark:bg-brand-crimson/20"
                      : key === "likely"
                        ? "border-brand-ink dark:border-gray-300"
                        : "border-brand-line dark:border-gray-700"
                  }`}
                >
                  <span class={`block ${LABEL}`}>{label}</span>
                  <span class={`block text-[32px] font-bold ${INK}`}>{rupees(suggestion[key])}</span>
                </button>
              )}
            </For>
          </div>
          <Show when={suggestion.source || suggestion.reason}>
            <p class={`text-[18px] mt-3 ${MUTED}`}>
              <b class={INK}>{SOURCE[suggestion.source] || suggestion.source}.</b> {suggestion.reason}
            </p>
          </Show>
          <Show when={suggestion.peers?.length}>
            <details class="mt-2 text-[18px]">
              <summary class={`cursor-pointer ${MUTED}`}>
                Based on {plural(suggestion.peers.length, "past campaign", "past campaigns")} on other projects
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
            class={`w-[260px] max-w-full text-[40px] font-bold px-4 py-2 rounded-xl border-2 bg-white dark:bg-gray-900 ${INK} focus:outline-none focus:border-brand-crimson ${
              fieldErrors().ideal_cpl ? "border-brand-crimson" : "border-brand-line dark:border-gray-700"}`}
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
        {/* A change to a value that is already set: who it reaches, said before Save, inline. */}
        <Show when={reach()}>
          <p class={`text-[18px] mt-3 font-semibold ${INK}`} role="status">{reach()}</p>
        </Show>
      </div>

      <div class="flex flex-wrap items-center gap-3 mt-8 pb-10">
        <button
          type="button"
          onClick={save}
          disabled={busy() || rowBusy()}
          class="px-8 py-4 rounded-2xl text-[22px] font-bold text-white bg-brand-crimson hover:bg-brand-crimson-dark disabled:opacity-60"
        >
          {saveLabel(card(), { busy: busy() })}
        </button>
        <Show
          when={!fromList()}
          fallback={
            <button type="button" onClick={props.onBack} disabled={busy()}
              class={`px-6 py-4 rounded-2xl text-[20px] font-semibold border-2 border-brand-line dark:border-gray-700 ${MUTED}`}>
              Back to the list
            </button>
          }
        >
          <button type="button" onClick={skip} disabled={busy() || rowBusy()}
            class={`px-6 py-4 rounded-2xl text-[20px] font-semibold border-2 border-brand-line dark:border-gray-700 ${MUTED}`}>
            Skip
          </button>
        </Show>
        <p class={`text-[18px] ${MUTED}`}>{fromList() ? "Enter saves" : "Enter saves · S skips"}{!fromList() ? " · saves and shows the next project" : ""}</p>
      </div>
    </div>
  );
}

function History(props) {
  const what = (h) => {
    const base = DID[h.action] || h.action;
    return h.scope === "client" && h.client_name ? `${base}: ${h.client_name}` : base;
  };
  return (
    <div class="max-w-[1180px] mx-auto pb-10 text-[18px]">
      <p class={`mb-2 ${LABEL}`}>What was done before</p>
      <div class={`overflow-x-auto ${PANEL}`}>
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
                <tr class="border-t border-brand-line dark:border-gray-700">
                  <td class="px-3 py-2 whitespace-nowrap">{fmtWhen(h.at)}</td>
                  <td class="px-3 py-2">{what(h)}</td>
                  <td class="px-3 py-2 tabular-nums">{rupees(h.previous_cpl, 2)}</td>
                  <td class="px-3 py-2 tabular-nums">{rupees(h.ideal_cpl ?? h.chosen_cpl, 2)}</td>
                  <td class="px-3 py-2">{h.by || "—"}</td>
                  <td class="px-3 py-2">{h.note || h.reason || "—"}</td>
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Every project in one list: Missing / Set / Asked / All, one row per project.
function AllProjects(props) {
  // The filter lives in the page, so coming back from a card finds the list as it was left.
  const { status, setStatus, page, setPage } = props.filters;
  // The last good answer stays on screen while the next page loads, and a failed read shows
  // its message instead of an empty table.
  const [data, setData] = createSignal(null);
  const [failed, setFailed] = createSignal(null);
  const [loading, setLoading] = createSignal(false);
  let asked = 0;
  const load = async () => {
    const mine = ++asked;
    const params = { filter: status(), page: page(), page_size: PAGE_SIZE };
    setLoading(true);
    try {
      const r = await listProjects(params);
      if (mine !== asked) return;               // an older answer arriving late
      const d = r?.data ?? {};
      setData({
        rows: Array.isArray(d.rows) ? d.rows : Array.isArray(d) ? d : [],
        pagination: d.pagination ?? r?.meta?.pagination ?? {},
        counts: d.counts ?? r?.meta?.counts ?? null,
      });
      setFailed(null);
      // The menu badge counts the QUEUE (in-scope projects); the Missing filter may list more.
      if (r?.meta?.progress?.left != null) setCplSetupLeft(r.meta.progress.left);
    } catch (e) {
      if (mine === asked) setFailed(e);
    } finally {
      if (mine === asked) setLoading(false);
    }
  };
  createEffect(() => { status(); page(); load(); });
  const rows = () => data()?.rows ?? [];
  const pg = () => data()?.pagination || {};
  const count = (k) => data()?.counts?.[k];
  const th = "px-3 py-3 font-semibold whitespace-nowrap";
  const td = "px-3 py-3 align-top";
  const empty = () => ({
    missing: "Every project that is live or about to go live has an ideal CPL.",
    set: "No project has an ideal CPL yet.",
    asked: "Nobody is waiting for an ideal CPL.",
    all: "No projects.",
  })[status()] || "No projects.";
  return (
    <div class="text-[18px]">
      <div class="flex flex-wrap items-center gap-2 mb-4">
        <For each={FILTERS}>
          {([v, label]) => (
            <button
              type="button"
              aria-pressed={status() === v}
              class={`px-5 py-2 rounded-full text-[18px] font-semibold inline-flex items-center gap-2 ${
                status() === v
                  ? "bg-brand-ink text-white dark:bg-gray-100 dark:text-brand-ink"
                  : "bg-[#F1F4F9] text-brand-mute dark:bg-gray-800 dark:text-gray-300"}`}
              onClick={() => { setStatus(v); setPage(1); props.onFilter?.(v); }}
            >
              {label}
              <Show when={count(v) != null}>
                <span class={`rounded-full px-2 text-[16px] tabular-nums ${
                  v === "asked" && count(v) > 0
                    ? "bg-[#FBF3E2] text-status-amber dark:bg-amber-900/40 dark:text-status-amber-light"
                    : status() === v ? "bg-white/20 dark:bg-black/10" : "bg-white dark:bg-gray-700"}`}>
                  {num(count(v))}
                </span>
              </Show>
            </button>
          )}
        </For>
      </div>
      <Show when={!failed()} fallback={<Problem error={failed()} onRetry={load} />}>
        <Show when={data()} fallback={<Loading />}>
          <Show when={rows().length}
            fallback={<p class={`py-10 text-center text-[20px] ${MUTED}`}>{empty()}</p>}>
            <div class={`overflow-x-auto ${PANEL}`}>
              <table class={`min-w-full text-[18px] ${INK}`}>
                <thead>
                  <tr class={`text-left ${MUTED}`}>
                    <th class={th}>Project</th>
                    <th class={th}>Type</th>
                    <th class={th}>City</th>
                    <th class={th}>Ideal CPL</th>
                    <th class={th}>Set by</th>
                    <th class={th}>Clients</th>
                    <th class={th}>Own values</th>
                    <th class={th}>Asked</th>
                    <th class={th}></th>
                  </tr>
                </thead>
                <tbody>
                  <For each={rows()}>
                    {(r) => (
                      <tr class="border-t border-brand-line dark:border-gray-700 cursor-pointer hover:bg-[#F8FAFC] dark:hover:bg-gray-800/60"
                        onClick={() => props.onOpen(r)}>
                        <td class={td}>
                          <p class="font-semibold">{r.name}</p>
                          <Show when={r.in_scope === false}>
                            <p class={MUTED}>Not live and no launch planned: not in the queue</p>
                          </Show>
                        </td>
                        <td class={td}>{r.property_type_label || <span class={MUTED}>—</span>}</td>
                        <td class={td}>{r.city || <span class={MUTED}>—</span>}</td>
                        <td class={`${td} tabular-nums`}>
                          {r.ideal_cpl == null
                            ? <span class={`font-semibold ${BAD}`}>Not set</span>
                            : <b>{rupees(r.ideal_cpl, 2)}</b>}
                        </td>
                        <td class={td}>
                          <Show when={r.set_by} fallback="—">
                            <p>{r.set_by}</p>
                            <p class={MUTED}>{fmtWhen(r.set_at)}</p>
                          </Show>
                        </td>
                        <td class={`${td} tabular-nums`}>{num(r.clients ?? 0)}</td>
                        <td class={`${td} tabular-nums`}>
                          {r.exceptions ? num(r.exceptions) : <span class={MUTED}>—</span>}
                        </td>
                        <td class={td}>
                          <Show when={r.asked} fallback={<span class={MUTED}>—</span>}>
                            <span class="inline-flex items-center rounded-full bg-[#FBF3E2] dark:bg-amber-900/30 px-3 py-0.5 text-[16px] font-semibold text-status-amber dark:text-status-amber-light">
                              Asked · waiting
                            </span>
                          </Show>
                        </td>
                        <td class={td}>
                          <Btn kind={r.ideal_cpl == null ? "primary" : "ghost"} onClick={(e) => { e.stopPropagation(); props.onOpen(r); }}>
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
              <span>{plural(pg().total ?? pg().count ?? rows().length, "project", "projects")}</span>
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
  // ?project_id=<id> (a task, or an "Ask for ideal CPL" button) opens that project's card;
  // ?filter=asked (or any filter) opens the list on it.
  const wanted = /^\d+$/.test(String(sp.project_id ?? "")) ? Number(sp.project_id) : null;
  const startFilter = FILTERS.some(([k]) => k === sp.filter) ? sp.filter : null;
  const [tab, setTab] = createSignal(wanted || startFilter ? "all" : "one");
  let wrap;

  // ── One by one: the queue ──
  const [card, setCard] = createSignal(null);
  const [progress, setProgress] = createSignal(null);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal(null);

  const took = async (data) => {
    const got = cardOf(data);
    let p = got.progress;
    // An answer without the counter is not an answer: ask for the counter rather than guess
    // "all done" (a card of null with no counter is what an empty queue looks like).
    if (!p) {
      try { p = (await cplProgress())?.data ?? null; } catch { p = null; }
    }
    setCard(got.card);
    setProgress(p);
    if (p?.left != null) setCplSetupLeft(p.left);
  };
  const loadNext = async () => {
    setLoading(true);
    setError(null);
    try {
      await took((await nextCard())?.data);
    } catch (e) {
      // Never "all done" on a failed read: show what went wrong and nothing else.
      setCard(null);
      setProgress(null);
      setError(e);
    } finally {
      setLoading(false);
    }
  };

  // ── All projects: the list, and one card opened from it ──
  const [status, setStatus] = createSignal(startFilter || "missing");
  const [page, setPage] = createSignal(1);
  const filters = { status, setStatus, page, setPage };
  const [opened, setOpened] = createSignal(null);     // { row, card?, history?, error? }

  const openProject = async (row) => {
    setOpened({ row });
    try {
      const r = await getCard(row.project_id);
      const c = cardOf(r?.data).card;
      if (!c) throw new Error("This project could not be opened.");
      let history = [];
      try {
        const h = (await projectHistory(row.project_id))?.data;
        history = Array.isArray(h) ? h : h?.rows || [];
      } catch { /* the card is enough */ }
      if (opened()?.row === row) setOpened({ row, card: c, history });
    } catch (e) {
      if (opened()?.row === row) setOpened({ row, error: e });
    }
  };
  const backToList = () => {
    setOpened(null);
    if (sp.project_id) setSp({ project_id: undefined });
  };

  onMount(() => {
    if (wanted) openProject({ project_id: wanted });
    else if (tab() === "one") loadNext();
  });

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
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class={`text-[26px] font-bold ${INK}`}>Set ideal CPLs</h2>
            <AboutChip />
          </div>
          <p class={`text-[18px] ${MUTED}`}>
            Automation leaves a campaign alone until its project has an ideal CPL. Set it once per project, and it applies to every client selling it.
          </p>
        </div>
        <Btn onClick={toggleFull}>{full() ? "Leave full screen (Esc)" : "Full screen"}</Btn>
      </div>

      <div class="flex flex-wrap gap-2 border-b border-brand-line dark:border-gray-700 mb-6" role="tablist">
        <For each={[["one", "One by one"], ["all", "All projects"]]}>
          {([key, label]) => (
            <button
              type="button"
              role="tab"
              aria-selected={tab() === key}
              onClick={() => showTab(key)}
              class={`px-4 py-2 -mb-px text-[18px] font-semibold border-b-[3px] ${
                tab() === key
                  ? "border-brand-crimson text-brand-crimson dark:text-red-300"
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
                <div class="max-w-[1180px] mx-auto py-14 text-center">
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
        <Show when={opened()} fallback={
          <AllProjects filters={filters} onOpen={openProject}
            onFilter={(v) => setSp({ filter: v === "missing" ? undefined : v })} />
        }>
          <Show when={!opened()?.error}
            fallback={<Problem error={opened()?.error} onRetry={() => openProject(opened().row)} />}>
            <Show when={opened()?.card} keyed fallback={<Loading />}>
              {(c) => (
                <>
                  <BigCard card={c} fromList toast={toast}
                    onMoved={(data) => {
                      const p = cardOf(data).progress;
                      if (p?.left != null) setCplSetupLeft(p.left);
                      backToList();
                    }}
                    onConflict={() => openProject(opened().row)}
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
