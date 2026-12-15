import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createResource, createSignal } from "solid-js";
import { A, useNavigate, useSearchParams } from "@solidjs/router";
import { launchOptions, listLaunches, startLaunch, STATUS_TONE } from "../../services/launch";
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Table, ago, currentRole, fmtRs, inputCls, useToast } from "../../components/crm/ui";
import { canChatOnCampaign, canLaunchByChat, isPilotClient } from "../../stores/currentUser";
import LaunchEditor from "./LaunchEditor";
import MetaAssets from "./MetaAssets";
import Rejections from "./Rejections";

// Campaigns ▸ Launch campaign. A CM builds a new Meta lead campaign here (client,
// project, budget, audience, Page and lead form, and the three ads), the platform
// names it in AAJneeti's style and creates it PAUSED in Meta, and a Tier 1 CM or an
// admin approves it in Inbox ▸ Approvals before it spends.
export default function LaunchPage() {
  const [sp, setSp] = useSearchParams();
  const back = () => setSp({ launch: undefined, view: undefined });
  return (
    <Show when={sp.launch} keyed fallback={
      <Show when={sp.view === "assets"} fallback={
        <Show when={sp.view === "rejections"} fallback={
          <LaunchList onOpen={(id) => setSp({ launch: id })} onView={(v) => setSp({ view: v })} />
        }>
          <Rejections onBack={back} />
        </Show>
      }>
        <MetaAssets onBack={back} />
      </Show>
    }>
      {(id) => <LaunchEditor id={Number(id)} onBack={() => setSp({ launch: undefined })} />}
    </Show>
  );
}

