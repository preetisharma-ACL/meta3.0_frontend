import { For, Show, createResource, createSignal } from "solid-js";
import { addedWord, changeLines, fetchApprovedChanges } from "../../services/metaChanges";
import { errorMessage } from "../../utils/apiErrors";
import { Badge, Button, Modal, fmtWhen } from "../crm/ui";

// Every change sent to one people-only ad account: who approved it, the old and the
// new value, and what Meta answered.
export default function ApprovedChanges(props) {
  const [page, setPage] = createSignal(1);
  const [data] = createResource(() => (props.account ? [props.account.id, page()] : null), ([id, p]) => fetchApprovedChanges(id, p));
  const pages = () => Math.max(1, Math.ceil((data()?.total || 0) / (data()?.page_size || 25)));
  const close = () => {
    setPage(1);
    props.onClose();
  };
  return (
    <Modal open={!!props.account} title={`Changes made on ${props.account?.name || ""}`} onClose={close}>
      <Show when={data.error}><p class="text-sm text-[#990010] dark:text-red-300">{errorMessage(data.error, "Couldn't load the changes.")}</p></Show>
      <Show when={!data.error && data()} fallback={<Show when={!data.error}><p class="text-sm text-gray-500">Loading…</p></Show>}>
        <Show when={data().rows.length} fallback={<p class="text-sm text-gray-600 dark:text-gray-300">No change has been sent to Meta on this account yet.</p>}>
          <ul class="divide-y divide-gray-100 dark:divide-gray-700 max-h-[60vh] overflow-auto">
            <For each={data().rows}>
              {(r) => (
                <li class="py-3 text-sm">
                  <div class="flex flex-wrap items-center gap-2">
                    <b class="break-words min-w-0">{addedWord(r) ? `${addedWord(r)}${r.what && r.what !== r.added ? `: ${r.what}` : ""}` : r.what}</b>
                    <Badge tone={r.state === "done" ? "green" : r.state === "refused" ? "crimson" : "gold"}>{r.state_text}</Badge>
                  </div>
                  <For each={changeLines(r)}>
                    {(l) => (
                      <div class="mt-1">
                        {l.label}: <Show when={l.from !== null}><span class="text-gray-500 dark:text-gray-400">{l.from}</span> to </Show><b>{l.to}</b>
                        <Show when={l.detail}>
                          <details class="mt-1">
                            <summary class="cursor-pointer text-gray-500">See old and new</summary>
                            <pre class="text-xs whitespace-pre-wrap break-words mt-1">{`Old: ${JSON.stringify(l.detail.before, null, 1)}\nNew: ${JSON.stringify(l.detail.after, null, 1)}`}</pre>
                          </details>
                        </Show>
                      </div>
                    )}
                  </For>
                  <Show when={r.error}><div class="mt-1 text-[#990010] dark:text-red-300">{r.error}</div></Show>
                  <div class="mt-1 text-gray-500 dark:text-gray-400">Approved by {r.approved_by}, {fmtWhen(r.at)}</div>
                </li>
              )}
            </For>
          </ul>
        </Show>
        <Show when={pages() > 1}>
          <div class="mt-3 flex items-center justify-end gap-2 text-sm">
            <Button kind="ghost" disabled={page() <= 1} onClick={() => setPage(page() - 1)}>Newer</Button>
            <span>{page()} of {pages()}</span>
            <Button kind="ghost" disabled={page() >= pages()} onClick={() => setPage(page() + 1)}>Older</Button>
          </div>
        </Show>
      </Show>
    </Modal>
  );
}
