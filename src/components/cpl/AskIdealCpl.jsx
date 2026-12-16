import { Show, createSignal } from "solid-js";
import { A } from "@solidjs/router";
import { ago, currentRole } from "../crm/ui";
import { askIdealCpl } from "../../services/cplSetup";
import { idealCplEntry, noteIdealCpl, noteRequestSent } from "../../stores/idealCplStatus";

// "Ask for ideal CPL" (Batch 2 item 1, 16 Dec 2026). A CM, admin or coordination sees it wherever
// a project with NO ideal CPL is shown: the Campaigns page (project row and campaign row, by the
// grey "no ideal" mark), Automation ▸ CPL alert rules (rows on the default target), Quick launch
// and the full Launch form (under the project picker) and a campaign's own page. One click opens
// a small box with an optional note and "Send request"; the request goes to Alok, Rishabh and
// the managers as a task in their My work, and the person who asked is told by the bell when a
// value is set.
//
// Whether to show it is the server's call (GET status/: can_ask, can_set, and whether the
// project has a value), read through stores/idealCplStatus.js so a page with many rows asks
// once per project. Nothing is drawn until that answer is in, and nothing at all when the
// project already has a value.
//
// Props: projectId (needed), clientId?, campaignId?, launchId? (what the ask is about),
//   variant "button" (default: the button alone, for a table cell) | "line" ("This project has
//   no ideal CPL yet. [Ask for ideal CPL]", for the launch forms), size "sm" (default) | "md".

const ASK_ROLES = ["admin", "campaign_manager", "coordination"];

const BTN = {
  sm: "inline-flex items-center gap-1 rounded-lg border border-[#e3e5ee] dark:border-[#2a3350] bg-white dark:bg-transparent px-2.5 py-1 text-[12.5px] font-semibold text-[#990010] dark:text-[#E4566A] hover:bg-[#fbe9ea] dark:hover:bg-red-900/20 disabled:opacity-50 transition-colors",
  md: "inline-flex items-center gap-1.5 rounded-xl border border-[#e3e5ee] dark:border-[#2a3350] bg-white dark:bg-transparent px-3.5 py-2 text-sm font-bold text-[#990010] dark:text-[#E4566A] hover:bg-[#fbe9ea] dark:hover:bg-red-900/20 disabled:opacity-50 transition-colors",
};
const SEND = {
  sm: "inline-flex items-center rounded-lg bg-[#141826] dark:bg-gray-50 px-2.5 py-1 text-[12.5px] font-semibold text-white dark:text-[#141826] disabled:opacity-50",
  md: "inline-flex items-center rounded-xl bg-[#141826] dark:bg-gray-50 px-3.5 py-2 text-sm font-bold text-white dark:text-[#141826] disabled:opacity-50",
};
const LINK = "font-semibold text-[#990010] dark:text-[#E4566A] hover:underline";
const MUTED = "text-[#5d6478] dark:text-gray-400";
const WAIT = "inline-flex items-center gap-1.5 rounded-full bg-[#FBF3E2] dark:bg-amber-900/30 px-2.5 py-0.5 text-[12px] font-semibold text-[#B07A14] dark:text-[#E9AE5C] whitespace-nowrap";

const names = (list) => {
  const a = (list || []).filter(Boolean);
  if (!a.length) return "";
  if (a.length === 1) return a[0];
  return `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`;
};

export const setupHref = (projectId) => `/automation/ideal-cpl?project_id=${projectId}`;

