import { For, Show, createEffect, createResource, createSignal } from "solid-js";
import PilotBadge from "../../components/common/PilotBadge";
import { computeHealth, healthDetail, healthTable, setHealthConcern } from "../../services/growth";
import {
  Badge, Button, Card, Drawer, Empty, ErrorNote, Loading, PageHeader, Table, Tile, inputCls, useToast,
} from "../../components/crm/ui";
import { bandLabel, bandTone, scoreChange, signalsLine, sparkPath, worstFirst } from "../../utils/growth4";

// Clients > Health (Growth 4). INTERNAL: AAJneeti's admins see every active client, an account
// manager the clients assigned to them; anyone else, a client included, is refused by the server.
// A score from 0 to 100 every Monday (and on demand): green at 70 and over, amber 40 to 69, red
// under 40, worst first, with the three reasons that pull it down most. Click a row for each
// signal, its weight, the last 12 weeks and the account manager's concern flag.
export default function ClientHealthPage() {
  const toast = useToast();
  const [tick, setTick] = createSignal(0);
  const [data] = createResource(tick, () => healthTable().then((r) => r.data));
  const [open, setOpen] = createSignal(null);
  const rows = () => worstFirst(data()?.items ?? []);
  const count = (band) => rows().filter((r) => r.band === band).length;

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="Client health"
        sub="Worked out every Monday morning from up to eight signals: feedback, CPL against the ideal, lead volume, top-ups, replacements, speed to lead, use of META 3.0 and the account manager's concern. A signal with no data is left out and the others share its weight. Internal only: clients never see it."
        actions={<Button onClick={() => setTick(tick() + 1)}>Refresh</Button>} />
      <ErrorNote error={data.error} />
      <Show when={data()} fallback={<Show when={!data.error}><Loading /></Show>}>
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <Tile label="Red" value={count("red")} valueClass="text-[#990010] dark:text-red-300" />
          <Tile label="Amber" value={count("amber")} valueClass="text-[#B07A14] dark:text-amber-300" />
          <Tile label="Green" value={count("green")} valueClass="text-[#15966A] dark:text-green-300" />
          <Tile label="Not enough data" value={count("unknown")} />
        </div>
        <div class="flex flex-wrap items-center gap-1.5 mb-4">
          <Badge tone={data().alerts_enabled ? "green" : "slate"}>Band-drop alerts: {data().alerts_enabled ? "on" : "off"}</Badge>
          <span class="text-xs text-[#8f96ad]">
            Weights: {(data().signals ?? []).map((s) => `${s.label} ${data().weights?.[s.key] ?? 0}`).join(", ")}. At least {data().min_signals} signals for a score.
          </span>
        </div>
        <Card>
          <Show when={rows().length} fallback={<Empty>No active client to show.</Empty>}>
            <Table rows={rows()} onRow={(r) => setOpen(r.client_id)} cols={[
              { key: "band", label: "Health", render: (r) => (
                <div class="flex items-center gap-2 whitespace-nowrap">
                  <Badge tone={bandTone(r.band)}>{bandLabel(r.band)}</Badge>
                  <span class="tabular-nums font-semibold">{r.score ?? "—"}</span>
                </div>) },
              { key: "change", label: "Change", class: "text-right tabular-nums", render: (r) => scoreChange(r.change) },
              { key: "client_name", label: "Client", render: (r) => (
                <span class="font-semibold">{r.client_name}<PilotBadge clientId={r.client_id} nomenId={r.nomen_id} /></span>) },
              { key: "reasons", label: "Why", render: (r) => (
                <ul class="text-xs text-[#5d6478] dark:text-gray-400 max-w-[420px] space-y-0.5">
                  <For each={r.date ? r.reasons : ["Not worked out yet."]}>{(x) => <li>{x}</li>}</For>
                </ul>) },
              { key: "signals_used", label: "Signals", class: "whitespace-nowrap text-xs text-[#5d6478]",
                render: (r) => (r.date ? `${r.signals_used} of ${r.signals_total}` : "—") },
              { key: "account_managers", label: "Account manager", render: (r) => r.account_managers?.join(", ") || "—" },
              { key: "date", label: "Worked out", class: "whitespace-nowrap", render: (r) => r.date ?? "—" },
            ]} />
          </Show>
        </Card>
      </Show>
      <Drawer open={open() != null} onClose={() => setOpen(null)}>
        <Show when={open()} keyed>
          {(id) => (
            <HealthDrawer clientId={id} onClose={() => setOpen(null)}
              onChanged={(m) => { toast.show(m); setTick(tick() + 1); }} onError={(m) => toast.show(m, "crimson")} />
          )}
        </Show>
      </Drawer>
      <toast.View />
    </div>
  );
}

function Sparkline(props) {
  const W = 240;
  const H = 48;
  return (
    <div>
      <svg viewBox={`-2 -2 ${W + 4} ${H + 4}`} class="w-full h-14" role="img" aria-label="Score over the last 12 weeks">
        <line x1="0" x2={W} y1={H - 0.7 * H} y2={H - 0.7 * H} stroke="#15966A" stroke-dasharray="3 3" stroke-width="1" opacity="0.5" />
        <line x1="0" x2={W} y1={H - 0.4 * H} y2={H - 0.4 * H} stroke="#990010" stroke-dasharray="3 3" stroke-width="1" opacity="0.5" />
        <path d={sparkPath(props.points, W, H)} fill="none" stroke="currentColor" stroke-width="2" class="text-[#141826] dark:text-gray-100" />
      </svg>
      <div class="flex justify-between text-[11px] text-[#8f96ad]">
        <span>{props.points?.[0]?.week ?? ""}</span>
        <span>{props.points?.length ? props.points[props.points.length - 1].week : ""}</span>
      </div>
    </div>
  );
}

