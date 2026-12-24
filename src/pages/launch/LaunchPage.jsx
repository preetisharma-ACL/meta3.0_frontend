import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createResource, createSignal } from "solid-js";
import { useNavigate, useSearchParams } from "@solidjs/router";
import { launchOptions, listLaunches, startCreatePage, startLaunch, STATUS_TONE } from "../../services/launch";
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Table, ago, currentRole, fmtInt, fmtRs, inputCls, useToast } from "../../components/crm/ui";
import { canChatOnCampaign, canLaunchByChat, isPilotClient } from "../../stores/currentUser";
import CreatePage from "./CreatePage";
import LaunchEditor from "./LaunchEditor";
import { PreviewBanner } from "./Prelaunch";
import MetaAssets from "./MetaAssets";
import Rejections from "./Rejections";
import Filter from "../../components/prerera/Filter";
import Label from "../../components/prerera/Label";
import { preReraOf } from "../../components/prerera/preReraLogic";
import { arrivedCode } from "../../components/audiences/pickerLogic";
import { TONE_CLASS, mineByDefault, rowName, rowOpens, showResults } from "../../utils/createCampaign";

// Campaigns ▸ Launch campaign. A CM builds a new Meta lead campaign here (client,
// project, budget, audience, Page and lead form, and the three ads), the platform
// names it in AAJneeti's style and creates it PAUSED in Meta, and a Tier 1 CM or an
// admin approves it in Inbox ▸ Approvals before it spends.
//
// With campaign chat switched on (B14) there is one way in: "Create new campaign", the form and
// Claude side by side (?create=<id>). Quick launch and the full form are one click away inside it
// ("Switch to classic form", ?launch=<id>). With the chat off this page is exactly as before.
export default function LaunchPage() {
  const [sp, setSp] = useSearchParams();
  // "Use in a new campaign" on an audience's page: ?audience=AUD-PLOT-014. It stays in the address until the client
  // and the project are chosen, and is filled in then.
  const audience = () => arrivedCode(sp.audience);
  const audienceUsed = () => setSp({ audience: undefined }, { replace: true });
  const back = () => setSp({ launch: undefined, view: undefined, create: undefined, audience: undefined });
  const open = (where) => setSp({ launch: where.launch, create: where.create, view: undefined });
  return (
    <Show when={sp.create && canLaunchByChat() ? sp.create : null} keyed fallback={
      <Show when={sp.launch} keyed fallback={
        <Show when={sp.view === "assets"} fallback={
          <Show when={sp.view === "rejections"} fallback={
            <LaunchList onOpen={open} onView={(v) => setSp({ view: v })} />
          }>
            <Rejections onBack={back} />
          </Show>
        }>
          <MetaAssets onBack={back} />
        </Show>
      }>
        {(id) => <LaunchEditor id={Number(id)} onBack={back} audience={audience()} onAudienceUsed={audienceUsed} onCreatePage={canLaunchByChat() ? (lid) => open({ create: lid }) : undefined} />}
      </Show>
    }>
      {(id) => <CreatePage id={Number(id)} onBack={back} audience={audience()} onAudienceUsed={audienceUsed} onClassic={(lid) => open({ launch: lid })} />}
    </Show>
  );
}

