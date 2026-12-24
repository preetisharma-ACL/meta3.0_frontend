import { For, Show, createEffect, createMemo, createResource, createSignal, on } from "solid-js";
import {
  CHECK_LABEL, CHECK_TONE, answerChangeCheck, answerCheck, changeChecks, launchChecks, launchHistory,
  runChangeChecks, runChangeCreativeCheck, runChecks, runCreativeCheck,
} from "../../services/launch";
import { Badge, Button, Card, ErrorNote, Loading, fmtWhen, inputCls } from "../../components/crm/ui";
import RequestBudgetModal from "../../components/budget/RequestBudgetModal";
import ApprovalCard from "./ApprovalCard";
import { Issues, ReraLine } from "../../components/prerera/LaunchPanel";
import { EOI, PRELAUNCH, changeScope, foldRera, goToPart, isPreReraKey, launchScope, noOverride, noOverrideText, partOf, standsText } from "./preReraRules";

// ─── The safety checklist, as the campaign manager sees it ────────────────────
// The checks read the draft before it can be created in Meta. Every line that is
// not fine needs a named person's answer: a red line, an amber line and a "can't
// tell" line alike. Some red lines can only be allowed by a Tier 1 manager or an
// admin, with a reason. Nothing here changes the draft; the answers are kept for
// ever, next to who gave them, so an approval can be read back months later.
//
// The same card is used for a change to a campaign that is already in Meta: pass
// `changeId` and it reads and answers that change's own checklist.
//
// Budget control (Step 2g): the budget check blocks a launch that would take the
// client over its allowed daily budget. That line carries `request_prefill`
// ({ client_id, budget_kind, requested_value }) and `needs_admin`; it shows a
// "Request more budget" button (the shared request form, prefilled) next to the
// usual "Allow this, with a reason" that only a Tier 1 manager or an admin has.
//
// Batch 2 item 2 (Fix 4): for a launch the tick lines are replaced by ONE approval card
// (ApprovalCard.jsx: every open line with its reason pre-filled, one Approve, "Needs admin"
// badges). The lines below are kept for a change to a live campaign, and as the fallback
// while the server has no approval-card endpoint. "Check again", History and the AI read of
// the videos stay as they were.
//
// 24 Dec 2026: a line of the RERA rule (preReraRules.noOverride) is never ticked or allowed here by
// anybody, an admin included. It says where it is sorted out, and goes away when that is done.
// `panel` is the answer of the RERA part when it is on the same page: it lists what stands in the way
// already, so here that is one line with a button to it (foldRera).

