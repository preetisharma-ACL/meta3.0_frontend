// One chat with Claude: the conversation on the left and, on the right, the draft it is building
// (a new campaign) or the change it prepared (a campaign that is already in Meta), each with its
// "Before launch" checklist (backend apps/chat).
//
// Claude answers in a background job on the server, so after a message is sent this screen asks
// "anything new?" every 2 seconds until the turn is over. It stops asking while the tab is hidden and
// asks once when the tab comes back. One turn at a time: the box is locked while Claude is working,
// and if a second message is sent anyway the server's 409 becomes a plain line, not an error.
//
// Nothing on this screen changes Meta by itself. The buttons Claude offers ("Do it" / "No") go to the
// server, which runs the same checks and the same approval as the launch form and the Campaigns page.
//
// The checklist is answered by the person, on the card beside the chat. Claude can't answer it. A
// button can be there before the last tick is: pressing it then is refused by the server with a
// sentence that names the lines, the button stays, and it works once they are ticked.
//
// A live campaign's own chat (B13, kind "campaign") is this same screen, shown in a drawer on the
// campaign's page (props.embedded). Everyone who manages the client writes in it and presses its
// buttons. A change Claude made itself is not a button: it is a "Done" line with an Undo button.
// props.onState(state) hears every answer from the server, so the page can reload its status and
// budget when a change went through; props.poke, when it changes, asks the server for what is new.
//
// A chat about several campaigns (B13.7b, kind "group") is this screen too, opened from the
// Campaigns page ("Analyse with Claude"). It is its person's own (an admin reads it and may press
// its buttons). Its campaigns are listed under the title. A budget move is one card with two lines:
// the increase on one campaign, then the decrease on the other, which waits until the increase has
// gone through. A change made from here also shows in each campaign's own chat, with its Undo.
//
// The Create new campaign page (B14, launch/CreatePage.jsx) shows a launch chat beside its own form
// (props.noSide: the form is the draft, so the draft panel is not shown twice). There, a message typed
// in a section's Describe box is marked "From the form", and the "Plan we agreed" card Claude posts
// before the Create button (B14.2) is shown as a card.
import { For, Index, Show, createEffect, createMemo, createSignal, on, onCleanup, onMount } from "solid-js";
import { Badge, Button, Card, ErrorNote, Loading, fmtRs, fmtWhen, inputCls, useToast } from "../../components/crm/ui";
import {
  PROPOSAL_TONE, attachToChat, declineProposal, getChat, openChatUpload, pollChat, pressProposal, sendChatMessage,
  undoChange,
} from "../../services/chat";
import { isAdmin } from "../../stores/currentUser";
import DraftPanel, { ChangePanel } from "./DraftPanel";
import AboutChip from "../../components/kb/AboutChip";

const POLL_MS = 2000;
const ACCEPT = "video/mp4,video/quicktime,image/jpeg,image/png,.mp4,.mov,.m4v,.jpg,.jpeg,.png";
// Hindi is typed in Devanagari as often as in Latin letters: name the system fonts that carry it,
// so a reply never falls back to boxes on a machine whose default font has no Devanagari.
const TEXT_FONT = { "font-family": '"Inter", system-ui, "Noto Sans Devanagari", "Nirmala UI", "Mangal", "Kohinoor Devanagari", sans-serif' };

