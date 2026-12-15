import { For, Show, createResource, createSignal } from "solid-js";
import { leadPerformance } from "../../services/crm";
import { AI_TONE, aiRatingAdmin } from "../../services/leadGate";
import { Badge, Card, DateRange, Empty, ErrorNote, Loading, PageHeader, Table, Tabs, Tile, currentRole, daysAgo, fmtInt, fmtPct, fmtRs, isoDay } from "../../components/crm/ui";

// A client working in their own CRM only has these figures if they send the statuses back. When
// they stop, the server returns null rather than 0 - because "0 site visits" and "we have not
// been told" look the same on a screen and mean opposite things, and somebody pauses a campaign
// over the difference. Here that null is drawn as the reason it came with.
const NotAvailable = (props) => (
  <span class="text-xs text-[#B07A14]" title={props.reason}>Not available</span>
);
const stageCell = (r, value) =>
  (r.stage_metrics === "unavailable" ? <NotAvailable reason={r.stage_metrics_reason} /> : value);

// "2026-11" -> "Nov 2026". Built by hand on purpose: new Date("2026-11") is read as midnight UTC,
// which a browser west of Greenwich shows as the last evening of the month before.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLabel = (ym) => {
  const [y, m] = String(ym).split("-");
  return `${MONTHS[Number(m) - 1] ?? m} ${y}`;
};
// "4 of 10 (40%)", or a dash when nothing was rated that way that month. A dash, not 0%: no
// leads rated "Hot" is not the same as none of them qualifying.
const share = (c) =>
  (c.rated ? `${fmtInt(c.qualified)} of ${fmtInt(c.rated)} (${Math.round((c.qualified / c.rated) * 100)}%)` : "\u2014");

// Performance ▸ Lead Quality. Good % and cost per good lead by client, project, campaign and creative.
// "Good" = Interested, Site visit scheduled/done, Meeting done, Booked (backend apps/crm/services.GOOD_STATUSES).
// Admin only: what the AI rating costs and whether it was right. It hides itself when the
// feature is switched off (the server answers 403 to anyone but admin, 200 with enabled=false
// when it is off), because an empty card on a page about lead quality only raises questions.
function AiRatingCard() {
  const [d] = createResource(() => aiRatingAdmin().then((r) => r.data).catch(() => null));
  return (
    <Show when={d()}>
      {(a) => (
        <Card class="p-4 mb-4">
          <div class="flex flex-wrap items-center gap-2 mb-3">
            <h2 class="font-semibold">AI lead rating</h2>
            <Badge tone={a().enabled ? "green" : "slate"}>{a().enabled ? "On" : "Off"}</Badge>
            <Show when={a().cap_reached}>
              <Badge tone="gold">Stopped for today (cap reached)</Badge>
            </Show>
            <span class="text-xs text-[#8f96ad]">{a().model}</span>
          </div>
          <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Tile label="Cost today" value={fmtRs(a().today.inr)} sub={`${fmtInt(a().today.calls)} calls`} />
            <Tile label="Cost this month" value={fmtRs(a().month.inr)} sub={`${fmtInt(a().month.calls)} calls`} />
            <Tile label="Leads rated today" value={fmtInt(a().rated_today)} sub={`${fmtInt(a().rated_total)} in all`} />
            <Tile label="Calls that failed today" value={fmtInt(a().failed_today)}
              valueClass={a().failed_today ? "text-[#990010]" : ""} />
          </div>
          <Show when={a().accuracy.some((r) => r.rated)}>
            <div class="flex flex-wrap gap-4 mt-3">
              <For each={a().accuracy}>
                {(r) => (
                  <Show when={r.rated}>
                    <p class="text-sm">
                      <Badge tone={AI_TONE[r.intent] ?? "navy"}>{r.label}</Badge>{" "}
                      <span class="tabular-nums">{fmtInt(r.qualified)} of {fmtInt(r.rated)}</span>
                      <span class="text-[#8f96ad]"> ended up qualified</span>
                    </p>
                  </Show>
                )}
              </For>
            </div>
            <p class="text-xs text-[#8f96ad] mt-2">
              Counted only for leads whose outcome has been collected, {a().outcome_days ?? 30} days after the rating.
              If "Cold" qualifies as often as "Hot", the rating is not earning its money.
            </p>
          </Show>
          <Show when={a().accuracy_by_month?.length}>
            <p class="text-sm font-semibold mt-4 mb-1">Qualified, by the month the lead was rated</p>
            <div class="overflow-x-auto">
              <table class="w-full text-sm">
                <thead>
                  <tr class="text-left text-xs text-[#8f96ad]">
                    <th class="py-1 pr-4 font-medium">Month</th>
                    <For each={a().accuracy_by_month[0].intents}>
                      {(c) => <th class="py-1 pr-4 font-medium">{c.label}</th>}
                    </For>
                    <th class="py-1 font-medium">All rated</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={a().accuracy_by_month}>
                    {(m) => (
                      <tr class="border-t border-[#eef0f6]">
                        <td class="py-1 pr-4 whitespace-nowrap">{monthLabel(m.month)}</td>
                        <For each={m.intents}>
                          {(c) => <td class="py-1 pr-4 tabular-nums whitespace-nowrap">{share(c)}</td>}
                        </For>
                        <td class="py-1 tabular-nums whitespace-nowrap">{share(m)}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
            <p class="text-xs text-[#8f96ad] mt-2">
              The last twelve months, newest first. One bad month after a change of prompt or model
              shows here and disappears inside the totals above.
            </p>
          </Show>
        </Card>
      )}
    </Show>
  );
}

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
      <Show when={currentRole() === "admin"}><AiRatingCard /></Show>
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
