import PilotBadge from "../../components/common/PilotBadge";
import { For, Index, Show, createResource, createSignal } from "solid-js";
import { createRule, deleteRule, listRules, simulateRule, updateRule } from "../../services/automation";
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Table, currentRole, fmtInt, fmtRs, inputCls, useToast } from "../../components/crm/ui";
import { ConditionsText } from "./shared";

const ACTIONS = [
  { value: "pause", label: "Pause the campaign" },
  { value: "scale", label: "Increase budget" },
  { value: "alert", label: "Alert only" },
];
const MODES = [
  { value: "default", label: "Follow the switches" },
  { value: "auto", label: "Always automatic" },
  { value: "approval", label: "Always ask first" },
];
const SCOPE_LABEL = { global: "Everyone", client: "Client", campaign: "Campaign" };
const actionLabel = (v) => ACTIONS.find((a) => a.value === v)?.label ?? v;

// Automation ▸ Rules. Built-in rules (CPL ≥ 2x ideal with ≥ 4 leads, zero leads
// after 4x ideal, and so on) plus anyone's own. A client or campaign version of
// a rule overrides the global one. Every rule can be tested on the last days'
// numbers before it is saved.
export default function RulesPage() {
  const [data, { refetch }] = createResource(() => listRules());
  const [edit, setEdit] = createSignal(null);
  const [sim, setSim] = createSignal(null);
  const [simBusy, setSimBusy] = createSignal(false);
  const toast = useToast();
  const isAdmin = currentRole() === "admin";
  const d = () => data()?.data || {};

  const blank = () => ({
    name: "", scope: isAdmin ? "global" : "client", client_id: "", campaign_id: "", action: "alert",
    scale_pct: "20", mode: "default", enabled: true,
    conditions: [{ metric: "cpl_ratio", op: ">=", value: 2 }],
  });
  const openEdit = (r) => setEdit(r ? { ...r, conditions: r.conditions.map((c) => ({ ...c })) } : blank());
  const setF = (k, v) => setEdit({ ...edit(), [k]: v });
  const setCond = (i, k, v) => {
    const c = edit().conditions.map((x, j) => (j === i ? { ...x, [k]: v } : x));
    setF("conditions", c);
  };

  const payload = () => {
    const e = edit();
    return {
      name: e.name, scope: e.scope, client_id: e.client_id || null, campaign_id: e.campaign_id || null,
      action: e.action, scale_pct: e.scale_pct, mode: e.mode, enabled: e.enabled,
      conditions: e.conditions.map((c) => ({ metric: c.metric, op: c.op, value: Number(c.value) })),
      ...(e.id ? {} : { key: e.key || "" }),
    };
  };

  const save = async () => {
    try {
      const e = edit();
      if (e.id) await updateRule(e.id, payload());
      else await createRule(payload());
      toast.show("Rule saved");
      setEdit(null);
      refetch();
    } catch (err) {
      toast.show(err.message, "crimson");
    }
  };
  const test = async (body) => {
    setSimBusy(true);
    try {
      const r = await simulateRule({ days: 7, ...body });
      setSim(r.data);
    } catch (err) {
      toast.show(err.message, "crimson");
    } finally {
      setSimBusy(false);
    }
  };
  const toggle = async (r) => {
    try {
      await updateRule(r.id, { enabled: !r.enabled });
      refetch();
    } catch (err) {
      toast.show(err.message, "crimson");
    }
  };
  const remove = async (r) => {
    try {
      await deleteRule(r.id);
      refetch();
    } catch (err) {
      toast.show(err.message, "crimson");
    }
  };
  // Copy a global rule down to one client, so a CM can tune it without touching everyone.
  const copyForClient = (r) =>
    setEdit({ ...r, id: null, scope: "client", client_id: "", conditions: r.conditions.map((c) => ({ ...c })) });

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader
        title="Rules"
        sub="What the system checks every hour. A client or campaign version of a rule wins over the one for everyone."
        actions={<Button kind="primary" onClick={() => openEdit(null)}>New rule</Button>}
      />
      <ErrorNote error={data.error} />
      <Show when={!data.loading || data()} fallback={<Loading />}>
        <Card>
          <Table
            rows={d().rules || []}
            empty="No rules yet."
            cols={[
              { label: "Rule", render: (r) => <div><p class="font-semibold">{r.name}</p><Show when={r.source !== "user"}><span class="text-xs text-[#8f96ad]">{r.source === "learned" ? "Learned" : "Built in"}</span></Show></div> },
              { label: "Applies to", render: (r) => <span>{SCOPE_LABEL[r.scope]}{r.client_name ? `: ${r.client_name}` : ""}<Show when={r.client_name}><PilotBadge name={r.client_name} /></Show>{r.campaign_name ? `: ${r.campaign_name}` : ""}</span> },
              { label: "When", render: (r) => <ConditionsText conditions={r.conditions} metrics={d().metrics} /> },
              { label: "Then", render: (r) => <span>{actionLabel(r.action)}{r.action === "scale" ? ` +${r.scale_pct}%` : ""}</span> },
              { label: "Mode", render: (r) => <span class="text-sm">{MODES.find((m) => m.value === r.mode)?.label}</span> },
              { label: "On", render: (r) => <Badge tone={r.enabled ? "green" : "slate"}>{r.enabled ? "On" : "Off"}</Badge> },
              {
                label: "", render: (r) => (
                  <div class="flex flex-wrap gap-1.5 justify-end">
                    <Button kind="ghost" disabled={simBusy()} onClick={() => test({ rule_id: r.id })}>Test</Button>
                    <Show when={r.can_edit}>
                      <Button kind="ghost" onClick={() => openEdit(r)}>Edit</Button>
                      <Button kind="ghost" onClick={() => toggle(r)}>{r.enabled ? "Switch off" : "Switch on"}</Button>
                      <Show when={r.source === "user"}><Button kind="danger" onClick={() => remove(r)}>Delete</Button></Show>
                    </Show>
                    <Show when={r.scope === "global"}><Button kind="ghost" onClick={() => copyForClient(r)}>Set for a client</Button></Show>
                  </div>
                ),
              },
            ]}
          />
        </Card>
      </Show>

      <Modal wide open={!!edit()} title={edit()?.id ? "Edit rule" : "New rule"} onClose={() => setEdit(null)}>
        <Show when={edit()}>
          <div class="space-y-3">
            <Field label="Name"><input class={inputCls} value={edit().name} onInput={(e) => setF("name", e.currentTarget.value)} /></Field>
            <div class="grid grid-cols-2 gap-3">
              <Field label="Applies to">
                <select class={inputCls} value={edit().scope} disabled={!!edit().id} onChange={(e) => setF("scope", e.currentTarget.value)}>
                  <Show when={isAdmin}><option value="global">Everyone</option></Show>
                  <option value="client">One client</option>
                  <option value="campaign">One campaign</option>
                </select>
              </Field>
              <Show when={edit().scope === "client"}>
                <Field label="Client">
                  <select class={inputCls} value={edit().client_id || ""} disabled={!!edit().id} onChange={(e) => setF("client_id", e.currentTarget.value)}>
                    <option value="">Pick…</option>
                    <For each={d().clients || []}>{(c) => <option value={c.id}>{c.name}</option>}</For>
                  </select>
                </Field>
              </Show>
              <Show when={edit().scope === "campaign"}>
                <Field label="Campaign id"><input class={inputCls} value={edit().campaign_id || ""} disabled={!!edit().id} onInput={(e) => setF("campaign_id", e.currentTarget.value)} /></Field>
              </Show>
            </div>
            <Field label="When all of these are true (today's numbers)">
              <div class="space-y-2">
                <Index each={edit().conditions}>
                  {(c, i) => (
                    <div class="flex gap-2">
                      <select class={inputCls} value={c().metric} onChange={(e) => setCond(i, "metric", e.currentTarget.value)}>
                        <For each={d().metrics || []}>{(m) => <option value={m.value}>{m.label}</option>}</For>
                      </select>
                      <select class={`${inputCls} w-20`} value={c().op} onChange={(e) => setCond(i, "op", e.currentTarget.value)}>
                        <For each={d().ops || []}>{(o) => <option value={o}>{o}</option>}</For>
                      </select>
                      <input class={`${inputCls} w-24`} type="number" step="any" value={c().value} onInput={(e) => setCond(i, "value", e.currentTarget.value)} />
                      <Button kind="ghost" disabled={edit().conditions.length < 2} onClick={() => setF("conditions", edit().conditions.filter((_, j) => j !== i))}>✕</Button>
                    </div>
                  )}
                </Index>
                <Button kind="ghost" onClick={() => setF("conditions", [...edit().conditions, { metric: "leads", op: ">=", value: 4 }])}>Add condition</Button>
              </div>
            </Field>
            <div class="grid grid-cols-3 gap-3">
              <Field label="Then">
                <select class={inputCls} value={edit().action} onChange={(e) => setF("action", e.currentTarget.value)}>
                  <For each={ACTIONS}>{(a) => <option value={a.value}>{a.label}</option>}</For>
                </select>
              </Field>
              <Show when={edit().action === "scale"}>
                <Field label={`Increase by % (max ${d().max_scale_pct || 20})`}>
                  <input class={inputCls} type="number" value={edit().scale_pct} onInput={(e) => setF("scale_pct", e.currentTarget.value)} />
                </Field>
              </Show>
              <Field label="Mode">
                <select class={inputCls} value={edit().mode} onChange={(e) => setF("mode", e.currentTarget.value)}>
                  <For each={MODES}>{(m) => <option value={m.value}>{m.label}</option>}</For>
                </select>
              </Field>
            </div>
            <div class="flex justify-between gap-2 pt-2">
              <Button kind="ghost" disabled={simBusy()} onClick={() => test({ conditions: payload().conditions, action: edit().action, client_id: edit().client_id || null })}>
                Test on last 7 days
              </Button>
              <div class="flex gap-2">
                <Button kind="ghost" onClick={() => setEdit(null)}>Cancel</Button>
                <Button kind="primary" onClick={save}>Save rule</Button>
              </div>
            </div>
          </div>
        </Show>
      </Modal>

      <Modal wide open={!!sim()} title="If this rule had been on for the last 7 days" onClose={() => setSim(null)}>
        <Show when={sim()}>
          <p class="text-sm mb-3">
            Checked <b>{fmtInt(sim().campaign_days_checked)}</b> campaign-days. It would have fired <b>{fmtInt(sim().times_fired)}</b> times
            on <b>{fmtInt(sim().campaigns_hit)}</b> campaigns.
            <Show when={sim().est_spend_saved != null}> Rough spend it would have held back: <b>{fmtRs(sim().est_spend_saved)}</b>.</Show>
          </p>
          <p class="text-xs text-[#8f96ad] mb-2">Uses full-day numbers, so it is a guide, not a promise.</p>
          <Show when={sim().examples?.length} fallback={<Empty>It would not have fired.</Empty>}>
            <Table
              rows={sim().examples}
              cols={[
                { label: "Date", key: "date" },
                { label: "Campaign", key: "campaign_name" },
                { label: "Spend", render: (r) => fmtRs(r.spend) },
                { label: "Leads", key: "leads" },
                { label: "CPL", render: (r) => fmtRs(r.cpl) },
                { label: "Ideal", render: (r) => fmtRs(r.target_cpl) },
              ]}
            />
          </Show>
        </Show>
      </Modal>
      <toast.View />
    </div>
  );
}
