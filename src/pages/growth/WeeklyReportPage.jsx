import { For, Show, createEffect, createResource, createSignal } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import ClientPicker from "../../components/crm/ClientPicker";
import PilotBadge from "../../components/common/PilotBadge";
import WeeklyReportView from "../../components/growth/WeeklyReportView";
import {
  saveWeeklyLines, sendWeeklyTest, weeklyAiNote, weeklyPreview, weeklyReport, weeklyReports,
} from "../../services/growth";
import {
  Badge, Button, Card, Empty, ErrorNote, Loading, PageHeader, Table, currentRole, fmtWhen, inputCls, useToast,
} from "../../components/crm/ui";
import { countText, linesProblem, pctText, splitLines, weekChoices, weekLabel } from "../../utils/growth4";

// Performance > Weekly report (Growth 4).
//
// A client admin reads its own weekly reports here (the email's "Open this report" button lands on
// ?week=), drawn from the counts: never money, never a lead's name. Staff (admin, coordination and
// a campaign manager for the clients they look after) choose a client and a week to see the email
// exactly as it would go out, add "What we did this week", ask Claude for a three-line note (only
// while the server has it on; a person approves it), and "Send test to me", which with sending off
// only says what would have been sent. A client's salesperson has no access.
const STAFF = ["admin", "coordination", "campaign_manager"];
const STATE_TONE = { sent: "green", dry_run: "navy", skipped: "slate", failed: "crimson", draft: "gold" };

export default function WeeklyReportPage() {
  return STAFF.includes(currentRole()) ? <StaffWeekly /> : <ClientWeekly />;
}

// ─── The client admin ────────────────────────────────────────────────────────
function ClientWeekly() {
  const [sp, setSp] = useSearchParams();
  const [list] = createResource(() => weeklyReports().then((r) => r.data));
  const items = () => list()?.items ?? [];
  const chosen = () => {
    const all = items();
    return (sp.week && all.find((i) => i.week_start === sp.week)) || all[0] || null;
  };
  const [detail] = createResource(() => chosen()?.id, (id) => weeklyReport(id).then((r) => r.data));

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6 max-w-5xl">
      <PageHeader title="Weekly report"
        sub="Your leads week by week, Monday to Sunday, with how far they got. A new report comes every Monday morning." />
      <ErrorNote error={list.error} />
      <Show when={list()} fallback={<Show when={!list.error}><Loading /></Show>}>
        <Show when={list().switched_on}
          fallback={<Card><Empty>The weekly report is not switched on for you yet. Your account manager can switch it on.</Empty></Card>}>
          <Show when={items().length} fallback={<Card><Empty>No weekly report yet. The first one comes on a Monday morning.</Empty></Card>}>
            <div class="mb-4">
              <select class={inputCls + " !w-auto"} aria-label="Week"
                onChange={(e) => setSp({ week: e.currentTarget.value })}>
                <For each={items()}>
                  {(i) => <option value={i.week_start} selected={chosen()?.week_start === i.week_start}>{i.label}</option>}
                </For>
              </select>
            </div>
            <ErrorNote error={detail.error} />
            <Show when={detail()} fallback={<Show when={!detail.error}><Loading /></Show>}>
              <WeeklyReportView data={detail().data} />
            </Show>
          </Show>
        </Show>
      </Show>
    </div>
  );
}

