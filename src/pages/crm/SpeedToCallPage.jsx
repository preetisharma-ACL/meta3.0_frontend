import PilotBadge from "../../components/common/PilotBadge";
import { Show, createResource, createSignal } from "solid-js";
import { speedToCall } from "../../services/crm";
import { Card, DateRange, Empty, ErrorNote, Loading, PageHeader, Table, daysAgo, fmtPct, isoDay } from "../../components/crm/ui";

export default function SpeedToCallPage() {
  const [range, setRange] = createSignal({ start: daysAgo(6), end: isoDay(new Date()) });
  const [data] = createResource(range, (p) => speedToCall({ ...p, by: "client" }).then((r) => r.data));
  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="Speed to Call" sub="How fast each client's team calls a new lead. Leads called within 15 minutes convert far better."
        actions={<DateRange start={range().start} end={range().end} onChange={(s, e) => setRange({ start: s, end: e })} />} />
      <ErrorNote error={data.error} />
      <Card>
        <Show when={data()} fallback={<Loading />}>
          <Show when={data().length} fallback={<Empty>No leads in this period.</Empty>}>
            <Table rows={data()} cols={[
              { key: "label", label: "Client", render: (r) => <span>{r.label}<PilotBadge clientId={r.key} /></span> },
              { key: "leads", label: "Leads" },
              { key: "called", label: "Called" },
              { key: "not_called", label: "Not called", render: (r) => <span class={r.not_called ? "text-[#990010] font-semibold" : ""}>{r.not_called}</span> },
              { key: "median_minutes", label: "Typical time to first call", render: (r) => (r.median_minutes == null ? "—" : `${r.median_minutes} min`) },
              { key: "called_within_15_min_pct", label: "Called within 15 min", render: (r) => fmtPct(r.called_within_15_min_pct) },
            ]} />
          </Show>
        </Show>
      </Card>
    </div>
  );
}
