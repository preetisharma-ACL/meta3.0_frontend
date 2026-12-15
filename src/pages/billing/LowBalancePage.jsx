import { For, Show, createResource, createSignal } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import FromHomeChip from "../../components/common/FromHomeChip";
import ClientPicker from "../../components/crm/ClientPicker";
import PilotBadge from "../../components/common/PilotBadge";
import { balanceReminders, setReminderAmount } from "../../services/growth";
import {
  Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Table, fmtRs, fmtWhen, inputCls, useToast,
} from "../../components/crm/ui";
import { amountProblem, latestOfEpisode, linkText, lowReason, reminderStep, reminderTone } from "../../utils/growth4";

// Money > Low balance (Growth 4). The low-balance reminders the job sent, or would have sent:
// a CPL client is low at a few days or a few leads left, a hybrid or retainer client under a share
// of its last top-up. At most one reminder every 48 hours and three per episode; a payment or the
// balance coming back ends the episode. While billing is still on the old system every row is
// "report only": stored for staff to see, nothing sent and no payment link made.
//
// Staff only: admin, accounts and coordination see every client, a campaign manager their own.
// Admin, accounts and the client's account manager can change the amount asked for in an open
// episode; the next reminder uses it.
export default function LowBalancePage() {
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const [client, setClient] = createSignal("");
  const [openOnly, setOpenOnly] = createSignal(false);
  const [tick, setTick] = createSignal(0);
  const [data] = createResource(
    () => ({ client: client(), open: openOnly() ? 1 : "", n: tick() }),
    ({ n, ...p }) => balanceReminders(p).then((r) => r.data),
  );
  // ?days=3 (Home's "Remind them ›"): only open episodes of clients with that many
  // days or fewer left, filtered here from the rows the server sends.
  const days = () => {
    const n = Number(sp.days);
    return sp.days != null && sp.days !== "" && Number.isFinite(n) ? n : null;
  };
  const items = () => {
    const all = data()?.items ?? [];
    const d = days();
    if (d == null) return all;
    return all.filter((r) => {
      if (!r.open) return false;
      const left = Number(r.days_left ?? r.balance?.days_left);
      return r.reason === "empty" || (Number.isFinite(left) && left <= d);
    });
  };
  const sw = () => data()?.switches ?? {};
  const rules = () => data()?.rules ?? {};
  const latest = () => latestOfEpisode(data()?.items ?? []);
  const [expanded, setExpanded] = createSignal(null);

  const [editing, setEditing] = createSignal(null);
  const [amount, setAmount] = createSignal("");
  const [saving, setSaving] = createSignal(false);
  const [err, setErr] = createSignal(null);
  const startEdit = (row) => {
    setEditing(row);
    setAmount(String(Math.round(Number(row.amount ?? row.suggested_amount ?? 0)) || ""));
    setErr(null);
  };
  const save = async () => {
    const bad = amountProblem(amount());
    if (bad) return setErr(bad);
    setSaving(true);
    try {
      const r = await setReminderAmount(editing().id, amount().replace(/,/g, "").trim());
      toast.show(r.message || "Saved.");
      setEditing(null);
      setTick(tick() + 1);
    } catch (e) {
      setErr(e.message || "Could not save the amount.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="Low balance"
        sub="Reminders to clients whose balance is running low, with a payment link when links are switched on. Every reminder the job sent, or would have sent, newest first."
        actions={
          <>
            <ClientPicker class="!w-auto max-w-[240px]" value={client()} placeholder="Every client" onChange={setClient} />
            <label class="flex items-center gap-2 text-sm text-[#5d6478] dark:text-gray-300">
              <input type="checkbox" class="accent-[#990010]" checked={openOnly()} onChange={(e) => setOpenOnly(e.currentTarget.checked)} />
              Open episodes only
            </label>
            <Button onClick={() => setTick(tick() + 1)}>Refresh</Button>
          </>
        } />
      <ErrorNote error={data.error} />
      <Show when={data()}>
        <div class="flex flex-wrap items-center gap-1.5 mb-2">
          <Badge tone={sw().low_balance_enabled ? "green" : "slate"}>Low balance reminders: {sw().low_balance_enabled ? "on" : "off"}</Badge>
          <Badge tone={sw().low_balance_create_links ? "green" : "slate"}>Payment links: {sw().low_balance_create_links ? "on" : "off"}</Badge>
          <Badge tone={sw().report_only ? "gold" : "green"}>
            {sw().report_only ? "Billing on the old system: report only" : "Billing on META 3.0: reminders are sent"}
          </Badge>
        </div>
        <p class="text-xs text-[#8f96ad] mb-4">
          CPL clients: low at {rules().days} days or {rules().leads} leads left. Hybrid and retainer: under {rules().pct}% of the last top-up.
          At most one reminder every {rules().repeat_hours} hours and {rules().max_per_episode} per episode. Each client also needs "Low balance alerts" ticked in its Growth features.
        </p>
      </Show>
      <Show when={days() != null && data()}>
        <FromHomeChip label={`Showing ${items().length} running out in under ${days()} days, from Home`} onClear={() => setSp({ days: undefined })} />
      </Show>
      <Card>
        <Show when={data()} fallback={<Show when={!data.error}><Loading /></Show>}>
          <Show when={items().length} fallback={<Empty>{days() != null ? "No client is that low right now." : "No low-balance reminder yet."}</Empty>}>
            <Table rows={items()} onRow={(r) => setExpanded(expanded() === r.id ? null : r.id)} cols={[
              { key: "created_at", label: "When", render: (r) => <span class="whitespace-nowrap">{fmtWhen(r.created_at)}</span> },
              { key: "client_name", label: "Client", render: (r) => (
                <span class="font-semibold">{r.client_name}<PilotBadge clientId={r.client_id} /></span>) },
              { key: "number", label: "Reminder", render: (r) => (
                <div class="whitespace-nowrap">
                  <p>{reminderStep(r, rules().max_per_episode ?? 3)}</p>
                  <p class="text-xs text-[#8f96ad]">
                    {r.open ? "Episode open" : r.close_reason === "paid" ? "Ended: payment came in" : r.close_reason === "recovered" ? "Ended: balance back up" : "Ended"}
                  </p>
                </div>) },
              { key: "reason", label: "Why", render: (r) => (
                <div>
                  <p>{lowReason(r)}</p>
                  <p class="text-xs text-[#8f96ad]">Balance {fmtRs(r.balance)}{r.last_topup ? ` · last top-up ${fmtRs(r.last_topup)}` : ""}</p>
                </div>) },
              { key: "amount", label: "Top-up asked", render: (r) => (
                <div class="whitespace-nowrap">
                  <span class="tabular-nums font-semibold">{fmtRs(r.amount)}</span>
                  <Show when={r.amount_override}><span class="ml-1 text-xs text-[#8f96ad]">(set by hand)</span></Show>
                  <Show when={data().can_change_amount && latest().has(r.id)}>
                    <button class="ml-2 text-xs font-semibold text-[#990010] hover:underline"
                      onClick={(e) => { e.stopPropagation(); startEdit(r); }}>Change</button>
                  </Show>
                </div>) },
              { key: "link_action", label: "Payment link", render: (r) => (
                <div>
                  <p>{linkText(r.link_action)}</p>
                  <Show when={r.link}>
                    <p class="text-xs text-[#8f96ad]">{r.link.status === "open" ? "Open" : r.link.status}, until {fmtWhen(r.link.expires_at)}</p>
                  </Show>
                </div>) },
              { key: "state", label: "Result", render: (r) => (
                <div>
                  <Badge tone={reminderTone(r.state)}>{r.state_label}</Badge>
                  <Show when={r.note}><p class="text-xs text-[#5d6478] mt-0.5 max-w-[260px]">{r.note}</p></Show>
                </div>) },
              { key: "text", label: "Message", render: (r) => (
                <div class="max-w-[380px]">
                  <p class="font-semibold truncate">{r.subject}</p>
                  <p class={`text-xs text-[#5d6478] dark:text-gray-400 ${expanded() === r.id ? "whitespace-pre-wrap" : "truncate"}`}>{r.text}</p>
                  <Show when={expanded() === r.id && r.messages?.length}>
                    <ul class="mt-1 text-xs text-[#8f96ad]">
                      <For each={r.messages}>{(m) => <li>{m.channel}: {m.to} ({m.state})</li>}</For>
                    </ul>
                  </Show>
                </div>) },
            ]} />
          </Show>
        </Show>
      </Card>
      <Modal open={!!editing()} title="Top-up to ask for" onClose={() => setEditing(null)}>
        <Show when={editing()}>
          <p class="text-sm text-[#5d6478] dark:text-gray-300 mb-3">
            {editing().client_name}: the next reminder in this episode asks for this amount, plus GST
            (suggested: {fmtRs(editing().suggested_amount)}, the last top-up rounded).
          </p>
          <Field label="Amount in rupees, before GST">
            <input class={inputCls} inputMode="numeric" value={amount()} onInput={(e) => setAmount(e.currentTarget.value)} />
          </Field>
          <Show when={err()}><p class="text-sm text-[#990010] mb-2">{err()}</p></Show>
          <div class="flex justify-end gap-2">
            <Button onClick={() => setEditing(null)}>Cancel</Button>
            <Button kind="primary" disabled={saving()} onClick={save}>{saving() ? "Saving…" : "Save"}</Button>
          </div>
        </Show>
      </Modal>
      <toast.View />
    </div>
  );
}