export default function ChatThread(props) {
  const [thread, setThread] = createSignal(null);
  const [messages, setMessages] = createSignal([]);
  const [proposals, setProposals] = createSignal([]);
  const [draft, setDraft] = createSignal(null);
  const [changes, setChanges] = createSignal([]);    // changes to a live campaign, prepared here, not sent yet
  const [held, setHeld] = createSignal({});          // proposal id -> why the server would not run it yet
  const [limit, setLimit] = createSignal(null);
  const [error, setError] = createSignal(null);
  const [text, setText] = createSignal("");
  const [files, setFiles] = createSignal([]);        // attached, not sent yet
  const [sending, setSending] = createSignal(false);
  const [uploading, setUploading] = createSignal(false);
  const [pressing, setPressing] = createSignal(null);
  const [undoing, setUndoing] = createSignal(null);
  const [hint, setHint] = createSignal("");
  const toast = useToast();
  let lastId = 0;
  let timer = null;
  let asking = false;
  let gone = false;
  let listEl;
  let fileEl;
  let sideEl;

  const busy = () => !!thread()?.busy;
  const isCampaign = () => thread()?.kind === "campaign";
  const isGroup = () => thread()?.kind === "group";
  const canWrite = () => !!thread()?.can_post && !limit();
  const scrollDown = () => listEl && (listEl.scrollTop = listEl.scrollHeight);

  // Put what the server sent on the screen. Messages are only ever added to.
  const take = (d) => {
    if (!d || gone) return;
    setThread(d.thread);
    setProposals(d.proposals || []);
    setDraft(d.draft || null);
    setChanges(d.changes || []);
    setLimit(d.limit || null);
    const known = new Set(messages().map((m) => m.id));
    const fresh = (d.messages || []).filter((m) => !known.has(m.id));
    if (fresh.length) {
      setMessages([...messages(), ...fresh]);
      queueMicrotask(scrollDown);
    }
    lastId = Math.max(lastId, d.last_id || 0);
    props.onState?.(d);
    schedule();
  };

  const ask = async () => {
    if (asking || gone) return;
    asking = true;
    try {
      take((await pollChat(props.id, lastId))?.data);
    } catch (e) {
      if (e.status === 404) setError(e);           // the chat is gone, or no longer this person's
      else schedule();                               // a blip: try again on the next tick
    } finally {
      asking = false;
    }
  };

  // Ask again in 2 seconds, but only while Claude is working and someone is looking.
  const schedule = () => {
    clearTimeout(timer);
    timer = null;
    if (!gone && busy() && !document.hidden) timer = setTimeout(ask, POLL_MS);
  };
  const onVisibility = () => {
    if (document.hidden) {
      clearTimeout(timer);
      timer = null;
    } else {
      ask();                                         // once, to catch up (an approval may have come in)
    }
  };

  onMount(async () => {
    document.addEventListener("visibilitychange", onVisibility);
    try {
      take((await getChat(props.id))?.data);
    } catch (e) {
      setError(e);
    }
  });
  // The page posted something into this chat (an AI Insight): fetch what is new.
  createEffect(on(() => props.poke, () => ask(), { defer: true }));
  onCleanup(() => {
    gone = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisibility);
  });

  const send = async (e) => {
    e?.preventDefault();
    const words = text().trim();
    if ((!words && !files().length) || sending() || busy() || !canWrite()) return;
    setSending(true);
    setHint("");
    try {
      const r = await sendChatMessage(props.id, words, files().map((f) => f.id));
      setText("");
      setFiles([]);
      take(r?.data);
    } catch (err) {
      if (err.status === 409 && err.code === "busy") {
        setHint("Claude is still answering your last message. Wait for it to finish, then send this.");
        ask();
      } else if (err.status === 429) {
        setLimit({ code: err.code, message: err.message });
      } else {
        setHint(err.message);
      }
    } finally {
      setSending(false);
    }
  };
  const onKey = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) send(e);
  };

  const pick = async (e) => {
    const chosen = [...e.currentTarget.files];
    e.currentTarget.value = "";
    if (!chosen.length) return;
    setUploading(true);
    try {
      const r = await attachToChat(props.id, chosen);
      setFiles([...files(), ...(r?.data?.uploads || [])]);
    } catch (err) {
      toast.show(err.message, "crimson");
    } finally {
      setUploading(false);
    }
  };
  const openFile = (u) => openChatUpload(u.id).catch((err) => toast.show(err.message, "crimson"));

  const decide = async (p, yes) => {
    if (pressing()) return;
    setPressing(p.id);
    try {
      const r = yes ? await pressProposal(p.id, lastId) : await declineProposal(p.id, lastId);
      take(r?.data);
      const st = r?.data?.proposal?.status;
      toast.show(r?.message || "Done.", st === "failed" || st === "stale" ? "crimson" : "green");
    } catch (err) {
      await ask();
      // "incomplete": the checklist still waits for a tick, or something needs fixing. The button is
      // not used up, so the server's sentence stays under it until the checklist changes.
      if (err.status === 409 && err.code === "incomplete") setHeld({ ...held(), [p.id]: { message: err.message, at: gateKey() } });
      else toast.show(err.message, "crimson");
    } finally {
      setPressing(null);
    }
  };

  // Undo a change Claude made itself in a campaign's chat. The server puts back what Meta had,
  // through the same code the change used, and adds a line saying who undid it.
  const undo = async (p) => {
    if (undoing()) return;
    setUndoing(p.id);
    try {
      const r = await undoChange(p.id, lastId, props.id);
      take(r?.data);
      toast.show(r?.message || "Undone.", "green");
    } catch (err) {
      await ask();
      toast.show(err.message, "crimson");
    } finally {
      setUndoing(null);
    }
  };
  const proposalById = createMemo(() => new Map(proposals().map((p) => [p.id, p])));
  const doneOf = (m) => (m.kind === "done" && m.proposal_id ? proposalById().get(m.proposal_id) : null);

  // A button belongs under the first reply shown at or after the step that made it; Claude often
  // makes the button in a step that has no words of its own. A change Claude made itself has no
  // card: its "Done" line, with Undo, says it. The decrease of a budget move is a line on its
  // increase's card, not a card of its own.
  const cards = createMemo(() => {
    const by = new Map();
    const shown = messages().filter((m) => m.role === "assistant");
    for (const p of proposals()) {
      if (p.auto || p.move_half) continue;
      const anchor = shown.find((m) => p.message_id != null && m.id >= p.message_id);
      const key = anchor ? anchor.id : "end";
      by.set(key, [...(by.get(key) || []), p]);
    }
    return by;
  });
  // A campaign's chat is shared: everyone who manages the client may press (the server still checks
  // the person, as on the Campaigns screen). A chat about several campaigns, and any other chat: its
  // owner, or an admin; the server says which for the first two.
  const mayPress = () => !!thread() && thread().status === "open"
    && (isCampaign() || isGroup() ? !!thread().can_press : (thread().mine || isAdmin()));
  // How many lines of the checklist still wait for a person before this button can work. The server
  // decides when it is pressed; this only says so beforehand.
  const toAnswer = (x) => x?.checks_to_answer ?? x?.checks_left ?? 0;
  const ticksLeft = (p) => {
    if (p.kind === "create_launch") return draft()?.id === p.launch_id ? toAnswer(draft()) : 0;
    if (p.kind === "launch_change") return toAnswer(changes().find((c) => c.id === p.change_id));
    return 0;
  };
  // The RERA rule (24 Dec 2026): what stands in the way of a draft or a change, as its panel on this page
  // reads it. While something does, "Do it" is off and says why. The server refuses the press as well.
  const [stops, setStops] = createSignal({});
  const onStops = (key, words) => setStops((s) => ((s[key] || "") === (words || "") ? s : { ...s, [key]: words || "" }));
  const stopsFor = (p) => (p.kind === "create_launch" ? stops()[`launch:${p.launch_id}`]
    : p.kind === "launch_change" ? stops()[`change:${p.change_id}`] : "") || "";
  // The checklists as they stand. A refusal is shown only for as long as this has not moved.
  const gateKey = () => JSON.stringify([
    draft()?.id, draft()?.checks_key, draft()?.checks_left, draft()?.missing?.length,
    changes().map((c) => [c.id, c.checks_key, c.checks_left, c.missing?.length]),
  ]);
  const heldFor = (p) => (held()[p.id]?.at === gateKey() ? held()[p.id].message : "");
  const side = () => !props.noSide && (thread()?.kind === "launch" || changes().length > 0);
  // The second line of a budget move's card: the decrease, which waits for the increase.
  const lowerWords = (x, up) => {
    const other = up?.name || "the other campaign";
    if (x.status === "running") return ` · waits until ${other} has gone up`;
    if (x.status === "done") return " · done";
    if (x.status === "declined") return " · not done";
    if (x.status === "stale" || x.status === "failed") return ` · not done${x.message ? `: ${x.message}` : ""}`;
    return `, only once ${other} has gone up`;
  };

  const ProposalCard = (pp) => {
    const p = () => pp.p;
    const res = () => p().result || {};
    return (
      <div class="ml-0 sm:ml-10 my-2 rounded-xl border border-[#e3e5ee] dark:border-gray-600 bg-[#FBFCFE] dark:bg-gray-800/60 p-3">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <p class="text-sm font-semibold text-[#141826] dark:text-gray-100 break-words min-w-0" style={TEXT_FONT}>{p().summary}</p>
          <Show when={p().status !== "open"}>
            <Badge tone={PROPOSAL_TONE[p().status]}>{p().status_label}</Badge>
          </Show>
        </div>
        <Show when={p().move?.length}>
          <ul class="mt-1.5 space-y-0.5 text-xs text-[#5d6478] dark:text-gray-400">
            <For each={p().move}>
              {(x) => (
                <li class="break-words" style={TEXT_FONT}>
                  {x.what === "raise" ? "Raise" : "Then lower"} {x.name}: {fmtRs(x.from)} → {fmtRs(x.to)}
                  {x.what === "lower" ? lowerWords(x, p().move.find((y) => y.what === "raise")) : ""}
                </li>
              )}
            </For>
          </ul>
        </Show>
        <Show when={p().status === "open"}>
          <Show when={mayPress()} fallback={<p class="mt-1 text-xs text-[#8f96ad]">{isCampaign() ? "Waiting for a person who manages this client to decide." : `Waiting for ${thread()?.user_name || "the campaign manager"} to decide.`}</p>}>
            <div class="mt-2 flex flex-wrap items-center gap-2">
              <Button kind="green" disabled={!!pressing() || busy() || !!stopsFor(p())} onClick={() => decide(p(), true)}>
                {pressing() === p().id ? "Working…" : "Do it"}
              </Button>
              <Button disabled={!!pressing() || busy()} onClick={() => decide(p(), false)}>No</Button>
              <Show when={busy()}><span class="text-xs text-[#8f96ad]">Wait for Claude to finish first.</span></Show>
            </div>
            <Show when={stopsFor(p())}>
              <p class="mt-2 rounded-lg border border-[#F3CBD1] bg-[#fbe9ea] px-3 py-2 text-sm text-[#990010] break-words">{stopsFor(p())}</p>
            </Show>
            <Show when={heldFor(p()) && !stopsFor(p())}>
              <p class="mt-2 rounded-lg border border-[#F3CBD1] bg-[#fbe9ea] px-3 py-2 text-sm text-[#990010] break-words">{heldFor(p())}</p>
            </Show>
            <Show when={!heldFor(p()) && !stopsFor(p()) && ticksLeft(p()) > 0}>
              <p class="mt-2 rounded-lg border border-[#F2DFB6] bg-[#FBF3E2] px-3 py-2 text-sm text-[#7a5410]">
                {ticksLeft(p()) === 1 ? "1 line" : `${ticksLeft(p())} lines`} on the
                {p().kind === "launch_change" ? " “Before this change goes to Meta” " : " “Before launch” "}checklist {props.embedded ? "below the chat" : "on this page"}
                still {ticksLeft(p()) === 1 ? "needs" : "need"} your answer. Tick {ticksLeft(p()) === 1 ? "it" : "them"} first, then press “Do it”.
                Claude can't tick for you.
              </p>
            </Show>
            <p class="mt-1.5 text-xs text-[#8f96ad]">Nothing happens until you press. The usual checks and approvals still apply.</p>
          </Show>
        </Show>
        <Show when={p().status !== "open"}>
          <p class="mt-1 text-xs text-[#5d6478]">
            <Show when={p().decided_by}>{p().decided_by}{p().decided_at ? ` · ${fmtWhen(p().decided_at)}` : ""}</Show>
            <Show when={res().waiting_approval}> · Waiting in Inbox ▸ Approvals for a manager</Show>
            <Show when={res().launch_status === "waiting_approval"}> · Created paused. Waiting in Inbox ▸ Approvals</Show>
          </p>
          <Show when={res().message}><p class="mt-1 text-sm text-[#5d6478]">{res().message}</p></Show>
          <Show when={res().error}><p class="mt-1 text-sm text-[#990010] break-words">{res().error}</p></Show>
          <Show when={res().problems?.length}>
            <ul class="mt-1 text-sm text-[#990010] list-disc pl-5"><For each={res().problems}>{(x) => <li>{x}</li>}</For></ul>
          </Show>
        </Show>
      </div>
    );
  };

  // B14.2: the plan Claude and the manager agreed, as the approver will see it.
  const PlanCard = (pp) => (
    <div class="my-2 mx-auto max-w-xl rounded-xl border border-[#e3e5ee] dark:border-gray-600 bg-white dark:bg-gray-900 px-4 py-3 text-sm">
      <p class="font-bold text-[#141826] dark:text-gray-50">Plan we agreed</p>
      <ul class="mt-1 list-disc pl-5 space-y-0.5" style={TEXT_FONT}><For each={pp.plan.lines}>{(x) => <li>{x}</li>}</For></ul>
      <Show when={pp.plan.disagreed?.length}>
        <p class="mt-2 text-xs font-semibold text-[#B07A14]">Points we disagreed on</p>
        <ul class="list-disc pl-5 text-xs text-[#7a5410] space-y-0.5" style={TEXT_FONT}><For each={pp.plan.disagreed}>{(x) => <li>{x}</li>}</For></ul>
      </Show>
      <Show when={pp.plan.ideal_cpl}>
        <p class="mt-2 text-xs text-[#5d6478] dark:text-gray-400">Ideal CPL {fmtRs(pp.plan.ideal_cpl)}: {pp.plan.cpl_basis}</p>
      </Show>
      <Show when={pp.plan.cost_cap}>
        <p class="text-xs text-[#5d6478] dark:text-gray-400">Meta cost cap at the ideal CPL.</p>
      </Show>
    </div>
  );

  const Message = (mp) => {
    const m = () => mp.m;
    return (
      <Show
        when={m().role !== "note"}
        fallback={
          <Show when={!(m().kind === "plan" && m().plan)} fallback={<PlanCard plan={m().plan} />}>
          <div class={`my-2 mx-auto max-w-xl rounded-lg px-3 py-1.5 text-center text-xs ${["error", "refusal", "max_tokens", "rounds", "capped", "limit", "empty", "auto_failed"].includes(m().kind) ? "bg-[#FBF3E2] text-[#7a5410]" : m().kind === "done" ? "bg-[#E9F7F1] text-[#0f6e4e] dark:bg-green-900/20 dark:text-green-300" : "bg-[#F1F4F9] dark:bg-gray-800 text-[#5d6478] dark:text-gray-400"}`}>
            <span style={TEXT_FONT}>{m().text}</span>
            <Show when={doneOf(m())?.can_undo}>
              {" "}<button
                type="button"
                class="font-semibold text-[#990010] underline disabled:opacity-50"
                disabled={!!undoing() || busy()}
                title="Put back what Meta had before this change"
                onClick={() => undo(doneOf(m()))}
              >
                {undoing() === m().proposal_id ? "Undoing…" : "Undo"}
              </button>
            </Show>
            <Show when={doneOf(m())?.status === "undone"}>
              <span class="font-semibold"> · Undone{doneOf(m()).undone_by ? ` by ${doneOf(m()).undone_by}` : ""}</span>
            </Show>
            <Show when={m().kind === "limit" && m().launch_id}>
              {" "}<a class="font-semibold text-[#990010]" href={`/campaigns/launch?launch=${m().launch_id}`}>Open in form →</a>
            </Show>
          </div>
          </Show>
        }
      >
        <div class={`my-2 flex ${m().role === "user" ? "justify-end" : "justify-start"}`}>
          <div class={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm ${m().role === "user" ? "bg-[#141826] text-white rounded-br-md" : "bg-[#F1F4F9] dark:bg-gray-800 text-[#141826] dark:text-gray-100 rounded-bl-md"}`}>
            <p class={`text-[11px] font-semibold mb-0.5 ${m().role === "user" ? "text-white/60" : "text-[#8f96ad]"}`}>
              {m().role === "user" ? m().author || "You" : "Claude"} · {fmtWhen(m().at)}
              <Show when={m().describe}> · From the form</Show>
            </p>
            <Show when={m().text}>
              <p class="whitespace-pre-wrap break-words leading-relaxed" style={TEXT_FONT} dir="auto">{m().text}</p>
            </Show>
            <Show when={m().uploads?.length}>
              <div class="mt-1.5 flex flex-wrap gap-1.5">
                <For each={m().uploads}>
                  {(u) => (
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 rounded-full bg-white/15 border border-white/25 px-2.5 py-0.5 text-xs disabled:opacity-70"
                      disabled={u.in_ad}
                      title={u.in_ad ? "This file is now one of the campaign's ads." : "Open the file"}
                      onClick={() => openFile(u)}
                    >
                      {u.kind === "video" ? "Video" : "Image"} #{u.id} · {u.name}{u.in_ad ? " · in the ad" : ""}
                    </button>
                  )}
                </For>
              </div>
            </Show>
          </div>
        </div>
      </Show>
    );
  };

  return (
    <div class={props.embedded ? "p-3 sm:p-4" : "px-4 sm:px-6 lg:px-8 py-6"}>
      <Show when={!props.embedded}>
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div class="min-w-0">
          <button class="text-sm font-semibold text-[#990010]" onClick={() => props.onBack()}>← All chats</button>
          <div class="flex items-center gap-2 flex-wrap">
          <h1 class="mt-1 text-xl font-extrabold text-[#141826] dark:text-gray-50 truncate">
            {thread()?.title || thread()?.campaign_name || (thread()?.kind === "help" ? "About a campaign" : "New campaign")}
          </h1>
          <AboutChip />
        </div>
          <Show when={thread()}>
            <div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#5d6478]">
              <Badge tone="navy">{thread().kind === "help" ? "About a campaign" : isCampaign() ? "Campaign chat" : isGroup() ? "Several campaigns" : "New campaign"}</Badge>
              <Show when={thread().client_name}><span>{thread().client_name}</span></Show>
              <Show when={!thread().mine && !isCampaign()}><span>· {thread().user_name}'s chat</span></Show>
              <Show when={thread().status === "closed"}><Badge tone="slate">Closed</Badge></Show>
              {/* What a chat cost is shown to admins only; the server sends it to nobody else. */}
              <Show when={thread().cost_inr != null}>
                <span class="tabular-nums">· Cost so far {fmtRs(thread().cost_inr)} · {thread().model}</span>
              </Show>
            </div>
            <Show when={isGroup() && thread().campaigns?.length}>
              <div class="mt-2 flex flex-wrap gap-1.5">
                <For each={thread().campaigns}>
                  {(c) => (
                    <a href={`/campaign/${c.id}`} title={[c.client_name, c.status].filter(Boolean).join(" · ")}
                       class="max-w-[260px] truncate rounded-full border border-[#e3e5ee] dark:border-gray-600 bg-white dark:bg-gray-900 px-2.5 py-0.5 text-xs text-[#141826] dark:text-gray-100 hover:border-[#990010]">
                      {c.name}
                    </a>
                  )}
                </For>
              </div>
            </Show>
          </Show>
        </div>
      </div>
      </Show>
      <ErrorNote error={error()} />
      <Show when={thread()} fallback={<Show when={!error()}><Loading /></Show>}>
        <Show when={props.embedded && changes().some((c) => c.checks_left > 0)}>
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F2DFB6] bg-[#FBF3E2] px-3 py-2 text-sm text-[#7a5410]">
            <span>A change Claude prepared waits for a person to answer its checklist, below the chat.</span>
            <button type="button" class="font-semibold text-[#990010]" onClick={() => sideEl?.scrollIntoView({ behavior: "smooth", block: "start" })}>Show ↓</button>
          </div>
        </Show>
        <div class={`grid gap-4 ${side() && !props.embedded ? "lg:grid-cols-[minmax(0,1fr)_380px]" : ""}`}>
          <Card class={`flex flex-col ${props.embedded ? "h-[calc(100dvh-150px)] min-h-[380px]" : "h-[calc(100vh-230px)] min-h-[420px]"}`}>
            <div ref={listEl} class="flex-1 overflow-y-auto px-3 sm:px-4 py-3">
              <Show when={!messages().length}>
                <p class="py-10 text-center text-sm text-[#8f96ad]">
                  {thread().kind === "help"
                    ? "Ask about this campaign: why the CPL is high, what to change, whether to pause it."
                    : isCampaign()
                      ? "Say what worries you about this campaign. Claude looks at its numbers first, then suggests the smallest change that helps. Everyone who manages this client sees this chat."
                      : isGroup()
                        ? "Claude reads the campaigns side by side, ranks them, says what the good ones have in common and suggests changes for each."
                        : "Tell Claude about the campaign. It reads the client's past campaigns and builds the draft on the right."}
                </p>
              </Show>
              <For each={messages()}>
                {(m) => (
                  <>
                    <Message m={m} />
                    <For each={cards().get(m.id) || []}>{(p) => <ProposalCard p={p} />}</For>
                  </>
                )}
              </For>
              <For each={cards().get("end") || []}>{(p) => <ProposalCard p={p} />}</For>
              <Show when={busy()}>
                <div class="my-2 flex items-center gap-2 text-sm text-[#5d6478]">
                  <span class="inline-block w-3.5 h-3.5 border-2 border-[#F3CBD1] border-t-[#990010] rounded-full animate-spin" />
                  Claude is thinking…
                </div>
              </Show>
            </div>

            <div class="border-t border-[#e3e5ee] dark:border-gray-700 p-3">
              <Show when={limit()}>
                <div class="mb-2 rounded-lg border border-[#F2DFB6] bg-[#FBF3E2] px-3 py-2 text-sm text-[#7a5410]">
                  {limit().message}
                  <Show when={draft()}>
                    {" "}<a class="font-semibold text-[#990010]" href={`/campaigns/launch?launch=${draft().id}`}>Open in form →</a>
                  </Show>
                </div>
              </Show>
              <Show when={thread().status === "closed"}>
                <p class="mb-2 text-sm text-[#5d6478]">
                  {isCampaign()
                    ? "This conversation is full. Your next message starts a fresh one; the messages above stay."
                    : isGroup()
                      ? "This chat is closed. Tick the campaigns again on the Campaigns page for a fresh one."
                      : "This chat is closed. Start a new one from Launch by chat."}
                </p>
              </Show>
              <Show when={!thread().can_post && (isCampaign() || thread().status !== "closed")}>
                <p class="mb-2 text-sm text-[#5d6478]">
                  {isCampaign()
                    ? "Only people who manage this client can write here."
                    : isGroup()
                      ? `You are reading ${thread().user_name}'s chat about several campaigns. Only they can write in it.`
                      : `You are reading ${thread().user_name}'s chat. Only they can write in it.`}
                </p>
              </Show>
              <Show when={hint()}><p class="mb-2 text-sm text-[#B07A14]">{hint()}</p></Show>
              <Show when={files().length}>
                <div class="mb-2 flex flex-wrap gap-1.5">
                  <For each={files()}>
                    {(f) => (
                      <span class="inline-flex items-center gap-1.5 rounded-full bg-[#EEF2F7] dark:bg-[#1A2B45] px-2.5 py-1 text-xs">
                        {f.kind === "video" ? "Video" : "Image"} · {f.name} · {f.size_mb} MB
                        <button type="button" class="text-[#8f96ad] hover:text-[#990010]" title="Don't send this file" onClick={() => setFiles(files().filter((x) => x.id !== f.id))}>×</button>
                      </span>
                    )}
                  </For>
                </div>
              </Show>
              <form class="flex items-end gap-2" onSubmit={send}>
                <input ref={fileEl} type="file" class="hidden" multiple accept={ACCEPT} onChange={pick} />
                <Button type="button" disabled={!canWrite() || uploading()} title="Attach a video (MP4, MOV) or an image (JPG, PNG)" onClick={() => fileEl.click()}>
                  {uploading() ? "Uploading…" : "Attach"}
                </Button>
                <textarea
                  class={inputCls + " flex-1 resize-none"}
                  style={TEXT_FONT}
                  rows={2}
                  dir="auto"
                  value={text()}
                  disabled={!canWrite()}
                  placeholder={busy() ? "Claude is thinking…" : "Write to Claude. Enter sends, Shift+Enter starts a new line."}
                  onInput={(e) => setText(e.currentTarget.value)}
                  onKeyDown={onKey}
                />
                <Button kind="primary" type="submit" disabled={!canWrite() || busy() || sending() || uploading() || (!text().trim() && !files().length)}>
                  {sending() ? "Sending…" : "Send"}
                </Button>
              </form>
            </div>
          </Card>

          <Show when={side()}>
            <div ref={sideEl} class={`space-y-4 ${props.embedded ? "" : "lg:h-[calc(100vh-230px)] lg:min-h-[420px] lg:overflow-y-auto"}`}>
              <Show when={thread().kind === "launch"}>
                <DraftPanel draft={draft()} toast={toast} onChanged={ask} onStops={onStops} />
              </Show>
              {/* By position, not by object: a refresh must not rebuild a card somebody is typing a note in. */}
              <Index each={changes()}>
                {(c) => <ChangePanel change={c()} toast={toast} onChanged={ask} onStops={onStops} />}
              </Index>
            </div>
          </Show>
        </div>
      </Show>
      <toast.View />
    </div>
  );
}