export default function AskIdealCpl(props) {
  const size = () => props.size ?? "sm";
  const role = currentRole();
  const mayAsk = ASK_ROLES.includes(role);
  // Only staff who may ask (or set) make the status call at all; a client login never does.
  const entry = () => (mayAsk && props.projectId != null ? idealCplEntry(props.projectId, props.clientId) : null);
  const ready = () => entry() && !entry().loading && !entry().error;
  // Nothing to ask for once the project has a value.
  const missing = () => ready() && entry().ideal_cpl == null;

  const [open, setOpen] = createSignal(false);
  const [note, setNote] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [said, setSaid] = createSignal(null);     // { text, tone } the server's sentence, briefly
  let timer;
  const say = (text, tone = "ok") => {
    clearTimeout(timer);
    setSaid({ text, tone });
    timer = setTimeout(() => setSaid(null), 8000);
  };
  const stop = (e) => e.stopPropagation();        // the rows these sit in open on click

  const send = async (e) => {
    e?.stopPropagation?.();
    if (busy()) return;
    setBusy(true);
    try {
      const r = await askIdealCpl({
        project_id: props.projectId,
        ...(props.clientId != null ? { client_id: props.clientId } : {}),
        ...(props.campaignId != null ? { campaign_id: props.campaignId } : {}),
        ...(props.launchId != null ? { launch_id: props.launchId } : {}),
        ...(note().trim() ? { note: note().trim().slice(0, 300) } : {}),
      });
      const d = r?.data ?? {};
      if (d.ideal_cpl) {
        // Somebody set it in the meantime: nothing was asked; the button goes away.
        noteIdealCpl(props.projectId, d.ideal_cpl);
        props.onDone?.(d);
        return;
      }
      if (d.request) {
        noteRequestSent(props.projectId, props.clientId, {
          id: d.request.id, asked_by: d.request.asked_by, asked_at: d.request.asked_at,
          assignees: d.assignees, already: d.already, mine: !d.already,
        });
      }
      say(d.message || r?.message || "Request sent.");
      setOpen(false);
      setNote("");
      props.onDone?.(d);
    } catch (err) {
      say(err?.message || "Could not send the request.", "bad");
    } finally {
      setBusy(false);
    }
  };

  const who = () => names(entry()?.request?.assignees || entry()?.assignees);
  const textSize = () => (size() === "md" ? "text-sm" : "text-[12.5px]");

  return (
    <Show when={missing()}>
      <div class={`${props.class ?? ""} ${textSize()}`} onClick={stop}>
        <Show
          when={!entry().request}
          fallback={
            // Asked already (by this person or a colleague). The task is in the assignees' My work.
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span class={WAIT} title={entry().request.asked_at ? `Asked ${ago(entry().request.asked_at)}` : undefined}>
                Asked · waiting
              </span>
              <span class={MUTED}>
                <Show when={entry().request.asked_by}>by {entry().request.asked_by}<Show when={entry().request.asked_at}>, {ago(entry().request.asked_at)}</Show></Show>
                <Show when={who()}>{entry().request.asked_by ? " · " : ""}{who()} will answer</Show>
              </span>
              <Show when={entry().can_set}>
                <A class={LINK} href={setupHref(props.projectId)} onClick={stop}>Set it now →</A>
              </Show>
            </div>
          }
        >
          <Show
            when={!open()}
            fallback={
              <div class="mt-1 rounded-xl border border-[#e3e5ee] dark:border-[#2a3350] bg-white dark:bg-[#121729] p-3 max-w-[420px] shadow-[0_6px_18px_rgba(20,24,38,0.06)]">
                <label class={`block ${MUTED} font-semibold mb-1`}>
                  Why it's needed / anything they should know <span class="font-normal">(optional)</span>
                </label>
                <textarea
                  class="w-full rounded-lg border border-[#e3e5ee] dark:border-gray-600 bg-white dark:bg-gray-800 px-2.5 py-1.5 text-sm text-[#141826] dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-[#990010]/30 min-h-[60px]"
                  maxLength={300}
                  value={note()}
                  onInput={(e) => setNote(e.currentTarget.value)}
                  onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
                  placeholder="e.g. Launch waiting on it; client wants to start Monday."
                />
                <div class="mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" class={SEND[size()]} disabled={busy()} onClick={send}>
                    {busy() ? "Sending…" : "Send request"}
                  </button>
                  <button type="button" class={`${MUTED} font-semibold hover:underline`} disabled={busy()} onClick={(e) => { stop(e); setOpen(false); }}>
                    Cancel
                  </button>
                  <Show when={who()}><span class={MUTED}>Goes to {who()}.</span></Show>
                </div>
              </div>
            }
          >
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Show when={props.variant === "line"}>
                <span class={`${MUTED} font-semibold`}>This project has no ideal CPL yet.</span>
              </Show>
              <Show when={entry().can_ask}>
                <button type="button" class={BTN[size()]} onClick={(e) => { stop(e); setOpen(true); }}>
                  Ask for ideal CPL
                </button>
              </Show>
              <Show when={entry().can_set}>
                <A class={LINK} href={setupHref(props.projectId)} onClick={stop}>Set it now →</A>
              </Show>
            </div>
          </Show>
        </Show>
        <Show when={said()}>
          <p class={`mt-1 ${said().tone === "bad" ? "text-[#990010] dark:text-[#E4566A]" : "text-[#15966A] dark:text-emerald-300"} font-semibold`} role="status">
            {said().text}
          </p>
        </Show>
      </div>
    </Show>
  );
}
