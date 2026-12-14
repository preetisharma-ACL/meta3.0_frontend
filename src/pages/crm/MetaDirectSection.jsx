import { For, Show, createResource, createSignal } from "solid-js";
import { gateStatus, retryGateEvent, setGatePage, switchedOff } from "../../services/leadGate";
import { Badge, Button, Card, Empty, ErrorNote, Loading, Table, Tile, ago, fmtInt } from "../../components/crm/ui";

// "Meta direct": leads coming straight from Meta with no Zapier in between.
//
// The number worth looking at on this screen is "Found by the catch-up only". A broken webhook
// subscription does not announce itself - Meta simply stops calling - and the only symptom is
// that the catch-up poll keeps finding leads the webhook never delivered. If that column is not
// zero, the subscription needs re-doing.
//
// The whole section hides itself when the feature is off (the server answers 404), because an
// empty red error box would say something is broken when nothing is.

const Switch = (props) => (
  <div class="flex items-center gap-2">
    <Badge tone={props.on ? "green" : "slate"}>{props.on ? "On" : "Off"}</Badge>
    <span class="text-sm">{props.label}</span>
  </div>
);

export default function MetaDirectSection() {
  const [data, { refetch }] = createResource(() => gateStatus().then((r) => r.data));
  const [busy, setBusy] = createSignal(null);
  const [err, setErr] = createSignal(null);

  const act = async (key, fn) => {
    setErr(null);
    setBusy(key);
    try {
      await fn();
      await refetch();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Show when={!data.error || !switchedOff(data.error)}>
      <Show when={data()} fallback={data.loading ? <Loading /> : <ErrorNote error={data.error} />}>
        {(d) => (
          <div class="mb-6">
            <div class="flex flex-wrap items-center gap-3 mb-3">
              <h2 class="text-lg font-semibold">Meta direct</h2>
              <Show when={d().switches.shadow_mode}>
                <Badge tone="gold">Shadow mode — events are recorded, no leads are created</Badge>
              </Show>
              <Show when={!d().switches.webhook}>
                <Badge tone="slate">Switched off</Badge>
              </Show>
            </div>
            <ErrorNote error={err()} />

            <Card class="p-4 mb-4">
              <div class="flex flex-wrap gap-x-6 gap-y-2">
                <Switch on={d().switches.webhook} label="Webhook accepts leads" />
                <Switch on={d().switches.ingest} label="Leads are created" />
                <Switch on={d().switches.poll} label="Catch-up poll" />
                <Switch on={d().switches.subscribe} label="Can subscribe Pages" />
              </div>
              <p class="text-xs text-[#8f96ad] mt-2">
                These are server settings. They are changed in <code>/etc/meta3/.env</code> by Prashant,
                never from this screen.
              </p>
              <Show when={d().dropped_while_off}>
                <p class="text-xs text-[#B07A14] mt-2">
                  Meta has called us {fmtInt(d().dropped_while_off)} times since the last restart while the
                  webhook was switched off. Nothing was stored.
                </p>
              </Show>
            </Card>

            <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
              <Tile label="Pages connected" value={d().pages.filter((p) => p.is_active).length} />
              <Tile label="Leads direct (24 h)"
                value={fmtInt(d().pages.reduce((n, p) => n + (p.leads_24h || 0), 0))} />
              <Tile label="Found by the catch-up only (24 h)"
                value={fmtInt(d().pages.reduce((n, p) => n + (p.poll_only_24h || 0), 0))}
                sub="Not zero means a webhook subscription is broken"
                valueClass={d().pages.some((p) => p.poll_only_24h) ? "text-[#B07A14]" : ""} />
              <Tile label="Failed events" value={fmtInt(d().failed_events.length)}
                valueClass={d().failed_events.length ? "text-[#990010]" : ""} />
            </div>

            <Card class="mb-4">
              <Show when={d().pages.length} fallback={<Empty>No Pages connected yet. Run <code>manage.py meta_lead_pages --discover</code> on the server.</Empty>}>
                <Table rows={d().pages} cols={[
                  { key: "page_name", label: "Page", render: (r) => (
                    <div>
                      <div class="font-semibold">{r.page_name || r.page_id}</div>
                      <div class="text-xs text-[#8f96ad]">{r.page_id}</div>
                    </div>
                  ) },
                  { key: "client_name", label: "Client", render: (r) => r.client_name ?? "Matched by campaign" },
                  { key: "can_read_leads", label: "Can read leads", render: (r) => (
                    <Badge tone={r.can_read_leads ? "green" : "crimson"}>{r.can_read_leads ? "Yes" : "No"}</Badge>
                  ) },
                  { key: "webhook_subscribed", label: "Subscribed", render: (r) => (
                    <Badge tone={r.webhook_subscribed ? "green" : "slate"}>{r.webhook_subscribed ? "Yes" : "No"}</Badge>
                  ) },
                  { key: "leads_24h", label: "Leads 24 h", render: (r) => fmtInt(r.leads_24h) },
                  { key: "by_webhook_24h", label: "By webhook", render: (r) => fmtInt(r.by_webhook_24h) },
                  { key: "poll_only_24h", label: "Catch-up only", render: (r) => (
                    <span class={r.poll_only_24h ? "text-[#B07A14] font-semibold" : ""}>{fmtInt(r.poll_only_24h)}</span>
                  ) },
                  { key: "other_source_24h", label: "Through Zapier/Pabbly",
                    render: (r) => (r.other_source_24h == null ? "—" : fmtInt(r.other_source_24h)) },
                  { key: "last_lead_at", label: "Last lead", render: (r) => ago(r.last_lead_at) },
                  { key: "is_active", label: "", render: (r) => (
                    <div class="flex gap-2 items-center">
                      <Badge tone={r.is_active ? "green" : "slate"}>{r.is_active ? "On" : "Off"}</Badge>
                      <Button disabled={busy() === `page-${r.id}`}
                        onClick={() => act(`page-${r.id}`, () => setGatePage(r.id, { is_active: !r.is_active }))}>
                        {r.is_active ? "Turn off" : "Turn on"}
                      </Button>
                    </div>
                  ) },
                ]} />
                <Show when={d().pages.some((p) => p.last_error)}>
                  <div class="p-3 text-xs text-[#990010] border-t border-[#E6E9F0] dark:border-gray-700">
                    <For each={d().pages.filter((p) => p.last_error)}>
                      {(p) => <div>{p.page_name || p.page_id}: {p.last_error}</div>}
                    </For>
                  </div>
                </Show>
              </Show>
            </Card>

            <Show when={d().unknown_pages.length}>
              <Card class="p-4 mb-4">
                <p class="font-semibold mb-1">Pages we are hearing from but do not know</p>
                <p class="text-xs text-[#8f96ad] mb-2">
                  Meta is sending leads for these Pages and nothing here is set up to receive them. Run
                  <code class="mx-1">manage.py meta_lead_pages --discover</code> on the server to connect them.
                </p>
                <For each={d().unknown_pages}>
                  {(p) => (
                    <div class="text-sm tabular-nums">{p.page_id} — {fmtInt(p.events)} events</div>
                  )}
                </For>
              </Card>
            </Show>

            <Show when={d().failed_events.length}>
              <Card class="mb-4">
                <div class="p-3 font-semibold border-b border-[#E6E9F0] dark:border-gray-700">Failed leads</div>
                <Table rows={d().failed_events} cols={[
                  { key: "leadgen_id", label: "Meta lead id" },
                  { key: "page_id", label: "Page" },
                  { key: "attempts", label: "Tries" },
                  { key: "last_error", label: "What went wrong" },
                  { key: "created_at", label: "Seen", render: (r) => ago(r.created_at) },
                  { key: "id", label: "", render: (r) => (
                    <Button disabled={busy() === `event-${r.id}`}
                      onClick={() => act(`event-${r.id}`, () => retryGateEvent(r.id))}>Try again</Button>
                  ) },
                ]} />
              </Card>
            </Show>
          </div>
        )}
      </Show>
    </Show>
  );
}