function HealthDrawer(props) {
  const [d, { mutate }] = createResource(() => props.clientId, (id) => healthDetail(id).then((r) => r.data));
  const [concern, setConcern] = createSignal(false);
  const [note, setNote] = createSignal("");
  const [busy, setBusy] = createSignal("");
  createEffect(() => {
    const x = d();
    if (!x) return;
    setConcern(!!x.concern?.on);
    setNote(x.concern?.note ?? "");
  });
  const latest = () => d()?.latest;
  const act = async (what, fn, message) => {
    setBusy(what);
    try {
      const r = await fn();
      mutate(r.data);
      props.onChanged?.(r.message || message);
    } catch (e) {
      props.onError?.(e.message || "That did not work.");
    } finally {
      setBusy("");
    }
  };

  return (
    <div class="p-5">
      <div class="flex items-start justify-between gap-3 mb-3">
        <div>
          <p class="text-lg font-bold text-[#141826] dark:text-gray-50">
            {d()?.client_name ?? "…"}<Show when={d()}><PilotBadge clientId={d().client_id} nomenId={d().nomen_id} /></Show>
          </p>
          <Show when={d()?.account_managers?.length}>
            <p class="text-xs text-[#8f96ad]">Account manager: {d().account_managers.join(", ")}</p>
          </Show>
        </div>
        <button class="text-[#8f96ad] hover:text-[#141826] text-xl leading-none" onClick={() => props.onClose?.()}>×</button>
      </div>
      <ErrorNote error={d.error} />
      <Show when={d()} fallback={<Show when={!d.error}><Loading /></Show>}>
        <Show when={latest()} fallback={<p class="text-sm text-[#8f96ad] mb-3">Not worked out yet.</p>}>
          <div class="flex items-center gap-2 mb-1">
            <Badge tone={bandTone(latest().band)}>{bandLabel(latest().band)}</Badge>
            <span class="text-2xl font-extrabold tabular-nums">{latest().score ?? "—"}</span>
            <span class="text-xs text-[#8f96ad]">{signalsLine(latest().signals_used, latest().signals_total)} · {latest().date}</span>
          </div>
          <Show when={latest().prev_band}>
            <p class="text-xs text-[#8f96ad] mb-3">Before: {bandLabel(latest().prev_band)} {latest().prev_score ?? ""}</p>
          </Show>
        </Show>
        <Card class="p-3 mb-4">
          <p class="text-xs font-semibold text-[#5d6478] dark:text-gray-400 mb-1">The last 12 weeks</p>
          <Show when={d().sparkline?.length} fallback={<p class="text-sm text-[#8f96ad]">No weeks yet.</p>}>
            <Sparkline points={d().sparkline} />
          </Show>
        </Card>
        <Show when={latest()}>
          <p class="text-sm font-semibold text-[#141826] dark:text-gray-100 mb-2">Signals</p>
          <div class="space-y-2.5 mb-4">
            <For each={Object.entries(latest().signals ?? {})}>
              {([key, s]) => (
                <div>
                  <div class="flex items-center justify-between text-sm">
                    <span class="font-semibold text-[#141826] dark:text-gray-100">{s.label ?? key}</span>
                    <span class="text-xs text-[#8f96ad]">weight {s.weight}</span>
                  </div>
                  <Show when={s.score != null}
                    fallback={<p class="text-xs text-[#8f96ad]">No data, left out: {s.missing}</p>}>
                    <div class="flex items-center gap-2">
                      <div class="flex-1 h-2 rounded-full bg-[#F1F4F9] dark:bg-gray-800 overflow-hidden">
                        <div class={`h-full rounded-full ${s.score >= 70 ? "bg-[#15966A]" : s.score >= 40 ? "bg-[#B07A14]" : "bg-[#990010]"}`}
                          style={{ width: `${Math.max(2, s.score)}%` }} />
                      </div>
                      <span class="text-xs tabular-nums w-8 text-right">{s.score}</span>
                    </div>
                    <p class="text-xs text-[#5d6478] dark:text-gray-400">{s.text}</p>
                  </Show>
                </div>
              )}
            </For>
          </div>
        </Show>
        <Card class="p-3 mb-4">
          <label class="flex items-start gap-2.5 text-sm cursor-pointer">
            <input type="checkbox" class="mt-0.5 accent-[#990010]" checked={concern()} onChange={(e) => setConcern(e.currentTarget.checked)} />
            <span>
              <span class="font-semibold text-[#141826] dark:text-gray-100">I have a concern about this client</span>
              <span class="block text-xs text-[#8f96ad]">Counts as one signal (weight {d().weights?.concern ?? 10}). Taken in the next time the score is worked out.</span>
            </span>
          </label>
          <Show when={concern()}>
            <input class={inputCls + " mt-2"} maxLength={300} value={note()} placeholder="What worries you, in a few words"
              onInput={(e) => setNote(e.currentTarget.value)} />
          </Show>
          <Show when={d().concern?.by}>
            <p class="text-xs text-[#8f96ad] mt-1">Last set by {d().concern.by}.</p>
          </Show>
          <div class="mt-2">
            <Button disabled={!!busy()} onClick={() => act("concern", () => setHealthConcern(props.clientId, concern(), note()), "Saved.")}>
              {busy() === "concern" ? "Saving…" : "Save"}
            </Button>
          </div>
        </Card>
        <Button kind="primary" disabled={!!busy()}
          onClick={() => act("compute", () => computeHealth(props.clientId), "Worked out again.")}>
          {busy() === "compute" ? "Working it out…" : "Work it out again now"}
        </Button>
      </Show>
    </div>
  );
}
