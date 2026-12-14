import { Show, createResource, createSignal } from "solid-js";
import { leadPerformance } from "../../services/crm";
import { Card, DateRange, Empty, ErrorNote, Loading, PageHeader, Table, Tabs, Tile, daysAgo, fmtInt, fmtPct, fmtRs, isoDay } from "../../components/crm/ui";

// A client working in their own CRM only has these figures if they send the statuses back. When
// they stop, the server returns null rather than 0 - because "0 site visits" and "we have not
// been told" look the same on a screen and mean opposite things, and somebody pauses a campaign
// over the difference. Here that null is drawn as the reason it came with.
const NotAvailable = (props) => (
  <span class="text-xs text-[#B07A14]" title={props.reason}>Not available</span>
);
const stageCell = (r, value) =>
  (r.stage_metrics === "unavailable" ? <NotAvailable reason={r.stage_metrics_reason} /> : value);

// Performance ▸ Lead Quality. Good % and cost per good lead by client, project, campaign and creative.
// "Good" = Interested, Site visit scheduled/done, Meeting done, Booked (backend apps/crm/services.GOOD_STATUSES).
export default function LeadQualityPage() {
  const [group, setGroup] = createSignal("client");
  const [range, setRange] = createSignal({ start: daysAgo(29), end: isoDay(new Date()) });
  const [data] = createResource(() => ({ group: group(), ...range() }), (p) => leadPerformance(p).then((r) => r.data));
  const pctTone = (v) => (v == null ? "" : v >= 30 ? "text-[#15966A] font-semibold" : v < 10 ? "text-[#990010] font-semibold" : "");
  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="Lead Quality" sub="What the clients' sales teams say about the leads, next to what they cost."
        actions={<DateRange start={range().start} end={range().end} onChange={(s, e) => setRange({ start: s, end: e })} />} />
      <ErrorNote error={data.error} />
      <Show when={data()}>
        <div class="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
          <Tile label="Leads" value={fmtInt(data().totals.leads)} />
          <Tile label="Good leads" value={fmtInt(data().totals.good_leads)} sub={fmtPct(data().totals.good_pct)} />
          <Tile label="Site visits" value={fmtInt(data().totals.site_visits)} />
          <Tile label="Not called" value={fmtInt(data().totals.not_called)} valueClass="text-[#990010]" />
          <Tile label="Feedback pending" value={fmtInt(data().totals.feedback_pending)} valueClass="text-[#B07A14]" />
        </div>
        <Show when={data().totals.clients_without_feedback}>
          <p class="text-xs text-[#B07A14] -mt-2 mb-4">
            {data().totals.clients_without_feedback} client(s) have not sent their lead statuses back, so they
            are left out of the Good and Site visit totals above rather than counted as zero.
          </p>
        </Show>
      </Show>
      <Tabs tabs={[{ key: "client", label: "By client" }, { key: "project", label: "By project" }, { key: "campaign", label: "By campaign" }, { key: "creative", label: "By creative" }]}
        value={group()} onChange={setGroup} />
      <Card>
        <Show when={!data.loading || data()} fallback={<Loading />}>
          <Show when={data()?.rows?.length} fallback={<Empty>No leads in this period.</Empty>}>
            <Table rows={data().rows} cols={[
              { key: "label", label: group()[0].toUpperCase() + group().slice(1), class: "max-w-[320px] truncate" },
              { key: "leads", label: "Leads", render: (r) => fmtInt(r.leads) },
              { key: "good_leads", label: "Good", render: (r) => stageCell(r, fmtInt(r.good_leads)) },
              { key: "good_pct", label: "Good %",
                render: (r) => stageCell(r, <span class={pctTone(r.good_pct)}>{fmtPct(r.good_pct)}</span>) },
              { key: "site_visits", label: "Site visits", render: (r) => stageCell(r, fmtInt(r.site_visits)) },
              { key: "spend", label: "Spend", render: (r) => fmtRs(r.spend) },
              { key: "cost_per_good_lead", label: "Cost / good lead",
                render: (r) => stageCell(r, fmtRs(r.cost_per_good_lead)) },
              { key: "not_called", label: "Not called" },
              { key: "feedback_pending", label: "Feedback pending" },
              { key: "feedback_given_pct", label: "Feedback given", render: (r) => fmtPct(r.feedback_given_pct) },
            ]} />
          </Show>
        </Show>
      </Card>
      <p class="mt-3 text-xs text-[#8f96ad]">Good % only means something once the client's team updates statuses. "Feedback given" shows how much of it they have done.</p>
    </div>
  );
}