const TONE_CLS = {
  green: "text-[#15966A]", gold: "text-[#B07A14]", crimson: "text-[#990010]", slate: "text-[#5d6478]",
};
const DOT_CLS = {
  green: "bg-[#15966A]", gold: "bg-[#B07A14]", crimson: "bg-[#990010]", slate: "bg-[#8f96ad]",
};
const SOURCE_SHORT = { form: "the form", quick: "quick launch", chat: "the chat", describe: "describe", ai: "the assistant", system: "META" };
const SLOT_LABEL = { founder: "founder video", project: "project video", static: "static image (older launches)" };
const FIELD_LABEL = {
  copied_from: "Copied from a campaign", audience_split: "Split with another client",
  page_id: "Page", lead_form_id: "Lead form", instagram_user_id: "Instagram", ad_account_id: "Ad account",
  project_nomen: "Project", daily_budget: "Daily budget", ideal_cpl: "Ideal CPL", targeting: "Audience",
  primary_text: "Primary text", cta_type: "Button", name_owner: "Name in the campaign name",
  ticket_size_lakh: "Ticket size", ad_category: "Special ad category",
};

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
    // The wording problems are listed in full under the line; the type's key and the flag are not words for a person.
    if (["issues", "no_override"].includes(k) || v === EOI || v === PRELAUNCH) return;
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
  // A line a CM may tick themselves, versus one only a Tier 1 manager or an admin can allow.
  const mine = () => !r().needs_admin || p.canOverride;
  const fixed = () => noOverride(r());              // the RERA rule: nobody answers it here
  const send = async () => {
    if (r().needs_note && !note().trim()) {
      p.toast?.show(r().needs_admin ? "Write the reason first." : "Write a line saying what you checked.", "crimson");
      return;
    }
    setBusy(true);
    try {
      await p.onAnswer(r().key, note().trim());
      setNote("");
      setOpen(false);
    } catch {
      /* the card shows the reason */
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
              <Badge tone={tone()}>{fixed() && r().level === "block" ? "Blocks it" : CHECK_LABEL[r().level] || r().level_label}</Badge>
            </Show>
            <Show when={r().answered}><Badge tone="green">Answered</Badge></Show>
            <Show when={r().answer?.stale}><Badge tone="slate">This changed. Answer again.</Badge></Show>
          </div>
          <p class={`text-sm mt-0.5 ${r().level === "ok" ? "text-[#8f96ad]" : TONE_CLS[tone()]}`}>{r().message}</p>
          <Show when={r().request_prefill?.client_id != null && r().needs_answer}>
            <button type="button" class="mt-1.5 text-xs font-semibold underline text-[#990010]" onClick={() => p.onRequestBudget?.(r())}>
              Request more budget
            </button>
          </Show>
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

          <Show when={fixed() && r().level !== "ok"}>
            <p class="mt-1.5 text-[13px] text-[#5d6478] dark:text-gray-400">
              {noOverrideText(r())}{" "}
              <Show when={isPreReraKey(r().key)}>
                <button type="button" class="font-semibold underline text-[#990010] dark:text-red-300" onClick={() => p.onGo?.(r())}>Take me there</button>
              </Show>
            </p>
            <Show when={r().evidence?.issues?.length}><div class="mt-2"><Issues issues={r().evidence.issues} /></div></Show>
          </Show>
          {/* Every line that is not fine asks for an answer, until somebody gives one. */}
          <Show when={r().needs_answer && p.canAnswer && !fixed()}>
            <Show when={mine()} fallback={
              <p class="mt-1.5 text-xs text-[#990010]">Only a Tier 1 manager or an admin can allow this one. Ask them to open this launch.</p>
            }>
              <Show when={open()} fallback={
                <button type="button" class={`mt-1.5 text-xs font-semibold underline ${TONE_CLS[tone()]}`} onClick={() => setOpen(true)}>
                  {r().needs_admin ? "Allow this, with a reason" : r().needs_note ? "I've checked this (write a line)" : "I've checked this"}
                </button>
              }>
                <div class="mt-2">
                  <textarea class={inputCls} rows="2" value={note()} onInput={(e) => setNote(e.currentTarget.value)}
                    placeholder={r().needs_admin ? "Why is this all right? The approver reads this."
                      : r().needs_note ? "What did you check? The approver reads this." : "What did you check? (optional)"} />
                  <div class="flex items-center gap-2 mt-1.5">
                    <Button class="!min-h-[34px]" kind="primary" disabled={busy()} onClick={send}>
                      {busy() ? "Saving…" : r().needs_admin ? "Allow it" : "Yes, I've checked it"}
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
  const forChange = () => props.changeId != null;
  const [tab, setTab] = createSignal("checks");
  const [err, setErr] = createSignal(null);
  const [busy, setBusy] = createSignal("");
  // The budget line's "Request more budget": the check row it came from.
  const [requestFor, setRequestFor] = createSignal(null);
  const clientNameOf = (row) => (String(row?.message || "").match(/^This takes (.+?) to ₹/) || [])[1] || "";
  const [data, { mutate, refetch }] = createResource(
    () => (forChange() ? `c${props.changeId}` : props.id != null ? `l${props.id}` : null),
    // A read that fails is shown as a line on the card. It must never take the launch page down.
    () => (forChange() ? changeChecks(props.changeId) : launchChecks(props.id)).then((r) => r.data)
      .catch((e) => { setErr(e); return null; }));
  const [hist, { refetch: refetchHist }] = createResource(
    () => (tab() === "history" && !forChange() ? props.id : null),
    (id) => launchHistory(id).then((r) => r.data).catch((e) => { setErr(e); return { events: [], answers: [] }; }));

  // The draft was saved (or an ad was swapped): the server checked it again, so read it again.
  createEffect(on(() => props.version, () => refetch(), { defer: true }));
  // The approval card reads itself again on the same moves, and after "Check again" here.
  const [cardVer, setCardVer] = createSignal(0);

  const checks = () => data()?.checks || [];
  const waiting = () => checks().filter((c) => c.needs_answer);
  const fold = createMemo(() => foldRera(checks(), props.panel));
  const scope = () => (forChange() ? changeScope(props.changeId) : launchScope(props.id));
  // Beside the RERA part a line that nobody can answer counts as standing in the way, not as one to answer.
  const nobodys = (c) => fold().n > 0 && c.level === "block" && noOverride(c);
  const standing = () => fold().n + fold().lines.filter(nobodys).length;
  const count = (level) => fold().lines.filter((c) => c.needs_answer && c.level === level && !nobodys(c)).length;
  const stale = () => !!data()?.stale;
  // The CM while it is a draft; the CM and the person who approves while it waits for approval
  // (`canAnswer`). The server checks who it is either way.
  const canRun = () => !!props.canEdit || !!props.canAnswer || !!data()?.can_override;
  const titleOf = (key) => checks().find((c) => c.key === key)?.title || key.replace(/_/g, " ");

  const took = (d) => {
    mutate((old) => ({ ...(old || {}), ...d }));
    setCardVer((v) => v + 1);
    if (d.problems) props.onAnswered?.(d.problems);
  };
  const again = async () => {
    setBusy("run"); setErr(null);
    try {
      const r = await (forChange() ? runChangeChecks(props.changeId) : runChecks(props.id));
      took(r.data);
      props.toast?.show("Checked again.");
    } catch (e) { setErr(e); } finally { setBusy(""); }
  };
  const answer = async (key, note) => {
    setErr(null);
    try {
      const body = { note, _source: props.source || "form" };
      const r = await (forChange() ? answerChangeCheck(props.changeId, key, body) : answerCheck(props.id, key, body));
      took(r.data);
      props.toast?.show("Noted.");
    } catch (e) { setErr(e); throw e; }
  };
  const readAds = async () => {
    setBusy("ai"); setErr(null);
    try {
      const r = await (forChange() ? runChangeCreativeCheck(props.changeId) : runCreativeCheck(props.id));
      props.toast?.show(r.message || "Reading the ads.");
      // The worker writes its finding into the checklist, so look again in a while.
      setTimeout(() => refetch(), 20000);
    } catch (e) { setErr(e); } finally { setBusy(""); }
  };

  // One row of the history, in words. `check:location:change12` and `creative:founder` are how the
  // server files them; nobody should have to read that.
  const fieldLabel = (field) => {
    const [kind, key, extra] = String(field || "").split(":");
    if (kind === "check") return `Checklist: ${titleOf(key || "")}${extra ? ` (on change ${extra.replace("change", "")})` : ""}`;
    if (kind === "creative") return `Ad: ${SLOT_LABEL[key] || key || "ad"}`;
    return FIELD_LABEL[field] || String(field || "").replace(/_/g, " ");
  };
  const levelWord = (v) => CHECK_LABEL[v] || v;
  const oldLines = () => (
    <Show when={checks().length} fallback={
      <p class="text-sm text-[#8f96ad]">Nothing has been checked yet. Press “Check again” once it is filled in.</p>
    }>
      <ul>
        <Show when={fold().n}><ReraLine n={fold().n} scope={scope()} /></Show>
        <For each={fold().lines}>{(row) => (
          <Line row={row} canOverride={!!data().can_override} canAnswer={!stale() && (!!props.canEdit || !!props.canAnswer || !!data().can_override)}
            toast={props.toast} onAnswer={answer} onRequestBudget={setRequestFor}
            onGo={(r) => goToPart(scope(), partOf(r))} />
        )}</For>
      </ul>
    </Show>
  );

  return (
    <Card class={`p-5 mb-4 ${props.class ?? ""}`}>
      <div class="flex items-center justify-between gap-3 flex-wrap mb-1">
        <div class="flex items-center gap-2.5 flex-wrap">
          <h2 class="text-base font-bold text-[#141826] dark:text-gray-50">{props.title || "Before launch"}</h2>
          <Show when={data()}>
            <Show when={waiting().length || stale()} fallback={<Badge tone="green">Nothing left to answer</Badge>}>
              <Show when={standing()}><Badge tone="crimson">{standsText(standing())}</Badge></Show>
              <Show when={count("block")}><Badge tone="crimson">{count("block")} must be answered</Badge></Show>
              <Show when={count("warn")}><Badge tone="gold">{count("warn")} to tick</Badge></Show>
              <Show when={count("unknown")}><Badge tone="slate">{count("unknown")} can't tell, to tick</Badge></Show>
              <Show when={stale()}><Badge tone="crimson">Check again</Badge></Show>
            </Show>
          </Show>
        </div>
        <Show when={!forChange()}>
          <div class="flex items-center gap-2">
            <button type="button" class={`text-xs font-semibold ${tab() === "checks" ? "text-[#990010] underline" : "text-[#8f96ad]"}`}
              onClick={() => setTab("checks")}>Checklist</button>
            <button type="button" class={`text-xs font-semibold ${tab() === "history" ? "text-[#990010] underline" : "text-[#8f96ad]"}`}
              onClick={() => { setTab("history"); refetchHist(); }}>History</button>
          </div>
        </Show>
      </div>
      <p class="text-xs text-[#8f96ad] mb-3">
        {forChange()
          ? "META reads this change the way a manager would. Every line that is not green needs your answer before it goes to Meta."
          : "META reads the draft the way a manager would before approving it. Every line that is not green needs an answer before the campaign can be made in Meta. Answers are kept with the approval."}
      </p>

      <Show when={err()}><ErrorNote error={err()} /></Show>

      <Show when={tab() === "checks"} fallback={
        <Show when={!hist.loading} fallback={<Loading />}>
          <Show when={(hist()?.answers || []).length}>
            <h3 class="text-xs font-bold uppercase tracking-wide text-[#5d6478] mb-1.5">What was answered</h3>
            <ul class="text-sm space-y-1.5 mb-4 max-h-[30vh] overflow-y-auto">
              <For each={hist().answers}>{(a) => (
                <li class="border-b border-[#e3e5ee] dark:border-gray-700 last:border-0 pb-1.5">
                  <span class="font-semibold text-[#141826] dark:text-gray-100">{titleOf(a.key)}</span>
                  <Show when={a.change_id}><span class="text-[#8f96ad]"> (on change {a.change_id})</span></Show>
                  <span class="text-[#8f96ad]"> · {a.answer_label} by {a.who || "someone"} · {fmtWhen(a.at)}</span>
                  <Show when={a.finding}><div class="text-xs text-[#5d6478]">It said: {a.finding}</div></Show>
                  <Show when={a.note}><div class="text-xs text-[#141826] dark:text-gray-200">Answer: “{a.note}”</div></Show>
                </li>
              )}</For>
            </ul>
          </Show>
          <h3 class="text-xs font-bold uppercase tracking-wide text-[#5d6478] mb-1.5">What was changed</h3>
          <Show when={(hist()?.events || []).length} fallback={<p class="text-sm text-[#8f96ad]">Nothing has been changed yet.</p>}>
            <ul class="text-sm space-y-1.5 max-h-[40vh] overflow-y-auto">
              <For each={hist().events}>{(e) => (
                <li class="border-b border-[#e3e5ee] dark:border-gray-700 last:border-0 pb-1.5">
                  <span class="font-semibold text-[#141826] dark:text-gray-100">{fieldLabel(e.field)}</span>
                  <span class="text-[#8f96ad]"> · {e.who || "META"} · {fmtWhen(e.at)} · {SOURCE_SHORT[e.source] || e.source_label}</span>
                  <div class="text-xs text-[#8f96ad] break-words">
                    {String(e.field).startsWith("check:") ? levelWord(e.old) : e.old || "—"} → <span class="text-[#141826] dark:text-gray-200">{e.new || "—"}</span>
                  </div>
                </li>
              )}</For>
            </ul>
          </Show>
        </Show>
      }>
        <Show when={data()} fallback={<Show when={data.loading} fallback={<p class="text-sm text-[#8f96ad]">Couldn't read the checklist. Press “Check again”.</p>}><Loading /></Show>}>
          <Show when={stale()}>
            <div class="mb-3 rounded-lg bg-[#fbe9ea] dark:bg-red-900/20 px-3 py-2 flex items-center justify-between gap-3 flex-wrap">
              <p class="text-sm text-[#990010]">
                {checks().length ? "This was changed after the checks last ran. Check it again before you answer." : "The checks have not run yet."}
              </p>
              <Show when={canRun()}>
                <Button class="!min-h-[34px]" kind="primary" disabled={!!busy()} onClick={again}>{busy() === "run" ? "Checking…" : "Check again"}</Button>
              </Show>
            </div>
          </Show>
          {/* The old tick lines: for a change, and as the fallback when the server has no approval card. */}
          <Show when={forChange()} fallback={
            <ApprovalCard id={props.id} version={`${props.version}|${cardVer()}`} toast={props.toast} panel={props.panel}
              canAnswer={!stale() && (!!props.canEdit || !!props.canAnswer || !!data().can_override)}
              onAnswered={(d) => { refetch(); props.onAnswered?.(d?.problems); }}
              showAd={!!props.canAnswer} hasOneByOne oneByOne={oldLines()} fallback={oldLines()} />
          }>
            {oldLines()}
          </Show>
        </Show>
        <div class="flex items-center gap-2 mt-3 flex-wrap">
          <Show when={canRun()}>
            <Button class="!min-h-[34px]" disabled={!!busy()} onClick={again}>{busy() === "run" ? "Checking…" : "Check again"}</Button>
          </Show>
          <Show when={props.canEdit}>
            <Show when={data()?.ai}>
              <Button class="!min-h-[34px]" disabled={!!busy()} onClick={readAds}>{busy() === "ai" ? "Starting…" : "Check the videos and images"}</Button>
            </Show>
          </Show>
          <Show when={data() && !data().ai}>
            <span class="text-xs text-[#8f96ad]">Reading the videos is switched off on this server, so watch each ad yourself and tick the line.</span>
          </Show>
        </div>
      </Show>

      <Show when={requestFor()}>
        <RequestBudgetModal
          clientId={requestFor().request_prefill?.client_id}
          clientName={clientNameOf(requestFor())}
          budgetKind={requestFor().request_prefill?.budget_kind || "daily"}
          requestedValue={requestFor().request_prefill?.requested_value}
          onClose={() => setRequestFor(null)}
          onSaved={() => props.toast?.show("Request sent. An admin approves it on Allowed budget ▸ Requests.")}
        />
      </Show>
    </Card>
  );
}