// ─── AAJneeti's team ─────────────────────────────────────────────────────────
function StaffWeekly() {
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const weeks = weekChoices(Date.now(), 12);
  const [client, setClient] = createSignal(sp.client ?? "");
  const [week, setWeek] = createSignal(sp.week ?? weeks[0].value);
  const [tick, setTick] = createSignal(0);
  // A week from a link (?week=) older than the list still shows by name in the picker.
  const weekList = () => (weeks.some((w) => w.value === week()) ? weeks : [{ value: week(), label: weekLabel(week()) }, ...weeks]);
  const choose = (c, w) => {
    setClient(c);
    setWeek(w);
    setSp({ client: c || undefined, week: w || undefined });
  };

  const [preview] = createResource(
    () => (client() ? { c: client(), w: week(), n: tick() } : null),
    ({ c, w }) => weeklyPreview(c, w).then((r) => r.data),
  );
  const [history] = createResource(
    () => (client() ? { c: client(), n: tick() } : null),
    ({ c }) => weeklyReports({ client: c }).then((r) => r.data),
  );

  const [linesText, setLinesText] = createSignal("");
  const [aiText, setAiText] = createSignal("");
  createEffect(() => {
    const p = preview();
    if (!p) return;
    setLinesText((p.cm_lines ?? []).join("\n"));
    setAiText((p.ai?.lines ?? []).join("\n"));
  });
  const lines = () => splitLines(linesText(), preview()?.max_lines ?? 5, preview()?.line_max ?? 200);
  const linesWarn = () => linesProblem(lines(), preview()?.max_lines ?? 5);
  const [busy, setBusy] = createSignal("");
  const [testResult, setTestResult] = createSignal(null);

  const run = async (what, fn, done) => {
    setBusy(what);
    try {
      const r = await fn();
      done?.(r);
      setTick(tick() + 1);
    } catch (e) {
      toast.show(e.message || "That did not work.", "crimson");
    } finally {
      setBusy("");
    }
  };
  const saveLines = () => run("lines", () => saveWeeklyLines(client(), week(), lines()), () => toast.show("Saved."));
  const sendTest = () => run("test", () => sendWeeklyTest(client(), week()), (r) => setTestResult({ ...r.data, message: r.message }));
  const ai = (action) => run(`ai-${action}`, () =>
    weeklyAiNote(client(), week(), action, action === "approve" ? splitLines(aiText(), 3) : undefined),
  (r) => toast.show(r.message || "Done."));

  const p = () => preview();
  const sw = () => p()?.switches ?? {};

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="Weekly report"
        sub="Every Monday at 10:00 India time each client with the weekly report ticked gets last week's counts by email: leads, projects, feedback, site visits, bookings and speed to lead. Never money. Choose a client and a week to see exactly what goes out."
        actions={
          <>
            <ClientPicker class="!w-auto max-w-[240px]" value={client()} placeholder="Choose a client"
              onChange={(c) => choose(c, week())} />
            <select class={inputCls + " !w-auto"} aria-label="Week" onChange={(e) => choose(client(), e.currentTarget.value)}>
              <For each={weekList()}>{(w) => <option value={w.value} selected={w.value === week()}>{w.label}</option>}</For>
            </select>
          </>
        } />

      <div class="flex flex-wrap items-center gap-1.5 mb-4">
        <Badge tone={sw().weekly_report_enabled ? "green" : "slate"}>Weekly report: {sw().weekly_report_enabled ? "on" : "off"}</Badge>
        <Badge tone={sw().messaging_enabled ? "green" : "slate"}>Sending: {sw().messaging_enabled ? "on" : "off"}</Badge>
        <Badge tone={sw().weekly_report_ai_note ? "green" : "slate"}>Claude's note: {sw().weekly_report_ai_note ? "on" : "off"}</Badge>
      </div>

      <Show when={client()} fallback={<Card><Empty>Choose a client to see its report for the week.</Empty></Card>}>
        <ErrorNote error={preview.error} />
        <Show when={p()} fallback={<Show when={!preview.error}><Loading /></Show>}>
          <Card class="p-4 mb-4">
            <div class="flex flex-wrap items-center gap-2">
              <p class="font-semibold text-[#141826] dark:text-gray-100">
                {p().client_name}<PilotBadge clientId={p().client_id} nomenId={p().nomen_id} />
              </p>
              <span class="text-sm text-[#5d6478] dark:text-gray-400">{weekLabel(p().week_start)}</span>
              <Show when={p().published}>
                <Badge tone={STATE_TONE[p().report?.state] ?? "slate"}>{p().report?.state_label ?? "Gone out"}</Badge>
              </Show>
            </div>
            <Show when={p().not_visible}>
              <p class="mt-2 text-sm text-[#B07A14]">No report for this week: this client sees data only from {p().visible_from}.</p>
            </Show>
            <Show when={!p().published}>
              <Show when={p().would_send?.would_send}
                fallback={
                  <div class="mt-2 text-sm text-[#5d6478] dark:text-gray-300">
                    <p class="font-semibold">It would not go out now:</p>
                    <ul class="list-disc pl-5"><For each={p().would_send?.reasons ?? []}>{(r) => <li>{r}</li>}</For></ul>
                  </div>
                }>
                <p class="mt-2 text-sm text-[#15966A]">It goes out on Monday at 10:00 India time.</p>
              </Show>
            </Show>
            <p class="mt-2 text-xs text-[#8f96ad]">
              To: {(p().recipients?.to ?? []).join(", ") || "nobody (no email address)"}
              <Show when={p().recipients?.cc?.length}> · Copy to the account manager: {p().recipients.cc.join(", ")}</Show>
              <Show when={p().recipients?.whatsapp}> · WhatsApp {p().recipients.whatsapp} once a provider is chosen</Show>
            </p>
            <Show when={p().problems?.length}>
              <p class="mt-2 text-sm text-[#990010]">The client-safe check would stop this report: {p().problems.join("; ")}</p>
            </Show>
          </Card>

          <div class="grid xl:grid-cols-[minmax(0,1fr)_380px] gap-4">
            <Card class="p-2 overflow-hidden">
              <p class="px-2 pt-1 pb-2 text-xs text-[#8f96ad]">Subject: {p().subject}</p>
              {/* The email exactly as it goes out, in a sandbox: no scripts, no links that act. */}
              <iframe title="The email as it goes out" sandbox="" srcdoc={p().html}
                class="w-full h-[900px] rounded-xl border border-[#e3e5ee] dark:border-[#232a42] bg-white" />
            </Card>

            <div class="space-y-4">
              <Card class="p-4">
                <p class="text-sm font-semibold text-[#141826] dark:text-gray-100">What we did this week</p>
                <p class="text-xs text-[#8f96ad] mb-2">
                  Up to {p().max_lines ?? 5} short lines for the client, one per line. The client reads them: no spend, CPL, margin or rupee figures.
                </p>
                <textarea class={inputCls + " min-h-[120px]"} value={linesText()} disabled={!p().editable}
                  onInput={(e) => setLinesText(e.currentTarget.value)}
                  placeholder={"Paused the weakest ad set\nAdded a video of the site tour"} />
                <Show when={linesWarn()}><p class="mt-1 text-xs text-[#990010]">{linesWarn()}</p></Show>
                <div class="mt-2 flex items-center gap-2">
                  <Button kind="primary" disabled={!p().editable || !!linesWarn() || busy() === "lines"} onClick={saveLines}>
                    {busy() === "lines" ? "Saving…" : "Save lines"}
                  </Button>
                  <Show when={!p().editable}><span class="text-xs text-[#8f96ad]">This week's report has gone out.</span></Show>
                </div>
              </Card>

              <Show when={p().ai?.enabled}>
                <Card class="p-4">
                  <p class="text-sm font-semibold text-[#141826] dark:text-gray-100">Claude's note</p>
                  <p class="text-xs text-[#8f96ad] mb-2">
                    Three plain lines from this week's counts. Nothing goes to the client until you approve it.
                  </p>
                  <Show when={p().ai.state === "suggested" || p().ai.state === "approved"}>
                    <textarea class={inputCls + " min-h-[90px]"} value={aiText()} disabled={!p().editable || p().ai.state === "approved"}
                      onInput={(e) => setAiText(e.currentTarget.value)} />
                  </Show>
                  <div class="mt-2 flex flex-wrap items-center gap-2">
                    <Show when={p().editable && p().ai.state !== "approved"}>
                      <Button disabled={!!busy()} onClick={() => ai("suggest")}>{busy() === "ai-suggest" ? "Asking…" : "Suggest lines"}</Button>
                    </Show>
                    <Show when={p().editable && p().ai.state === "suggested"}>
                      <Button kind="green" disabled={!!busy()} onClick={() => ai("approve")}>Approve</Button>
                      <Button kind="danger" disabled={!!busy()} onClick={() => ai("dismiss")}>Dismiss</Button>
                    </Show>
                    <Show when={p().ai.state === "approved"}><Badge tone="green">Approved: in the report</Badge></Show>
                    <Show when={p().ai.state === "dismissed"}><Badge tone="slate">Dismissed</Badge></Show>
                  </div>
                </Card>
              </Show>

              <Card class="p-4">
                <p class="text-sm font-semibold text-[#141826] dark:text-gray-100">Send test to me</p>
                <p class="text-xs text-[#8f96ad] mb-2">
                  This email, marked [Test], to your own address only. While sending is switched off nothing is sent: it says what would have been.
                </p>
                <Button disabled={busy() === "test"} onClick={sendTest}>{busy() === "test" ? "Sending…" : "Send test to me"}</Button>
                <Show when={testResult()}>
                  <p class={`mt-2 text-sm ${testResult().sent ? "text-[#15966A]" : "text-[#5d6478] dark:text-gray-300"}`}>
                    {testResult().message}
                  </p>
                  <Show when={!testResult().sent}>
                    <p class="text-xs text-[#8f96ad]">Would go to {testResult().to}: “{testResult().subject}”</p>
                  </Show>
                </Show>
              </Card>
            </div>
          </div>
        </Show>

        <Card class="mt-4">
          <p class="px-4 pt-4 text-sm font-semibold text-[#141826] dark:text-gray-100">Reports stored for this client</p>
          <ErrorNote error={history.error} />
          <Show when={history()} fallback={<Show when={!history.error}><Loading /></Show>}>
            <Show when={history().items?.length} fallback={<Empty>None yet.</Empty>}>
              <Table rows={history().items} onRow={(r) => choose(client(), r.week_start)} cols={[
                { key: "label", label: "Week" },
                { key: "leads", label: "Leads", class: "text-right tabular-nums", render: (r) => countText(r.leads) },
                { key: "coverage_pct", label: "With feedback", class: "text-right", render: (r) => pctText(r.coverage_pct) },
                { key: "state", label: "Result", render: (r) => (
                  <div>
                    <Badge tone={STATE_TONE[r.state] ?? "slate"}>{r.state_label}</Badge>
                    <Show when={r.error}><p class="text-xs text-[#5d6478] mt-0.5 max-w-[260px]">{r.error}</p></Show>
                  </div>) },
                { key: "sent_at", label: "Sent", render: (r) => fmtWhen(r.sent_at ?? r.published_at) },
                { key: "open_count", label: "Opened in the app", class: "text-right tabular-nums",
                  render: (r) => (r.open_count ? `${r.open_count} time${r.open_count === 1 ? "" : "s"}` : "—") },
              ]} />
            </Show>
          </Show>
        </Card>
      </Show>
      <toast.View />
    </div>
  );
}
