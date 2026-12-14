import { For, Show, createResource, createSignal } from "solid-js";
import { getCrmSettings, saveCrmSettings } from "../../services/crm";
import { newFeedbackKey, removeCrmEndpoint, saveCrmEndpoint, switchedOff } from "../../services/leadGate";
import { Badge, Button, Card, ErrorNote, Field, Loading, Modal, PageHeader, inputCls } from "../../components/crm/ui";

// Setup ▸ Where this client's leads go.
//
// Every lead arrives at META 3.0 first. This screen says what happens next: does the client work
// in our CRM, in their own, or both — and if their own, how the statuses come back to us.
//
// The rule the screen exists to enforce: a client whose leads go into their own CRM must send
// the statuses back, or we never learn whether a lead became a site visit or a wrong number, and
// every stage figure about them is guesswork. The server refuses to switch such a client on
// without a route; this screen says so before anybody gets that far.

// The last value is what a MISSING key means. Everything a client gets as part of the service
// defaults on; an add-on that may be charged for separately defaults off, so nobody is opted in
// to something billable by a key nobody ever set.
const FEATURES = [
  ["broker_flag", "Possible-broker flag", "Flag numbers that look like brokers. The client's team decides.", true],
  ["client_crm_delivery", "Send leads to their CRM", "Turn off while their old Zap is still running, or they get each lead twice.", true],
  ["feedback_reminders", "Remind them when feedback is overdue", "A nudge every third day. Changes nothing else.", true],
  ["ai_rating", "AI lead rating", "Claude reads the form answers and tells the salesperson what to expect. Advice only, and an add-on: off unless it is turned on here.", false],
  ["broker_exclusion", "Keep known brokers out of their ads", "Upload the broker list to Meta and exclude it from new ad sets, so their budget stops reaching brokers. Needs their written agreement, so it is off until somebody turns it on.", false],
];

