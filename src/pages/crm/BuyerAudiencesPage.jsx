import { For, Show, createResource, createSignal } from "solid-js";
import { buyerAudiences, syncBuyerAudience } from "../../services/growth";
import { Badge, Button, Card, Empty, ErrorNote, Loading, Table, ago, fmtInt, useToast } from "../../components/crm/ui";
import PilotBadge from "../../components/common/PilotBadge";

// LeadsGate ▸ Buyer audiences (AAJneeti admins only; clients never see this).
//
// For each client in each ad account on the pilot list, META 3.0 keeps two audiences in Meta:
// a "seed" of that client's own buyers (site visits, meetings and bookings in the last year, sent
// as hashes only), and a lookalike Meta makes from it. A launch can then try the lookalike as a
// second ad set. One client's buyers never go into another client's audience or ad account, and
// brokers, fakes, wrong numbers and people who asked not to be called are never in a seed.

const STATE_TONE = { ready: "green", too_small: "gold", error: "crimson", disabled: "slate", new: "navy" };
const words = (s) => String(s || "").replace(/_/g, " ");
const count = (v) => (v == null ? "—" : fmtInt(v));

export default function BuyerAudiencesPage() {
  const [data, { refetch }] = createResource(() => buyerAudiences().then((r) => r.data));
  const [busy, setBusy] = createSignal("");
  const toast = useToast();

  const sync = async (row, dryRun) => {
    setBusy(`${row.client_id}:${row.ad_account}`);
    try {
      const r = await syncBuyerAudience(row.client_id, row.ad_account, dryRun);
      // A real sync goes to a background job, so the honest answer is "queued", not "done".
      toast.show(r?.message || "Done.");
      refetch();
    } catch (e) {
      toast.show(e.message, "crimson");
    } finally {
      setBusy("");
    }
  };

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <toast.View />
      <ErrorNote error={data.error} />
      <Show when={data.error ? null : data()} fallback={data.loading ? <Loading /> : null}>
        {(d) => (
          <>
            <Card class="p-4 mb-4 text-sm">
              <div class="flex flex-wrap gap-x-6 gap-y-1.5">
                <span>Buyer audiences: <Badge tone={d().switches.enabled ? "green" : "slate"}>{d().switches.enabled ? "On" : "Off"}</Badge></span>
                <span>Offer at launch: <Badge tone={d().switches.at_launch ? "green" : "slate"}>{d().switches.at_launch ? "On" : "Off"}</Badge></span>
                <span>Meta writes: <Badge tone={d().switches.writes_enabled ? "green" : "gold"}>{d().switches.writes_enabled ? "On" : "Off (nothing is sent)"}</Badge></span>
              </div>
              <p class="text-xs text-[#8f96ad] mt-2">
                Ad accounts this is switched on for: {d().switches.pilot_accounts.join(", ") || "none yet"}.
                {" "}The seed is everyone who reached {d().switches.seed_statuses.map(words).join(", ")} in the
                last {d().switches.seed_days} days. Meta needs at least {d().switches.min_seed} people it can
                match; with fewer, {d().switches.fallback
                  ? "the wider seed (qualified and interested leads) is used and marked as weaker."
                  : "nothing is made."}
                {" "}The lookalike is the {Math.round(d().switches.ratio * 100)}% of people most like the seed,
                in the places each ad set aims at.
              </p>
            </Card>

            <Card>
              <Show when={d().rows.length} fallback={<Empty>No ad account has this switched on yet.</Empty>}>
                <Table rows={d().rows} cols={[
                  { key: "client_name", label: "Client", render: (r) => <p class="font-semibold">{r.client_name}<PilotBadge clientId={r.client_id} name={r.client_name} /></p> },
                  { key: "ad_account", label: "Ad account", render: (r) => (
                      <div>
                        <p class="tabular-nums">{r.ad_account}</p>
                        <p class="text-xs text-[#8f96ad]">{r.ad_account_name}</p>
                      </div>
                    ) },
                  { key: "state", label: "State", render: (r) => (
                      <div>
                        <Badge tone={STATE_TONE[r.state] ?? "navy"}>{r.state_label}</Badge>
                        <Show when={r.blocked}><p class="text-xs text-[#8f96ad] mt-0.5 max-w-[220px]">Locked: {r.blocked}</p></Show>
                      </div>
                    ) },
                  { key: "seed_kind", label: "Seed", render: (r) => (
                      <div class="max-w-[200px]">
                        <p class="text-xs">{r.seed_kind_label}</p>
                        <Show when={r.next_seed_kind !== r.seed_kind}>
                          <p class="text-xs text-[#B07A14]">next sync: {r.next_seed_kind === "visits" ? "visits" : "the wider seed"}</p>
                        </Show>
                      </div>
                    ) },
                  { key: "would_send", label: "Would send", render: (r) => count(r.would_send) },
                  { key: "numbers_sent", label: "Sent", render: (r) => fmtInt(r.numbers_sent) },
                  { key: "approximate_count", label: "Matched by Meta", render: (r) => count(r.approximate_count) },
                  { key: "lookalike_count", label: "Lookalike size", render: (r) => count(r.lookalike_count) },
                  { key: "last_synced_at", label: "Last sync", render: (r) => (r.last_synced_at ? ago(r.last_synced_at) : "never") },
                  { key: "do", label: "", render: (r) => (
                      <div class="flex gap-2">
                        <Button disabled={!!busy()} onClick={() => sync(r, true)}>Check</Button>
                        <Button kind="primary" disabled={!!busy() || !!r.blocked} onClick={() => sync(r, false)}>
                          {busy() === `${r.client_id}:${r.ad_account}` ? "Working…" : "Sync now"}
                        </Button>
                      </div>
                    ) },
                ]} />
              </Show>
            </Card>

            <Show when={d().rows.some((r) => r.last_error)}>
              <Card class="p-4 mt-4">
                <p class="text-sm font-semibold mb-1">Last message from the last sync</p>
                <For each={d().rows.filter((r) => r.last_error)}>
                  {(r) => (
                    <p class={`text-xs ${r.state === "error" ? "text-[#990010]" : "text-[#5d6478] dark:text-gray-400"}`}>
                      {r.client_name} in {r.ad_account}: {r.last_error}
                    </p>
                  )}
                </For>
              </Card>
            </Show>

            <p class="mt-3 text-xs text-[#8f96ad]">
              "Check" counts who would be sent and writes nothing anywhere. "Sync now" queues the upload; the
              row updates when it has finished, and Meta then takes a few hours to fill the lookalike. The
              refresh also runs by itself every Monday morning. Only hashes of phone numbers and emails ever
              go to Meta. Audiences stay in Meta until somebody deletes them there by hand.
            </p>
          </>
        )}
      </Show>
    </div>
  );
}
