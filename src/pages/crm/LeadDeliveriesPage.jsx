import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createResource, createSignal } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import { leadDeliveries, resendDelivery } from "../../services/leadGate";
import { Badge, Button, Card, Empty, ErrorNote, Loading, Table, Tile, ago, fmtInt, fmtWhen, inputCls, useToast } from "../../components/crm/ui";
import ClientPicker from "../../components/crm/ClientPicker";

// LeadsGate ▸ Leads not delivered (admin).
//
// Leads on their way to clients who work in their own CRM. A lead that could not be delivered
// is tried again by itself several times; this list is for the ones that gave up, with a
// "Resend" button for when the client has fixed their side.
//
// Only lead numbers, the client's name, the HTTP status and our own one-line note are shown.
// What the client's system answered is never kept, so it is never here either.
//
// "Failing now" (Step 2e, Part C): ?failing=1 asks the server for the deliveries that are
// failing right now — 3+ failed tries and not sent, or an endpoint whose last success is
// older than 2 hours while new leads exist for that client. Home's "Fix delivery ›" lands
// here with failing=1 in the URL, so the chip is already on. Each row then also carries
// endpoint_name, client and failing_since. Pabbly and Zapier routes cannot be seen from
// here; a stuck one shows up on Leads ▸ Lead check as Meta leads that never reached us.

const STATES = [
  ["failed", "Not delivered"],
  ["pending", "Waiting"],
  ["sent", "Delivered"],
  ["all", "All"],
];
const TONE = { failed: "crimson", pending: "gold", sent: "green" };

export default function LeadDeliveriesPage() {
  const [sp, setSp] = useSearchParams();
  const [state, setState] = createSignal("failed");
  const [clientId, setClientId] = createSignal("");
  // The URL is the source of truth for the chip, so Home's link lands pre-selected.
  const failing = () => sp.failing === "1";
  const setFailing = (on) => setSp({ failing: on ? "1" : undefined });
  // With the chip on, the server picks the rows (failing=1) whatever their state.
  const [data, { refetch }] = createResource(
    () => ({ state: failing() ? "all" : state(), client_id: clientId(), failing: failing() ? 1 : "" }),
    (q) => leadDeliveries(q).then((r) => r.data),
  );
  const [busy, setBusy] = createSignal(null);
  const [err, setErr] = createSignal(null);
  const toast = useToast();
  const loaded = () => (data.error ? null : data());

  const resend = async (row) => {
    setErr(null);
    setBusy(row.id);
    try {
      const r = await resendDelivery(row.id);
      toast.show(r?.message || "Queued again.");
      await refetch();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <toast.View />
      <ErrorNote error={err()} />
      <ErrorNote error={data.error} />
      <Show when={loaded()} fallback={data.loading ? <Loading /> : null}>
        {(d) => (
          <>
            <Show when={!d().switched_on}>
              <Card class="p-4 mb-4 border-l-4 border-[#B07A14]">
                <p class="font-semibold text-[#B07A14]">Sending leads to client CRMs is switched off</p>
                <p class="text-sm">
                  Nothing leaves this server until Prashant turns it on. Leads are still safe in META 3.0,
                  and "Resend" only puts a lead back in the queue.
                </p>
              </Card>
            </Show>

            <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
              <Tile label="Not delivered today" value={fmtInt(d().failed_today)}
                valueClass={d().failed_today ? "text-[#990010]" : ""} />
              <Tile label="Waiting to be sent" value={fmtInt(d().waiting)} />
            </div>

            <div class="flex flex-wrap items-center gap-2 mb-3">
              <button
                type="button"
                aria-pressed={failing()}
                onClick={() => setFailing(!failing())}
                class={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-bold border transition-colors ${
                  failing()
                    ? "bg-[#990010] text-white border-[#990010] dark:bg-[#E4566A] dark:border-[#E4566A] dark:text-[#141826]"
                    : "bg-white dark:bg-[#121729] text-[#5d6478] dark:text-gray-300 border-[#e3e5ee] dark:border-[#232a42] hover:border-[#990010]/40 hover:text-[#990010]"
                }`}
              >
                <span class={`w-2 h-2 rounded-full ${failing() ? "bg-white dark:bg-[#141826]" : "bg-[#e8352e]"}`} aria-hidden="true" />
                Failing now
              </button>
              <span class="text-xs text-[#8f96ad] dark:text-gray-500">
                {failing()
                  ? "Deliveries failing right now: 3+ failed tries, or an endpoint with no success for 2 hours while leads keep coming."
                  : "Pabbly and Zapier routes can't be seen here; a stuck one shows on Leads ▸ Lead check as a gap."}
              </span>
            </div>

            <Card class="p-4 mb-4">
              <div class="flex flex-wrap items-end gap-3">
                <label class="block">
                  <span class="block text-xs font-semibold text-[#8f96ad] mb-1">Show</span>
                  <select class={inputCls} disabled={failing()} onChange={(e) => setState(e.currentTarget.value)}>
                    <For each={STATES}>
                      {([v, label]) => <option value={v} selected={v === state()}>{label}</option>}
                    </For>
                  </select>
                </label>
                <label class="block min-w-[240px]">
                  <span class="block text-xs font-semibold text-[#8f96ad] mb-1">Client</span>
                  <ClientPicker value={clientId()} onChange={setClientId} placeholder="All clients" />
                </label>
              </div>
            </Card>

            <Card>
              <Show when={d().rows.length} fallback={
                <Empty>{failing() ? "Nothing is failing right now." : state() === "failed" ? "Every lead was delivered." : "Nothing here."}</Empty>
              }>
                <Table rows={d().rows} cols={[
                  { key: "client_name", label: "Client", render: (r) => (
                    <span>{r.client ?? r.client_name ?? "—"}<PilotBadge clientId={r.client_id} name={r.client ?? r.client_name} /></span>
                  ) },
                  { key: "endpoint_name", label: "Endpoint", render: (r) => r.endpoint_name || "—" },
                  { key: "lead_id", label: "Lead", render: (r) => `#${r.lead_id}` },
                  { key: "state", label: "", render: (r) => (
                    <Badge tone={TONE[r.state] ?? "slate"}>
                      {STATES.find(([v]) => v === r.state)?.[1] ?? r.state_label}
                    </Badge>
                  ) },
                  { key: "attempts", label: "Tries", render: (r) => fmtInt(r.attempts) },
                  { key: "http_status", label: "Their answer", render: (r) => r.http_status ?? "None" },
                  { key: "note", label: "What happened", render: (r) => r.note || "—" },
                  { key: "created_at", label: "Lead came", render: (r) => ago(r.created_at) },
                  { key: "next_try_at", label: "Next try",
                    render: (r) => (r.state === "pending" && r.next_try_at ? fmtWhen(r.next_try_at) : "—") },
                  { key: "failing_since", label: "Failing since", render: (r) => (
                    r.failing_since ? <span class="text-[#990010] dark:text-[#E4566A] font-semibold whitespace-nowrap">{fmtWhen(r.failing_since)}</span> : "—"
                  ) },
                  { key: "id", label: "", render: (r) => (
                    <Show when={r.state !== "sent"}>
                      <Button disabled={busy() === r.id} onClick={() => resend(r)}>Resend</Button>
                    </Show>
                  ) },
                ]} />
              </Show>
            </Card>
          </>
        )}
      </Show>
    </div>
  );
}
