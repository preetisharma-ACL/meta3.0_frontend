import { For, Show, createResource, createSignal } from "solid-js";
import ClientPicker from "../../components/crm/ClientPicker";
import PilotBadge from "../../components/common/PilotBadge";
import { saveSpeedHours, speedReport } from "../../services/crm";
import {
  Badge, Button, Card, DateRange, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Table, Tile,
  currentRole, daysAgo, inputCls, isoDay, useToast,
} from "../../components/crm/ui";
import {
  compareText, dayText, helpLine, hoursLine, minutesText, neverSub, pctText, tileText, tooEarlyNote, withinSub,
} from "../../utils/speedVisits";

// Leads > Speed to lead (Growth 3). How fast a new lead gets its first contact, counted in the
// client's working hours, India time. Staff see the clients they look after; a client admin sees
// their own team. Shown to a client as help, not blame. Read only, except the working hours
// (admin, the client's CM and the client admin). Numbers come from GET /api/crm/speed/.
const STAFF = ["admin", "coordination", "campaign_manager"];

export default function SpeedToLeadPage() {
  const role = currentRole();
  const isStaff = STAFF.includes(role);
  const toast = useToast();
  const [range, setRange] = createSignal({ start: daysAgo(27), end: isoDay(new Date()) });
  const [client, setClient] = createSignal("");
  const [force, setForce] = createSignal(0);
  let forced = 0;
  const params = () => ({ from: range().start, to: range().end, client: client(), force: force() });
  const [data] = createResource(params, (p) => {
    const fresh = p.force !== forced;       // "Refresh" works the figures out again, once
    forced = p.force;
    return speedReport({ from: p.from, to: p.to, client: p.client, refresh: fresh ? 1 : undefined }).then((r) => r.data);
  });

  const [editing, setEditing] = createSignal(false);
  const [form, setForm] = createSignal({});
  const [saving, setSaving] = createSignal(false);
  const [saveErr, setSaveErr] = createSignal(null);
  const openHours = () => {
    const h = data()?.hours ?? {};
    setForm({ start: h.start, end: h.end, days: h.days, hot_minutes: h.hot_minutes, normal_minutes: h.normal_minutes });
    setSaveErr(null);
    setEditing(true);
  };
  const saveHours = async () => {
    setSaving(true);
    setSaveErr(null);
    try {
      await saveSpeedHours(isStaff ? client() : undefined, form());
      setEditing(false);
      toast.show("Working hours saved.");
      setForce(force() + 1);
    } catch (e) {
      setSaveErr(e);
    } finally {
      setSaving(false);
    }
  };

  const t = () => data()?.tiles;
  const many = () => isStaff && !client();
  const off = (row) => row?.available === false;
  const sub = isStaff
    ? "How fast each client's team makes the first call to a new lead, in their working hours (India time). Leads called within 15 minutes turn into site visits far more often."
    : "How fast your team makes the first call to a new lead, in your working hours. Leads called within 15 minutes turn into site visits far more often, so this page is here to help your team, not to judge it.";

  const clientCell = (r) => (
    <span>{r.client_name ?? "—"}<PilotBadge clientId={r.client_id} /></span>
  );
  const personCols = () => [
    { key: "name", label: "Salesperson", render: (r) => r.name ?? "—" },
    ...(many() ? [{ key: "client_name", label: "Client", render: clientCell }] : []),
    { key: "leads", label: "Leads", class: "text-right tabular-nums" },
    { key: "median_minutes", label: "Typical first call", class: "text-right",
      render: (r) => tileText(r, "median_minutes", "minutes") },
    { key: "within_5_pct", label: "In 5 min", class: "text-right", render: (r) => tileText(r, "within_5_pct") },
    { key: "within_15_pct", label: "In 15 min", class: "text-right", render: (r) => tileText(r, "within_15_pct") },
    { key: "within_60_pct", label: "In 1 hour", class: "text-right", render: (r) => tileText(r, "within_60_pct") },
    { key: "never_contacted_24h_pct", label: "Not called in 24 h", class: "text-right",
      render: (r) => tileText(r, "never_contacted_24h_pct") },
  ];
  const clientCols = [
    { key: "client_name", label: "Client", render: clientCell },
    { key: "leads", label: "Leads", class: "text-right tabular-nums" },
    { key: "median_minutes", label: "Typical first call", class: "text-right",
      render: (r) => tileText(r, "median_minutes", "minutes") },
    { key: "within_15_pct", label: "In 15 min", class: "text-right", render: (r) => tileText(r, "within_15_pct") },
    { key: "never_contacted_24h_pct", label: "Not called in 24 h", class: "text-right",
      render: (r) => tileText(r, "never_contacted_24h_pct") },
  ];

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="Speed to lead" sub={sub}
        actions={
          <>
            <Show when={isStaff}>
              <ClientPicker class="!w-auto max-w-[240px]" value={client()} placeholder="All my clients" onChange={setClient} />
            </Show>
            <DateRange start={range().start} end={range().end} onChange={(s, e) => setRange({ start: s, end: e })} />
            <Button onClick={() => setForce(force() + 1)} title="Work the figures out again now">Refresh</Button>
          </>
        } />
      <ErrorNote error={data.error} />
      <Show when={data()} fallback={<Show when={!data.error}><Loading /></Show>}>
        <Show when={off(t())}>
          <div class="mb-4 rounded-xl border border-[#E8C97A] bg-[#FBF3E2] dark:bg-amber-900/20 dark:border-amber-800 px-4 py-3">
            <p class="text-sm font-semibold text-[#B07A14] dark:text-amber-300">Not available</p>
            <p class="text-sm text-[#5d6478] dark:text-gray-300 mt-0.5">{t().reason}</p>
          </div>
        </Show>
        <Show when={many() && data().not_available_clients?.length}>
          <p class="mb-3 text-xs text-[#8f96ad]">
            Not available (their leads go to their own CRM and no call times come back): {data().not_available_clients.join(", ")}. They are left out of the figures, never counted as 0.
          </p>
        </Show>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <Tile label="Typical time to first call" value={tileText(t(), "median_minutes", "minutes")}
            sub={off(t()) ? "" : `${t()?.contacted ?? 0} of ${t()?.measured ?? 0} leads contacted`} />
          <Tile label="Called within 15 minutes" value={tileText(t(), "within_15_pct")} sub={withinSub(t(), 15)}
            valueClass={(t()?.within_15_pct ?? 0) >= 70 ? "text-[#15966A]" : undefined} />
          <Tile label="Not called after 24 hours" value={tileText(t(), "never_contacted_24h_pct")} sub={neverSub(t())}
            valueClass={(t()?.never_contacted_24h_pct ?? 0) >= 20 ? "text-[#990010] dark:text-red-300" : undefined} />
          <Tile label="New leads" value={tileText({ ...t(), available: true }, "leads", "count")}
            sub={`${t()?.assigned ?? 0} given to a salesperson`} />
        </div>
        <p class="text-sm text-[#5d6478] dark:text-gray-400 mb-1">{helpLine(t())}</p>
        <div class="flex flex-wrap items-center gap-2 mb-5">
          <p class="text-xs text-[#8f96ad]">
            {many()
              ? "Each client's own working hours count (India time). A lead that comes in outside them is counted from the next start."
              : hoursLine(data().hours)}
          </p>
          <Show when={data().can_edit_hours}>
            <Button class="!min-h-[30px] !px-2.5 !text-xs" onClick={openHours}>Change working hours</Button>
          </Show>
          <Show when={isStaff}>
            <Badge tone={data().alerts?.enabled ? "green" : "slate"}>
              Hot-lead alerts {data().alerts?.enabled ? "on" : "off"} on this server
            </Badge>
          </Show>
          <Show when={!isStaff && data().alerts?.enabled && data().alerts?.client_on}>
            <Badge tone="green">Hot-lead alerts on for your team</Badge>
          </Show>
        </div>

        <div class="grid lg:grid-cols-2 gap-4 mb-4">
          <Card class="p-4">
            <h2 class="text-sm font-bold text-[#141826] dark:text-gray-100 mb-1">Called within 15 minutes, or later</h2>
            <p class="text-xs text-[#8f96ad] mb-3">Of the leads that were called: how many qualified, and how many reached a site visit.</p>
            <Show when={!data().comparison?.too_early}
              fallback={<p class="text-sm text-[#5d6478] dark:text-gray-400">{tooEarlyNote(data().comparison)}</p>}>
              <table class="w-full text-sm">
                <thead>
                  <tr class="text-left text-[11.5px] uppercase tracking-wide text-[#8f96ad]">
                    <th class="py-1.5" />
                    <th class="py-1.5 text-right">Leads</th>
                    <th class="py-1.5 text-right">Qualified</th>
                    <th class="py-1.5 text-right">Site visit</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={[["within_15", "Within 15 minutes"], ["later", "Later"]]}>
                    {([side, label]) => (
                      <tr class="border-t border-[#F0F3F8] dark:border-gray-800 text-[#141826] dark:text-gray-200">
                        <td class="py-2 font-semibold">{label}</td>
                        <td class="py-2 text-right tabular-nums">{data().comparison[side]?.leads ?? 0}</td>
                        <td class="py-2 text-right tabular-nums">{compareText(data().comparison, side, "qualified_pct")}</td>
                        <td class="py-2 text-right tabular-nums">{compareText(data().comparison, side, "site_visit_pct")}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </Show>
          </Card>
          <Card class="p-4">
            <h2 class="text-sm font-bold text-[#141826] dark:text-gray-100 mb-3">Called within 15 minutes, week by week</h2>
            <div class="space-y-2">
              <For each={data().trend}>
                {(w) => (
                  <div class="grid grid-cols-[112px_1fr_84px] items-center gap-2 text-sm">
                    <span class="text-[#5d6478] dark:text-gray-400 tabular-nums">{dayText(w.from)} – {dayText(w.to)}</span>
                    <div class="h-2.5 rounded-full bg-[#F1F4F9] dark:bg-gray-800 overflow-hidden">
                      <div class="h-full rounded-full bg-gradient-to-r from-[#990010] to-[#e8571c]"
                        style={{ width: `${off(w) ? 0 : Math.max(0, Math.min(100, w.within_15_pct ?? 0))}%` }} />
                    </div>
                    <span class="text-right tabular-nums text-[#141826] dark:text-gray-200">
                      {off(w) ? "Not available" : w.within_15_pct == null ? "—" : pctText(w.within_15_pct)}
                    </span>
                  </div>
                )}
              </For>
            </div>
            <p class="text-xs text-[#8f96ad] mt-3">The last 4 weeks to the end date chosen above.</p>
          </Card>
        </div>

        <Show when={many() && data().clients?.length}>
          <Card class="mb-4">
            <h2 class="px-4 pt-4 text-sm font-bold text-[#141826] dark:text-gray-100">By client</h2>
            <Table rows={data().clients} cols={clientCols} onRow={(r) => setClient(String(r.client_id))} />
          </Card>
        </Show>

        <Card class="mb-4">
          <h2 class="px-4 pt-4 text-sm font-bold text-[#141826] dark:text-gray-100">{isStaff ? "By salesperson" : "Your team"}</h2>
          <Show when={data().salespeople?.length} fallback={<Empty>No new leads in these days.</Empty>}>
            <Table rows={data().salespeople} cols={personCols()} />
          </Show>
        </Card>
        <p class="text-xs text-[#8f96ad]">
          First contact is the first call logged, the first status the team set, or the call time a client's own system sends.
          {" "}In these days: calls {data().sources?.call ?? 0}, status changes {data().sources?.status ?? 0}, client systems {data().sources?.api ?? 0}, uploaded files {data().sources?.upload ?? 0}.
          {data().from_cache ? " These figures are up to 10 minutes old; Refresh works them out again." : ""}
        </p>
      </Show>

      <Modal open={editing()} title="Working hours" onClose={() => setEditing(false)}>
        <ErrorNote error={saveErr()} />
        <div class="grid grid-cols-2 gap-3">
          <Field label="Day starts (India time)">
            <input type="time" class={inputCls} value={form().start ?? ""} onInput={(e) => setForm({ ...form(), start: e.currentTarget.value })} />
          </Field>
          <Field label="Day ends">
            <input type="time" class={inputCls} value={form().end ?? ""} onInput={(e) => setForm({ ...form(), end: e.currentTarget.value })} />
          </Field>
        </div>
        <Field label="Days (for example Mon-Sun, Mon-Sat, or Mon, Wed, Fri)">
          <input class={inputCls} value={form().days ?? ""} onInput={(e) => setForm({ ...form(), days: e.currentTarget.value })} />
        </Field>
        <div class="grid grid-cols-2 gap-3">
          <Field label="Hot lead: alert after (minutes)">
            <input type="number" min="1" max="1440" class={inputCls} value={form().hot_minutes ?? ""}
              onInput={(e) => setForm({ ...form(), hot_minutes: e.currentTarget.value })} />
          </Field>
          <Field label="Other new leads (minutes)">
            <input type="number" min="1" max="1440" class={inputCls} value={form().normal_minutes ?? ""}
              onInput={(e) => setForm({ ...form(), normal_minutes: e.currentTarget.value })} />
          </Field>
        </div>
        <p class="text-xs text-[#8f96ad] mb-3">A lead that comes in outside these hours is counted from the next start. Alerts go only while alerts are switched on.</p>
        <div class="flex justify-end gap-2">
          <Button onClick={() => setEditing(false)}>Cancel</Button>
          <Button kind="primary" disabled={saving()} onClick={saveHours}>{saving() ? "Saving…" : "Save"}</Button>
        </div>
      </Modal>
      <toast.View />
    </div>
  );
}
