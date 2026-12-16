// Automation ▸ Guidance for Claude (/automation/guidance).
//
// What the team has told Claude to remember: "for this builder always lead with the founder video",
// "never target below 30 for plots". A note for one client or project is used as soon as it is given.
// A note for ALL clients waits here until an admin or a Tier 1 manager switches it on. A note that no
// longer holds is retired, never deleted.
//
// Active notes are read by Claude in the chat and shown under "Team notes" in Quick launch.
import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createMemo, createResource, createSignal, onMount } from "solid-js";
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Tabs, fmtWhen, inputCls, useToast } from "../../components/crm/ui";
import { launchOptions } from "../../services/launch";
import { activateGuidance, addGuidance, listGuidance, retireGuidance, safe } from "../../services/chat";
import { canSeeGuidance, currentUser, loadCurrentUser, isPilotClient } from "../../stores/currentUser";
import { ChatOff } from "./ChatPage";

const TONE = { active: "green", pending: "gold", retired: "slate" };

export default function GuidancePage() {
  onMount(() => loadCurrentUser());
  return (
    <Show when={currentUser.loaded || currentUser.error || canSeeGuidance()} fallback={<Loading />}>
      <Show when={canSeeGuidance()} fallback={<ChatOff />}>
        <Notes />
      </Show>
    </Show>
  );
}

