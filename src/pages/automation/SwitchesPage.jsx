import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createResource, createSignal } from "solid-js";
import { deleteOverride, getSwitches, setGlobalSwitches, setOverride } from "../../services/automation";
import { refreshAutomationPending } from "../../stores/automationPending";
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, PageHeader, Table, currentRole, inputCls, useToast } from "../../components/crm/ui";
import PickSwitch from "../audiences/PickSwitch";
import MetaStopCard from "../../components/meta/MetaStopCard";

const modeLabel = (modes, v) => modes?.find((m) => m.value === v)?.label ?? v;

function Choice(props) {
  // Two big buttons: Automatic / Ask me first.
  return (
    <div class="inline-flex rounded-xl border border-[#e3e5ee] dark:border-gray-700 p-1 bg-[#f3f4f8] dark:bg-gray-800">
      <For each={props.options}>
        {(o) => (
          <button
            disabled={props.disabled}
            onClick={() => props.onChange(o.value)}
            class={`px-4 py-1.5 rounded-lg text-sm font-semibold transition ${
              props.value === o.value ? "bg-[#990010] text-white shadow" : "text-[#5d6478] hover:text-[#141826]"
            } disabled:opacity-60`}
          >
            {o.label}
          </button>
        )}
      </For>
    </div>
  );
}

