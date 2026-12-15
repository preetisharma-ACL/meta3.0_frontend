import { For, Show, createEffect, createSignal, on, onCleanup } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { Button, Modal, fmtInt, fmtRs, inputCls } from "../crm/ui";
import {
  BUDGET_MAX, BUDGET_MIN, executeBulk, fetchBulkStatus, previewBulk,
} from "../../services/bulkCampaignOps";
import CampaignReassignModal from "../campaignOwnership/CampaignReassignModal";
import { canChatOnCampaign, canReassignCampaigns, canWriteCampaigns } from "../../stores/currentUser";
import { markStale } from "../../services/campaignsOverview";
import { analyseCampaigns } from "../../services/chat";

// The bar over a campaigns table once at least one row is ticked: Pause, Resume, Change budget
// and Move for the ticked campaigns, and Analyse with Claude.
//
// Nothing here talks to Meta in a new way. Pause, Resume and Change budget go through the
// existing bulk path (preview → type the count → execute → watch it finish), the same calls the
// Bulk changes tab makes; Move opens the existing Move box once per ticked campaign. So every
// change is checked, logged and refused by the server exactly as it is everywhere else.
//
// Analyse with Claude (B13.7b) opens one chat about the ticked campaigns (2 to 20), in Launch by
// chat. It changes nothing by itself: Claude compares them and suggests changes, and each change
// follows its campaign's own setting, as in that campaign's chat. The server decides who may (every
// ticked campaign must be one the person can change) and says why not in a plain sentence, shown
// under the bar. Shown only while the server has the campaign chat switched on.
//
// props.rows: the ticked campaigns [{ id, name, status, clientNomenId, clientNomenName }]
// props.onClear(), props.onChanged() — called after anything was changed.

// A Tier 3 manager can't change campaigns here, but may tick them for Claude to analyse.
export const canTickCampaigns = () => canWriteCampaigns() || canReassignCampaigns() || canChatOnCampaign();

const WORDS = {
  pause: { title: "Pause campaigns", verb: "pause", done: "paused" },
  resume: { title: "Resume campaigns", verb: "resume", done: "resumed" },
  budget: { title: "Change daily budget", verb: "change the budget of", done: "changed" },
};

const explain = (err, fallback) => {
  if (err?.status === 403) return "You don't have permission to change these campaigns.";
  if (err?.status === 409 || err?.code === "count_mismatch") {
    return "These campaigns changed since the preview. Preview again.";
  }
  return err?.message || fallback;
};

