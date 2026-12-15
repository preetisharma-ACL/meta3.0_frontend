import { For, Show, createResource, createSignal } from "solid-js";
import { capiHealth, sendCapiTest } from "../../services/growth";
import { Badge, Button, Card, Empty, ErrorNote, Loading, Table, Tile, ago, fmtInt, inputCls, useToast } from "../../components/crm/ui";
import ClientPicker from "../../components/crm/ClientPicker";
import PilotBadge from "../../components/common/PilotBadge";

// LeadsGate ▸ Meta feedback (AAJneeti admins only; clients never see this).
//
// META 3.0 tells Meta what happened to each lead after the form: a site visit, a meeting, a
// booking, or junk. Meta can then look for more people like the good leads, which is what its
// "Conversion leads" setting at launch does. This screen shows, for each client over the last
// 28 days, how much Meta has been told and whether one of the stages is ready for that.
//
// Everything here is read from META 3.0's own tables; Meta is never asked. Only "Send test batch"
// talks to Meta, and only when every switch allows it.

const OnOff = (p) => (
  <Badge tone={p.on ? "green" : p.offTone ?? "slate"}>{p.on ? p.onText ?? "On" : p.offText ?? "Off"}</Badge>
);

export default function MetaFeedbackPage() {
  const [clientId, setClientId] = createSignal("");
  const [data, { refetch }] = createResource(
    () => ({ client_id: clientId() }),
    (q) => capiHealth(q.client_id).then((r) => r.data),
  );
  const toast = useToast();
  const loaded = () => (data.error ? null : data());

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <toast.View />
      <ErrorNote error={data.error} />
      <Show when={loaded()} fallback={data.loading ? <Loading /> : null}>
        {(d) => (
          <>
            <Card class="p-4 mb-4 text-sm">
              <div class="flex flex-wrap gap-x-6 gap-y-1.5">
                <span>Telling Meta: <OnOff on={d().switches.capi_enabled} /></span>
                <span>Meta writes: <OnOff on={d().switches.writes_enabled} offTone="gold" offText="Off (nothing is sent)" /></span>
                <span>Pilot client list: <OnOff on={d().switches.pilot_list_set} onText="Set" offText="Not set" /></span>
                <span>Hashed phone and email when Meta's lead id is missing: <OnOff on={d().switches.hashed_contact} /></span>
                <span>"Conversion leads" at launch: <OnOff on={d().switches.conversion_leads_allowed} /></span>
              </div>
              <p class="text-xs text-[#8f96ad] mt-2">
                Meta's rules for the stage a campaign optimises for: it should happen for {d().rules.min_pct}% to{" "}
                {d().rules.max_pct}% of leads within {d().rules.window_days} days, and Meta needs at least{" "}
                {d().rules.send_days} days of sends in a row. This screen also asks that{" "}
                {d().rules.coverage_pct}% of leads have some feedback, because a rate worked out from a few
                leads is not a rate. Stages go to Meta as "{d().switches.source_name}" (Graph {d().switches.api_version}).
              </p>
            </Card>

            <Card class="p-4 mb-4">
              <label class="block max-w-sm">
                <span class="block text-xs font-semibold text-[#8f96ad] mb-1">Client</span>
                <ClientPicker value={clientId()} onChange={setClientId}
                  placeholder="Clients with Meta feedback on, or with leads" />
              </label>
            </Card>

            <Show when={d().clients.length} fallback={
              <Card><Empty>No client has Meta feedback switched on or a lead in the last 28 days.</Empty></Card>
            }>
              <For each={d().clients}>{(row) => <ClientHealth row={row} toast={toast} onSent={refetch} />}</For>
            </Show>

            <p class="mt-3 text-xs text-[#8f96ad]">
              "Qualified" is Meta's name for the stage META 3.0 sends when a lead is marked Interested, so
              that row is called Interested here. "Qualified lead" (a site visit, a meeting or a booking
              happened) is shown for information: Meta has no single stage for it. Meta's own lead id is
              what is sent; a lead without one is matched by a hash of its phone and email only when that
              switch is on. A name, a phone number or an email is never sent.
            </p>
          </>
        )}
      </Show>
    </div>
  );
}

