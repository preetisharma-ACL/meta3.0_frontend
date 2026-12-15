import { For, Show, createResource, createSignal } from "solid-js";
import {
  CHECK_LABEL, CHECK_TONE, answerCheck, launchChecks, launchHistory, runChecks, runCreativeCheck,
} from "../../services/launch";
import { Badge, Button, Card, ErrorNote, Loading, fmtWhen, inputCls } from "../../components/crm/ui";

// ─── The safety checklist, as the campaign manager sees it ────────────────────
// Nineteen checks read the draft before it can be created in Meta. A red line has
// to be answered — either "yes, I've checked it" by the CM, or waved through with
// a reason by a Tier 1 manager or an admin. An amber line is only said out loud.
// Nothing here changes the draft; the answers are kept for ever, next to who gave
// them, so an approval can be read back months later.

const TONE_CLS = {
  green: "text-[#15966A]", gold: "text-[#B07A14]", crimson: "text-[#990010]", slate: "text-[#8f96ad]",
};
const DOT_CLS = {
  green: "bg-[#15966A]", gold: "bg-[#B07A14]", crimson: "bg-[#990010]", slate: "bg-[#8f96ad]",
};
const SOURCE_SHORT = { form: "the form", quick: "quick launch", chat: "the chat", describe: "describe", ai: "the assistant", system: "META" };

// Evidence is whatever the check had in its hand. It is shown plainly, and never
// as raw JSON: a CM should be able to read it without being told what a key is.
const evidenceLines = (ev) => {
  if (!ev || typeof ev !== "object") return [];
  const out = [];
  const say = (v) => {
    if (v == null || v === "") return "—";
    if (Array.isArray(v)) return v.length ? v.map(say).join(", ") : "none";
    if (typeof v === "object") {
      return Object.entries(v).filter(([, x]) => x != null && x !== "").map(([k, x]) => `${k.replace(/_/g, " ")}: ${say(x)}`).join(", ");
    }
    if (typeof v === "boolean") return v ? "yes" : "no";
    return String(v);
  };
  Object.entries(ev).forEach(([k, v]) => {
    if (k === "staff_only" || v == null || v === "" || (Array.isArray(v) && !v.length)) return;
    out.push(`${k.replace(/_/g, " ")} — ${say(v)}`);
  });
  return out;
};

