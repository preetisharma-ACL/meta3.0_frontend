import { For, Show, createEffect, createResource, createSignal } from "solid-js";
import { A, useSearchParams } from "@solidjs/router";
import ClientPicker from "../../components/crm/ClientPicker";
import PilotBadge from "../../components/common/PilotBadge";
import { VisitActionDialog, VisitButtons } from "../../components/crm/SiteVisitDialogs";
import { getSiteVisit, listSiteVisits } from "../../services/crm";
import {
  Badge, Button, Card, DateRange, Empty, ErrorNote, Loading, Modal, PageHeader, Table, Tabs, Tile,
  currentRole, daysAgo, fmtWhen, inputCls, useToast,
} from "../../components/crm/ui";
import {
  REMINDER_LABELS, VISIT_STATUS, WHEN_TABS, countText, istToday, safeLink, showUpText, visitStatusLabel,
  visitTone, visitWhen,
} from "../../utils/speedVisits";

// Leads > Site visits (Growth 3). Every booked visit: today, tomorrow, this week, the ones still
// waiting for an answer, and those with no date yet. AAJneeti's staff read their clients'
// visits; a client admin works every visit of their own team; a client's salesperson sees and
// works only their own. A reminder's link lands here as ?visit=<id>.
const STAFF = ["admin", "coordination", "campaign_manager"];