// One client: what Meta was told, how each stage converts, and whether it is ready.
function ClientHealth(p) {
  const r = () => p.row;
  const [code, setCode] = createSignal("");
  const [busy, setBusy] = createSignal(false);

  const sendTest = async () => {
    setBusy(true);
    try {
      const res = await sendCapiTest(r().client_id, code().trim());
      p.toast.show(res?.message || "Sent.");
      p.onSent?.();
    } catch (e) {
      p.toast.show(e.message, "crimson");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card class="p-4 mb-4">
      <div class="flex flex-wrap items-center gap-2 mb-3">
        <p class="text-base font-bold mr-1">{r().client_name}<PilotBadge clientId={r().client_id} name={r().client_name} /></p>
        <Badge tone={r().capi_on ? "green" : "slate"}>{r().capi_on ? "Meta feedback on" : "Meta feedback off"}</Badge>
        <Show when={!r().pilot}><Badge tone="gold">Not on the pilot list</Badge></Show>
        <Show when={r().ready} fallback={<Badge tone="gold">Not ready for Conversion leads</Badge>}>
          <Badge tone="green">Ready: optimise for {r().suggested_label} (Meta's stage "{r().suggested_stage}")</Badge>
        </Show>
      </div>

      <div class="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3 mb-3">
        <Tile label={`Leads, last ${r().window_days} days`} value={fmtInt(r().leads)} />
        <Tile label="With Meta's lead id" value={`${r().with_meta_id_pct}%`} sub={`${fmtInt(r().with_meta_id)} leads`} />
        <Tile label="Told Meta" value={fmtInt(r().events.sent)} sub={`${fmtInt(r().events.pending)} waiting`} />
        <Tile label="Skipped: too old" value={fmtInt(r().events.skipped_too_old)} sub="older than 7 days" />
        <Tile label="Skipped: no lead id" value={fmtInt(r().events.skipped_no_id)} sub="Meta could not match" />
        <Tile label="Failed" value={fmtInt(r().events.failed)}
          valueClass={r().events.failed ? "text-[#990010]" : ""} />
        <Tile label="Leads with feedback" value={`${r().feedback_pct}%`} sub={`${fmtInt(r().with_feedback)} leads`} />
        <Tile label="Days in a row sent" value={fmtInt(r().send_days)} sub={`last send ${r().last_sent_at ? ago(r().last_sent_at) : "never"}`} />
      </div>

      <Table rows={r().stages} cols={[
        { key: "label", label: "Stage", render: (s) => (
            <div>
              <p class="font-semibold">{s.label}</p>
              <p class="text-xs text-[#8f96ad]">{s.meta_event ? `Meta's stage "${s.meta_event}"` : "for information"}</p>
            </div>
          ) },
        { key: "reached", label: "Leads", render: (s) => fmtInt(s.reached) },
        { key: "pct", label: "Share", render: (s) => `${s.pct}%` },
        { key: "ready", label: "", render: (s) => (
            <Show when={s.ready} fallback={
              <ul class="text-xs text-[#B07A14] space-y-0.5"><For each={s.reasons}>{(x) => <li>{x}</li>}</For></ul>
            }>
              <Badge tone="green">Ready</Badge>
            </Show>
          ) },
      ]} />

      <Show when={!r().ready && r().reasons.length}>
        <p class="text-sm text-[#B07A14] mt-3"><b>Why not ready yet:</b> {r().reasons.join("; ")}.</p>
      </Show>
      <Show when={r().last_error}>
        <p class="text-sm text-[#990010] mt-2"><b>Last error:</b> {r().last_error}</p>
      </Show>
      <Show when={r().notes.length}>
        <ul class="text-xs text-[#5d6478] dark:text-gray-400 mt-2 space-y-0.5"><For each={r().notes}>{(n) => <li>{n}</li>}</For></ul>
      </Show>

      <Show when={r().datasets.length}>
        <div class="mt-3 text-xs text-[#5d6478] dark:text-gray-400">
          <p class="font-semibold mb-1">Where the stages go</p>
          <For each={r().datasets}>
            {(ds) => (
              <p>
                {ds.dataset_id ? `Dataset ${ds.dataset_id}` : "No dataset"} ({ds.via}): {fmtInt(ds.leads)} leads,
                {" "}{fmtInt(ds.sent)} told, {fmtInt(ds.pending)} waiting, {fmtInt(ds.skipped)} skipped,
                {" "}{fmtInt(ds.failed)} failed{ds.last_sent_at ? `, last ${ago(ds.last_sent_at)}` : ""}.
              </p>
            )}
          </For>
        </div>
      </Show>

      <div class="mt-4 flex flex-wrap items-end gap-2">
        <label class="block">
          <span class="block text-xs font-semibold text-[#8f96ad] mb-1">Test event code</span>
          <input class={`${inputCls} w-48`} value={code()} maxlength="64" placeholder="e.g. TEST12345"
            onInput={(e) => setCode(e.currentTarget.value)} />
        </label>
        <Button disabled={busy() || !code().trim() || !r().capi_on} onClick={sendTest}>
          {busy() ? "Sending…" : "Send test batch"}
        </Button>
        <p class="text-xs text-[#8f96ad] basis-full">
          Events Manager ▸ this client's dataset ▸ Test events shows the code. Up to 5 of the client's
          stages from the last 7 days go to Meta marked as a test, so they show there and nowhere else.
          Nothing is sent while Meta writes are off; nothing here changes what was already sent.
        </p>
      </div>
    </Card>
  );
}