export default function ClientCrmSetupPage() {
  const [clientId, setClientId] = createSignal("");
  const [data, { refetch }] = createResource(
    () => clientId() || "self",
    () => getCrmSettings(clientId() || undefined).then((r) => r.data),
  );
  const [err, setErr] = createSignal(null);
  const [busy, setBusy] = createSignal(false);
  const [key, setKey] = createSignal(null);

  // Endpoint form
  const [url, setUrl] = createSignal("");
  const [header, setHeader] = createSignal("Authorization");
  const [auth, setAuth] = createSignal("");
  const [secret, setSecret] = createSignal("");
  const [fieldMap, setFieldMap] = createSignal("");

  const run = async (fn) => {
    setErr(null);
    setBusy(true);
    try {
      await fn();
      await refetch();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  const save = (body) => run(() => saveCrmSettings({ client_id: clientId() || undefined, ...body }));

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader
        title="Where this client's leads go"
        sub="All leads come into META 3.0 first. A client working in their own CRM has to send the statuses back, or we cannot tell a booking from a wrong number."
      />
      <ErrorNote error={err()} />
      <Show when={!data.error || !switchedOff(data.error)} fallback={null}>
        <ErrorNote error={data.error} />
      </Show>

      <Card class="p-4 mb-4">
        <Field label="Client id (leave empty if you are the client)">
          <input class={inputCls} value={clientId()} onInput={(e) => setClientId(e.currentTarget.value.trim())} />
        </Field>
      </Card>

      <Show when={data()} fallback={<Loading />}>
        {(d) => (
          <>
            <Show when={d().activation_problem}>
              <Card class="p-4 mb-4 border-l-4 border-[#B07A14]">
                <p class="font-semibold text-[#B07A14]">This client cannot be switched on yet</p>
                <p class="text-sm">{d().activation_problem}</p>
              </Card>
            </Show>

            <Card class="p-4 mb-4">
              <h2 class="font-semibold mb-3">Leads go to</h2>
              <div class="grid md:grid-cols-3 gap-3">
                <Field label="Destination">
                  <select class={inputCls} value={d().lead_destination} disabled={busy()}
                    onChange={(e) => save({ lead_destination: e.currentTarget.value })}>
                    <For each={d().destination_choices}>{(c) => <option value={c.value}>{c.label}</option>}</For>
                  </select>
                </Field>
                <Field label="Statuses come back">
                  <select class={inputCls} value={d().feedback_route} disabled={busy()}
                    onChange={(e) => save({ feedback_route: e.currentTarget.value })}>
                    <For each={d().route_choices}>{(c) => <option value={c.value}>{c.label}</option>}</For>
                  </select>
                </Field>
                <Field label="How often">
                  <select class={inputCls} value={d().feedback_schedule} disabled={busy()}
                    onChange={(e) => save({ feedback_schedule: e.currentTarget.value })}>
                    <For each={d().schedule_choices}>{(c) => <option value={c.value}>{c.label}</option>}</For>
                  </select>
                </Field>
              </div>
              <p class="text-xs text-[#8f96ad] mt-2">
                Keep the destination on our CRM while their old Pabbly or Zapier workflow is still running,
                or every lead reaches them twice.
              </p>
              <div class="flex flex-wrap gap-3 mt-3 text-sm">
                <span>Last statuses from them: <b>{d().feedback_last_at ? new Date(d().feedback_last_at).toLocaleDateString("en-IN") : "never"}</b></span>
                <Show when={d().feedback_overdue_since}>
                  <Badge tone="crimson">Overdue since {new Date(d().feedback_overdue_since).toLocaleDateString("en-IN")}</Badge>
                </Show>
              </div>
            </Card>

            <Show when={d().feedback_route === "api"}>
              <Card class="p-4 mb-4">
                <h2 class="font-semibold mb-1">Their system's key</h2>
                <p class="text-sm mb-2">
                  Their developers post to <code class="bg-[#F1F4F9] dark:bg-gray-800 px-1 rounded">/api/crm/feedback/status/</code>{" "}
                  with the header <code class="bg-[#F1F4F9] dark:bg-gray-800 px-1 rounded">X-Client-Key</code>.
                  Up to 500 rows a call: lead id or Meta lead id or phone, the status, and the date it happened.
                </p>
                <div class="flex items-center gap-3">
                  <span class="text-sm">
                    {d().feedback_api_key_hint ? `A key ending ${d().feedback_api_key_hint} is in use.` : "No key yet."}
                  </span>
                  <Button disabled={busy()}
                    onClick={() => run(async () => {
                      const r = await newFeedbackKey(clientId() || undefined);
                      setKey(r.data.key);
                    })}>
                    {d().feedback_api_key_hint ? "Replace the key" : "Create a key"}
                  </Button>
                </div>
                <Show when={d().feedback_api_key_hint}>
                  <p class="text-xs text-[#B07A14] mt-2">Replacing it stops the old key working immediately.</p>
                </Show>
              </Card>
            </Show>

            <Show when={d().lead_destination !== "meta3"}>
              <Card class="p-4 mb-4">
                <h2 class="font-semibold mb-1">Where we post their leads</h2>
                <p class="text-sm mb-3">
                  An https address of theirs. We sign every delivery with{" "}
                  <code class="bg-[#F1F4F9] dark:bg-gray-800 px-1 rounded">X-AAJ-Signature</code> so their system
                  can check it came from us. Addresses inside a private network are refused.
                </p>
                <Show when={d().endpoint}>
                  {(e) => (
                    <div class="text-sm mb-3 flex flex-wrap gap-3 items-center">
                      <Badge tone={e().is_active ? "green" : "slate"}>{e().is_active ? "On" : "Off"}</Badge>
                      <span class="break-all">{e().url}</span>
                      <Show when={e().last_error}><span class="text-[#990010]">{e().last_error}</span></Show>
                      <Button disabled={busy()} onClick={() => run(() => saveCrmEndpoint({
                        client_id: clientId() || undefined, url: e().url, is_active: !e().is_active,
                      }))}>{e().is_active ? "Turn off" : "Turn on"}</Button>
                      <Button disabled={busy()} onClick={() => run(() => removeCrmEndpoint(clientId() || undefined))}>
                        Remove
                      </Button>
                    </div>
                  )}
                </Show>
                <div class="grid md:grid-cols-2 gap-3">
                  <Field label="Their URL (https only)">
                    <input class={inputCls} placeholder="https://their-crm.example.com/leads" value={url()}
                      onInput={(e) => setUrl(e.currentTarget.value)} />
                  </Field>
                  <Field label="Auth header name">
                    <input class={inputCls} value={header()} onInput={(e) => setHeader(e.currentTarget.value)} />
                  </Field>
                  <Field label="Auth value (stored encrypted, never shown again)">
                    <input class={inputCls} type="password" value={auth()} onInput={(e) => setAuth(e.currentTarget.value)} />
                  </Field>
                  <Field label="Signing secret (stored encrypted)">
                    <input class={inputCls} type="password" value={secret()} onInput={(e) => setSecret(e.currentTarget.value)} />
                  </Field>
                  <Field label='Their field names, if different (e.g. {"phone": "MobileNumber"})'>
                    <input class={inputCls} value={fieldMap()} onInput={(e) => setFieldMap(e.currentTarget.value)} />
                  </Field>
                </div>
                <div class="flex justify-end mt-2">
                  <Button kind="primary" disabled={busy() || !url().trim()}
                    onClick={() => run(async () => {
                      let map = {};
                      if (fieldMap().trim()) {
                        try {
                          map = JSON.parse(fieldMap());
                        } catch {
                          throw new Error('The field names must look like {"phone": "MobileNumber"}.');
                        }
                      }
                      await saveCrmEndpoint({
                        client_id: clientId() || undefined,
                        url: url().trim(),
                        auth_header_name: header(),
                        auth_value: auth() || undefined,
                        signing_secret: secret() || undefined,
                        field_map: map,
                        is_active: true,
                      });
                      setAuth(""); setSecret("");
                    })}>
                    Save endpoint
                  </Button>
                </div>
              </Card>
            </Show>

            <Card class="p-4">
              <h2 class="font-semibold mb-3">Features for this client</h2>
              <For each={FEATURES}>
                {([k, label, note, byDefault]) => {
                  const on = () => (d().leadsgate_features || {})[k] ?? byDefault;
                  return (
                    <div class="flex items-start justify-between gap-4 py-2 border-b last:border-0 border-[#E6E9F0] dark:border-gray-700">
                      <div>
                        <p class="text-sm font-semibold">{label}</p>
                        <p class="text-xs text-[#8f96ad]">{note}</p>
                      </div>
                      <Button disabled={busy()}
                        onClick={() => save({ leadsgate_features: { ...(d().leadsgate_features || {}), [k]: !on() } })}>
                        {on() ? "On" : "Off"}
                      </Button>
                    </div>
                  );
                }}
              </For>
              <p class="text-xs text-[#8f96ad] mt-3">
                A feature runs only if AAJneeti has it switched on as well. Turning it on here cannot turn it
                on for the whole system.
              </p>
            </Card>
          </>
        )}
      </Show>

      <Modal open={!!key()} title="Copy this key now" onClose={() => setKey(null)}>
        <p class="text-sm mb-2">It is shown only once. Give it to their developers for the X-Client-Key header.</p>
        <code class="block break-all bg-[#F1F4F9] p-3 rounded-lg text-sm">{key()}</code>
        <div class="flex justify-end mt-3"><Button kind="primary" onClick={() => setKey(null)}>Done</Button></div>
      </Modal>
    </div>
  );
}
