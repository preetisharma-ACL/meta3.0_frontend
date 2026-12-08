import { Show, createResource, createSignal } from "solid-js";
import { automationLog, automationRuns, undoAction } from "../../services/automation";
import { Badge, Button, Card, Empty, ErrorNote, Loading, PageHeader, Table, Tabs, ago, fmtWhen, useToast } from "../../components/crm/ui";
import { KindBadge, MetricsLine, STATUS_TONE } from "./shared";

// Automation ▸ Automation Log: everything the system checked, decided and did, with undo.
export default function AutomationLogPage() {
  const [tab, setTab] = createSignal("actions");
  const [status, setStatus] = createSignal("");
  const [page, setPage] = createSignal(1);
  const [data, { refetch }] = createResource(() => ({ status: status(), page: page() }), (p) => automationLog(p));
  const [runs] = createResource(() => (tab() === "runs" ? true : null), () => automationRuns().then((r) => r.data));
  const toast = useToast();
  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="Automation Log" sub="Every check, decision and change. Meta writes also appear in each campaign's own history." />
      <Tabs tabs={[{ key: "actions", label: "Actions" }, { key: "runs", label: "Hourly checks" }]} value={tab()} onChange={setTab} />
      <Show when={tab() === "actions"}>
        <div class="flex flex-wrap gap-1 mb-3">
          {["", "executed", "pending", "rejected", "failed", "noted", "undone", "expired"].map((s) => (
            <button class={`px-3 py-1 rounded-full text-xs font-semibold ${status() === s ? "bg-[#141826] text-white" : "bg-[#F1F4F9] text-[#5d6478]"}`}
              onClick={() => { setStatus(s); setPage(1); }}>{s || "all"}</button>
          ))}
        </div>
        <ErrorNote error={data.error} />
        <Card>
          <Show when={!data.loading || data()} fallback={<Loading />}>
            <Show when={data()?.data?.length} fallback={<Empty>No actions yet.</Empty>}>
              <Table rows={data().data} cols={[
                { key: "created_at", label: "When", render: (a) => fmtWhen(a.created_at) },
                { key: "kind", label: "What", render: (a) => <KindBadge kind={a.kind} label={a.kind_label} /> },
                { key: "campaign", label: "Campaign", render: (a) => (
                  <div class="max-w-[340px]"><p class="truncate font-semibold">{a.campaign_name}</p><p class="text-xs text-[#5d6478] truncate">{a.reason}</p><MetricsLine metrics={a.metrics} /></div>
                ) },
                { key: "status", label: "Result", render: (a) => (
                  <div><Badge tone={STATUS_TONE[a.status]}>{a.status_label}</Badge><Show when={a.error}><p class="text-xs text-[#990010] mt-0.5 max-w-[220px]">{a.error}</p></Show><Show when={a.guard_note && a.status === "noted"}><p class="text-xs text-[#B07A14] mt-0.5 max-w-[220px]">{a.guard_note}</p></Show></div>
                ) },
                { key: "by", label: "By", render: (a) => a.decided_by ?? "—" },
                { key: "undo", label: "", render: (a) => (
                  <Show when={a.can_undo}>
                    <Button onClick={async () => {
                      try { const r = await undoAction(a.id); toast.show(r.message || "Undone"); refetch(); }
                      catch (e) { toast.show(e.message, "crimson"); }
                    }}>Undo</Button>
                  </Show>
                ) },
              ]} />
              <div class="flex justify-end gap-2 p-2">
                <Button disabled={!data().meta?.pagination?.has_prev} onClick={() => setPage(page() - 1)}>Previous</Button>
                <Button disabled={!data().meta?.pagination?.has_next} onClick={() => setPage(page() + 1)}>Next</Button>
              </div>
            </Show>
          </Show>
        </Card>
      </Show>
      <Show when={tab() === "runs"}>
        <Card>
          <Show when={runs()} fallback={<Loading />}>
            <Show when={runs().length} fallback={<Empty>No hourly checks have run yet. They start once BRAIN_ENABLED is switched on.</Empty>}>
              <Table rows={runs()} cols={[
                { key: "started_at", label: "Started", render: (r) => `${fmtWhen(r.started_at)} (${ago(r.started_at)})` },
                { key: "campaigns_checked", label: "Campaigns checked" },
                { key: "flagged", label: "Flagged" },
                { key: "actions_created", label: "Actions" },
                { key: "auto_executed", label: "Done automatically" },
              ]} />
            </Show>
          </Show>
        </Card>
      </Show>
      <toast.View />
    </div>
  );
}
