import PilotBadge from "../common/PilotBadge";
import { For, Show, createResource } from "solid-js";
import { A } from "@solidjs/router";
import { crmQueues } from "../../services/crm";

// Coordination desk: two new queues (Alok, 5 Dec): clients whose sales team hasn't
// updated lead feedback in 48 h, and leads not called after 24 h.
export default function CrmQueuesCard() {
  const [data] = createResource(() => crmQueues().then((r) => r.data).catch(() => null));
  const Box = (p) => (
    <div class="rounded-xl border border-[#e3e5ee] bg-white dark:bg-gray-900 dark:border-gray-700 p-4">
      <div class="flex items-center justify-between mb-2">
        <p class="font-semibold text-[#141826] dark:text-gray-100">{p.title}</p>
        <A href={p.href} class="text-xs font-semibold text-[#990010]">Open leads</A>
      </div>
      <Show when={p.rows?.length} fallback={<p class="text-sm text-[#8f96ad]">All clear.</p>}>
        <For each={p.rows.slice(0, 8)}>
          {(r) => (
            <div class="flex justify-between text-sm py-1 border-b border-[#F0F3F8] dark:border-gray-800">
              <span>
                {r.client_name}
                <PilotBadge clientId={r.client_id} name={r.client_name} />
              </span>
              <span class="font-semibold text-[#990010] tabular-nums">{r.count}</span>
            </div>
          )}
        </For>
      </Show>
    </div>
  );
  return (
    <Show when={data()}>
      <div class="grid gap-3 md:grid-cols-2 mb-5">
        <Box title={`Status not updated (${data().hours.feedback_pending} h)`} rows={data().status_not_updated} href="/leads/all?tab=feedback_pending" />
        <Box title={`Leads not called (${data().hours.not_called} h)`} rows={data().leads_not_called} href="/leads/all?tab=not_called" />
      </div>
    </Show>
  );
}
