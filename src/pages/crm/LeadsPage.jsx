import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createEffect, createResource, createSignal, on } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import FromHomeChip from "../../components/common/FromHomeChip";
import { bulkAssign, crmMeta, downloadLeads, listLeads, listTeam } from "../../services/crm";
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorNote,
  Loading,
  PageHeader,
  Table,
  Tabs,
  ago,
  currentRole,
  inputCls,
  useToast,
} from "../../components/crm/ui";
import { AI_INTENTS, AI_TONE } from "../../services/leadGate";
import LeadDrawer from "./LeadDrawer";
import PreReraFilter from "../../components/prerera/Filter";
import PreReraLabel from "../../components/prerera/Label";
import LeadNote from "../../components/prerera/LeadNote";
import { preReraOf } from "../../components/prerera/preReraLogic";

// Leads ▸ All Leads. One page, three audiences:
//   AAJneeti staff (admin, coordination, managers incl. Tier 3): every lead in their scope, read only,
//     phone and email masked by the server. Tabs: All · Feedback pending · Not called · Follow-ups.
//   Client admin: their leads with full contact, assign to their sales staff.
//   Client sales staff: only the leads assigned to them ("My Leads").
//
// Pre-RERA: AAJneeti staff have the filter (?pre_rera= in the address, sent with the list and with
// the download) and the label on each lead. AAJneeti staff also have the note on the
// leads it is about: registration is awaited, no booking, no payment, who the developer is. The client's
// own team sees none of the three.
const STAFF_TABS = [
  { key: "all", label: "All" },
  { key: "feedback_pending", label: "Feedback pending" },
  { key: "not_called", label: "Not called" },
  { key: "follow_ups", label: "Follow-ups" },
  { key: "good", label: "Good leads" },
];
const CLIENT_TABS = [
  { key: "all", label: "All" },
  { key: "unassigned", label: "Unassigned" },
  { key: "not_called", label: "Not called" },
  { key: "follow_ups", label: "Follow-ups" },
  { key: "repeat", label: "Repeat enquiries" },
];
const STAFF_SALES_TABS = [
  { key: "all", label: "My leads" },
  { key: "not_called", label: "Not called" },
  { key: "follow_ups", label: "Follow-ups" },
];

