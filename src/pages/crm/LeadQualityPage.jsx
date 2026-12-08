import { Show, createResource, createSignal } from "solid-js";
import { leadPerformance } from "../../services/crm";
import { Card, DateRange, Empty, ErrorNote, Loading, PageHeader, Table, Tabs, Tile, daysAgo, fmtInt, fmtPct, fmtRs, isoDay } from "../../components/crm/ui";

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
      </Show>
      <Tabs tabs={[{ key: "client", label: "By client" }, { key: "project", label: "By project" }, { key: "campaign", label: "By campaign" }, { key: "creative", label: "By creative" }]}
        value={group()} onChange={setGroup} />
      <Card>
        <Show when={!data.loading || data()} fallback={<Loading />}>
          <Show when={data()?.rows?.length} fallback={<Empty>No leads in this period.</Empty>}>
            <Table rows={data().rows} cols={[
              { key: "label", label: group()[0].toUpperCase() + group().slice(1), class: "max-w-[320px] truncate" },
              { key: "leads", label: "Leads", render: (r) => fmtInt(r.leads) },
              { key: "good_leads", label: "Good", render: (r) => fmtInt(r.good_leads) },
              { key: "good_pct", label: "Good %", render: (r) => <span class={pctTone(r.good_pct)}>{fmtPct(r.good_pct)}</span> },
              { key: "site_visits", label: "Site visits" },
              { key: "spend", label: "Spend", render: (r) => fmtRs(r.spend) },
              { key: "cost_per_good_lead", label: "Cost / good lead", render: (r) => fmtRs(r.cost_per_good_lead) },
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
