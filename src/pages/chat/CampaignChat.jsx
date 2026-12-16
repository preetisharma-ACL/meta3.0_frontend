// "Chat with Claude" on a campaign's page (B13): the campaign's own chat, shared by everyone who
// manages its client, in a drawer on the right of the page (the whole screen on a phone).
//
// The chat is made the first time anyone opens it, and the server gives back the same one every
// time after that. Claude reads the campaign's numbers and suggests changes. Who makes a change is
// a setting, shown at the top of the drawer:
//   - Claude proposes, a person presses (the usual setting);
//   - Claude makes small changes itself;
//   - Claude makes small changes and budget increases itself.
// A change Claude made itself shows in the chat as a "Done" line with an Undo button. Admins and
// Tier 1 managers can change the setting, for this campaign or for every campaign of the client.
//
// When a change goes through or is undone, onChanged() tells the page, so it reloads the campaign's
// status and budget. Everything here is hidden unless the server has the campaign chat switched on.
import { For, Show, createEffect, createSignal, on, onCleanup } from "solid-js";
import { Portal } from "solid-js/web";
import { Badge, Loading, useToast } from "../../components/crm/ui";
import { APPLY_MODE_LABEL, getApplyMode, openCampaignChat, setApplyMode } from "../../services/chat";
import { canChatOnCampaign } from "../../stores/currentUser";
import ChatThread from "./ChatThread";

const SET_ON = { campaign: "set for this campaign", client: "set for this client", server: "the usual setting" };

// The button beside "Generate AI Insight" (or on its own where that card is not shown).
export function ChatWithClaudeButton(props) {
  return (
    <Show when={canChatOnCampaign()}>
      <button
        type="button"
        onClick={() => props.onClick?.()}
        title="Talk about this campaign with Claude and your team. Claude reads its numbers and suggests changes."
        class="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-sm font-semibold border border-purple-300 dark:border-purple-700 text-purple-700 dark:text-purple-300 bg-white dark:bg-gray-900 hover:bg-purple-50 dark:hover:bg-purple-900/20 transition-colors"
      >
        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        Chat with Claude
      </button>
    </Show>
  );
}

