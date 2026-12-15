import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createResource, createSignal } from "solid-js";
import { BROKER_REASONS, brokerAdmin, brokerExclusion, switchedOff, syncBrokerExclusion } from "../../services/leadGate";
import { Badge, Button, Card, Empty, ErrorNote, Loading, PageHeader, Table, Tabs, Tile, ago, fmtInt, useToast } from "../../components/crm/ui";

// Admin only: how the broker flag is actually doing.
//
// The number to watch is confirmed against rejected. The weights behind the flag are guesses
// until people have judged a few hundred leads; if most flags come back "not a broker" the
// weights are wrong and are costing somebody real calls.
//
// Phone numbers are not here, and cannot be: the list is stored as hashes.

const REASONS = BROKER_REASONS;

const TABS = [
  { key: "flagged", label: "Flagged leads" },
  { key: "exclusion", label: "Keep them out of ads" },
];

export default function BrokerListPage() {
  const [tab, setTab] = createSignal("flagged");
  const [data] = createResource(() => brokerAdmin().then((r) => r.data));

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader
        title="Possible brokers"
        sub="Numbers that look like brokers across every client. The system only flags; a person decides. Numbers are stored as hashes, never as numbers."
      />
      <Tabs tabs={TABS} value={tab()} onChange={setTab} />
      <Show when={tab() === "exclusion"}><ExclusionTab /></Show>
      <Show when={tab() === "flagged"}>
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
                  { key: "client_name", label: "Client", render: (r) => (
                    <span>{r.client_name ?? "—"}<Show when={r.client_name}><PilotBadge name={r.client_name} /></Show></span>
                  ) },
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
      </Show>
    </div>
  );
}

// ---------------------------------------------------------------- keep them out of ads
// The broker list, uploaded to Meta as a customer-file audience and EXCLUDED from new ad sets, so
// AAJneeti stops paying to show a client's ad to a broker.
//
// Four switches have to agree before anything reaches Meta, and the screen shows all four,
// because "nothing happened" is otherwise indistinguishable from "it is broken". On the preview
// Meta writes are off, so "Sync now" is a dry run and says so in its reply.
const STATE_TONE = {
  ready: "green",
  too_small: "gold",
  error: "crimson",
  disabled: "slate",
  new: "navy",
};

