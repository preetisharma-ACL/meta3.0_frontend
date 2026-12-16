// Campaigns ▸ Launch by chat (/campaigns/chat).
//
// The start screen: pick the client, type the daily budget, tell Claude about the campaign in your
// own words, press Start. That creates the chat and sends the first message in one go. Below it are
// the chats already started; a chat opens at ?thread=<id> (ChatThread.jsx). A chat about several
// campaigns (B13.7b) is started from the Campaigns page ("Analyse with Claude") and opens here too.
//
// The page shows only while the server's CAMPAIGN_CHAT_ENABLED switch is on (/auth/me says so). With
// it off every endpoint answers 404, so a stale link lands on a plain "switched off" line.
import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createResource, createSignal, onMount } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, PageHeader, Table, ago, fmtRs, inputCls, useToast } from "../../components/crm/ui";
import { launchOptions } from "../../services/launch";
import { listChats, safe, startChat } from "../../services/chat";
import { canLaunchByChat, currentUser, isAdmin, loadCurrentUser, isPilotClient } from "../../stores/currentUser";
import ChatThread from "./ChatThread";

export const ChatOff = () => (
  <div class="px-4 sm:px-6 lg:px-8 py-6">
    <Card><Empty>Campaign chat is switched off on this server. Use Quick launch on the Launch campaign page.</Empty></Card>
  </div>
);

export default function ChatPage() {
  const [sp, setSp] = useSearchParams();
  onMount(() => loadCurrentUser());
  return (
    <Show when={currentUser.loaded || currentUser.error || canLaunchByChat()} fallback={<Loading />}>
      <Show when={canLaunchByChat()} fallback={<ChatOff />}>
        <Show when={sp.thread} keyed fallback={<StartScreen onOpen={(id) => setSp({ thread: id })} />}>
          {(id) => <ChatThread id={Number(id)} onBack={() => setSp({ thread: undefined })} />}
        </Show>
      </Show>
    </Show>
  );
}

function StartScreen(props) {
  const [opts] = createResource(() => safe(launchOptions()));
  const [chats] = createResource(() => safe(listChats()));
  const [client, setClient] = createSignal("");
  const [budget, setBudget] = createSignal("");
  const [brief, setBrief] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [refused, setRefused] = createSignal("");
  const toast = useToast();
  const ready = () => client() && Number(budget()) > 0 && brief().trim().length >= 3;

  const start = async (e) => {
    e?.preventDefault();
    if (!ready() || busy()) return;
    setBusy(true);
    setRefused("");
    try {
      const rupees = Math.round(Number(budget())).toLocaleString("en-IN");
      const r = await startChat({
        kind: "launch",
        client_id: Number(client()),
        text: `Daily budget: Rs ${rupees}\n${brief().trim()}`,
      });
      props.onOpen(r.data.thread.id);
    } catch (err) {
      // 429: a cost limit was reached. The server's sentence says which and what to do instead.
      if (err.status === 429) setRefused(err.message);
      else toast.show(err.message, "crimson");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader
        title="Launch by chat"
        sub="Tell Claude about the campaign in your own words. It reads the client's past campaigns, fills the draft and asks only what it can't work out. Nothing is created in Meta until you press “Create paused in Meta”, and it spends only after a Tier 1 manager or an admin approves it."
        actions={<a class="text-sm font-semibold text-brand-crimson dark:text-brand-crimson-light" href="/campaigns/launch">Quick launch and the full form →</a>}
      />
      <Card class="p-4 sm:p-5 mb-5">
        <form onSubmit={start}>
          <div class="grid sm:grid-cols-[minmax(0,1fr)_220px] gap-x-4">
            <Field label="Client">
              <select class={inputCls} value={client()} onChange={(e) => setClient(e.currentTarget.value)}>
                <option value="">Choose a client</option>
                <For each={opts()?.data?.clients || []}>{(c) => <option value={c.id}>{c.name}{isPilotClient({ clientId: c.id }) ? " · Pilot" : ""}</option>}</For>
              </select>
            </Field>
            <Field label="Daily budget (₹)">
              <input class={inputCls} type="number" min="1" step="1" inputmode="numeric" value={budget()} placeholder="e.g. 1500"
                onInput={(e) => setBudget(e.currentTarget.value)} />
            </Field>
          </div>
          <Field label="Tell Claude about this campaign">
            <textarea class={inputCls} rows={4} dir="auto" value={brief()} onInput={(e) => setBrief(e.currentTarget.value)}
              placeholder="The project, the city, the price, when possession is, who should see it. Hindi, Hinglish or English, as you would tell a colleague." />
          </Field>
          <Show when={refused()}>
            <p class="mb-3 rounded-lg border border-[#F2DFB6] bg-[#FBF3E2] px-3 py-2 text-sm text-[#7a5410]">{refused()}</p>
          </Show>
          <div class="flex flex-wrap items-center justify-between gap-3">
            <p class="text-xs text-brand-grey max-w-xl">
              Don't type phone numbers or emails of leads: Claude never needs them. You can attach the videos and the image once the chat is open.
            </p>
            <Button kind="primary" type="submit" disabled={!ready() || busy()}>{busy() ? "Starting…" : "Start"}</Button>
          </div>
        </form>
      </Card>

      <h2 class="mb-2 text-sm font-bold text-brand-ink dark:text-gray-50">{isAdmin() ? "All chats" : "Your chats"}</h2>
      <ErrorNote error={chats()?.failed} />
      <Card>
        <Show when={!chats.loading || chats()} fallback={<Loading />}>
          <Show when={chats()?.data?.length} fallback={<Empty>No chats yet. Start one above.</Empty>}>
            <Table
              onRow={(r) => props.onOpen(r.id)}
              rows={chats().data}
              cols={[
                { key: "title", label: "Chat", render: (r) => <span class="font-semibold">{r.title || "Untitled"}</span> },
                { key: "kind", label: "About", render: (r) => <Badge tone="navy">{r.kind === "help" ? "A campaign" : r.kind === "group" ? "Several campaigns" : "New campaign"}</Badge> },
                { key: "client_name", label: "Client", render: (r) => (
                  <span>{r.client_name ?? (r.kind === "group" ? "Several clients" : "—")}<Show when={r.client_id}><PilotBadge clientId={r.client_id} /></Show></span>
                ) },
                ...(isAdmin() ? [{ key: "user_name", label: "By" }] : []),
                {
                  key: "status", label: "Status",
                  render: (r) => (r.busy ? <Badge tone="gold">Claude is thinking</Badge>
                    : r.status === "closed" ? <Badge tone="slate">Closed</Badge>
                    : r.launch_status ? <Badge tone="green">Draft: {String(r.launch_status).replaceAll("_", " ")}</Badge>
                    : <Badge tone="slate">Open</Badge>),
                },
                // What a chat cost: the server sends it to admins only.
                ...(isAdmin() ? [{ key: "cost_inr", label: "Cost", class: "tabular-nums", render: (r) => fmtRs(r.cost_inr) }] : []),
                { key: "updated_at", label: "Updated", render: (r) => ago(r.updated_at) },
              ]}
            />
          </Show>
        </Show>
      </Card>
      <toast.View />
    </div>
  );
}