// Props: open, campaignId, campaignName, poke (changes when the page posted into the chat),
// onClose(), onChanged(campaign)
export default function CampaignChatDrawer(props) {
  const [threadId, setThreadId] = createSignal(null);
  const [opening, setOpening] = createSignal(false);
  const [error, setError] = createSignal("");
  const [campaign, setCampaign] = createSignal(null);     // the campaign as the chat's last answer had it
  const [canSet, setCanSet] = createSignal(false);
  const [settings, setSettings] = createSignal(false);    // the "who makes the changes" panel is open
  const [row, setRow] = createSignal(null);               // the setting at each level, from the server
  const [saving, setSaving] = createSignal(false);
  const [localPoke, setLocalPoke] = createSignal(0);
  const toast = useToast();
  let changed = null;                                     // the campaign's mark when last seen

  const open = async () => {
    if (threadId() || opening()) return;
    setOpening(true);
    setError("");
    try {
      const r = await openCampaignChat(props.campaignId);
      setThreadId(r?.data?.thread?.id ?? null);
    } catch (e) {
      setError(e.status === 404 ? "Chat with Claude is switched off."
        : e.message || "The chat could not be opened. Try again.");
    } finally {
      setOpening(false);
    }
  };
  createEffect(on(() => props.open, (isOpen) => isOpen && open()));

  // Escape closes the drawer.
  const onKey = (e) => e.key === "Escape" && props.open && props.onClose?.();
  document.addEventListener("keydown", onKey);
  onCleanup(() => document.removeEventListener("keydown", onKey));

  // Every answer from the server carries the campaign. Its mark moves when a change from this chat
  // went through or was undone: then the page reloads its status and budget.
  const onState = (d) => {
    if (d?.thread) setCanSet(!!d.thread.can_set_mode);
    const c = d?.campaign;
    if (!c) return;
    setCampaign(c);
    if (changed !== null && c.changed !== changed) props.onChanged?.(c);
    changed = c.changed;
  };

  const toggleSettings = async () => {
    if (settings()) return setSettings(false);
    setSettings(true);
    try {
      setRow((await getApplyMode(threadId()))?.data ?? null);
    } catch (e) {
      toast.show(e.message, "crimson");
      setSettings(false);
    }
  };
  const save = async (mode, scope) => {
    if (saving()) return;
    setSaving(true);
    try {
      const r = await setApplyMode(threadId(), mode, scope);
      setRow(r?.data ?? row());
      setLocalPoke(localPoke() + 1);                      // the chat got a line saying who set what
      toast.show("Saved.", "green");
    } catch (e) {
      toast.show(e.message, "crimson");
    } finally {
      setSaving(false);
    }
  };
  const mode = () => campaign()?.apply_mode || "propose";

  return (
    <Show when={props.open}>
      <Portal>
        <div class="fixed inset-0 z-[80] flex">
          <div class="fixed inset-0 bg-brand-ink/40 backdrop-blur-[1px]" aria-hidden="true" onClick={() => props.onClose?.()} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Chat with Claude about this campaign"
            class="fixed inset-y-0 right-0 z-[81] w-full md:max-w-2xl bg-white dark:bg-gray-900 border-l border-brand-line dark:border-gray-700 shadow-2xl flex flex-col"
          >
            <div class="flex items-start justify-between gap-3 px-4 sm:px-5 py-3 border-b border-brand-line dark:border-gray-700 bg-[#F8FAFC] dark:bg-gray-800">
              <div class="min-w-0">
                <h2 class="text-base font-bold text-brand-ink dark:text-white">Chat with Claude</h2>
                <p class="text-xs text-brand-mute dark:text-gray-400 truncate">{props.campaignName}</p>
                <Show when={campaign()}>
                  <div class="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                    <span class="text-brand-mute dark:text-gray-400">Who makes changes:</span>
                    <Badge tone={mode() === "propose" ? "slate" : "gold"}>{APPLY_MODE_LABEL[mode()]}</Badge>
                    <span class="text-brand-grey">({SET_ON[campaign().apply_mode_set_on] || SET_ON.server})</span>
                    <Show when={canSet()}>
                      <button type="button" class="font-semibold text-brand-crimson dark:text-brand-crimson-light" onClick={toggleSettings}>
                        {settings() ? "Close" : "Change"}
                      </button>
                    </Show>
                  </div>
                </Show>
              </div>
              <button type="button" class="text-2xl leading-none text-brand-grey hover:text-brand-ink dark:hover:text-white" title="Close" onClick={() => props.onClose?.()}>
                ×
              </button>
            </div>

            {/* Pilot clients (Step 5): outside the pilot, Claude can advise but nothing goes to Meta. */}
            <Show when={campaign()?.pilot === false}>
              <p class="px-4 sm:px-5 py-2 border-b border-[#F2DFB6] bg-[#FBF3E2] text-sm text-[#7a5410]">
                This client is not in the META 3.0 pilot yet. Claude can look at the numbers and advise, but nothing
                is changed in Meta from this chat, and no button is offered.
              </p>
            </Show>

            <Show when={settings() && row()}>
              <div class="px-4 sm:px-5 py-3 border-b border-brand-line dark:border-gray-700 text-sm space-y-2">
                <p class="text-xs text-brand-mute dark:text-gray-400">
                  Small changes are: pausing or switching on one ad, pausing the campaign, a lower budget, a small
                  audience tweak (radius up to 10 km, age up to 5 years, up to 3 interests or 1 city), new words on one
                  ad, and an ad from a file attached in this chat. The limits always apply: a budget goes up by at most
                  {" "}{row().max_budget_step_pct ?? 20}% at a time, once a day, and never above the Allowed Budget; Claude
                  makes at most {row().max_auto_per_day ?? 3} changes itself per campaign a day; nothing is changed for a
                  client outside the pilot. Every change Claude makes itself can be undone.
                </p>
                <label class="flex flex-wrap items-center gap-2">
                  <span class="w-48 font-semibold text-brand-ink dark:text-gray-100">This campaign</span>
                  <select class="rounded-lg border border-brand-line dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-sm" disabled={saving()}
                          onChange={(e) => save(e.currentTarget.value, "campaign")}>
                    <option value="" selected={!row().campaign}>As for the client</option>
                    <For each={row().choices || []}>{(c) => <option value={c.value} selected={row().campaign === c.value}>{c.label}</option>}</For>
                  </select>
                </label>
                <label class="flex flex-wrap items-center gap-2">
                  <span class="w-48 font-semibold text-brand-ink dark:text-gray-100">Every campaign of this client</span>
                  <select class="rounded-lg border border-brand-line dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-sm" disabled={saving()}
                          onChange={(e) => save(e.currentTarget.value, "client")}>
                    <option value="" selected={!row().client}>The usual setting ({APPLY_MODE_LABEL[row().server] || row().server})</option>
                    <For each={row().choices || []}>{(c) => <option value={c.value} selected={row().client === c.value}>{c.label}</option>}</For>
                  </select>
                </label>
              </div>
            </Show>

            <div class="flex-1 min-h-0 overflow-y-auto">
              <Show when={threadId()} fallback={
                <Show when={error()} fallback={<div class="p-6"><Loading /></div>}>
                  <p class="m-4 rounded-lg border border-brand-crimson-pale bg-brand-crimson-tint px-4 py-3 text-sm text-brand-crimson">{error()}</p>
                </Show>
              }>
                <ChatThread
                  id={threadId()}
                  embedded
                  poke={`${props.poke ?? 0}:${localPoke()}`}
                  onState={onState}
                  onBack={() => props.onClose?.()}
                />
              </Show>
            </div>
          </div>
        </div>
        <toast.View />
      </Portal>
    </Show>
  );
}