function LaunchList(props) {
  const [filter, setFilter] = createSignal("");
  const [data, { refetch }] = createResource(filter, (f) => listLaunches(f || undefined));
  const [opts] = createResource(() => launchOptions());
  // Campaigns ▸ a client ▸ "+ Launch campaign for this client" arrives as ?client=<id>: the New
  // campaign box opens with that client already chosen.
  const [arrived] = useSearchParams();
  const preset = /^\d+$/.test(String(arrived.client ?? "")) ? String(arrived.client) : "";
  const mayStart = ["admin", "campaign_manager"].includes(currentRole());
  const [open, setOpen] = createSignal(preset && mayStart ? "quick" : "");   // "" closed · "full" · "quick"
  const navigate = useNavigate();
  const [client, setClient] = createSignal(preset);
  const [busy, setBusy] = createSignal(false);
  const toast = useToast();
  const canStart = () => ["admin", "campaign_manager"].includes(currentRole());

  const start = async () => {
    setBusy(true);
    try {
      const r = await startLaunch(Number(client()), open() === "quick");
      props.onOpen(r.data.id);
    } catch (e) {
      toast.show(e.message, "crimson");
    } finally {
      setBusy(false);
    }
  };

  const FILTERS = [
    ["", "Open"], ["draft", "Drafts"], ["waiting_approval", "Waiting for approval"], ["live", "Live"],
    ["failed,rejected", "Needs a fix"],
  ];

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader
        title="Launch campaign"
        sub="Build a new Meta lead campaign here instead of Ads Manager. It is named for you, created paused in Meta, and starts spending only after a Tier 1 manager or an admin approves it in Inbox ▸ Approvals."
        actions={
          <Show when={canStart()}>
            <div class="flex flex-wrap gap-2">
              {/* Quick launch is the way in (Alok, 14 Dec 2026). "New campaign" — the button a
                  CM reaches for — opens the SHORT form, which suggests the audience and the CPL
                  from the best past campaigns. The full form is still one click away for a
                  campaign that needs every field set by hand, so nothing is taken away.
                  Secondary first, primary last, as everywhere else on this page. */}
              <Button onClick={() => props.onView("rejections")} title="Ads Meta turned down on live campaigns, and whether the client has been told.">Turned down by Meta</Button>
              <Button onClick={() => props.onView("assets")} title="The Page, ad account, lead form and Instagram account each client may be advertised on.">Approved Meta assets</Button>
              <Button onClick={() => setOpen("full")} title="Set every field by hand: project, budget, audience and ads, with nothing suggested.">Full form</Button>
              {/* With campaign chat switched on (the server says so in /auth/me) the main button is
                  "Launch by chat", Quick launch is second and the full form third. With it off the
                  page is exactly as before: "New campaign" opens Quick launch. */}
              <Show when={canLaunchByChat()} fallback={
                <Button kind="primary" onClick={() => setOpen("quick")} title="Give the Page, the form and the ad text. The audience and the CPL are suggested from the best past campaigns.">New campaign</Button>
              }>
                <Button onClick={() => setOpen("quick")} title="Give the Page, the form and the ad text. The audience and the CPL are suggested from the best past campaigns.">Quick launch</Button>
                <Button kind="primary" onClick={() => navigate("/campaigns/chat")} title="Tell Claude about the campaign in your own words. It fills the draft from the client's past campaigns and you check it.">Launch by chat</Button>
              </Show>
            </div>
          </Show>
        }
      />
      <Show when={opts() && !opts().data?.writes_enabled}>
        <div class="mb-4 rounded-lg border border-[#F2DFB6] bg-[#FBF3E2] px-4 py-3 text-sm text-[#7a5410]">
          Changes to Meta are switched off on this server (preview). You can build and check campaigns, but nothing is created in Meta until the switch is turned on.
        </div>
      </Show>
      <div class="flex flex-wrap gap-2 mb-4">
        <For each={FILTERS}>
          {([k, label]) => (
            <button
              class={`px-3 py-1.5 rounded-full text-sm font-semibold border ${filter() === k ? "bg-[#141826] text-white border-[#141826]" : "bg-white dark:bg-gray-800 border-[#e3e5ee] dark:border-gray-600 text-[#5d6478]"}`}
              onClick={() => setFilter(k)}
            >
              {label}
            </button>
          )}
        </For>
      </div>
      <ErrorNote error={data.error} />
      <Card>
        <Show when={!data.loading || data()} fallback={<Loading />}>
          <Show when={data()?.data?.length} fallback={<Empty>No campaigns here yet. Press “{canLaunchByChat() ? "Launch by chat" : "New campaign"}” to start one.</Empty>}>
            <Table
              onRow={(r) => props.onOpen(r.id)}
              rows={data().data}
              cols={[
                { key: "campaign_name", label: "Campaign", render: (r) => <span class="font-semibold">{r.campaign_name}<Show when={r.quick}> <Badge tone="navy">Quick</Badge></Show></span> },
                { key: "client_name", label: "Client", render: (r) => (
                  <span>{r.client_name}<PilotBadge clientId={r.client_id} name={r.client_name} /></span>
                ) },
                { key: "daily_budget", label: "Per day", class: "tabular-nums", render: (r) => fmtRs(r.daily_budget) },
                { key: "status", label: "Status", render: (r) => (
                  <span class="inline-flex flex-wrap items-center gap-1.5">
                    <Badge tone={STATUS_TONE[r.status]}>{r.status_label}</Badge>
                    {/* A live campaign's chat with Claude (B13), on the campaign's page. */}
                    <Show when={canChatOnCampaign() && r.status === "live" && r.campaign_id}>
                      <A class="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold text-purple-700 ring-1 ring-purple-200 hover:bg-purple-50"
                         href={`/campaign/${r.campaign_id}?chat=1`} title="Chat with Claude about this campaign"
                         onClick={(e) => e.stopPropagation()}>Chat</A>
                    </Show>
                  </span>
                ) },
                { key: "created_by", label: "By" },
                { key: "updated_at", label: "Updated", render: (r) => ago(r.updated_at) },
              ]}
            />
          </Show>
        </Show>
      </Card>
      <Modal open={!!open()} title={open() === "quick" ? (canLaunchByChat() ? "Quick launch" : "New campaign") : "Full form"} onClose={() => setOpen("")}>
        <Field label="Client">
          <select class={inputCls} value={client()} onChange={(e) => setClient(e.currentTarget.value)}>
            <option value="">Choose a client</option>
            <For each={opts()?.data?.clients || []}>{(c) => <option value={c.id}>{c.name}{isPilotClient({ clientId: c.id }) ? " · Pilot" : ""}</option>}</For>
          </select>
        </Field>
        <p class="text-xs text-[#5d6478] mb-4">
          <Show when={open() === "quick"} fallback={"You can launch for the clients you manage. Next you choose the project, budget, audience and ads."}>
            You give the project, the Page, the lead form and the ad text. The audience and the CPL are suggested from the best past campaigns, and you can change both. You set the budget and upload the ads.
          </Show>
        </p>
        <div class="flex justify-end gap-2">
          <Button onClick={() => setOpen("")}>Cancel</Button>
          <Button kind="primary" disabled={!client() || busy()} onClick={start}>Start</Button>
        </div>
      </Modal>
      <toast.View />
    </div>
  );
}
