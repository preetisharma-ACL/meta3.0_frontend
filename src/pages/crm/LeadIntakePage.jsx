import PilotBadge from "../../components/common/PilotBadge";
import { Show, createResource, createSignal } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import FromHomeChip from "../../components/common/FromHomeChip";
import { createIntakeSource, intakeSources, updateIntakeSource } from "../../services/crm";
import { BASE_URL } from "../../api/api";
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Table, Tile, ago, fmtInt, inputCls } from "../../components/crm/ui";
import MetaDirectSection from "./MetaDirectSection";
import ClientPicker from "../../components/crm/ClientPicker";

// Setup ▸ Lead Intake (admin). Pabbly or Zapier now; Meta's own lead webhook after Meta app review.
export default function LeadIntakePage() {
  // ?page=<Meta Page id> (Home's "Fix ›" through /setup): the Page is in the Meta
  // section below; the chip says which one Home meant.
  const [sp, setSp] = useSearchParams();
  const [data, { refetch }] = createResource(() => intakeSources().then((r) => r.data));
  const [show, setShow] = createSignal(false);
  const [name, setName] = createSignal("");
  const [clientId, setClientId] = createSignal("");
  const [kind, setKind] = createSignal("pabbly");
  const [token, setToken] = createSignal(null);
  const [err, setErr] = createSignal(null);
  const url = (k = "pabbly") => `${BASE_URL}/crm/intake/${k === "zapier" ? "zapier" : "pabbly"}/`;
  const code = "bg-[#F1F4F9] dark:bg-gray-800 px-1 rounded";
  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="Lead Intake" sub="Where leads come in from. Each source has its own secret token. Leads are matched to a campaign by Meta campaign id."
        actions={<Button kind="primary" onClick={() => { setToken(null); setShow(true); }}>New source</Button>} />
      <ErrorNote error={data.error} />
      <Show when={sp.page}>
        <FromHomeChip label={`Page ${sp.page}, from Home: see the Meta section below`} onClear={() => setSp({ page: undefined })} />
      </Show>
      {/* Leads straight from Meta. Hides itself while the feature is switched off. */}
      <MetaDirectSection />
      <h2 class="text-lg font-semibold mb-3">Through Pabbly or Zapier</h2>
      <Show when={data()}>
        <div class="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
          <Tile label="Sources" value={data().sources.length} />
          <Tile label="Leads with no client match" value={fmtInt(data().unrouted_leads)} valueClass={data().unrouted_leads ? "text-[#990010]" : ""} />
          <Tile label="Meta lead webhook" value="Waiting" sub={data().meta_webhook} />
        </div>
        <Card class="p-4 mb-4 text-sm">
          <p class="font-semibold mb-1">Pabbly setup</p>
          <p>In Pabbly, add a step "API by Pabbly" → POST to <code class={code}>{url()}</code> with header
            <code class={code + " mx-1"}>X-Intake-Token: your token</code> and a JSON body with leadgen_id, full_name, phone_number,
            email, campaign_id, ad_id, adset_id, form_id, created_time and the form answers.</p>
          <p class="font-semibold mt-3 mb-1">Zapier setup</p>
          <p>Make a source of type Zapier here first. In the Zap, the trigger is "Facebook Lead Ads ▸ New Lead". The action is
            "Webhooks by Zapier ▸ POST" to <code class={code}>{url("zapier")}</code>, payload type json, with header
            <code class={code + " mx-1"}>X-Intake-Token: your token</code> and the same field names as Pabbly. Map Zapier's lead id to leadgen_id.</p>
          <p class="text-xs text-[#B07A14] mt-2">Use only one of Pabbly and Zapier for a lead form, so a lead is not sent twice.</p>
        </Card>
      </Show>
      <Card>
        <Show when={data()} fallback={<Loading />}>
          <Show when={data().sources.length} fallback={<Empty>No sources yet.</Empty>}>
            <Table rows={data().sources} cols={[
              { key: "name", label: "Source" },
              { key: "kind_label", label: "Comes through", render: (r) => r.kind_label ?? r.kind },
              { key: "client_name", label: "Fixed client", render: (r) => (
                <span>{r.client_name ?? "Matched by campaign"}<Show when={r.client_id}><PilotBadge clientId={r.client_id} /></Show></span>
              ) },
              { key: "token_hint", label: "Token ends" },
              { key: "received_count", label: "Received", render: (r) => fmtInt(r.received_count) },
              { key: "leads_24h", label: "Last 24 h" },
              { key: "rejected_count", label: "Rejected", render: (r) => <span title={r.last_error}>{r.rejected_count}</span> },
              { key: "last_received_at", label: "Last lead", render: (r) => ago(r.last_received_at) },
              { key: "is_active", label: "", render: (r) => (
                <div class="flex gap-2 items-center">
                  <Badge tone={r.is_active ? "green" : "slate"}>{r.is_active ? "On" : "Off"}</Badge>
                  <Button onClick={async () => { await updateIntakeSource(r.id, { is_active: !r.is_active }); refetch(); }}>{r.is_active ? "Turn off" : "Turn on"}</Button>
                  <Button onClick={async () => { const x = await updateIntakeSource(r.id, { rotate: true }); setToken(x.data.token); setShow(true); refetch(); }}>New token</Button>
                </div>
              ) },
            ]} />
          </Show>
        </Show>
      </Card>
      <Modal open={show()} title={token() ? "Copy this token now" : "New intake source"} onClose={() => setShow(false)}>
        <ErrorNote error={err()} />
        <Show when={!token()} fallback={
          <div>
            <p class="text-sm mb-2">It is shown only once. Paste it into the X-Intake-Token header of the Pabbly or Zapier step.</p>
            <code class="block break-all bg-[#F1F4F9] p-3 rounded-lg text-sm">{token()}</code>
            <div class="flex justify-end mt-3"><Button kind="primary" onClick={() => setShow(false)}>Done</Button></div>
          </div>
        }>
          <Field label="Leads come through">
            <select class={inputCls} value={kind()} onChange={(e) => setKind(e.currentTarget.value)}>
              <option value="pabbly">Pabbly Connect</option>
              <option value="zapier">Zapier</option>
            </select>
          </Field>
          <Field label={`Name (e.g. ${kind() === "zapier" ? "Zapier" : "Pabbly"} – all clients)`}><input class={inputCls} value={name()} onInput={(e) => setName(e.currentTarget.value)} /></Field>
          <Field label="Client (only if every lead from this source belongs to one client)">
            <ClientPicker value={clientId()} onChange={setClientId} placeholder="Matched by campaign" />
          </Field>
          <div class="flex justify-end gap-2">
            <Button onClick={() => setShow(false)}>Cancel</Button>
            <Button kind="primary" disabled={!name().trim()} onClick={async () => {
              setErr(null);
              try {
                const r = await createIntakeSource({ name: name(), kind: kind(), client_id: clientId() || null });
                setToken(r.data.token);
                setName(""); setClientId("");
                refetch();
              } catch (e) { setErr(e); }
            }}>Create</Button>
          </div>
        </Show>
      </Modal>
    </div>
  );
}
