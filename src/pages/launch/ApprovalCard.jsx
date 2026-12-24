// Fix 4 (Batch 2 item 2): the one approval card. Every line of the safety gate that is not fine, each
// with its reason already written (from the chat, read by Haiku; in the forms, from what the campaign
// manager typed) and editable, and ONE Approve. A line only an admin may allow carries "Needs admin";
// when the person pressing is not an admin those lines wait for one, and the card says so. Each line
// is still logged on the server as its own answer and event, as before.
//
// GET <pk>/approval-card/ answers 404 on a server without it: the card then renders `props.fallback`
// (the old tick lines) and nothing else changes.
//
// 24 Dec 2026: a line of the RERA rule has no reason box and is in nobody's Approve, an admin's included.
// While one stands the button is off and says so; it goes when the thing itself is done. A pre-RERA launch
// (`approver_only`) is approved by the people on a list, whatever their role: `may_allow` says whether this
// person is one of them. Anybody else, an admin included, reads who can approve it and, on a draft, still
// answers their own lines one by one (`oneByOne`, the older tick lines). `showAd` adds the ad as it will run.
// `panel` is the answer of the RERA part when it is on the same page (the checklist of a launch): its lines
// are one line here, and the checklist's own heading has the count. In Inbox ▸ Approvals they stay in full.
import { For, Show, createEffect, createMemo, createResource, createSignal, on } from "solid-js";
import { Badge, Button, ErrorNote, Loading, currentRole, fmtWhen, inputCls } from "../../components/crm/ui";
import { approvalCard, approveCard } from "../../services/launch";
import { isAdmin } from "../../stores/currentUser";
import {
  NEEDS_ADMIN, NEEDS_APPROVER, WAITS_FOR_ADMIN, WAITS_FOR_APPROVER, approveBody, cardBadge, isStaleError, mayAllow, missingReasons,
  myLines, openLines, standingLines,
} from "./launchFixes";
import { STANDING_TEXT, approversSay, foldRera, launchScope, noOverride } from "./preReraRules";
import { Issues, ReraLine } from "../../components/prerera/LaunchPanel";
import PreReraApproval from "./PreReraApproval";

const TONE = { block: "crimson", warn: "gold", unknown: "slate" };
const DOT = { crimson: "bg-[#990010]", gold: "bg-[#B07A14]", slate: "bg-[#8f96ad]" };
const TEXT = { crimson: "text-[#990010]", gold: "text-[#B07A14]", slate: "text-[#5d6478]" };
const LEVEL_WORD = { block: "Must be answered", warn: "Worth a look", unknown: "Can't tell" };