export default function SiteVisitsPage() {
  const role = currentRole();
  const isStaff = STAFF.includes(role);
  const isRep = role === "client_staff";
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const [when, setWhen] = createSignal(WHEN_TABS.some((t) => t.key === sp.when) ? sp.when : "week");
  const [range, setRange] = createSignal({ start: daysAgo(30), end: istToday() });
  const [status, setStatus] = createSignal("");
  const [client, setClient] = createSignal("");
  const [person, setPerson] = createSignal("");
  const [project, setProject] = createSignal("");
  const [tick, setTick] = createSignal(0);
  const params = () => ({
    when: when(), status: status(), client: client(), salesperson: person(), project: project(), n: tick(),
    ...(when() === "range" ? { from: range().start, to: range().end } : {}),
  });
  const [data] = createResource(params, ({ n, ...p }) => listSiteVisits(p).then((r) => r.data));
  const reload = () => setTick(tick() + 1);

  // The filter lists stay put while a filter is on (the summary then has only the chosen one).
  const [projects, setProjects] = createSignal([]);
  const [people, setPeople] = createSignal([]);
  createEffect(() => {
    const d = data();
    if (!d) return;
    if (!project()) setProjects((d.summary?.projects ?? []).filter((p) => p.id));
    if (!person()) setPeople(d.team?.length > 1 ? d.team : (d.summary?.salespeople ?? []).filter((p) => p.id));
  });

  // One visit, opened from the list or from a reminder's link.
  const [openId, setOpenId] = createSignal(/^\d+$/.test(sp.visit ?? "") ? Number(sp.visit) : null);
  const [opened, { refetch: refetchOpened }] = createResource(openId, (id) => getSiteVisit(id).then((r) => r.data));
  const closeVisit = () => {
    setOpenId(null);
    if (sp.visit) setSp({ visit: undefined });
  };

  const [act, setAct] = createSignal(null);
  const onAction = (visit, action) => setAct({ visit, action });
  const afterSave = (d) => {
    setAct(null);
    toast.show(d?.new_visit ? `Saved. New visit: ${visitWhen(d.new_visit)}.` : "Saved.");
    reload();
    if (openId()) refetchOpened();
  };

  const c = () => data()?.counts ?? {};
  const sub = isStaff
    ? "Every site visit booked for the clients you look after. Read only: the client's own team records what happened."
    : isRep
      ? "Your site visits. After each one, mark it Done or No-show, so the lead moves on and nobody has to ask."
      : "Every site visit your team has booked. After each one, mark it Done or No-show, so the lead moves on and nobody has to ask.";

  const cols = () => [
    { key: "when", label: "When", render: (v) => (
      <div>
        <span class="whitespace-nowrap font-semibold">{visitWhen(v)}</span>
        <Show when={v.needs_outcome}>
          <div><Badge tone="gold">Did it happen?</Badge></div>
        </Show>
      </div>) },
    { key: "lead_name", label: "Lead", render: (v) => v.lead_name || "—" },
    { key: "project", label: "Project", render: (v) => v.project?.name ?? "—" },
    ...(isRep ? [] : [{ key: "salesperson", label: "Salesperson", render: (v) => v.salesperson?.name ?? "—" }]),
    ...(isStaff ? [{ key: "client_name", label: "Client", render: (v) => (
      <span>{v.client_name ?? "—"}<PilotBadge clientId={v.client_id} /></span>) }] : []),
    { key: "status", label: "Status", render: (v) => <Badge tone={visitTone(v.status)}>{visitStatusLabel(v.status)}</Badge> },
    ...(isStaff ? [] : [{ key: "actions", label: "", render: (v) => <VisitButtons visit={v} onAction={onAction} /> }]),
  ];
  const summaryCols = (first) => [
    { key: "name", label: first, render: (r) => r.name ?? "—" },
    { key: "scheduled", label: "Scheduled", class: "text-right tabular-nums" },
    { key: "done", label: "Done", class: "text-right tabular-nums" },
    { key: "no_show", label: "No-show", class: "text-right tabular-nums" },
    { key: "rescheduled", label: "Rescheduled", class: "text-right tabular-nums" },
    { key: "cancelled", label: "Cancelled", class: "text-right tabular-nums" },
    { key: "show_up_rate", label: "Show-up rate", class: "text-right tabular-nums", render: (r) => showUpText(r.done, r.no_show) },
  ];
  const tabs = () => WHEN_TABS.map((t) => ({
    ...t,
    count: t.key === "past" ? data()?.needs_outcome : t.key === "missing" ? data()?.date_missing : null,
  }));

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="Site visits" sub={sub}
        actions={
          <>
            <Show when={isStaff}>
              <ClientPicker class="!w-auto max-w-[240px]" value={client()} placeholder="All my clients"
                onChange={(v) => { setClient(v); setPerson(""); setProject(""); }} />
            </Show>
            <select class={inputCls + " !w-auto"} value={status()} onChange={(e) => setStatus(e.currentTarget.value)}>
              <option value="">Every status</option>
              <For each={Object.entries(VISIT_STATUS)}>{([k, s]) => <option value={k}>{s.label}</option>}</For>
            </select>
            <Show when={projects().length > 1 || project()}>
              <select class={inputCls + " !w-auto max-w-[200px]"} value={project()} onChange={(e) => setProject(e.currentTarget.value)}>
                <option value="">Every project</option>
                <For each={projects()}>{(p) => <option value={p.id}>{p.name}</option>}</For>
              </select>
            </Show>
            <Show when={!isRep && (people().length > 1 || person())}>
              <select class={inputCls + " !w-auto max-w-[200px]"} value={person()} onChange={(e) => setPerson(e.currentTarget.value)}>
                <option value="">Everyone</option>
                <For each={people()}>{(p) => <option value={p.id}>{p.name}</option>}</For>
              </select>
            </Show>
          </>
        } />

      <Tabs tabs={tabs()} value={when()} onChange={setWhen} />
      <Show when={when() === "range"}>
        <div class="mb-4">
          <DateRange start={range().start} end={range().end} onChange={(s, e) => setRange({ start: s, end: e })} />
        </div>
      </Show>
      <ErrorNote error={data.error} />
      <Show when={data()} fallback={<Show when={!data.error}><Loading /></Show>}>
        <Show when={!isStaff && data().needs_outcome > 0 && when() !== "past"}>
          <div class="mb-4 rounded-xl border border-[#E8C97A] bg-[#FBF3E2] dark:bg-amber-900/20 dark:border-amber-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <p class="text-sm text-[#5d6478] dark:text-gray-300">
              <b class="text-[#B07A14] dark:text-amber-300">{data().needs_outcome} {data().needs_outcome === 1 ? "visit is" : "visits are"} past</b>
              {" "}and still say Scheduled. Did they happen?
            </p>
            <Button class="!min-h-[32px] !text-xs" onClick={() => setWhen("past")}>Answer them</Button>
          </div>
        </Show>

        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-4">
          <Tile label="Scheduled" value={countText(c().scheduled ?? 0)} />
          <Tile label="Done" value={countText(c().done ?? 0)} />
          <Tile label="No-show" value={countText(c().no_show ?? 0)} />
          <Tile label="Show-up rate" value={showUpText(c().done, c().no_show)} sub="Done out of done and no-show" />
          <Tile label="Date missing" value={countText(c().date_missing ?? 0)} sub="Booked without a date" />
        </div>
        <p class="text-xs text-[#8f96ad] mb-4">
          {data().reminders?.enabled
            ? (data().reminders?.client_on === false
              ? "Reminders are not switched on for this client."
              : "Reminders go to the salesperson the day before at 6 pm and 2 hours before.")
            : "Reminders are switched off on this server for now."}
          {" "}
          {data().reminders?.whatsapp_provider ? "" : "The buyer's WhatsApp reminder waits until a WhatsApp provider is chosen."}
        </p>

        <Card class="mb-4">
          <Show when={data().items?.length} fallback={<Empty>{when() === "past" ? "Every past visit has an answer." : "No site visits here."}</Empty>}>
            <Table rows={data().items} cols={cols()} onRow={(v) => setOpenId(v.id)} />
          </Show>
          <Show when={data().truncated}>
            <p class="px-4 py-2 text-xs text-[#8f96ad]">Showing the first 500. Pick a shorter time to see the rest.</p>
          </Show>
        </Card>

        <Show when={(data().summary?.projects?.length ?? 0) > 0}>
          <div class="grid xl:grid-cols-2 gap-4">
            <Card>
              <h2 class="px-4 pt-4 text-sm font-bold text-[#141826] dark:text-gray-100">By project</h2>
              <Table rows={data().summary.projects} cols={summaryCols("Project")} />
            </Card>
            <Show when={!isRep}>
              <Card>
                <h2 class="px-4 pt-4 text-sm font-bold text-[#141826] dark:text-gray-100">By salesperson</h2>
                <Table rows={data().summary.salespeople} cols={summaryCols("Salesperson")} />
              </Card>
            </Show>
          </div>
        </Show>
      </Show>

      {/* One visit */}
      <Modal open={!!openId()} wide title="Site visit" onClose={closeVisit}>
        <ErrorNote error={opened.error} />
        <Show when={opened()} fallback={<Show when={!opened.error}><Loading /></Show>}>
          {(v) => (
            <div class="space-y-3 text-sm">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-base font-bold text-[#141826] dark:text-gray-50">{visitWhen(v())}</span>
                <Badge tone={visitTone(v().status)}>{visitStatusLabel(v().status)}</Badge>
                <Show when={v().needs_outcome}><Badge tone="gold">Did it happen?</Badge></Show>
              </div>
              <dl class="grid grid-cols-[130px_1fr] gap-x-3 gap-y-1.5">
                <dt class="text-[#8f96ad]">Lead</dt>
                <dd>
                  {v().lead_name || "—"} <span class="text-[#8f96ad]">({v().lead_status_label})</span>
                  {" "}<A class="text-[#990010] font-semibold" href={`/leads/all?lead=${v().lead_id}`}>Open the lead</A>
                </dd>
                <dt class="text-[#8f96ad]">Project</dt><dd>{v().project?.name ?? "—"}</dd>
                <dt class="text-[#8f96ad]">Salesperson</dt><dd>{v().salesperson?.name ?? "Not given yet"}</dd>
                <Show when={isStaff}>
                  <dt class="text-[#8f96ad]">Client</dt><dd>{v().client_name ?? "—"}<PilotBadge clientId={v().client_id} /></dd>
                </Show>
                <dt class="text-[#8f96ad]">Booked</dt><dd>{fmtWhen(v().created_at)} · {v().source_label}</dd>
                <Show when={safeLink(v().location_link)}>
                  <dt class="text-[#8f96ad]">Map</dt>
                  <dd><a class="text-[#990010] font-semibold break-all" href={safeLink(v().location_link)} target="_blank" rel="noopener noreferrer">{safeLink(v().location_link)}</a></dd>
                </Show>
                <Show when={v().outcome_at}>
                  <dt class="text-[#8f96ad]">Answered</dt>
                  <dd>{fmtWhen(v().outcome_at)}{v().outcome_by ? ` · ${v().outcome_by.name}` : ""}{v().outcome_note ? ` · ${v().outcome_note}` : ""}</dd>
                </Show>
                <Show when={Object.values(v().reminders ?? {}).some(Boolean)}>
                  <dt class="text-[#8f96ad]">Reminders</dt>
                  <dd>
                    <For each={Object.entries(v().reminders).filter(([, at]) => at)}>
                      {([k, at]) => <div>{REMINDER_LABELS[k] ?? k}: {fmtWhen(at)}</div>}
                    </For>
                  </dd>
                </Show>
              </dl>
              <div class="flex flex-wrap gap-2">
                <Show when={v().rescheduled_from_id}>
                  <Button class="!min-h-[32px] !text-xs" onClick={() => setOpenId(v().rescheduled_from_id)}>The visit before</Button>
                </Show>
                <Show when={v().rescheduled_to_id}>
                  <Button class="!min-h-[32px] !text-xs" onClick={() => setOpenId(v().rescheduled_to_id)}>The new visit</Button>
                </Show>
              </div>
              <Show when={!isStaff}>
                <VisitButtons visit={v()} onAction={onAction} />
              </Show>
              <Show when={isStaff}>
                <p class="text-xs text-[#8f96ad]">Read only: the client's own team records what happened.</p>
              </Show>
            </div>
          )}
        </Show>
      </Modal>

      <VisitActionDialog visit={act()?.visit} action={act()?.action} team={data()?.team}
        onClose={() => setAct(null)} onSaved={afterSave} />
      <toast.View />
    </div>
  );
}