function Line(p) {
  const [note, setNote] = createSignal("");
  const [open, setOpen] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const r = () => p.row;
  const tone = () => CHECK_TONE[r().level] || "slate";
  // A red line a CM may tick themselves, versus one only an admin can wave through.
  const mine = () => !r().needs_admin || p.canOverride;
  const send = async () => {
    if (r().needs_note && !note().trim()) {
      p.toast?.show("Write a line saying what you checked or why it is fine.", "crimson");
      return;
    }
    setBusy(true);
    try {
      await p.onAnswer(r().key, note().trim());
      setNote("");
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <li class="py-2.5 border-b border-[#e3e5ee] dark:border-gray-700 last:border-0">
      <div class="flex items-start gap-2.5">
        <span class={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${DOT_CLS[tone()]}`} aria-hidden="true" />
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-sm font-semibold text-[#141826] dark:text-gray-100">{r().title}</span>
            <Show when={r().level !== "ok"}>
              <Badge tone={tone()}>{CHECK_LABEL[r().level] || r().level_label}</Badge>
            </Show>
            <Show when={r().answered}><Badge tone="green">Answered</Badge></Show>
            <Show when={r().answer?.stale}><Badge tone="slate">Answer is out of date</Badge></Show>
          </div>
          <p class={`text-sm mt-0.5 ${r().level === "ok" ? "text-[#8f96ad]" : TONE_CLS[tone()]}`}>{r().message}</p>
          <Show when={evidenceLines(r().evidence).length}>
            <ul class="mt-1 text-xs text-[#8f96ad] space-y-0.5">
              <For each={evidenceLines(r().evidence)}>{(x) => <li>{x}</li>}</For>
            </ul>
          </Show>
          <Show when={r().answer}>
            <p class="mt-1 text-xs text-[#8f96ad]">
              {r().answer.answer_label} by {r().answer.who || "someone"} · {fmtWhen(r().answer.at)}
              <Show when={r().answer.note}> · “{r().answer.note}”</Show>
            </p>
          </Show>

          {/* Only a block that nobody has answered yet asks for anything. */}
          <Show when={r().level === "block" && !r().answered}>
            <Show when={mine()} fallback={
              <p class="mt-1.5 text-xs text-[#990010]">A Tier 1 manager or an admin has to answer this one.</p>
            }>
              <Show when={open()} fallback={
                <button type="button" class="mt-1.5 text-xs font-semibold text-[#990010] underline" onClick={() => setOpen(true)}>
                  {r().needs_admin ? "Wave this through" : "I've checked this"}
                </button>
              }>
                <div class="mt-2">
                  <textarea class={inputCls} rows="2" value={note()} onInput={(e) => setNote(e.currentTarget.value)}
                    placeholder={r().needs_admin ? "Why is this all right? Everyone who reads the approval sees this." : "What did you check? (optional)"} />
                  <div class="flex items-center gap-2 mt-1.5">
                    <Button class="!min-h-[34px]" kind="primary" disabled={busy()} onClick={send}>
                      {busy() ? "Saving…" : r().needs_admin ? "Wave it through" : "Yes, I've checked it"}
                    </Button>
                    <button type="button" class="text-xs text-[#8f96ad]" onClick={() => { setOpen(false); setNote(""); }}>Cancel</button>
                  </div>
                </div>
              </Show>
            </Show>
          </Show>
        </div>
      </div>
    </li>
  );
}

export default function Checklist(props) {
  const [tab, setTab] = createSignal("checks");
  const [err, setErr] = createSignal(null);
  const [busy, setBusy] = createSignal("");
  const [data, { mutate, refetch }] = createResource(() => props.id, (id) => launchChecks(id).then((r) => r.data));
  const [hist, { refetch: refetchHist }] = createResource(
    () => (tab() === "history" ? props.id : null), (id) => launchHistory(id).then((r) => r.data));

  const checks = () => data()?.checks || [];
  const open = () => data()?.open || {};
  const blocks = () => checks().filter((c) => c.level === "block" && !c.answered);
  const waiting = () => blocks().length;

  const again = async () => {
    setBusy("run"); setErr(null);
    try {
      const r = await runChecks(props.id);
      mutate(r.data);
      props.toast?.show("Checked again.");
    } catch (e) { setErr(e); } finally { setBusy(""); }
  };
  const answer = async (key, note) => {
    setErr(null);
    try {
      const r = await answerCheck(props.id, key, { note, _source: "form" });
      mutate((d) => ({ ...d, checks: r.data.checks, open: r.data.open }));
      props.onAnswered?.(r.data.problems);
      props.toast?.show("Noted.");
    } catch (e) { setErr(e); throw e; }
  };
  const readAds = async () => {
    setBusy("ai"); setErr(null);
    try {
      const r = await runCreativeCheck(props.id);
      props.toast?.show(r.message || "Reading the ads.");
      // The worker writes its finding into the checklist, so look again in a while.
      setTimeout(() => refetch(), 20000);
    } catch (e) { setErr(e); } finally { setBusy(""); }
  };

  return (
    <Card class="p-5 mb-4">
      <div class="flex items-center justify-between gap-3 flex-wrap mb-1">
        <div class="flex items-center gap-2.5">
          <h2 class="text-base font-bold text-[#141826] dark:text-gray-50">Before launch</h2>
          <Show when={!data.loading}>
            <Show when={waiting()} fallback={<Badge tone="green">Nothing left to answer</Badge>}>
              <Badge tone="crimson">{waiting()} to answer</Badge>
            </Show>
            <Show when={open().warn}><Badge tone="gold">{open().warn} worth a look</Badge></Show>
            <Show when={open().unknown}><Badge tone="slate">{open().unknown} can't tell</Badge></Show>
          </Show>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" class={`text-xs font-semibold ${tab() === "checks" ? "text-[#990010] underline" : "text-[#8f96ad]"}`}
            onClick={() => setTab("checks")}>Checklist</button>
          <button type="button" class={`text-xs font-semibold ${tab() === "history" ? "text-[#990010] underline" : "text-[#8f96ad]"}`}
            onClick={() => { setTab("history"); refetchHist(); }}>What changed</button>
        </div>
      </div>
      <p class="text-xs text-[#8f96ad] mb-3">
        META reads the draft the way a manager would before approving it. A red line has to be answered
        before the campaign can be made in Meta. Answers are kept with the approval.
      </p>

      <Show when={err()}><ErrorNote error={err()} /></Show>

      <Show when={tab() === "checks"} fallback={
        <Show when={!hist.loading} fallback={<Loading />}>
          <Show when={(hist()?.events || []).length} fallback={<p class="text-sm text-[#8f96ad]">Nothing has been changed yet.</p>}>
            <ul class="text-sm space-y-1.5 max-h-[40vh] overflow-y-auto">
              <For each={hist().events}>{(e) => (
                <li class="border-b border-[#e3e5ee] dark:border-gray-700 last:border-0 pb-1.5">
                  <span class="font-semibold text-[#141826] dark:text-gray-100">{e.field.replace(/_/g, " ")}</span>
                  <span class="text-[#8f96ad]"> · {e.who || "META"} · {fmtWhen(e.at)} · {SOURCE_SHORT[e.source] || e.source_label}</span>
                  <div class="text-xs text-[#8f96ad] truncate">{e.old || "—"} → <span class="text-[#141826] dark:text-gray-200">{e.new || "—"}</span></div>
                </li>
              )}</For>
            </ul>
          </Show>
        </Show>
      }>
        <Show when={!data.loading} fallback={<Loading />}>
          <Show when={checks().length} fallback={
            <p class="text-sm text-[#8f96ad]">Nothing has been checked yet. Press “Check again” once the draft is filled in.</p>
          }>
            <ul>
              <For each={checks()}>{(row) => (
                <Line row={row} canOverride={!!data().can_override} toast={props.toast} onAnswer={answer} />
              )}</For>
            </ul>
          </Show>
        </Show>
        <div class="flex items-center gap-2 mt-3 flex-wrap">
          <Button class="!min-h-[34px]" disabled={!!busy()} onClick={again}>{busy() === "run" ? "Checking…" : "Check again"}</Button>
          <Show when={props.canEdit}>
            <Button class="!min-h-[34px]" disabled={!!busy()} onClick={readAds}>{busy() === "ai" ? "Starting…" : "Check the videos and images"}</Button>
          </Show>
          <Show when={!data.loading && !data()?.ai}>
            <span class="text-xs text-[#8f96ad]">Reading the videos is switched off on this server, so watch each ad yourself.</span>
          </Show>
        </div>
      </Show>
    </Card>
  );
}
