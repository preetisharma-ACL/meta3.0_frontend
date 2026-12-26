import { For, Show, createResource, createSignal } from "solid-js";
import { fetchMetaChanges, setMetaStop } from "../../services/metaChanges";
import { isAdmin } from "../../stores/currentUser";
import { errorMessage } from "../../utils/apiErrors";
import { Badge, Button, Card, ErrorNote, Field, Modal, fmtWhen, inputCls } from "../crm/ui";

// Automation ▸ Switches, first card, admins only. One press stops every change to
// Meta for every ad account, at once and without a restart. Starting again asks why.
export default function MetaStopCard() {
  const [data, { mutate }] = createResource(() => (isAdmin() ? true : null), fetchMetaChanges);
  const [asking, setAsking] = createSignal(null); // "stop" | "start"
  const [reason, setReason] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [problem, setProblem] = createSignal("");

  const send = async (stop) => {
    if (busy()) return;
    setBusy(true);
    setProblem("");
    try {
      mutate(await setMetaStop(stop, stop ? undefined : reason().trim()));
      setAsking(null);
      setReason("");
    } catch (e) {
      setProblem(errorMessage(e, "That didn't work. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const d = () => data() || {};
  const title = () => (d().stopped ? "Changes to Meta are STOPPED" : d().on ? "Changes to Meta are on" : "Changes to Meta are off on this server");

  return (
    <Show when={isAdmin() && !data.loading}>
      <Show when={!data.error} fallback={<ErrorNote error={data.error} />}>
        <Card class={`p-5 mb-4 ${d().stopped ? "!border-[#990010]" : ""}`}>
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div class="min-w-0 flex-1">
              <h2 class="font-bold text-[#141826] dark:text-gray-100">{title()}</h2>
              <p class="text-sm text-[#5d6478] dark:text-gray-400 mt-1">
                <Show
                  when={d().stopped}
                  fallback={
                    <Show when={d().on} fallback="Nothing can be changed on Meta from here.">
                      <Show when={!d().every_account} fallback="Every ad account can be changed.">
                        Only {d().accounts?.length === 1 ? "this ad account" : "these ad accounts"} can be changed. Every other account is read-only.
                      </Show>
                    </Show>
                  }
                >
                  {d().stopped_text} Nothing goes to Meta for any account until an admin starts it again.
                </Show>
              </p>
              <Show when={!d().every_account && d().accounts?.length}>
                <ul class="mt-2 space-y-1">
                  <For each={d().accounts}>
                    {(a) => (
                      <li class="text-sm text-[#141826] dark:text-gray-200 flex flex-wrap items-center gap-2">
                        <b>{a.name || "Unknown account"}</b>
                        <span class="text-[#5d6478] dark:text-gray-400">{a.meta_account_id}</span>
                        <Show when={a.people_only}><Badge tone="gold">A person approves every change</Badge></Show>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
            </div>
            <Show when={d().server_on}>
              <Show
                when={d().stopped}
                fallback={<Button kind="danger" onClick={() => setAsking("stop")}>Stop all changes to Meta</Button>}
              >
                <Button kind="green" onClick={() => setAsking("start")}>Start again</Button>
              </Show>
            </Show>
          </div>
          <Show when={d().history?.length}>
            <details class="mt-3 text-sm text-[#5d6478] dark:text-gray-400">
              <summary class="cursor-pointer">Who pressed it before</summary>
              <ul class="mt-2 space-y-1">
                <For each={d().history}>
                  {(h) => <li>{fmtWhen(h.at)}: {h.by || "META 3.0"} {h.stopped ? "stopped" : "started"} changes{h.reason ? `. ${h.reason}` : ""}</li>}
                </For>
              </ul>
            </details>
          </Show>
        </Card>

        <Modal open={asking() === "stop"} title="Stop all changes to Meta?" onClose={() => !busy() && setAsking(null)}>
          <p class="text-sm">
            From this moment no pause, budget change, launch or edit goes to Meta, for any ad account. Campaigns that are
            running keep running. Reports and leads keep coming in.
          </p>
          <Show when={problem()}><p class="mt-3 text-sm text-[#990010] dark:text-red-300">{problem()}</p></Show>
          <div class="mt-4 flex justify-end gap-2">
            <Button kind="ghost" onClick={() => setAsking(null)}>Cancel</Button>
            <Button kind="danger" onClick={() => send(true)}>{busy() ? "Stopping…" : "Stop now"}</Button>
          </div>
        </Modal>
        <Modal open={asking() === "start"} title="Let changes go to Meta again?" onClose={() => !busy() && setAsking(null)}>
          <Field label="Why? (one line, required)">
            <input class={inputCls} value={reason()} onInput={(e) => setReason(e.currentTarget.value)} />
          </Field>
          <Show when={problem()}><p class="mt-3 text-sm text-[#990010] dark:text-red-300">{problem()}</p></Show>
          <div class="mt-4 flex justify-end gap-2">
            <Button kind="ghost" onClick={() => setAsking(null)}>Cancel</Button>
            <Button kind="green" disabled={reason().trim().length < 5} onClick={() => send(false)}>{busy() ? "Starting…" : "Start again"}</Button>
          </div>
        </Modal>
      </Show>
    </Show>
  );
}
