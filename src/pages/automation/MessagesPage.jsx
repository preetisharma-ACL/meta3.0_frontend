import { For, Show, createResource, createSignal } from "solid-js";
import ClientPicker from "../../components/crm/ClientPicker";
import PilotBadge from "../../components/common/PilotBadge";
import { listMessages } from "../../services/growth";
import { Badge, Button, Card, Empty, ErrorNote, Loading, PageHeader, Table, fmtWhen, inputCls } from "../../components/crm/ui";

// Automation > Messages (Growth 3). Every message the system sent, or would have sent while
// sending is switched off: hot-lead alerts, site visit reminders, the test message, and from
// Growth 4 the weekly report, low-balance reminders and client health alerts. The last
// 500, newest first. AAJneeti admin only. The address comes masked from the server (98xxxxxx12,
// a***@x.com); a push never carries a lead's name.
const STATE_TONE = { sent: "green", dry_run: "navy", skipped: "slate", failed: "crimson", queued: "gold" };
const CHANNEL_LABEL = { push: "Push", email: "Email", whatsapp: "WhatsApp" };

function Switch(props) {
  return <Badge tone={props.on ? "green" : "slate"}>{props.label}: {props.on ? "on" : "off"}</Badge>;
}

export default function MessagesPage() {
  const [kind, setKind] = createSignal("");
  const [state, setState] = createSignal("");
  const [channel, setChannel] = createSignal("");
  const [client, setClient] = createSignal("");
  const [tick, setTick] = createSignal(0);
  const [open, setOpen] = createSignal(null);
  const params = () => ({ kind: kind(), state: state(), channel: channel(), client: client(), n: tick() });
  const [data] = createResource(params, ({ n, ...p }) => listMessages(p).then((r) => r.data));
  const sw = () => data()?.switches ?? {};

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="Messages"
        sub="Every alert and reminder the system sent, or would have sent while sending is off. The last 500, newest first. Addresses are shown masked."
        actions={<Button onClick={() => setTick(tick() + 1)}>Refresh</Button>} />
      <ErrorNote error={data.error} />
      <Show when={data()}>
        <div class="flex flex-wrap items-center gap-1.5 mb-4">
          <Switch label="Sending" on={sw().messaging_enabled} />
          <Switch label="Push" on={sw().push_enabled} />
          <Switch label="Email" on={sw().email_enabled} />
          <Badge tone={sw().whatsapp_provider ? "green" : "slate"}>
            WhatsApp: {sw().whatsapp_provider ? sw().whatsapp_provider : "no provider chosen"}
          </Badge>
          <Switch label="Hot-lead alerts" on={sw().speed_alerts_enabled} />
          <Switch label="Site visit reminders" on={sw().site_visit_reminders_enabled} />
          <Switch label="Weekly report" on={sw().weekly_report_enabled} />
          <Switch label="Low balance reminders" on={sw().low_balance_enabled} />
          <Switch label="Health alerts" on={sw().health_alerts_enabled} />
        </div>
        <Show when={!sw().messaging_enabled}>
          <p class="text-xs text-[#8f96ad] mb-4">
            Sending is off: each message is written here as "Not sent (sending is off)" and nothing leaves the server.
          </p>
        </Show>
      </Show>
      <div class="flex flex-wrap gap-2 mb-4">
        <select class={inputCls + " !w-auto"} value={kind()} onChange={(e) => setKind(e.currentTarget.value)}>
          <option value="">Every kind</option>
          <For each={data()?.kinds ?? []}>{(k) => <option value={k.key}>{k.label}</option>}</For>
        </select>
        <select class={inputCls + " !w-auto"} value={state()} onChange={(e) => setState(e.currentTarget.value)}>
          <option value="">Every result</option>
          <For each={data()?.states ?? []}>{(k) => <option value={k.key}>{k.label}</option>}</For>
        </select>
        <select class={inputCls + " !w-auto"} value={channel()} onChange={(e) => setChannel(e.currentTarget.value)}>
          <option value="">Every channel</option>
          <For each={data()?.channels ?? []}>{(k) => <option value={k.key}>{k.label}</option>}</For>
        </select>
        <ClientPicker class="!w-auto max-w-[240px]" value={client()} placeholder="Every client" onChange={setClient} />
      </div>
      <Card>
        <Show when={data()} fallback={<Show when={!data.error}><Loading /></Show>}>
          <Show when={data().items?.length} fallback={<Empty>No messages yet.</Empty>}>
            <Table rows={data().items} onRow={(m) => setOpen(open() === m.id ? null : m.id)} cols={[
              { key: "created_at", label: "When", render: (m) => <span class="whitespace-nowrap">{fmtWhen(m.created_at)}</span> },
              { key: "kind", label: "What", render: (m) => m.kind_label },
              { key: "channel", label: "How", render: (m) => CHANNEL_LABEL[m.channel] ?? m.channel },
              { key: "to", label: "To", render: (m) => (
                <div>
                  <span class="tabular-nums">{m.to || "—"}</span>
                  <Show when={m.user}><p class="text-xs text-[#5d6478]">{m.user.name}</p></Show>
                </div>) },
              { key: "client_name", label: "Client", render: (m) => (
                <span>{m.client_name ?? "—"}<Show when={m.client_id}><PilotBadge clientId={m.client_id} /></Show></span>) },
              { key: "state", label: "Result", render: (m) => (
                <div>
                  <Badge tone={STATE_TONE[m.state] ?? "slate"}>{m.state_label}</Badge>
                  <Show when={m.error}><p class="text-xs text-[#5d6478] mt-0.5 max-w-[240px]">{m.error}</p></Show>
                </div>) },
              { key: "body", label: "Message", render: (m) => (
                <div class="max-w-[420px]">
                  <Show when={m.subject}><p class="font-semibold truncate">{m.subject}</p></Show>
                  <p class={`text-xs text-[#5d6478] dark:text-gray-400 ${open() === m.id ? "whitespace-pre-wrap" : "truncate"}`}>{m.body}</p>
                </div>) },
            ]} />
          </Show>
        </Show>
      </Card>
    </div>
  );
}
