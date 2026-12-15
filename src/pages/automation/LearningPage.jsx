import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createResource, createSignal } from "solid-js";
import { decideSuggestion, listSuggestions } from "../../services/automation";
import { refreshAutomationPending } from "../../stores/automationPending";
import { Badge, Button, Card, Empty, ErrorNote, Loading, PageHeader, Tabs, fmtWhen, useToast } from "../../components/crm/ui";

const fmtChange = (ch) => {
  if (!ch) return "";
  if (Array.isArray(ch.conditions))
    return ch.conditions.map((c) => `${c.metric} ${c.op} ${c.value}`).join(" and ");
  return Object.entries(ch).map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join(", ");
};

// Automation ▸ Learning. Every night the system looks at what people approved,
// rejected and undid, and at lead quality, and suggests rule changes. Nothing
// changes until someone approves a suggestion here (Alok, 5 Dec).
export default function LearningPage() {
  const [tab, setTab] = createSignal("pending");
  const [data, { refetch }] = createResource(tab, (s) => listSuggestions(s));
  const [busy, setBusy] = createSignal(null);
  const toast = useToast();
  const act = async (s, approve) => {
    setBusy(s.id);
    try {
      const r = await decideSuggestion(s.id, approve);
      toast.show(r.message || "Done");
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
      <PageHeader title="Learning" sub="Rule changes the system suggests from what your team approved, rejected and undid. Nothing changes until you approve it." />
      <Tabs
        tabs={[{ key: "pending", label: "Waiting" }, { key: "approved", label: "Applied" }, { key: "rejected", label: "Kept as is" }]}
        value={tab()}
        onChange={setTab}
      />
      <ErrorNote error={data.error} />
      <Show when={!data.loading || data()} fallback={<Loading />}>
        <Show when={data()?.data?.length} fallback={<Card><Empty>No suggestions here.</Empty></Card>}>
          <div class="space-y-3">
            <For each={data().data}>
              {(s) => (
                <Card class="p-4">
                  <div class="flex flex-wrap items-start justify-between gap-3">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2 mb-1">
                        <Badge tone="navy">{s.rule_name}</Badge>
                        <span class="text-xs text-[#8f96ad]">
                          {s.client_name ? `for ${s.client_name}` : "for everyone"}
                          <Show when={s.client_name}>
                            <PilotBadge clientId={s.client_id} name={s.client_name} class="ml-1 mr-0.5" />
                          </Show>
                          {" "}· {fmtWhen(s.created_at)}
                        </span>
                      </div>
                      <p class="text-sm">{s.reason}</p>
                      <p class="text-sm mt-1"><b>Suggested:</b> {fmtChange(s.change)}</p>
                      <p class="text-xs text-[#5d6478] mt-0.5">Now: {fmtChange({ conditions: s.current_conditions })}</p>
                    </div>
                    <Show when={s.can_decide}>
                      <div class="flex gap-2">
                        <Button kind="primary" disabled={busy() === s.id} onClick={() => act(s, true)}>Apply</Button>
                        <Button kind="ghost" disabled={busy() === s.id} onClick={() => act(s, false)}>Keep as is</Button>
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