// Automation ▸ Switches. Automatic / Ask-me-first for pausing and for budget
// increases (+20%), set for everyone, then per client and per campaign. The kill
// switch stops every automatic change at once.
export default function SwitchesPage() {
  const [data, { refetch }] = createResource(() => getSwitches());
  const [form, setForm] = createSignal({ scope: "client", client_id: "", campaign_id: "", pause_mode: "inherit", scale_mode: "inherit", manual_only: false, high_volume: "inherit" });
  const toast = useToast();
  const isAdmin = currentRole() === "admin";
  const d = () => data()?.data || {};
  const g = () => d().global || {};
  const both = [{ value: "auto", label: "Automatic" }, { value: "approval", label: "Ask me first" }];

  const run = async (fn, msg) => {
    try {
      await fn();
      toast.show(msg);
      refetch();
      refreshAutomationPending();
    } catch (e) {
      toast.show(e.message, "crimson");
    }
  };
  const saveGlobal = (patch) => run(() => setGlobalSwitches(patch), "Saved for everyone");
  const saveOverride = () => {
    const f = form();
    return run(() => setOverride({
      scope: f.scope, client_id: f.client_id || null, campaign_id: f.campaign_id || null,
      pause_mode: f.pause_mode, scale_mode: f.scale_mode, manual_only: f.manual_only, high_volume: f.high_volume,
    }), "Override saved");
  };

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="Switches" sub="Choose what the system may do on its own. A campaign setting wins over its client's, and a client's wins over everyone's. Turn on Highest volume for a client who wants as many leads as possible: good campaigns then go up 10% at a time without asking, and the account manager gets the funds needed for the next 12 hours." />
      <MetaStopCard />
      <ErrorNote error={data.error} />
      <Show when={!data.loading || data()} fallback={<Loading />}>
        <Card class="p-5 mb-4">
          <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 class="font-bold text-[#141826] dark:text-gray-100">For everyone</h2>
            <Show when={!isAdmin}><Badge>Only admin can change these</Badge></Show>
          </div>
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <p class="text-sm font-semibold mb-1.5">Pause a campaign that's doing badly</p>
              <Choice options={both} value={g().pause_mode} disabled={!isAdmin} onChange={(v) => saveGlobal({ pause_mode: v })} />
            </div>
            <div>
              <p class="text-sm font-semibold mb-1.5">Increase budget by 20% on a good campaign</p>
              <Choice options={both} value={g().scale_mode} disabled={!isAdmin} onChange={(v) => saveGlobal({ scale_mode: v })} />
            </div>
          </div>
          <div class={`mt-5 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 ${g().kill_switch ? "bg-[#990010]/10" : "bg-[#f3f4f8] dark:bg-gray-800"}`}>
            <div>
              <p class="font-semibold">Stop all automatic changes</p>
              <p class="text-sm text-[#5d6478]">{g().kill_switch ? "ON: nothing is sent to Meta automatically. Everything waits for approval." : "Off: the switches above apply."}</p>
            </div>
            <Show when={isAdmin}>
              <Button kind={g().kill_switch ? "green" : "danger"} onClick={() => saveGlobal({ kill_switch: !g().kill_switch })}>
                {g().kill_switch ? "Turn automatic changes back on" : "Stop automatic changes"}
              </Button>
            </Show>
          </div>
        </Card>

        {/* Audience tracking. Draws nothing while the feature is off. */}
        <PickSwitch />

        <Card class="p-5 mb-4">
          <h2 class="font-bold text-[#141826] dark:text-gray-100 mb-3">Add a client or campaign setting</h2>
          <div class="grid gap-3 sm:grid-cols-3">
            <Field label="Level">
              <select class={inputCls} value={form().scope} onChange={(e) => setForm({ ...form(), scope: e.currentTarget.value })}>
                <option value="client">Client</option>
                <option value="campaign">Campaign</option>
              </select>
            </Field>
            <Show when={form().scope === "client"} fallback={
              <Field label="Campaign id"><input class={inputCls} value={form().campaign_id} onInput={(e) => setForm({ ...form(), campaign_id: e.currentTarget.value })} /></Field>
            }>
              <Field label="Client">
                <select class={inputCls} value={form().client_id} onChange={(e) => setForm({ ...form(), client_id: e.currentTarget.value })}>
                  <option value="">Pick…</option>
                  <For each={d().clients || []}>{(c) => <option value={c.id}>{c.name}</option>}</For>
                </select>
              </Field>
            </Show>
            <div />
            <Field label="Pause">
              <select class={inputCls} value={form().pause_mode} onChange={(e) => setForm({ ...form(), pause_mode: e.currentTarget.value })}>
                <For each={d().modes || []}>{(m) => <option value={m.value}>{m.label}</option>}</For>
              </select>
            </Field>
            <Field label="Budget increase">
              <select class={inputCls} value={form().scale_mode} onChange={(e) => setForm({ ...form(), scale_mode: e.currentTarget.value })}>
                <For each={d().modes || []}>{(m) => <option value={m.value}>{m.label}</option>}</For>
              </select>
            </Field>
            <Field label="Highest volume">
              <select class={inputCls} value={form().high_volume} onChange={(e) => setForm({ ...form(), high_volume: e.currentTarget.value })}>
                <option value="inherit">Same as level above</option>
                <option value="true">On: raise good campaigns slowly, no asking</option>
                <option value="false">Off</option>
              </select>
            </Field>
            <Show when={form().scope === "campaign"}>
              <label class="flex items-center gap-2 text-sm mt-6">
                <input type="checkbox" checked={form().manual_only} onChange={(e) => setForm({ ...form(), manual_only: e.currentTarget.checked })} />
                Hands off: never touch this campaign
              </label>
            </Show>
          </div>
          <div class="mt-3"><Button kind="primary" onClick={saveOverride}>Save setting</Button></div>
        </Card>

        <Card>
          <Show when={d().overrides?.length} fallback={<Empty>No client or campaign settings yet. Everyone's switches apply.</Empty>}>
            <Table
              rows={d().overrides}
              cols={[
                { label: "Level", render: (r) => (r.scope === "client" ? "Client" : "Campaign") },
                { label: "Name", render: (r) => (
                  <span>
                    {r.campaign_name || r.client_name}
                    <Show when={r.scope === "client"}><PilotBadge name={r.client_name} /></Show>
                  </span>
                ) },
                { label: "Pause", render: (r) => modeLabel(d().modes, r.pause_mode) },
                { label: "Budget increase", render: (r) => modeLabel(d().modes, r.scale_mode) },
                { label: "Highest volume", render: (r) => (r.high_volume === true ? <Badge tone="green">On</Badge> : r.high_volume === false ? "Off" : "—") },
                { label: "Hands off", render: (r) => (r.manual_only ? <Badge tone="gold">Yes</Badge> : "—") },
                { label: "", render: (r) => <Button kind="ghost" onClick={() => run(() => deleteOverride(r.id), "Removed")}>Remove</Button> },
              ]}
            />
          </Show>
        </Card>
      </Show>
      <toast.View />
    </div>
  );
}