export default function ApprovalCard(props) {
  const [reasons, setReasons] = createSignal({});
  const [busy, setBusy] = createSignal(false);
  const [err, setErr] = createSignal(null);
  const [card, { mutate, refetch }] = createResource(
    () => (props.id != null ? props.id : null),
    (id) => approvalCard(id).then((r) => r.data).catch((e) => ({ failed: e })),
  );
  createEffect(on(() => props.version, () => props.id != null && refetch(), { defer: true }));
  const available = () => !!card() && !card().failed && Array.isArray(card().lines);
  const c = () => (available() ? card() : null);
  // May this person answer the lines that need an admin.
  const may = () => mayAllow(c(), isAdmin() || currentRole() === "admin");
  const fold = createMemo(() => foldRera(c()?.lines, props.panel));
  const reasonOf = (l) => reasons()[l.key] ?? l.reason_draft ?? "";
  const mine = (l) => !l.answered && !noOverride(l) && (may() || !l.needs_admin);
  // The server refuses the one Approve of anybody who is not on the list of a pre-RERA launch.
  const notListed = () => !!c()?.approver_only && !may();
  const refused = () => notListed() && c().can_approve === false && !c().stale;
  // Who can approve is said once: in the RERA part when it is on the page, else here.
  const saysWho = () => refused() && !!props.canAnswer && !props.panel;
  const canPress = () => !!props.canAnswer && !!c() && c().can_approve !== false && myLines(c(), may()).length > 0 && !c().stale;

  const approve = async () => {
    const missing = missingReasons(c(), reasons(), may());
    if (missing.length) {
      const titles = missing.map((k) => c().lines.find((l) => l.key === k)?.title || k).join(", ");
      props.toast?.show(`Write the reason first: ${titles}.`, "crimson");
      return;
    }
    setBusy(true); setErr(null);
    try {
      const r = await approveCard(props.id, approveBody(c(), reasons(), may()));
      mutate(r.data);
      setReasons({});
      props.toast?.show(r.message || (r.data?.waits_for_admin ? (c().approver_only ? "Noted. The other lines wait for the person who approves it." : "Noted. The lines that need an admin wait for one.") : "Approved."));
      props.onAnswered?.(r.data);
    } catch (e) {
      if (isStaleError(e)) {
        props.toast?.show("This changed since you read it. Here is the new card.", "crimson");
        refetch();
      } else {
        setErr(e);
        props.toast?.show(e.message, "crimson");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Show when={available()} fallback={<Show when={card() && card().failed}>{props.fallback}</Show>}>
      <div class={props.class ?? ""}>
        <div class="flex items-center gap-2 flex-wrap mb-2">
          <Show when={props.title}><h3 class="text-sm font-bold text-[#141826] dark:text-gray-50">{props.title}</h3></Show>
          <Show when={!fold().n && cardBadge(c())}>{(b) => <Badge tone={b().tone}>{b().text}</Badge>}</Show>
          <Show when={c().stale}><Badge tone="crimson">This changed. Read again.</Badge></Show>
          <Show when={c().stale}>
            <button type="button" class="text-xs font-semibold text-[#990010] underline" onClick={() => refetch()}>Reload</button>
          </Show>
        </div>
        <Show when={err()}><ErrorNote error={err()} /></Show>
        <Show when={saysWho()}>
          <p class="mb-2 text-[14px] font-semibold text-[#141826] dark:text-gray-100">{approversSay(c().pre_rera?.approvers)}</p>
        </Show>
        <Show when={props.showAd && c().pre_rera}><PreReraApproval onlyAd class="mb-3" d={c().pre_rera} /></Show>
        <Show when={!(refused() && props.canAnswer && props.hasOneByOne && myLines(c(), false).length)} fallback={props.oneByOne}>
        <Show when={(c().lines || []).length} fallback={<p class="text-sm text-[#8f96ad]">Nothing came up. The launch can be approved as it is.</p>}>
          <ul>
            <Show when={fold().n}><ReraLine n={fold().n} scope={launchScope(props.id)} /></Show>
            <For each={fold().lines}>
              {(l) => {
                const tone = () => TONE[l.level] || "slate";
                return (
                  <li class="py-2.5 border-b border-[#e3e5ee] dark:border-gray-700 last:border-0">
                    <div class="flex items-start gap-2.5">
                      <span class={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${DOT[tone()]}`} aria-hidden="true" />
                      <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-2 flex-wrap">
                          <span class="text-sm font-semibold text-[#141826] dark:text-gray-100">{l.title}</span>
                          <Badge tone={tone()}>{noOverride(l) && l.level === "block" ? "Blocks it" : LEVEL_WORD[l.level] || l.level}</Badge>
                          <Show when={l.needs_admin && !noOverride(l)}><Badge tone="navy">{c().approver_only ? NEEDS_APPROVER : NEEDS_ADMIN}</Badge></Show>
                          <Show when={l.source === "final_review"}><Badge tone="slate">Final review</Badge></Show>
                          <Show when={l.answered}><Badge tone="green">{l.answered.answer === "overridden" ? "Allowed" : "Confirmed"}</Badge></Show>
                        </div>
                        <p class={`text-sm mt-0.5 ${TEXT[tone()]} ${noOverride(l) ? "dark:text-red-300" : ""}`}>{l.message}</p>
                        <Show when={noOverride(l) && l.issues?.length}><div class="mt-2"><Issues issues={l.issues} /></div></Show>
                        <Show when={l.answered} fallback={
                          <Show when={props.canAnswer && mine(l)} fallback={
                            <Show when={!noOverride(l) && !l.answered && l.needs_admin && !may()}>
                              <Show when={reasonOf(l)}><p class="mt-1 text-xs text-[#5d6478] dark:text-gray-400">Reason so far: “{reasonOf(l)}”</p></Show>
                              <p class="mt-1 text-xs text-[#8f96ad]">{c().approver_only ? "Only the person who approves it can allow this line." : "Only an admin can allow this line."}</p>
                            </Show>
                          }>
                            <textarea class={inputCls + " mt-1.5 !py-1.5 text-xs"} rows="2" value={reasonOf(l)} disabled={busy()}
                              placeholder={l.needs_note ? "Why is this all right? The approver reads this." : "A line for the record (optional)"}
                              onInput={(e) => setReasons({ ...reasons(), [l.key]: e.currentTarget.value })} />
                          </Show>
                        }>
                          <p class="mt-1 text-xs text-[#8f96ad]">
                            by {l.answered.by || "someone"}<Show when={l.answered.at}> · {fmtWhen(l.answered.at)}</Show>
                            <Show when={l.answered.note}> · “{l.answered.note}”</Show>
                          </p>
                        </Show>
                      </div>
                    </div>
                  </li>
                );
              }}
            </For>
          </ul>
        </Show>
        <Show when={standingLines({ lines: fold().lines }).length}>
          <p class="mt-3 text-[13px] text-[#990010] dark:text-red-300">{STANDING_TEXT}</p>
        </Show>
        <Show when={openLines(c()).some((l) => !noOverride(l)) && props.canAnswer && !refused() && !(notListed() && c().stale)}>
          <div class="flex items-center gap-3 flex-wrap mt-3">
            <Button kind="primary" class="!min-h-[36px]" disabled={!canPress() || busy()} onClick={approve}>
              {busy() ? "Saving…" : "Approve"}
            </Button>
            <Show when={c().waits_for_admin || (!may() && openLines(c()).some((l) => l.needs_admin))}>
              <span class="text-xs text-[#B07A14]">{c().approver_only ? WAITS_FOR_APPROVER : WAITS_FOR_ADMIN}</span>
            </Show>
          </div>
        </Show>
        </Show>
      </div>
    </Show>
  );
}