export default function BulkBar(props) {
  const [action, setAction] = createSignal(null);       // null | pause | resume | budget
  const [budget, setBudget] = createSignal("");
  const [preview, setPreview] = createSignal(null);
  const [typed, setTyped] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [progress, setProgress] = createSignal(null);   // { done, total } while it runs
  const [result, setResult] = createSignal(null);       // { succeeded, failed, skipped }
  const [queue, setQueue] = createSignal([]);           // campaigns still to move
  const [moved, setMoved] = createSignal(0);
  const [analysing, setAnalysing] = createSignal(false);
  const [refused, setRefused] = createSignal("");       // why the server would not start the chat
  const navigate = useNavigate();

  const ids = () => props.rows.map((r) => r.id);
  // A sentence about other ticks must not stay under the bar once the ticks change.
  createEffect(on(() => ids().join(","), () => setRefused(""), { defer: true }));
  const will = () => preview()?.counts?.will_change ?? 0;
  const budgetOk = () => {
    const n = Number(budget());
    return budget() !== "" && isFinite(n) && n >= BUDGET_MIN && n <= BUDGET_MAX;
  };

  let timer;
  let misses = 0;
  onCleanup(() => clearTimeout(timer));

  const close = () => {
    clearTimeout(timer);
    const changed = !!result();
    setAction(null); setPreview(null); setTyped(""); setBudget("");
    setError(""); setProgress(null); setResult(null); setBusy(false);
    if (changed) props.onChanged?.();
  };

  const runPreview = async (act) => {
    setBusy(true); setError(""); setPreview(null); setTyped("");
    try {
      setPreview(await previewBulk({ campaignIds: ids(), action: act, budgetValue: budget() }));
    } catch (e) {
      setError(explain(e, "Could not preview this change."));
    } finally {
      setBusy(false);
    }
  };

  const open = (act) => {
    setAction(act);
    if (act !== "budget") runPreview(act);
  };

  const poll = async (opId) => {
    try {
      const s = await fetchBulkStatus(opId);
      misses = 0;
      setProgress(s?.progress ?? null);
      const state = String(s?.status ?? "").toLowerCase();
      if (state === "running" || state === "pending") {
        timer = setTimeout(() => poll(opId), 2500);
        return;
      }
      markStale();
      setResult(s?.summary ?? { succeeded: 0, failed: 0, skipped: 0 });
      setBusy(false);
    } catch (e) {
      misses += 1;
      if (misses <= 8) { timer = setTimeout(() => poll(opId), 3000); return; }
      markStale();
      setBusy(false);
      setError("Lost track of this change. Check Bulk changes ▸ History for the result.");
      setResult({ unknown: true });
    }
  };

  const confirm = async () => {
    setBusy(true); setError("");
    try {
      const res = await executeBulk({
        campaignIds: ids(), action: action(), budgetValue: budget(), expectedCount: will(),
      });
      setProgress({ done: 0, total: will() });
      poll(res?.operation_id);
    } catch (e) {
      setBusy(false);
      setError(explain(e, "Could not start this change."));
    }
  };

  const startMove = () => {
    setMoved(0);
    setQueue(props.rows.map((r) => ({
      id: r.id, name: r.name, clientNomenId: r.clientNomenId, clientNomenName: r.clientNomenName,
    })));
  };
  const nextMove = () => {
    const rest = queue().slice(1);
    setQueue(rest);
    if (!rest.length && moved() > 0) props.onChanged?.();
  };

  const anyPaused = () => props.rows.some((r) => r.status === "paused");
  const anyRunning = () => props.rows.some((r) => r.status === "active");

  // One chat about the ticked campaigns; it opens with Claude already reading them.
  const analyse = async () => {
    if (analysing() || ids().length < 2) return;
    setAnalysing(true); setRefused("");
    try {
      const r = await analyseCampaigns(ids());
      navigate(`/campaigns/chat?thread=${r.data.thread.id}`);
    } catch (e) {
      setRefused(e?.message || "Claude could not start on these campaigns.");
    } finally {
      setAnalysing(false);
    }
  };

  return (
    <>
      <div class="flex flex-wrap items-center gap-2 rounded-xl bg-[#141826] dark:bg-gray-800 px-3 py-2 mb-3 text-white">
        <span class="text-[14px] font-bold tabular-nums mr-1">{fmtInt(props.rows.length)} ticked</span>
        <Show when={queue().length} fallback={
          <>
            <Show when={canWriteCampaigns()}>
              <Show when={anyRunning()}>
                <Button kind="ghost" onClick={() => open("pause")}>Pause</Button>
              </Show>
              <Show when={anyPaused()}>
                <Button kind="ghost" onClick={() => open("resume")}>Resume</Button>
              </Show>
              <Button kind="ghost" onClick={() => open("budget")}>Change budget</Button>
            </Show>
            <Show when={canReassignCampaigns()}>
              <Button kind="ghost" onClick={startMove}>Move</Button>
            </Show>
            <Show when={canChatOnCampaign()}>
              <Button kind="ghost" disabled={analysing() || props.rows.length < 2} onClick={analyse}
                      title={props.rows.length < 2
                        ? "Tick at least two campaigns. One campaign has its own chat, on its page."
                        : "Claude compares the ticked campaigns (at most 20), ranks them and suggests changes for each. Nothing changes until a person presses, unless the campaign's chat is set to let Claude make small changes itself."}>
                {analysing() ? "Starting…" : "Analyse with Claude"}
              </Button>
            </Show>
          </>
        }>
          <span class="text-[13px]">
            Moving one at a time — {fmtInt(queue().length)} left. Close the box to skip one.
          </span>
          <Button kind="ghost" onClick={() => { setQueue([]); if (moved() > 0) props.onChanged?.(); }}>
            Stop
          </Button>
        </Show>
        <button class="ml-auto text-[13px] font-semibold text-white/80 hover:text-white"
                onClick={() => props.onClear?.()}>
          Clear ticks
        </button>
      </div>
      <Show when={refused()}>
        <p class="-mt-1 mb-3 rounded-lg bg-[#fbe9ea] px-3 py-2 text-[13.5px] font-semibold text-[#990010]">{refused()}</p>
      </Show>

      <CampaignReassignModal
        campaign={queue()[0] ?? null}
        onReassigned={() => { markStale(); setMoved(moved() + 1); }}
        onClose={nextMove}
      />

      <Modal open={!!action()} title={WORDS[action()]?.title ?? ""} onClose={() => !busy() && close()}>
        <Show when={error()}>
          <p class="mb-3 rounded-lg bg-[#fbe9ea] px-3 py-2 text-[13.5px] font-semibold text-[#990010]">{error()}</p>
        </Show>

        <Show when={action() === "budget" && !preview() && !result()}>
          <label class="block text-[13.5px] font-semibold text-[#141826] dark:text-gray-100 mb-1">
            New daily budget for each ticked campaign (₹)
          </label>
          <input class={inputCls} type="number" min={BUDGET_MIN} max={BUDGET_MAX} value={budget()}
                 onInput={(e) => setBudget(e.currentTarget.value)} />
          <p class="mt-1 text-[12.5px] text-[#5d6478]">
            Between {fmtRs(BUDGET_MIN)} and {fmtRs(BUDGET_MAX)} a day.
          </p>
          <div class="mt-4 flex justify-end gap-2">
            <Button kind="ghost" onClick={close}>Cancel</Button>
            <Button kind="primary" disabled={!budgetOk() || busy()} onClick={() => runPreview("budget")}>
              {busy() ? "Checking…" : "Preview"}
            </Button>
          </div>
        </Show>

        <Show when={!preview() && !result() && action() !== "budget" && busy()}>
          <p class="text-[14px] text-[#5d6478]">Checking what would change…</p>
        </Show>

        <Show when={preview() && !result() && !progress()}>
          <p class="text-[15px] text-[#141826] dark:text-gray-100">
            <b>{fmtInt(will())}</b> of {fmtInt(preview().counts?.total_requested ?? ids().length)} ticked
            campaigns will be {WORDS[action()]?.done}.
          </p>
          <Show when={preview().totals}>
            <p class="mt-1 text-[13.5px] text-[#5d6478] tabular-nums">
              Daily budget in total: {fmtRs(preview().totals.current_daily_total)} → {fmtRs(preview().totals.new_daily_total)}
            </p>
          </Show>
          <Show when={(preview().skipped ?? []).length}>
            <p class="mt-3 text-[13px] font-semibold text-[#5d6478]">
              {fmtInt(preview().skipped.length)} will be left as they are:
            </p>
            <ul class="mt-1 max-h-32 overflow-y-auto text-[12.5px] text-[#5d6478] list-disc pl-5">
              <For each={preview().skipped.slice(0, 20)}>
                {(s) => <li>{s.campaign_name ?? s.name ?? `Campaign ${s.campaign_id ?? ""}`} — {s.reason}</li>}
              </For>
            </ul>
          </Show>
          <Show when={will() > 0} fallback={
            <div class="mt-4 flex justify-end"><Button kind="ghost" onClick={close}>Close</Button></div>
          }>
            <label class="mt-4 block text-[13.5px] font-semibold text-[#141826] dark:text-gray-100 mb-1">
              Type {will()} to confirm
            </label>
            <input class={inputCls} inputmode="numeric" value={typed()}
                   onInput={(e) => setTyped(e.currentTarget.value.trim())} />
            <div class="mt-4 flex justify-end gap-2">
              <Button kind="ghost" onClick={close}>Cancel</Button>
              <Button kind="primary" disabled={busy() || typed() !== String(will())} onClick={confirm}>
                {busy() ? "Starting…" : WORDS[action()]?.title}
              </Button>
            </div>
          </Show>
        </Show>

        <Show when={progress() && !result()}>
          <p class="text-[14px] text-[#141826] dark:text-gray-100 tabular-nums">
            Working… {fmtInt(progress().done)} of {fmtInt(progress().total)} done.
          </p>
          <p class="mt-1 text-[12.5px] text-[#5d6478]">
            You can leave this open. Resuming can take a few minutes per campaign.
          </p>
        </Show>

        <Show when={result()}>
          <Show when={!result().unknown}>
            <p class="text-[15px] text-[#141826] dark:text-gray-100 tabular-nums">
              <b>{fmtInt(result().succeeded)}</b> {WORDS[action()]?.done}
              <Show when={result().skipped}> · {fmtInt(result().skipped)} left as they were</Show>.
            </p>
            <Show when={result().failed}>
              <p class="mt-2 rounded-lg bg-[#fbe9ea] px-3 py-2 text-[13.5px] font-semibold text-[#990010]">
                {fmtInt(result().failed)} could not be changed, so they are exactly as they were.
                Bulk changes ▸ History shows why.
              </p>
            </Show>
          </Show>
          <div class="mt-4 flex justify-end"><Button kind="primary" onClick={close}>Done</Button></div>
        </Show>
      </Modal>
    </>
  );
}
