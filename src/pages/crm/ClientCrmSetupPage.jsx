import { For, Show, createResource, createSignal } from "solid-js";
import { getCrmSettings, saveCrmSettings } from "../../services/crm";
import {
  newFeedbackKey, removeCrmEndpoint, removeStageMap, saveCrmEndpoint, saveStageMap, sendTestLead, stageMap,
  switchedOff,
} from "../../services/leadGate";
import {
  Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Table, currentRole, inputCls, useToast,
} from "../../components/crm/ui";
import ClientPicker from "../../components/crm/ClientPicker";

// Setup ▸ Where this client's leads go.
//
// Every lead arrives at META 3.0 first. This screen says what happens next: does the client work
// in our CRM, in their own, or both — and if their own, how the statuses come back to us.
//
// The rule the screen exists to enforce: a client whose leads go into their own CRM must send
// the statuses back, or we never learn whether a lead became a site visit or a wrong number, and
// every stage figure about them is guesswork. The server refuses to switch such a client on
// without a route; this screen says so before anybody gets that far.
//
// Who may change what is decided by the server and sent with the settings (`can_edit`): only
// AAJneeti admin changes where a client's leads go and the address they are posted to
// (`can_edit.delivery`, security review SEC-12); the client's campaign manager sets how the
// statuses come back and can send a test lead; only admin switches the paid add-ons and makes the
// key; a client login reads its own set-up and changes nothing here. The screen greys out what
// the server would refuse, so nobody meets a red box for pressing a button.

// The last value is what a MISSING key means. Everything a client gets as part of the service
// defaults on; an add-on that may be charged for separately defaults off, so nobody is opted in
// to something billable by a key nobody ever set.
const FEATURES = [
  ["broker_flag", "Possible-broker flag", "Flag numbers that look like brokers. The client's team decides.", true],
  ["client_crm_delivery", "Send leads to their CRM", "Turn off while their old Zap is still running, or they get each lead twice.", true],
  ["feedback_reminders", "Remind them when feedback is overdue", "A nudge every third day. Changes nothing else.", true],
  ["new_lead_alert", "Tell their team about each new lead", "A notification to the client's team when a lead arrives.", true],
  ["ai_rating", "AI lead rating", "Claude reads the form answers and tells the salesperson what to expect. Advice only, and an add-on: off unless it is turned on here.", false],
  ["broker_exclusion", "Keep known brokers out of their ads", "Upload the broker list to Meta and exclude it from new ad sets, so their budget stops reaching brokers. Needs their written agreement, so it is off until somebody turns it on.", false],
];

const day = (iso) => new Date(iso).toLocaleDateString("en-IN");

// The same choices in words for somebody who can read them and not change them.
const WORDS = {
  theirs: {
    dest: { meta3: "META 3.0", client_crm: "The client's own CRM", both: "META 3.0 and the client's own CRM" },
    route: { meta3: "In META 3.0", api: "The client's system sends them", upload: "The client uploads a file" },
  },
  yours: {
    dest: { meta3: "META 3.0", client_crm: "Your own CRM", both: "META 3.0 and your own CRM" },
    route: { meta3: "In META 3.0", api: "Your system sends them", upload: "You upload a file" },
  },
};
const SCHEDULE = { daily: "Every day", weekly: "Every week", monthly: "Every month" };

