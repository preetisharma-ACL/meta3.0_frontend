import { Show, createResource, createSignal } from "solid-js";
import { crmMeta, doneFollowUp, listFollowUps } from "../../services/crm";
import { Badge, Button, Card, Empty, ErrorNote, Loading, PageHeader, Table, Tabs, currentRole, fmtWhen } from "../../components/crm/ui";
import LeadDrawer from "./LeadDrawer";

export default function FollowUpsPage() {
  const [when, setWhen] = createSignal("today");
  const [open, setOpen] = createSignal(null);
  const [meta] = createResource(() => crmMeta().then((r) => r.data));
  const [data, { refetch }] = createResource(when, (w) => listFollowUps(w));
  const canWork = ["client", "client_staff"].includes(currentRole());
  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="Follow-ups" sub="Calls you promised. Overdue ones are in red." />
      <Tabs tabs={[{ key: "today", label: "Today" }, { key: "overdue", label: "Overdue" }, { key: "upcoming", label: "Upcoming" }]}
        value={when()} onChange={setWhen} />
      <ErrorNote error={data.error} />
      <Card>
        <Show when={!data.loading || data()} fallback={<Loading />}>
          <Show when={data()?.data?.length} fallback={<Empty>No follow-ups here.</Empty>}>
            <Table rows={data().data} onRow={(r) => setOpen(r.lead.id)} cols={[
              { key: "due", label: "When", render: (r) => <span class={r.overdue ? "text-[#990010] font-semibold" : ""}>{fmtWhen(r.due_at)}</span> },
              { key: "lead", label: "Lead", render: (r) => <div><p class="font-semibold">{r.lead.name}</p><p class="text-xs text-[#8f96ad]">{r.lead.phone}</p></div> },
              { key: "note", label: "For", render: (r) => r.note || "—" },
              { key: "status", label: "Status", render: (r) => <Badge tone="navy">{r.lead.status_label}</Badge> },
              { key: "who", label: "With", render: (r) => r.assigned_to?.name ?? "—" },
              ...(canWork ? [{ key: "done", label: "", render: (r) => (
                <Button onClick={async (e) => { e.stopPropagation(); await doneFollowUp(r.id); refetch(); }}>Done</Button>
              ) }] : []),
            ]} />
          </Show>
        </Show>
      </Card>
      <LeadDrawer leadId={open()} meta={meta()} onClose={() => setOpen(null)} onChanged={refetch} />
    </div>
  );
}
