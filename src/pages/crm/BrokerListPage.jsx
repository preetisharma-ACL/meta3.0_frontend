import { Show, createResource } from "solid-js";
import { brokerAdmin, switchedOff } from "../../services/leadGate";
import { Badge, Card, Empty, ErrorNote, Loading, PageHeader, Table, Tile, ago, fmtInt } from "../../components/crm/ui";

// Admin only: how the broker flag is actually doing.
//
// The number to watch is confirmed against rejected. The weights behind the flag are guesses
// until people have judged a few hundred leads; if most flags come back "not a broker" the
// weights are wrong and are costing somebody real calls.
//
// Phone numbers are not here, and cannot be: the list is stored as hashes.

const REASONS = {
  known_broker: "On the list already",
  own_client_broker: "This client marked them before",
  many_projects: "Several projects in 30 days",
  many_clients: "Several clients in 30 days",
  many_enquiries: "Several enquiries this week",
};

export default function BrokerListPage() {
  const [data] = createResource(() => brokerAdmin().then((r) => r.data));

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader
        title="Possible brokers"
        sub="Numbers that look like brokers across every client. The system only flags; a person decides. Numbers are stored as hashes, never as numbers."
      />
      <Show when={data.error && switchedOff(data.error)}>
        <Card class="p-4"><p class="text-sm">The broker flag is switched off.</p></Card>
      </Show>
      <Show when={!data.error || !switchedOff(data.error)}><ErrorNote error={data.error} /></Show>

      <Show when={data()} fallback={data.loading ? <Loading /> : null}>
        {(d) => (
          <>
            <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
              <Tile label="Numbers on the list" value={fmtInt(d().list.total)}
                sub={`${fmtInt(d().list.from_aajneeti_list)} imported, ${fmtInt(d().list.from_crm)} from the CRM`} />
              <Tile label="Waiting for a decision" value={fmtInt(d().review.waiting)} />
              <Tile label="Confirmed brokers" value={fmtInt(d().review.confirmed)} />
              <Tile label="Rejected (not brokers)" value={fmtInt(d().review.rejected)}
                sub="Too many here means the weights need tuning"
                valueClass={d().review.rejected > d().review.confirmed ? "text-[#B07A14]" : ""} />
            </div>

            <Card class="p-4 mb-4 text-sm">
              <div class="flex flex-wrap gap-x-6 gap-y-1">
                <span>Flag: <Badge tone={d().switches.enabled ? "green" : "slate"}>{d().switches.enabled ? "On" : "Off"}</Badge></span>
                <span>Flagged at: <b>{d().switches.threshold}</b></span>
                <span>Auto-mark known numbers: <Badge tone={d().switches.auto_mark_known ? "gold" : "slate"}>{d().switches.auto_mark_known ? "On" : "Off"}</Badge></span>
                <span>Pepper set: <Badge tone={d().switches.pepper_set ? "green" : "crimson"}>{d().switches.pepper_set ? "Yes" : "No"}</Badge></span>
              </div>
              <Show when={!d().switches.pepper_set}>
                <p class="text-xs text-[#990010] mt-2">
                  BROKER_PHONE_PEPPER is not set, so nothing is being scored. It must be set once and never
                  changed afterwards.
                </p>
              </Show>
            </Card>

            <Card>
              <Show when={d().flagged.length} fallback={<Empty>Nothing flagged yet.</Empty>}>
                <Table rows={d().flagged} cols={[
                  { key: "lead_id", label: "Lead" },
                  { key: "client_name", label: "Client", render: (r) => r.client_name ?? "—" },
                  { key: "score", label: "Score", render: (r) => fmtInt(r.score) },
                  { key: "reasons", label: "Why", render: (r) => (
                    <span class="text-xs">{(r.reasons || []).map((x) => REASONS[x] ?? x).join(" · ")}</span>
                  ) },
                  { key: "received_at", label: "Lead came in", render: (r) => ago(r.received_at) },
                  { key: "verdict", label: "Verdict", render: (r) => (
                    <Badge tone={r.verdict === "broker" ? "crimson" : r.verdict === "not_broker" ? "slate" : "gold"}>
                      {r.verdict === "broker" ? "Broker" : r.verdict === "not_broker" ? "Not a broker" : "Waiting"}
                    </Badge>
                  ) },
                ]} />
              </Show>
            </Card>
          </>
        )}
      </Show>
    </div>
  );
}
