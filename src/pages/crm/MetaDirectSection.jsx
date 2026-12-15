import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createResource, createSignal } from "solid-js";
import {
  connectGatePage,
  gateStatus,
  heldLeads,
  placeHeldLeads,
  retryGateEvent,
  setGatePage,
  switchedOff,
} from "../../services/leadGate";
import { Badge, Button, Card, Empty, ErrorNote, Loading, Modal, Table, Tile, ago, fmtInt, useToast } from "../../components/crm/ui";
import ClientPicker, { useCrmClients } from "../../components/crm/ClientPicker";

// "Meta direct": leads coming straight from Meta with no Zapier in between.
//
// The number worth looking at on this screen is "Found by the catch-up only". A broken webhook
// subscription does not announce itself - Meta simply stops calling - and the only symptom is
// that the catch-up poll keeps finding leads the webhook never delivered. If that column is not
// zero, the subscription needs re-doing.
//
// Whose lead is it? A Page can carry several clients' campaigns, so a lead is given to the
// client of its own campaign. A lead whose campaign is not in META 3.0 yet is held - no client
// sees it - until the campaign arrives or somebody here says whose it is. A Page is tied to
// one client only when a person says so, on this screen.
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
  const [held, { refetch: refetchHeld }] = createResource(() => heldLeads().then((r) => r.data).catch(() => null));
  // One list of clients for every picker on this screen.
  const clients = useCrmClients();
  const [busy, setBusy] = createSignal(null);
  const [err, setErr] = createSignal(null);
  // Which client each waiting group is about to be given to, keyed by the group.
  const [picked, setPicked] = createSignal({});
  // The Page whose "one client" setting is being changed, and the client chosen for it.
  const [pageFor, setPageFor] = createSignal(null);
  const [pageClient, setPageClient] = createSignal("");
  const toast = useToast();

  const act = async (key, fn, done) => {
    setErr(null);
    setBusy(key);
    try {
      const r = await fn();
      await Promise.all([refetch(), refetchHeld()]);
      if (done) toast.show(typeof done === "function" ? done(r) : done);
      return r;
    } catch (e) {
      setErr(e);
      return null;
    } finally {
      setBusy(null);
    }
  };

  const groupKey = (g) => `${g.page_id}|${g.form_id}|${g.meta_campaign_id}`;

  return (
    <Show when={!data.error || !switchedOff(data.error)}>
      <toast.View />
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

            <div class="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
              <Tile label="Pages connected" value={d().pages.filter((p) => p.is_active).length} />
              <Tile label="Leads direct (24 h)"
                value={fmtInt(d().pages.reduce((n, p) => n + (p.leads_24h || 0), 0))} />
              <Tile label="Found by the catch-up only (24 h)"
                value={fmtInt(d().pages.reduce((n, p) => n + (p.poll_only_24h || 0), 0))}
                sub="Not zero means a webhook subscription is broken"
                valueClass={d().pages.some((p) => p.poll_only_24h) ? "text-[#B07A14]" : ""} />
              <Tile label="Failed events" value={fmtInt(d().failed_events.length)}
                valueClass={d().failed_events.length ? "text-[#990010]" : ""} />
              <Tile label="Waiting to be matched" value={fmtInt(d().held_leads ?? 0)}
                sub="Leads with no client yet"
                valueClass={d().held_leads ? "text-[#B07A14]" : ""} />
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
                  { key: "client_name", label: "Client", render: (r) => (
                    <div class="flex items-center gap-2">
                      <span>{r.client_name ?? "Matched by campaign"}<Show when={r.client_id}><PilotBadge clientId={r.client_id} /></Show></span>
                      <button class="text-xs font-semibold text-[#990010] hover:underline"
                        onClick={() => { setPageClient(r.client_id ?? ""); setPageFor(r); }}>
                        Change
                      </button>
                    </div>
                  ) },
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
                      <Button disabled={busy() === `check-${r.id}`}
                        onClick={() => act(`check-${r.id}`, () => setGatePage(r.id, { recheck: true }), "Checked.")}>
                        Check again
                      </Button>
                    </div>
                  ) },
                ]} />
                <Show when={d().pages.some((p) => p.last_error || p.incomplete_note || p.waiting_events)}>
                  <div class="p-3 text-xs border-t border-[#E6E9F0] dark:border-gray-700 space-y-1">
                    <For each={d().pages.filter((p) => p.last_error)}>
                      {(p) => <div class="text-[#990010]">{p.page_name || p.page_id}: {p.last_error}</div>}
                    </For>
                    <For each={d().pages.filter((p) => p.incomplete_note)}>
                      {(p) => (
                        <div class="text-[#B07A14]">
                          {p.page_name || p.page_id}: we may not have every lead. {p.incomplete_note}
                        </div>
                      )}
                    </For>
                    <For each={d().pages.filter((p) => p.waiting_events)}>
                      {(p) => (
                        <div class="text-[#B07A14]">
                          {p.page_name || p.page_id}: {fmtInt(p.waiting_events)} lead(s) are waiting. They are
                          read when you turn the Page on.
                        </div>
                      )}
                    </For>
                  </div>
                </Show>
              </Show>
            </Card>

            <Show when={held()?.groups?.length}>
              <Card class="mb-4">
                <div class="p-3 border-b border-[#E6E9F0] dark:border-gray-700">
                  <p class="font-semibold">Leads waiting to be matched</p>
                  <p class="text-xs text-[#8f96ad] mt-0.5">
                    These leads came from a Page more than one client uses, and we could not tell whose
                    they are. No client can see them yet. Most are matched by themselves within the hour,
                    when the campaign is synced. For the rest, choose the client here.
                  </p>
                </div>
                <Table rows={held().groups} cols={[
                  { key: "page_name", label: "Page", render: (g) => g.page_name || g.page_id },
                  { key: "meta_campaign_id", label: "Meta campaign id", render: (g) => g.meta_campaign_id || "None" },
                  { key: "form_id", label: "Form id", render: (g) => g.form_id || "—" },
                  { key: "leads", label: "Leads", render: (g) => fmtInt(g.leads) },
                  { key: "oldest", label: "Waiting since", render: (g) => ago(g.oldest) },
                  { key: "why", label: "Why" },
                  { key: "pick", label: "Give to", render: (g) => (
                    <div class="flex items-center gap-2 min-w-[300px]">
                      <ClientPicker clients={clients} value={picked()[groupKey(g)] ?? ""}
                        onChange={(v) => setPicked({ ...picked(), [groupKey(g)]: v })} />
                      <Button kind="primary"
                        disabled={!picked()[groupKey(g)] || busy() === `held-${groupKey(g)}`}
                        onClick={() => act(`held-${groupKey(g)}`, () => placeHeldLeads({
                          page_id: g.page_id, form_id: g.form_id, meta_campaign_id: g.meta_campaign_id,
                          client_id: picked()[groupKey(g)],
                        }), (r) => r?.message || "Done.")}>
                        Give
                      </Button>
                    </div>
                  ) },
                ]} />
              </Card>
            </Show>

            <Show when={d().unknown_pages.length}>
              <Card class="p-4 mb-4">
                <p class="font-semibold mb-1">Pages we are hearing from but do not know</p>
                <p class="text-xs text-[#8f96ad] mb-2">
                  Meta is sending leads for these Pages and nothing here is set up to receive them. Connect
                  checks whether we can read the Page's leads. The Page stays off until you turn it on.
                </p>
                <For each={d().unknown_pages}>
                  {(p) => (
                    <div class="flex items-center gap-3 py-1 text-sm tabular-nums">
                      <span>{p.page_id} — {fmtInt(p.events)} events</span>
                      <Button disabled={busy() === `connect-${p.page_id}`}
                        onClick={() => act(`connect-${p.page_id}`, () => connectGatePage(p.page_id),
                          (r) => r?.message || "Connected.")}>
                        Connect
                      </Button>
                    </div>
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

      <Modal open={!!pageFor()} title="Whose Page is this?" onClose={() => setPageFor(null)}>
        <p class="text-sm mb-3">
          <b>{pageFor()?.page_name || pageFor()?.page_id}</b>. Choose a client only if every campaign on
          this Page is theirs. Then a lead with no campaign we know goes to them. If two clients use
          the Page, leave it matched by campaign.
        </p>
        <ClientPicker clients={clients} value={pageClient()} onChange={setPageClient} placeholder="Matched by campaign" />
        <div class="flex justify-end gap-2 mt-4">
          <Button onClick={() => setPageFor(null)}>Cancel</Button>
          <Button kind="primary" disabled={busy() === "page-client"}
            onClick={async () => {
              const page = pageFor();
              const r = await act("page-client",
                () => setGatePage(page.id, { client_id: pageClient() || null }), "Saved.");
              if (r) setPageFor(null);
            }}>
            Save
          </Button>
        </div>
      </Modal>
    </Show>
  );
}