export default function ClientCrmSetupPage() {
  const isClient = ["client", "client_staff"].includes(currentRole());
  const words = isClient ? WORDS.yours : WORDS.theirs;
  const [clientId, setClientId] = createSignal("");
  // A client login is its own client. Staff see nothing until they choose one.
  const chosen = () => (isClient ? "self" : clientId() || null);
  const [data, { refetch }] = createResource(chosen, (who) =>
    getCrmSettings(who === "self" ? undefined : who).then((r) => r.data));
  const [err, setErr] = createSignal(null);
  const [busy, setBusy] = createSignal(false);
  const [key, setKey] = createSignal(null);
  const toast = useToast();

  // The settings on screen, or nothing. While another client is loading, the last client's
  // settings are still in hand; they are never shown under the new client's name, because a
  // switch pressed at that moment would be saved against the wrong client.
  const settings = () => {
    if (data.error) return null;
    const d = data();
    if (!d) return null;
    if (!isClient && String(d.client_id) !== String(clientId())) return null;
    return d;
  };

  // Endpoint form
  const [url, setUrl] = createSignal("");
  const [header, setHeader] = createSignal("Authorization");
  const [auth, setAuth] = createSignal("");
  const [secret, setSecret] = createSignal("");
  const [fieldMap, setFieldMap] = createSignal("");

  // Stage map: only people who may change the settings can read it.
  const [stages, { refetch: refetchStages }] = createResource(
    () => (settings()?.can_edit?.staff_settings && clientId() ? clientId() : null),
    (cid) => stageMap(cid).then((r) => r.data),
  );
  const stageRows = () => (stages.loading || stages.error ? null : stages());
  const [theirs, setTheirs] = createSignal("");
  const [ours, setOurs] = createSignal("");

  const run = async (fn, done) => {
    setErr(null);
    setBusy(true);
    try {
      await fn();
      await refetch();
      if (done) toast.show(done);
      return true;
    } catch (e) {
      setErr(e);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = (body) => run(() => saveCrmSettings({ client_id: clientId() || undefined, ...body }), "Saved.");

  // One of the three choices at the top. If the server refuses it, the box goes back to what is
  // really saved, so the screen never shows a choice that was not taken.
  const choose = (name) => async (e) => {
    const box = e.currentTarget;
    const saved = await save({ [name]: box.value });
    if (!saved) box.value = settings()?.[name] ?? box.value;
  };

  const testLead = async () => {
    setErr(null);
    setBusy(true);
    try {
      const r = await sendTestLead(clientId());
      toast.show(r.message || "Sent.", r.data?.ok ? "green" : "crimson");
    } catch (e) {
      // 409: sending is switched off on the server. Say so in words, not as a fault.
      toast.show(e?.message || "The test lead could not be sent.", "crimson");
    } finally {
      setBusy(false);
    }
  };

  const stageRun = async (fn) => {
    setErr(null);
    setBusy(true);
    try {
      await fn();
      await refetchStages();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <toast.View />
      <PageHeader
        title={isClient ? "Where your leads go" : "Where this client's leads go"}
        sub="All leads come into META 3.0 first. A client working in their own CRM has to send the statuses back, or we cannot tell a booking from a wrong number."
      />
      <ErrorNote error={err()} />
      <Show when={data.error && !switchedOff(data.error)}>
        <ErrorNote error={data.error} />
      </Show>

      <Show when={!isClient}>
        <Card class="p-4 mb-4">
          <Field label="Client">
            <ClientPicker class="max-w-md" value={clientId()} onChange={(v) => { setKey(null); setClientId(v); }} />
          </Field>
        </Card>
      </Show>

      <Show when={chosen()} fallback={<Card><Empty>Choose a client to see where their leads go.</Empty></Card>}>
        <Show when={settings()} fallback={<Show when={data.loading}><Loading /></Show>}>
          {(d) => {
            const can = () => d().can_edit || {};
            const staff = () => !!can().staff_settings;
            // Where the leads go and the address they are posted to: AAJneeti admin only.
            const delivery = () => !!can().delivery;
            const adminOnly = (k) => (d().admin_only_features || []).includes(k);
            return (
              <>
                <Show when={!staff()}>
                  <Card class="p-4 mb-4 border-l-4 border-[#8f96ad]">
                    <p class="text-sm">
                      {isClient
                        ? "AAJneeti sets this up for you. To change anything here, ask your account manager."
                        : "You can read this. Only AAJneeti admin or the client's campaign manager can change it."}
                    </p>
                  </Card>
                </Show>

                <Show when={d().activation_problem}>
                  <Card class="p-4 mb-4 border-l-4 border-[#B07A14]">
                    <p class="font-semibold text-[#B07A14]">This client cannot be switched on yet</p>
                    <p class="text-sm">{d().activation_problem}</p>
                  </Card>
                </Show>

                <Card class="p-4 mb-4">
                  <h2 class="font-semibold mb-3">Leads go to</h2>
                  <Show when={staff()} fallback={
                    <div class="grid md:grid-cols-3 gap-3 text-sm">
                      <div><p class="text-xs text-[#8f96ad]">Destination</p><p class="font-semibold">{words.dest[d().lead_destination] ?? d().lead_destination}</p></div>
                      <div><p class="text-xs text-[#8f96ad]">Statuses come back</p><p class="font-semibold">{words.route[d().feedback_route] ?? d().feedback_route}</p></div>
                      <div><p class="text-xs text-[#8f96ad]">How often</p><p class="font-semibold">{SCHEDULE[d().feedback_schedule] ?? d().feedback_schedule}</p></div>
                    </div>
                  }>
                    <div class="grid md:grid-cols-3 gap-3">
                      <Field label="Destination">
                        <select class={inputCls} disabled={busy() || !delivery()}
                          onChange={choose("lead_destination")}>
                          <For each={d().destination_choices}>
                            {(c) => <option value={c.value} selected={c.value === d().lead_destination}>{c.label}</option>}
                          </For>
                        </select>
                        <Show when={!delivery()}>
                          <p class="text-xs text-[#8f96ad] mt-1">Only AAJneeti admin can change this.</p>
                        </Show>
                      </Field>
                      <Field label="Statuses come back">
                        <select class={inputCls} disabled={busy()}
                          onChange={choose("feedback_route")}>
                          <For each={d().route_choices}>
                            {(c) => <option value={c.value} selected={c.value === d().feedback_route}>{c.label}</option>}
                          </For>
                        </select>
                      </Field>
                      <Field label="How often">
                        <select class={inputCls} disabled={busy()}
                          onChange={choose("feedback_schedule")}>
                          <For each={d().schedule_choices}>
                            {(c) => <option value={c.value} selected={c.value === d().feedback_schedule}>{c.label}</option>}
                          </For>
                        </select>
                      </Field>
                    </div>
                    <p class="text-xs text-[#8f96ad] mt-2">
                      Keep the destination on our CRM while their old Pabbly or Zapier workflow is still running,
                      or every lead reaches them twice.
                    </p>
                  </Show>
                  <div class="flex flex-wrap gap-3 mt-3 text-sm">
                    <span>Last statuses received: <b>{d().feedback_last_at ? day(d().feedback_last_at) : "never"}</b></span>
                    <Show when={d().feedback_overdue_since}>
                      <Badge tone="crimson">Overdue since {day(d().feedback_overdue_since)}</Badge>
                    </Show>
                  </div>
                </Card>

                <Show when={!isClient && d().feedback_route === "api"}>
                  <Card class="p-4 mb-4">
                    <h2 class="font-semibold mb-1">Their system's key</h2>
                    <p class="text-sm mb-2">
                      Their developers post to <code class="bg-[#F1F4F9] dark:bg-gray-800 px-1 rounded">/api/crm/feedback/status/</code>{" "}
                      with the header <code class="bg-[#F1F4F9] dark:bg-gray-800 px-1 rounded">X-Client-Key</code>.
                      Up to 500 rows a call: lead id or Meta lead id or phone, the status, and the date it happened.
                      At most 60 calls a minute.
                    </p>
                    <div class="flex items-center gap-3">
                      <span class="text-sm">
                        {d().feedback_api_key_hint ? `A key ending ${d().feedback_api_key_hint} is in use.` : "No key yet."}
                      </span>
                      <Show when={can().add_ons} fallback={<Badge tone="slate">Admin only</Badge>}>
                        <Button disabled={busy()}
                          onClick={() => run(async () => {
                            const r = await newFeedbackKey(clientId() || undefined);
                            setKey(r.data.key);
                          })}>
                          {d().feedback_api_key_hint ? "Replace the key" : "Create a key"}
                        </Button>
                      </Show>
                    </div>
                    <Show when={can().add_ons && d().feedback_api_key_hint}>
                      <p class="text-xs text-[#B07A14] mt-2">Replacing it stops the old key working immediately.</p>
                    </Show>
                  </Card>
                </Show>

                <Show when={!isClient && d().lead_destination !== "meta3"}>
                  <Card class="p-4 mb-4">
                    <h2 class="font-semibold mb-1">Where we post their leads</h2>
                    <p class="text-sm mb-3">
                      An https address of theirs. We sign every delivery with{" "}
                      <code class="bg-[#F1F4F9] dark:bg-gray-800 px-1 rounded">X-AAJ-Signature</code> so their system
                      can check it came from us. Addresses inside a private network are refused.
                    </p>
                    <Show when={d().endpoint} fallback={<p class="text-sm text-[#8f96ad] mb-3">No address saved yet.</p>}>
                      {(e) => (
                        <div class="text-sm mb-3 flex flex-wrap gap-3 items-center">
                          <Badge tone={e().is_active ? "green" : "slate"}>{e().is_active ? "On" : "Off"}</Badge>
                          <span class="break-all">{e().url}</span>
                          <Show when={e().last_ok_at}><span class="text-[#8f96ad]">Last accepted {day(e().last_ok_at)}</span></Show>
                          <Show when={e().last_error}><span class="text-[#990010]">{e().last_error}</span></Show>
                          <Show when={delivery()}>
                            <Button disabled={busy()} onClick={() => run(() => saveCrmEndpoint({
                              client_id: clientId() || undefined, url: e().url, is_active: !e().is_active,
                              auth_header_name: e().auth_header_name, field_map: e().field_map,
                            }))}>{e().is_active ? "Turn off" : "Turn on"}</Button>
                          </Show>
                          <Show when={staff()}>
                            <Button disabled={busy()} onClick={testLead}>Send test lead</Button>
                          </Show>
                          <Show when={delivery()}>
                            <Button kind="danger" disabled={busy()}
                              onClick={() => run(() => removeCrmEndpoint(clientId() || undefined), "Removed.")}>
                              Remove
                            </Button>
                          </Show>
                          <Show when={staff() && !e().has_signing_secret}>
                            <Badge tone="crimson">No signing secret: nothing is sent until one is added</Badge>
                          </Show>
                        </div>
                      )}
                    </Show>
                    <Show when={staff()}>
                      <p class="text-xs text-[#8f96ad] mb-3">
                        "Send test lead" posts one made-up lead, marked as a test, so their developer can check
                        the shape and the signature. It works only when sending leads to client CRMs is switched on.
                      </p>
                    </Show>
                    <Show when={staff() && !delivery()}>
                      <p class="text-xs text-[#8f96ad]">Only AAJneeti admin can change where this client's leads are posted.</p>
                    </Show>
                    <Show when={delivery()}>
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
                        <Field label={d().endpoint?.has_signing_secret
                          ? "Signing secret (stored encrypted; leave empty to keep the one saved)"
                          : "Signing secret (required, stored encrypted)"}>
                          <input class={inputCls} type="password" value={secret()} onInput={(e) => setSecret(e.currentTarget.value)} />
                        </Field>
                        <Field label='Their field names, if different (e.g. {"phone": "MobileNumber"})'>
                          <input class={inputCls} value={fieldMap()} onInput={(e) => setFieldMap(e.currentTarget.value)} />
                        </Field>
                      </div>
                      <div class="flex justify-end mt-2">
                        <Button kind="primary"
                          disabled={busy() || !url().trim() || (!d().endpoint?.has_signing_secret && !secret().trim())}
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
                          }, "Saved.")}>
                          Save endpoint
                        </Button>
                      </div>
                    </Show>
                  </Card>
                </Show>

                <Show when={staff()}>
                  <Card class="mb-4">
                    <div class="p-4 pb-2">
                      <h2 class="font-semibold mb-1">Their words for each stage</h2>
                      <p class="text-sm">
                        If their file or system says "Visit Done" and we call it "Site Visit Done", add it here.
                        A status we do not recognise is not applied, and the upload tells them which word it was.
                      </p>
                    </div>
                    <Show when={stageRows()} fallback={stages.loading ? <Loading /> : <ErrorNote error={stages.error} />}>
                      {(m) => (
                        <>
                          <Show when={m().rows.length} fallback={<Empty>No words added yet. Our own stage names always work.</Empty>}>
                            <Table rows={m().rows} cols={[
                              { key: "their_stage", label: "They say" },
                              { key: "our_label", label: "We call it" },
                              { key: "id", label: "", render: (r) => (
                                <Button disabled={busy()}
                                  onClick={() => stageRun(() => removeStageMap(clientId(), r.id))}>Remove</Button>
                              ) },
                            ]} />
                          </Show>
                          <div class="p-4 flex flex-wrap items-end gap-3 border-t border-[#E6E9F0] dark:border-gray-700">
                            <label class="block min-w-[220px]">
                              <span class="block text-xs font-semibold text-[#8f96ad] mb-1">They say</span>
                              <input class={inputCls} placeholder="visit done" value={theirs()}
                                onInput={(e) => setTheirs(e.currentTarget.value)} />
                            </label>
                            <label class="block min-w-[220px]">
                              <span class="block text-xs font-semibold text-[#8f96ad] mb-1">We call it</span>
                              <select class={inputCls} onChange={(e) => setOurs(e.currentTarget.value)}>
                                <option value="" selected={!ours()}>Choose a stage</option>
                                <For each={m().statuses ?? []}>
                                  {(s) => <option value={s.value} selected={s.value === ours()}>{s.label}</option>}
                                </For>
                              </select>
                            </label>
                            <Button kind="primary" disabled={busy() || !theirs().trim() || !ours()}
                              onClick={() => stageRun(async () => {
                                await saveStageMap({ client_id: clientId(), their_stage: theirs().trim(), our_status: ours() });
                                setTheirs(""); setOurs("");
                              })}>
                              Add
                            </Button>
                          </div>
                        </>
                      )}
                    </Show>
                  </Card>
                </Show>

                <Show when={!isClient}>
                  <Card class="p-4">
                    <h2 class="font-semibold mb-3">LeadsGate features</h2>
                    <For each={FEATURES}>
                      {([k, label, note, byDefault]) => {
                        const on = () => (d().leadsgate_features || {})[k] ?? byDefault;
                        const allowed = () => staff() && (!adminOnly(k) || can().add_ons);
                        return (
                          <div class="flex items-start justify-between gap-4 py-2 border-b last:border-0 border-[#E6E9F0] dark:border-gray-700">
                            <div>
                              <p class="text-sm font-semibold">
                                {label}
                                <Show when={adminOnly(k) && !can().add_ons}>
                                  <span class="ml-2 text-xs font-normal text-[#8f96ad]">Admin only</span>
                                </Show>
                              </p>
                              <p class="text-xs text-[#8f96ad]">{note}</p>
                            </div>
                            <Button kind={on() ? "green" : "ghost"} disabled={busy() || !allowed()}
                              onClick={() => save({ leadsgate_features: { [k]: !on() } })}>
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
                </Show>
              </>
            );
          }}
        </Show>
      </Show>

      <Modal open={!!key()} title="Copy this key now" onClose={() => setKey(null)}>
        <p class="text-sm mb-2">It is shown only once. Give it to their developers for the X-Client-Key header.</p>
        <code class="block break-all bg-[#F1F4F9] p-3 rounded-lg text-sm">{key()}</code>
        <div class="flex justify-end mt-3"><Button kind="primary" onClick={() => setKey(null)}>Done</Button></div>
      </Modal>
    </div>
  );
}
