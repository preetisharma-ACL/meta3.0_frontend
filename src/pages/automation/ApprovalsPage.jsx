import { For, Show, createResource, createSignal } from "solid-js";
import { decideAction, listApprovals } from "../../services/automation";
import { refreshAutomationPending } from "../../stores/automationPending";
import { Badge, Button, Card, Empty, ErrorNote, Loading, PageHeader, ago, fmtRs, inputCls, useToast } from "../../components/crm/ui";
import { KindBadge, MetricsLine } from "./shared";
import { CHANGE_BADGE } from "../../services/launch";

// Inbox ▸ Approvals ▸ AI actions. What the system wants to do and is waiting on a
// person for. Admin: all. Tier 1: whole team. Tier 2: own and juniors' clients.
export default function ApprovalsPage() {
  const [data, { refetch }] = createResource(() => listApprovals());
  const [notes, setNotes] = createSignal({});
  const [busy, setBusy] = createSignal(null);
  const toast = useToast();
  const act = async (a, approve) => {
    setBusy(a.id);
    try {
      const r = await decideAction(a.id, approve, notes()[a.id] || "");
      toast.show(r.message || "Done", r.data?.status === "failed" ? "crimson" : "green");
      refetch();
      refreshAutomationPending();
    } catch (e) {
      toast.show(e.message, "crimson");
    } finally {
      setBusy(null);
    }
  };
  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="AI actions waiting" sub="Approve to send the change to Meta now. Reject with a short reason: the system learns from it. Requests expire after 12 hours, except new campaigns, which wait until someone decides." />
      <ErrorNote error={data.error} />
      <Show when={!data.loading || data()} fallback={<Loading />}>
        <Show when={data()?.data?.length} fallback={<Card><Empty>Nothing waiting. 🎉</Empty></Card>}>
          <div class="space-y-3">
            <For each={data().data}>
              {(a) => (
                <Card class="p-4">
                  <div class="flex flex-wrap items-start justify-between gap-3">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2 mb-1">
                        <Show when={a.launch_id} fallback={<KindBadge kind={a.kind} label={a.kind === "budget" ? `Budget ${fmtRs(a.previous_budget)} → ${fmtRs(a.proposed_budget)}` : a.kind_label} />}>
                          <Show when={a.change_id} fallback={<Badge tone="green">New campaign · {fmtRs(a.metrics?.daily_budget)}/day</Badge>}>
                            <Badge tone="navy">{CHANGE_BADGE[a.change_kind] || "Campaign change"}</Badge>
                          </Show>
                        </Show>
                        <span class="text-xs text-[#8f96ad]">{ago(a.created_at)}</span>
                      </div>
                      <p class="font-semibold text-[#141826] dark:text-gray-100 truncate">{a.campaign_name}</p>
                      <p class="text-sm text-[#5d6478]">{a.client_name} · {a.project_name}</p>
                      <p class="text-sm mt-1">{a.reason}</p>
                      <Show when={a.guard_note}><p class="text-xs text-[#B07A14] mt-0.5">{a.guard_note}</p></Show>
                      <Show when={a.launch_id} fallback={<MetricsLine metrics={a.metrics} />}>
                        <a class="text-sm font-semibold text-[#990010]" href={`/campaigns/launch?launch=${a.launch_id}`}>{a.change_id ? "Open the campaign and its changes →" : "Review the campaign: audience, ads and text →"}</a>
                      </Show>
                      <Show when={a.ai_review}>
                        <div class="mt-2 rounded-lg bg-[#f3f4f8] dark:bg-gray-800 p-2.5 text-sm">
                          <Badge tone={a.ai_review.agree ? "green" : "gold"}>{a.ai_review.agree ? "Claude agrees" : "Claude is unsure"}</Badge>
                          <span class="ml-2">{a.ai_review.summary}</span>
                        </div>
                      </Show>
                    </div>
                    <Show when={a.can_decide} fallback={<Badge>View only</Badge>}>
                      <div class="flex flex-col gap-2 w-full sm:w-64">
                        <Button kind="primary" disabled={busy() === a.id} onClick={() => act(a, true)}>Approve</Button>
                        <input class={inputCls} placeholder="Reason, if rejecting" value={notes()[a.id] || ""}
                          onInput={(e) => setNotes({ ...notes(), [a.id]: e.currentTarget.value })} />
                        <Button kind="danger" disabled={busy() === a.id || (notes()[a.id] || "").trim().length < 3} onClick={() => act(a, false)}>Reject</Button>
                      </div>
                    </Show>
                  </div>
                </Card>
              )}
            </For>
          </div>
        </Show>
      </Show>
      <toast.View />
    </div>
  );
}