function Notes() {
  const [data, { refetch }] = createResource(() => safe(listGuidance()));
  const [opts] = createResource(() => safe(launchOptions()));
  const [tab, setTab] = createSignal("active");
  const [busy, setBusy] = createSignal(null);
  const [adding, setAdding] = createSignal(false);
  const [scope, setScope] = createSignal("client");
  const [client, setClient] = createSignal("");
  const [text, setText] = createSignal("");
  const toast = useToast();

  const notes = () => data()?.data?.notes || [];
  const count = (st) => notes().filter((n) => n.status === st).length;
  const shown = createMemo(() => notes().filter((n) => n.status === tab()));
  const tabs = () => [
    { key: "active", label: "Active" },
    { key: "pending", label: "Waiting for a manager", count: count("pending") },
    { key: "retired", label: "Retired" },
  ];

  const act = async (n, what) => {
    setBusy(n.id);
    try {
      const r = what === "activate" ? await activateGuidance(n.id) : await retireGuidance(n.id);
      toast.show(r.message || "Done.");
      refetch();
    } catch (e) {
      toast.show(e.message, "crimson");
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    setBusy("add");
    try {
      const r = await addGuidance({
        scope: scope(),
        ...(scope() === "client" ? { client_id: Number(client()) } : {}),
        text: text().trim(),
      });
      toast.show(r.message || "Saved.");
      setAdding(false);
      setText("");
      setTab(r.data?.status === "pending" ? "pending" : "active");
      refetch();
    } catch (e) {
      toast.show(e.message, "crimson");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader
        title="Guidance for Claude"
        sub="What the team has told Claude to remember. A note for one client or project is used at once. A note for all clients waits until an admin or a Tier 1 manager switches it on. Active notes show up in the chat and as “Team notes” in Quick launch."
        actions={<Button kind="primary" onClick={() => setAdding(true)}>Add a note</Button>}
      />
      <Tabs tabs={tabs()} value={tab()} onChange={setTab} />
      <ErrorNote error={data()?.failed} />
      <Show when={!data.loading || data()} fallback={<Loading />}>
        <Show
          when={shown().length}
          fallback={
            <Card>
              <Empty>
                {tab() === "active" ? "No active notes yet. Tell Claude in a chat, or add one here."
                  : tab() === "pending" ? "Nothing is waiting." : "No retired notes."}
              </Empty>
            </Card>
          }
        >
          <div class="space-y-3">
            <For each={shown()}>
              {(n) => (
                <Card class="p-4">
                  <div class="flex flex-wrap items-start justify-between gap-3">
                    <div class="min-w-0 flex-1">
                      <div class="flex flex-wrap items-center gap-2 mb-1">
                        <Badge tone="navy">
                          {n.scope === "global" ? "All clients"
                            : n.scope === "project" ? `Project: ${n.project_name || "—"}${n.client_name ? ` · ${n.client_name}` : ""}`
                            : `Client: ${n.client_name || "—"}`}
                        </Badge>
                        <Show when={n.scope !== "global" && n.client_id}><PilotBadge clientId={n.client_id} class="" /></Show>
                        <Badge tone={TONE[n.status]}>{n.status_label}</Badge>
                        <span class="text-xs text-brand-grey">
                          {n.author} · {fmtWhen(n.created_at)}{n.from_chat ? " · told to Claude in a chat" : " · typed here"}
                        </span>
                      </div>
                      <p class="text-sm font-semibold text-brand-ink dark:text-gray-100 whitespace-pre-wrap break-words" dir="auto">{n.text}</p>
                      <Show when={n.assessment}>
                        <p class="mt-1.5 text-sm text-brand-mute whitespace-pre-wrap break-words" dir="auto">
                          <Show when={n.agrees != null}>
                            <Badge tone={n.agrees ? "green" : "crimson"}>{n.agrees ? "Claude agrees" : "Claude disagrees"}</Badge>{" "}
                          </Show>
                          {n.assessment}
                        </p>
                      </Show>
                      <Show when={n.decided_by}>
                        <p class="mt-1 text-xs text-brand-grey">{n.status === "retired" ? "Retired" : "Switched on"} by {n.decided_by}</p>
                      </Show>
                    </div>
                    <div class="flex gap-2 shrink-0">
                      <Show when={n.can_activate}>
                        <Button kind="green" disabled={busy() === n.id} onClick={() => act(n, "activate")}>Switch on</Button>
                      </Show>
                      <Show when={n.can_retire}>
                        <Button kind="danger" disabled={busy() === n.id} onClick={() => act(n, "retire")}>Retire</Button>
                      </Show>
                    </div>
                  </div>
                </Card>
              )}
            </For>
          </div>
        </Show>
      </Show>

      <Modal open={adding()} title="Add a note" onClose={() => setAdding(false)}>
        <Field label="Who is it for?">
          <select class={inputCls} value={scope()} onChange={(e) => setScope(e.currentTarget.value)}>
            <option value="client">One client</option>
            <option value="global">All clients</option>
          </select>
        </Field>
        <Show when={scope() === "client"}>
          <Field label="Client">
            <select class={inputCls} value={client()} onChange={(e) => setClient(e.currentTarget.value)}>
              <option value="">Choose a client</option>
              <For each={opts()?.data?.clients || []}>{(c) => <option value={c.id}>{c.name}{isPilotClient({ clientId: c.id }) ? " · Pilot" : ""}</option>}</For>
            </select>
          </Field>
        </Show>
        <Field label="The note, in plain words">
          <textarea class={inputCls} rows={3} dir="auto" value={text()} onInput={(e) => setText(e.currentTarget.value)}
            placeholder="e.g. For this builder always lead with the founder video." />
        </Field>
        <p class="text-xs text-brand-mute mb-4">
          <Show when={scope() === "global"} fallback={"It is used as soon as you save it. A note about one project is best told to Claude in a chat, where it can check it against the numbers."}>
            {data()?.data?.can_decide ? "It is used as soon as you save it." : "It waits until an admin or a Tier 1 manager switches it on."}
          </Show>
        </p>
        <div class="flex justify-end gap-2">
          <Button onClick={() => setAdding(false)}>Cancel</Button>
          <Button kind="primary" disabled={busy() === "add" || !text().trim() || (scope() === "client" && !client())} onClick={save}>Save</Button>
        </div>
      </Modal>
      <toast.View />
    </div>
  );
}