function ExclusionTab() {
  const [data, { refetch }] = createResource(() => brokerExclusion().then((r) => r.data));
  const [busy, setBusy] = createSignal("");
  const toast = useToast();

  const sync = async (account, dryRun) => {
    setBusy(account);
    try {
      const r = await syncBrokerExclusion(account, dryRun);
      // A real sync is handed to a background job: the upload is tens of thousands of numbers
      // and would time out inside a web request. So the honest answer is "queued", not "done".
      toast.show(r.data?.queued ? r.data.message : (r.message || "Done."));
      refetch();
    } catch (e) {
      toast.show(e.message, "crimson");
    } finally {
      setBusy("");
    }
  };

  return (
    <>
      <ErrorNote error={data.error} />
      <Show when={data()} fallback={data.loading ? <Loading /> : null}>
        {(d) => (
          <>
            <Card class="p-4 mb-4 text-sm">
              <div class="flex flex-wrap gap-x-6 gap-y-1">
                <span>Feature: <Badge tone={d().switches.enabled ? "green" : "slate"}>{d().switches.enabled ? "On" : "Off"}</Badge></span>
                <span>Add to new ad sets: <Badge tone={d().switches.attach_at_launch ? "green" : "slate"}>{d().switches.attach_at_launch ? "On" : "Off"}</Badge></span>
                <span>Meta writes: <Badge tone={d().switches.writes_enabled ? "green" : "gold"}>{d().switches.writes_enabled ? "On" : "Off (dry run)"}</Badge></span>
                <span>Share marks between clients: <Badge tone={d().switches.share_across_clients ? "gold" : "slate"}>{d().switches.share_across_clients ? "On" : "Off"}</Badge></span>
              </div>
              <p class="text-xs text-[#8f96ad] mt-2">
                Ad accounts this is switched on for: {d().switches.pilot_accounts.join(", ") || "none yet"}.
                {d().switches.skipped_accounts.length
                  ? ` Always skipped (AAJneeti's own broker campaigns): ${d().switches.skipped_accounts.join(", ")}.`
                  : ""}
              </p>
              <Show when={d().switches.without_meta_hash}>
                <p class="text-xs text-[#B07A14] mt-1">
                  {fmtInt(d().switches.without_meta_hash)} of {fmtInt(d().switches.list_total)} numbers
                  were imported before this feature and cannot be uploaded yet. Prashant has to run
                  <b> import_broker_list --rehash-from</b> over the original file once.
                </p>
              </Show>
            </Card>

            <Card>
              <Show when={d().accounts.length} fallback={<Empty>No ad account has this switched on yet.</Empty>}>
                <Table rows={d().accounts} cols={[
                  { key: "ad_account", label: "Ad account", render: (r) => (
                      <div>
                        <p class="font-semibold tabular-nums">{r.ad_account}</p>
                        <p class="text-xs text-[#8f96ad]">{r.ad_account_name}</p>
                      </div>
                    ) },
                  { key: "client_name", label: "Client", render: (r) => (
                    <Show when={r.client_name} fallback={"\u2014"}>
                      <span>
                        <For each={String(r.client_name).split(", ")}>
                          {(name, i) => <>{i() > 0 ? ", " : ""}{name}<PilotBadge name={name} /></>}
                        </For>
                      </span>
                    </Show>
                  ) },
                  { key: "state", label: "State", render: (r) => (
                      <div class="flex items-center gap-1">
                        <Badge tone={STATE_TONE[r.state] ?? "navy"}>{r.state_label}</Badge>
                        <Show when={!r.in_pilot}><Badge tone="slate">Not switched on</Badge></Show>
                        <Show when={r.client_on === false}><Badge tone="gold">Client says no</Badge></Show>
                        <Show when={r.client_on == null}><Badge tone="gold">No client linked</Badge></Show>
                      </div>
                    ) },
                  { key: "would_send", label: "Would send", render: (r) => fmtInt(r.would_send) },
                  { key: "numbers_sent", label: "Sent", render: (r) => fmtInt(r.numbers_sent) },
                  { key: "approximate_count", label: "Matched by Meta",
                    render: (r) => (r.approximate_count == null ? "\u2014" : fmtInt(r.approximate_count)) },
                  { key: "last_synced_at", label: "Last sync", render: (r) => ago(r.last_synced_at) },
                  { key: "do", label: "", render: (r) => (
                      <div class="flex gap-2">
                        <Button disabled={!!busy()} onClick={() => sync(r.ad_account, true)}>Check</Button>
                        <Button kind="primary" disabled={!!busy() || !r.in_pilot}
                          onClick={() => sync(r.ad_account, false)}>Sync now</Button>
                      </div>
                    ) },
                ]} />
              </Show>
            </Card>
            <Show when={d().accounts.some((r) => r.last_error)}>
              <Card class="p-4 mt-4">
                <p class="text-sm font-semibold mb-1">Last error</p>
                <For each={d().accounts.filter((r) => r.last_error)}>
                  {(r) => <p class="text-xs text-[#990010]">{r.ad_account}: {r.last_error}</p>}
                </For>
              </Card>
            </Show>
            <p class="mt-3 text-xs text-[#8f96ad]">
              "Check" counts what would be sent and writes nothing. "Sync now" queues the upload and
              the row updates when it has finished. An ad account with no client linked to it is never
              synced: nobody has agreed on its behalf. A campaign that is already live is
              never changed from here; ad sets keep an exclusion until somebody removes it in Ads Manager.
              Clients never see this screen or the size of the list.
            </p>
            <toast.View />
          </>
        )}
      </Show>
    </>
  );
}