export default function LeadsPage() {
  const role = currentRole();
  const isClient = role === "client";
  const isRep = role === "client_staff";
  const tabs = isClient ? CLIENT_TABS : isRep ? STAFF_SALES_TABS : STAFF_TABS;
  const [sp, setSp] = useSearchParams();
  // ?filter=hot_waiting (Home's "See leads ›", through /leads): the Not called tab, with
  // a chip saying why. The server's own list is the filter; nothing is recomputed here.
  const hotWaiting = () => sp.filter === "hot_waiting";
  const [tab, setTab] = createSignal(
    tabs.some((t) => t.key === sp.tab) ? sp.tab : hotWaiting() && tabs.some((t) => t.key === "not_called") ? "not_called" : "all",
  );
  const [q, setQ] = createSignal("");
  const [status, setStatus] = createSignal("");
  const [intent, setIntent] = createSignal("");
  const [page, setPage] = createSignal(1);
  // ?lead=<id> (the link in a hot-lead alert or on a site visit) opens that lead.
  const [open, setOpen] = createSignal(/^\d+$/.test(sp.lead ?? "") ? Number(sp.lead) : null);
  const [picked, setPicked] = createSignal(new Set());
  const [assignTo, setAssignTo] = createSignal("");
  const toast = useToast();

  const [meta] = createResource(() => crmMeta().then((r) => r.data));
  const [team] = createResource(() => (isClient ? listTeam().then((r) => r.data) : Promise.resolve([])));
  // Only staff send it: an old link with ?pre_rera= in it does nothing for a client login.
  const preRera = () => (isClient || isRep ? undefined : preReraOf(sp));
  const filters = () => ({ tab: tab(), q: q(), status: status(), ai_intent: intent(), pre_rera: preRera() });
  const params = () => ({ ...filters(), page: page() });
  const [data, { refetch }] = createResource(params, (p) => listLeads(p));
  createEffect(on([tab, q, status, intent, preRera], () => setPage(1), { defer: true }));

  const toggle = (id) => {
    const s = new Set(picked());
    s.has(id) ? s.delete(id) : s.add(id);
    setPicked(s);
  };

  const cols = () => [
    ...(isClient
      ? [{ key: "pick", label: "", render: (r) => (
          <input type="checkbox" checked={picked().has(r.id)} onClick={(e) => { e.stopPropagation(); toggle(r.id); }} />
        ) }]
      : []),
    { key: "name", label: "Lead", render: (r) => (
        <div>
          <p class="font-semibold">{r.name}</p>
          <p class="text-xs text-[#8f96ad] tabular-nums">{r.phone}</p>
        </div>
      ) },
    ...(isClient || isRep ? [] : [{ key: "client_name", label: "Client", render: (r) => (
      <span>{r.client_name ?? "—"}<Show when={r.client_id}><PilotBadge clientId={r.client_id} /></Show></span>
    ) }]),
    { key: "campaign_name", label: "Campaign", class: "max-w-[280px]", render: (r) => (
        <div class="min-w-0">
          <p class="truncate" title={r.campaign_name ?? undefined}>{r.campaign_name ?? "—"}</p>
          <PreReraLabel preRera={r.pre_rera} class="mt-1" />
          <LeadNote note={r.rera_note} compact class="mt-1" />
        </div>
      ) },
    { key: "status", label: "Status", render: (r) => (
        <div class="flex items-center gap-1">
          <Badge tone={r.is_good ? "green" : r.category === "junk" ? "crimson" : "navy"}>{r.display_status ?? r.status_label}</Badge>
          <Show when={r.broker}><Badge tone="gold" title={(r.broker.reasons || []).join(" ")}>Possible broker</Badge></Show>
        </div>
      ) },
    { key: "quality_score", label: "Quality", render: (r) => (
        <div class="flex items-center gap-1">
          <span>{r.quality_score == null ? "—" : r.quality_score}</span>
          <Show when={r.ai}>
            <Badge tone={AI_TONE[r.ai.intent] ?? "navy"}
              title={`AI suggestion, score ${r.ai.score ?? "—"}. Check before acting.`}>{r.ai.label}</Badge>
          </Show>
        </div>
      ) },
    { key: "first_called_at", label: "First call", render: (r) =>
        r.minutes_to_first_call != null ? `${r.minutes_to_first_call} min` : <span class="text-[#990010] font-semibold">Not called</span> },
    { key: "last_feedback_at", label: "Last update", render: (r) => ago(r.last_feedback_at) },
    ...(isRep ? [] : [{ key: "assigned_to", label: "With", render: (r) => r.assigned_to?.name ?? "—" }]),
    { key: "received_at", label: "Received", render: (r) => ago(r.received_at) },
  ];

  const title = isRep ? "My Leads" : "Leads";
  const sub = isClient || isRep
    ? "Tap a lead to call, log the outcome and set a follow-up."
    : "Every lead in your scope with the client's feedback. Phone and email are hidden for AAJneeti logins.";

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader
        title={title}
        sub={sub}
        actions={
          <Show when={["admin", "client"].includes(currentRole())}>
            <Button kind="ghost" onClick={async () => {
              try { await downloadLeads(filters()); }
              catch (e) { toast.show(e.message, "crimson"); }
            }}>Download (logged)</Button>
          </Show>
        }
      />
      <Tabs tabs={tabs} value={tab()} onChange={(k) => { setTab(k); setPicked(new Set()); }} />
      <Show when={hotWaiting()}>
        <FromHomeChip label="Hot leads not called yet, from Home" onClear={() => setSp({ filter: undefined, tab: undefined })} />
      </Show>
      <div class="flex flex-wrap gap-2 mb-3">
        <input class={inputCls + " !w-64"} placeholder={isClient || isRep ? "Search name or phone" : "Search name"}
          value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
        <select class={inputCls + " !w-52"} value={status()} onChange={(e) => setStatus(e.currentTarget.value)}>
          <option value="">Any status</option>
          <For each={meta()?.statuses ?? []}>{(s) => <option value={s.value}>{s.label}</option>}</For>
        </select>
        <Show when={intent() || (data()?.data ?? []).some((r) => r.ai)}>
          <select class={inputCls + " !w-52"} value={intent()} onChange={(e) => setIntent(e.currentTarget.value)}>
            <option value="">Any AI rating</option>
            <For each={AI_INTENTS}>{([k, label]) => <option value={k}>{label}</option>}</For>
          </select>
        </Show>
        <PreReraFilter />
        <Show when={isClient && picked().size > 0}>
          <select class={inputCls + " !w-52"} value={assignTo()} onChange={(e) => setAssignTo(e.currentTarget.value)}>
            <option value="">Assign to…</option>
            <For each={(team() ?? []).filter((t) => t.is_active)}>{(t) => <option value={t.user.id}>{t.user.name}</option>}</For>
          </select>
          <Button kind="primary" disabled={!assignTo()}
            onClick={async () => {
              try {
                const r = await bulkAssign([...picked()], Number(assignTo()));
                toast.show(r.message || "Assigned");
                setPicked(new Set());
                refetch();
              } catch (e) {
                toast.show(e.message, "crimson");
              }
            }}>
            Assign {picked().size}
          </Button>
        </Show>
      </div>
      <ErrorNote error={data.error} />
      <Card>
        <Show when={!data.loading || data()} fallback={<Loading />}>
          <Show when={data()?.data?.length} fallback={<Empty>No leads here.</Empty>}>
            <Table cols={cols()} rows={data().data} onRow={(r) => setOpen(r.id)} />
            <div class="flex items-center justify-between px-3 py-2 text-sm text-[#5d6478]">
              <span>{data().meta?.pagination?.total ?? 0} leads</span>
              <div class="flex gap-2">
                <Button disabled={!data().meta?.pagination?.has_prev} onClick={() => setPage(page() - 1)}>Previous</Button>
                <Button disabled={!data().meta?.pagination?.has_next} onClick={() => setPage(page() + 1)}>Next</Button>
              </div>
            </div>
          </Show>
        </Show>
      </Card>
      <LeadDrawer leadId={open()} meta={meta()} onClose={() => setOpen(null)} onChanged={refetch} />
      <toast.View />
    </div>
  );
}