function LaunchList(props) {
  const [filter, setFilter] = createSignal("");
  // B14.4 "My campaigns": on for a campaign manager to start with.
  const [mine, setMine] = createSignal(mineByDefault(currentRole()));
  // The one pre-RERA filter: kept in the page address (?pre_rera=), the same on every list.
  const [sp] = useSearchParams();
  const [data] = createResource(() => [filter(), mine(), preReraOf(sp)], ([f, m, pre]) => listLaunches(f || undefined, m, pre));
  const [opts] = createResource(() => launchOptions());
  // Campaigns ▸ a client ▸ "+ Launch campaign for this client" arrives as ?client=<id>: the New
  // campaign box opens with that client already chosen.
  const [arrived] = useSearchParams();
  const preset = /^\d+$/.test(String(arrived.client ?? "")) ? String(arrived.client) : "";
  const mayStart = ["admin", "campaign_manager"].includes(currentRole());
  // "" closed · "full" · "quick" · "create" (B14, while the chat is on)
  const withAudience = arrivedCode(arrived.audience);
  const [open, setOpen] = createSignal((preset || withAudience) && mayStart ? (canLaunchByChat() ? "create" : "quick") : "");
  const navigate = useNavigate();
  const [client, setClient] = createSignal(preset);
  const [busy, setBusy] = createSignal(false);
  const toast = useToast();
  const canStart = () => ["admin", "campaign_manager"].includes(currentRole());

  const start = async () => {
    setBusy(true);
    try {
      if (open() === "create") {
        const r = await startCreatePage(Number(client()));
        props.onOpen({ create: r.data.id });
      } else {
        const r = await startLaunch(Number(client()), open() === "quick");
        props.onOpen({ launch: r.data.id });
      }
    } catch (e) {
      toast.show(e.message, "crimson");
    } finally {
      setBusy(false);
    }
  };

  // A live row opens Campaign Details; a draft of the Create page opens there again; the rest open the form.
  const openRow = (r) => {
    const to = rowOpens(r, canLaunchByChat());
    if (to.campaign) navigate(`/campaign/${to.campaign}`);
    else props.onOpen(to);
  };

  const FILTERS = [
    ["", "Open"], ["draft", "Drafts"], ["waiting_approval", "Waiting for approval"], ["live", "Live"],
    ["failed,rejected", "Needs a fix"],
  ];

  // B14.4: the last 7 days of a live campaign, from the numbers META already keeps (Meta sync).
  const res = (r) => r.results || null;
  const dash = () => <span class="text-[#c2c7d6]">—</span>;
  const resultCols = () => (!showResults(filter()) ? [] : [
    { key: "leads_7d", label: "Leads (7 days)", class: "tabular-nums", render: (r) => (
      <Show when={res(r)} fallback={dash()}>
        <Show when={!res(r).no_data} fallback={<span class="text-xs text-status-amber">No data yet. Check that Meta sync is running.</span>}>
          {fmtInt(res(r).leads_7d)}
        </Show>
      </Show>
    ) },
    { key: "cpl_7d", label: "CPL vs ideal", class: "tabular-nums", render: (r) => (
      <Show when={res(r) && !res(r).no_data} fallback={dash()}>
        <span class={`font-semibold ${TONE_CLASS[res(r).tone] || ""}`}>{res(r).cpl_7d ? fmtRs(res(r).cpl_7d) : "no lead yet"}</span>
        <Show when={res(r).ideal_cpl}><span class="text-xs text-brand-grey"> / {fmtRs(res(r).ideal_cpl)}</span></Show>
      </Show>
    ) },
    { key: "spend_7d", label: "Spend (7 days)", class: "tabular-nums", render: (r) => (
      <Show when={res(r) && !res(r).no_data} fallback={dash()}>{fmtRs(res(r).spend_7d)}</Show>
    ) },
    { key: "reach_7d", label: "Reach", class: "tabular-nums", render: (r) => (
      <Show when={res(r) && !res(r).no_data} fallback={dash()}>{fmtInt(res(r).reach_7d)}</Show>
    ) },
  ]);

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader
        title="Launch campaign"
        sub="Build a new Meta lead campaign here instead of Ads Manager. It is named for you, created paused in Meta, and starts spending only after a Tier 1 manager or an admin approves it in Inbox ▸ Approvals."
        actions={
          <Show when={canStart()}>
            <div class="flex flex-wrap gap-2">
              <Button onClick={() => props.onView("rejections")} title="Ads Meta turned down on live campaigns, and whether the client has been told.">Turned down by Meta</Button>
              <Button onClick={() => props.onView("assets")} title="The Page, ad account, lead form and Instagram account each client may be advertised on.">Approved Meta assets</Button>
              {/* With campaign chat switched on (the server says so in /auth/me) there is one button (B14):
                  "Create new campaign", the form and Claude side by side. Quick launch and the full form are
                  inside it ("Switch to classic form"). With the chat off the page is exactly as before: the
                  full form, and "New campaign", which opens Quick launch (Alok, 14 Dec 2026). */}
              <Show when={canLaunchByChat()} fallback={
                <>
                  <Button onClick={() => setOpen("full")} title="Set every field by hand: project, budget, audience and ads, with nothing suggested.">Full form</Button>
                  <Button kind="primary" onClick={() => setOpen("quick")} title="Give the Page, the form and the ad text. The audience and the CPL are suggested from the best past campaigns.">New campaign</Button>
                </>
              }>
                <Button kind="primary" onClick={() => setOpen("create")} title="The form and Claude side by side: type each part, describe it in words, or let Claude choose from past campaigns.">Create new campaign</Button>
              </Show>
            </div>
          </Show>
        }
      />
      {/* Fix 10: the one banner while Meta writes are off on the server */}
      <PreviewBanner options={opts()?.data} />
      <div class="flex flex-wrap items-center gap-2 mb-4">
        <For each={FILTERS}>
          {([k, label]) => (
            <button
              class={`px-3 py-1.5 rounded-full text-sm font-semibold border ${filter() === k ? "bg-brand-ink text-white border-brand-ink" : "bg-white dark:bg-gray-800 border-brand-line dark:border-gray-600 text-brand-mute"}`}
              onClick={() => setFilter(k)}
            >
              {label}
            </button>
          )}
        </For>
        <Filter />
        <label class="ml-auto inline-flex items-center gap-2 text-sm text-brand-mute dark:text-gray-300" title="Only the campaigns you started">
          <input type="checkbox" checked={mine()} onChange={(e) => setMine(e.currentTarget.checked)} />
          My campaigns
        </label>
      </div>
      <ErrorNote error={data.error} />
      <Card>
        <Show when={!data.loading || data()} fallback={<Loading />}>
          <Show when={data()?.data?.length} fallback={
            <Empty>
              {preReraOf(sp) ? "Nothing here with this pre-RERA filter. Choose All to see the rest, or press "
                : mine() ? "None of yours here. Untick “My campaigns” to see everyone's, or press " : "No campaigns here yet. Press "}
              “{canLaunchByChat() ? "Create new campaign" : "New campaign"}” to start one.
            </Empty>
          }>
            <Table
              onRow={openRow}
              rows={data().data}
              cols={[
                { key: "campaign_name", label: "Campaign", render: (r) => (
                  <span class={`font-semibold ${r.campaign_name ? "" : "text-brand-mute"}`}>
                    {rowName(r)}
                    <Show when={r.create_page}> <Badge tone="navy">With Claude</Badge></Show>
                    <Show when={r.quick && !r.create_page}> <Badge tone="navy">Quick</Badge></Show>
                    <Show when={r.pre_rera}> <Label preRera={r.pre_rera} /></Show>
                  </span>
                ) },
                { key: "client_name", label: "Client", render: (r) => (
                  <span>{r.client_name}<PilotBadge clientId={r.client_id} name={r.client_name} /></span>
                ) },
                { key: "daily_budget", label: "Per day", class: "tabular-nums", render: (r) => fmtRs(r.daily_budget) },
                { key: "status", label: "Status", render: (r) => (
                  <span class="inline-flex flex-wrap items-center gap-1.5">
                    <Badge tone={STATUS_TONE[r.status]}>{r.status_label}</Badge>
                    {/* B14.4: Claude reads a live campaign in its own chat (B13), on Campaign Details. */}
                    <Show when={canChatOnCampaign() && r.status === "live" && r.campaign_id}>
                      <button type="button"
                        class="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold text-purple-700 ring-1 ring-purple-200 hover:bg-purple-50"
                        title="Open Campaign Details with the chat, and ask Claude about this campaign"
                        onClick={(e) => { e.stopPropagation(); navigate(`/campaign/${r.campaign_id}?chat=1`); }}>Analyse</button>
                    </Show>
                  </span>
                ) },
                ...resultCols(),
                { key: "created_by", label: "By" },
                { key: "updated_at", label: "Updated", render: (r) => ago(r.updated_at) },
              ]}
            />
          </Show>
        </Show>
      </Card>
      <Modal open={!!open()} title={{ quick: canLaunchByChat() ? "Quick launch" : "New campaign", create: "Create new campaign" }[open()] || "Full form"} onClose={() => setOpen("")}>
        <Field label="Client">
          <select class={inputCls} value={client()} onChange={(e) => setClient(e.currentTarget.value)}>
            <option value="">Choose a client</option>
            <For each={opts()?.data?.clients || []}>{(c) => <option value={c.id}>{c.name}{isPilotClient({ clientId: c.id }) ? " · Pilot" : ""}</option>}</For>
          </select>
        </Field>
        <Show when={withAudience && opts()?.data?.audiences_on}>
          <p class="mb-3 text-[14px] text-brand-ink dark:text-gray-100"><b class="font-mono">{withAudience}</b> is filled in once you have chosen the project.</p>
        </Show>
        <p class="text-xs text-brand-mute mb-4">
          <Show when={open() === "create"} fallback={
            <Show when={open() === "quick"} fallback={"You can launch for the clients you manage. Next you choose the project, budget, audience and ads."}>
              You give the project, the Page, the lead form and the ad text. The audience and the CPL are suggested from the best past campaigns, and you can change both. You set the budget and upload the ads.
            </Show>
          }>
            Next: the form on the left and Claude on the right. For each part, type it, describe it in your words, or let Claude choose from past campaigns. You talk the plan through with Claude before anything is created. You set the budget and the ads, and a Tier 1 manager or an admin approves it.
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
