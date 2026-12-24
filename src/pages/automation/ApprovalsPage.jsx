import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createResource, createSignal } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import { decideAction } from "../../services/automation";
import { refreshAutomationPending } from "../../stores/automationPending";
import { Badge, Button, Card, Empty, ErrorNote, Loading, PageHeader, ago, currentRole, fmtRs, inputCls, useToast } from "../../components/crm/ui";
import { KindBadge, MetricsLine } from "./shared";
import { CHANGE_BADGE, CPL_SOURCE_LABEL, confirmCpl, launchApprovals } from "../../services/launch";
import ApprovalCard from "../launch/ApprovalCard";
import PreReraApproval from "../launch/PreReraApproval";
import { ONLY_ADMIN, approveStop, noOverride, noOverrideText } from "../launch/preReraRules";
import { tickLaunch } from "../../services/preRera";
import { isAdmin } from "../../stores/currentUser";
import Label from "../../components/prerera/Label";
import Filter from "../../components/prerera/Filter";
import { preReraOf } from "../../components/prerera/preReraLogic";

// Inbox ▸ Approvals ▸ AI actions. What the system wants to do and is waiting on a
// person for. Admin: all. Tier 1: whole team. Tier 2: own and juniors' clients.
// A pre-RERA launch, or a change to a live pre-RERA campaign (24 Dec 2026), is approved by an admin only:
// the row then carries what the admin reads and ticks first (`pre_rera_card`), and Approve stays off,
// saying why, until nothing stands in the way. There is no way round it here.
export default function ApprovalsPage() {
  const [sp] = useSearchParams();
  const [data, { refetch: read }] = createResource(() => preReraOf(sp) ?? "all", (f) => launchApprovals(f === "all" ? undefined : f));
  const admin = () => isAdmin() || currentRole() === "admin";
  // What the server said after a tick, by action id, over what came with the list: the page is not read
  // again for a tick, so a video that is open stays where it is.
  const [ticked, setTicked] = createSignal({});
  const cardOf = (a) => (a.pre_rera_card ? { ...a.pre_rera_card, ...ticked()[a.id] } : null);
  const refetch = async () => { await read(); setTicked({}); };
  const stopOf = (a) => {
    const d = cardOf(a);
    return d ? approveStop({ state: d.error || !d.blockers ? "failed" : "ready", d, expected: true }) : "";
  };
  const giveTick = async (a, t) => {
    const d = cardOf(a);
    const r = await tickLaunch(d.launch_id, t.kind, d.change_id);
    if (r?.data?.blockers) setTicked({ ...ticked(), [a.id]: r.data }); else await refetch();
    toast.show("Ticked. Your name is kept with it.");
    return true;
  };
  const [notes, setNotes] = createSignal({});
  const [busy, setBusy] = createSignal(null);
  // Quick launches: the ideal CPL the approver confirms, by action id (until typed, the CM's number).
  const [cpls, setCpls] = createSignal({});
  const cplOf = (a) => cpls()[a.id] ?? (a.launch_cpl?.ideal_cpl != null ? String(Number(a.launch_cpl.ideal_cpl)) : "");
  const toast = useToast();
  const act = async (a, approve) => {
    setBusy(a.id);
    try {
      // A quick launch goes live only with its ideal CPL confirmed. If that fails, nothing is approved.
      if (approve && a.launch_cpl) await confirmCpl(a.launch_id, cplOf(a));
      const r = await decideAction(a.id, approve, notes()[a.id] || "");
      toast.show(r.message || "Done", r.data?.status === "failed" ? "crimson" : "green");
      refetch();
      refreshAutomationPending();
    } catch (e) {
      toast.show(e.message, "crimson");
      refetch();          // the safety checks ran again on the way: show what they found
    } finally {
      setBusy(null);
    }
  };
  const OPEN_CLS = { block: "text-brand-crimson", warn: "text-status-amber", unknown: "text-brand-mute dark:text-gray-400" };
  const OPEN_WORD = { block: "Must be answered", warn: "To tick", unknown: "Can't tell, to tick" };
  // The safety checklist (apps/launch/checks.py) as the approval row carries it: what was found before
  // the campaign was made in Meta, and who ticked each red line. For a new campaign the one approval
  // card (Fix 4) is shown instead and answered here; this block is the fallback for an older server,
  // and what a change to a live campaign shows.
  const ChecksBlock = (p) => (
    <div class="mt-2 rounded-lg border border-brand-line dark:border-gray-600 p-2.5">
      <div class="flex items-center gap-2 flex-wrap">
        <span class="text-xs font-semibold text-brand-mute dark:text-gray-400">{p.a.launch_checks.change_id ? "Checked before this change" : "Checked before launch"}</span>
        <Show when={p.a.launch_checks.answered.length}><Badge tone="green">{p.a.launch_checks.answered.length} answered</Badge></Show>
        <Show when={p.a.launch_checks.unanswered.length}><Badge tone="crimson">{p.a.launch_checks.unanswered.length} still to answer</Badge></Show>
        <Show when={!p.a.launch_checks.answered.length && !p.a.launch_checks.unanswered.length}>
          <Badge tone="green">Nothing came up</Badge>
        </Show>
      </div>
      <Show when={p.a.launch_checks.problem}>
        <p class="mt-1.5 text-xs text-brand-crimson dark:text-brand-crimson-light"><b>It could not be approved last time.</b> {p.a.launch_checks.problem}</p>
      </Show>
      <ul class="mt-1.5 space-y-1">
        <For each={p.a.launch_checks.unanswered}>{(c) => (
          <li class={`text-xs ${OPEN_CLS[c.level] || OPEN_CLS.unknown}`}>
            <b>{noOverride(c) ? "Blocks it" : OPEN_WORD[c.level] || "To answer"} · {c.title}:</b> {c.message}
            <Show when={noOverride(c)}><span class="block">{noOverrideText(c)}</span></Show>
            <Show when={c.needs_admin && !noOverride(c)}><span class="block">Only a Tier 1 manager or an admin can allow this, with a reason.</span></Show>
          </li>
        )}</For>
        <For each={p.a.launch_checks.answered}>{(c) => (
          <li class="text-xs text-brand-mute dark:text-gray-400">
            <b class="text-brand-ink dark:text-gray-200">{c.title}:</b> {c.message}
            <span class="block text-brand-grey">{c.answer?.answer_label} by {c.answer?.who || "someone"}<Show when={c.answer?.note}> — “{c.answer.note}”</Show></span>
          </li>
        )}</For>
      </ul>
      <Show when={p.a.launch_checks.unanswered.length}>
        <p class="mt-1.5 text-xs text-brand-mute dark:text-gray-400">
          It can't be approved until each of these has an answer.{" "}
          <a class="font-semibold text-brand-crimson dark:text-brand-crimson-light" href={`/campaigns/launch?launch=${p.a.launch_checks.launch_id}`}>Open it and answer →</a>
        </p>
      </Show>
    </div>
  );
  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="AI actions waiting" sub="Approve to send the change to Meta now. Reject with a short reason: the system learns from it. Requests expire after 12 hours, except new campaigns, which wait until someone decides." />
      <div class="mb-3 empty:hidden"><Filter /></div>
      <ErrorNote error={data.error} />
      <Show when={!data.error && (!data.loading || data())} fallback={<Show when={!data.error}><Loading /></Show>}>
        <Show when={data()?.data?.length} fallback={<Card><Empty>{preReraOf(sp) ? "Nothing waiting that matches the pre-RERA filter." : "Nothing waiting. 🎉"}</Empty></Card>}>
          <div class="space-y-3">
            <For each={data().data}>
              {(a) => (
                <Card class="p-4">
                  <div class="flex flex-wrap items-start justify-between gap-3">
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-2 mb-1">
                        <Show when={a.launch_id} fallback={<KindBadge kind={a.kind} label={a.kind === "budget" ? `Budget ${fmtRs(a.previous_budget)} → ${fmtRs(a.proposed_budget)}` : a.kind_label} />}>
                          <Show when={a.change_id} fallback={<Badge tone="green">New campaign · {fmtRs(a.metrics?.daily_budget)}/day</Badge>}>
                            <Badge tone="navy">{CHANGE_BADGE[a.change_kind] || "Campaign change"}</Badge>
                          </Show>
                        </Show>
                        <Label preRera={a.pre_rera} />
                        <span class="text-xs text-brand-grey">{ago(a.created_at)}</span>
                      </div>
                      <p class="font-semibold text-brand-ink dark:text-gray-100 truncate">{a.campaign_name}</p>
                      <p class="text-sm text-brand-mute">
                        {a.client_name}
                        <PilotBadge clientId={a.client_id} name={a.client_name} class="ml-1 mr-0.5" />
                        {" "}· {a.project_name}
                      </p>
                      <p class="text-sm mt-1">{a.reason}</p>
                      <Show when={a.guard_note}><p class="text-xs text-status-amber mt-0.5">{a.guard_note}</p></Show>
                      <Show when={a.launch_id} fallback={<MetricsLine metrics={a.metrics} />}>
                        <a class="text-sm font-semibold text-brand-crimson dark:text-brand-crimson-light" href={`/campaigns/launch?launch=${a.launch_id}`}>{a.change_id ? "Open the campaign and its changes →" : "Review the campaign: audience, ads and text →"}</a>
                      </Show>
                      <Show when={a.pre_rera_card}>
                        <PreReraApproval d={cardOf(a)} admin={admin()} onTick={(t) => giveTick(a, t)} />
                      </Show>
                      {/* B14.2: the plan the campaign manager and Claude agreed before it was created, with the
                          points they disagreed on; and B14.3, whether Meta was asked for a cost cap. */}
                      <Show when={a.launch_plan}>
                        <div class="mt-2 rounded-lg border border-brand-line dark:border-gray-600 p-2.5 text-sm">
                          <Show when={a.launch_plan.lines?.length}>
                            <p class="text-xs font-semibold text-brand-mute dark:text-gray-400">Plan we agreed (the campaign manager and Claude)</p>
                            <ul class="mt-1 list-disc pl-5 space-y-0.5"><For each={a.launch_plan.lines}>{(x) => <li>{x}</li>}</For></ul>
                            <Show when={a.launch_plan.disagreed?.length}>
                              <p class="mt-1.5 text-xs font-semibold text-status-amber">Points we disagreed on</p>
                              <ul class="list-disc pl-5 text-xs text-[#7a5410] space-y-0.5"><For each={a.launch_plan.disagreed}>{(x) => <li>{x}</li>}</For></ul>
                            </Show>
                            <Show when={a.launch_plan.ideal_cpl}>
                              <p class="mt-1.5 text-xs text-brand-mute dark:text-gray-400">Ideal CPL {fmtRs(a.launch_plan.ideal_cpl)}: {a.launch_plan.cpl_basis}</p>
                            </Show>
                            <Show when={a.launch_plan.changed_since}>
                              <p class="mt-1 text-xs font-semibold text-brand-crimson dark:text-brand-crimson-light">The draft was changed after this plan was agreed. Review the campaign before you approve.</p>
                            </Show>
                          </Show>
                          <Show when={a.launch_plan.cost_cap}>
                            <p class="mt-1.5 text-xs text-brand-mute dark:text-gray-400">
                              Optimise for this CPL in Meta: the campaign asks Meta for a cost cap of {fmtRs(a.launch_plan.cost_cap_rupees)} a lead. Meta may spend less or bring fewer leads if that is too low.
                            </p>
                          </Show>
                        </div>
                      </Show>
                      {/* The safety checklist: for a new campaign, the one approval card (Fix 4), answered
                          here by the approver; for a change, or on an older server, the plain lines. */}
                      <Show when={a.launch_checks}>
                        <Show when={!a.launch_checks.change_id && a.launch_checks.launch_id} fallback={<ChecksBlock a={a} />}>
                          <ApprovalCard id={a.launch_checks.launch_id} title="Checked before launch" toast={toast} version={ticked()[a.id]}
                            canAnswer={!!a.can_decide} onAnswered={() => refetch()}
                            class="mt-2 rounded-lg border border-brand-line dark:border-gray-600 p-2.5"
                            fallback={<ChecksBlock a={a} />} />
                        </Show>
                      </Show>
                      <Show when={a.ai_review}>
                        <div class="mt-2 rounded-lg bg-[#f3f4f8] dark:bg-gray-800 p-2.5 text-sm">
                          <Show when={!a.ai_review.unavailable} fallback={<Badge>No AI opinion</Badge>}>
                            <Badge tone={a.ai_review.agree ? "green" : "gold"}>{a.ai_review.agree ? "Claude agrees" : "Claude is unsure"}</Badge>
                          </Show>
                          <span class="ml-2">{a.ai_review.summary}</span>
                        </div>
                      </Show>
                    </div>
                    <Show when={a.can_decide} fallback={
                      <Show when={a.pre_rera_card && !admin()} fallback={<Badge>View only</Badge>}>
                        <p class="w-full sm:w-64 rounded-lg border border-brand-line dark:border-gray-600 p-2.5 text-sm font-semibold text-brand-ink dark:text-gray-100">
                          {ONLY_ADMIN} <span class="block mt-0.5 font-normal text-[13px] text-brand-mute dark:text-gray-400">It is a pre-RERA campaign.</span>
                        </p>
                      </Show>
                    }>
                      <div class="flex flex-col gap-2 w-full sm:w-64">
                        <Show when={a.launch_cpl}>
                          <div class="rounded-lg border border-brand-line dark:border-gray-600 p-2.5">
                            <label class="block text-xs font-semibold text-brand-mute mb-1">{a.launch_plan?.cost_cap ? "Ideal CPL (₹): confirm" : "Ideal CPL (₹): confirm or change"}</label>
                            <input class={inputCls} type="number" min="1" value={cplOf(a)} disabled={!!a.launch_plan?.cost_cap}
                              onInput={(e) => setCpls({ ...cpls(), [a.id]: e.currentTarget.value })} />
                            <Show when={a.launch_plan?.cost_cap}>
                              <p class="text-xs text-brand-mute mt-1">Meta's cost cap is set at this number on every ad set, so it can't be changed here. For another CPL, turn it down: the campaign manager makes a new launch.</p>
                            </Show>
                            <Show when={a.launch_cpl.suggested}>
                              <p class="text-xs text-brand-mute mt-1">
                                Suggested {fmtRs(a.launch_cpl.suggested.low)} to {fmtRs(a.launch_cpl.suggested.high)}, likely {fmtRs(a.launch_cpl.suggested.likely)} ({CPL_SOURCE_LABEL[a.launch_cpl.suggested.source] || a.launch_cpl.suggested.source}).
                              </p>
                            </Show>
                            <Show when={a.launch_cpl.cpl_source === "manual"}><p class="text-xs text-brand-mute mt-1">The campaign manager typed this number.</p></Show>
                            <Show when={a.launch_cpl.project_ideal_cpl} fallback={
                              <p class="text-xs text-status-amber mt-1">This project has no ideal CPL yet. Your number becomes it, and Automation pauses a campaign at 2x of it.</p>
                            }>
                              <p class={`text-xs mt-1 ${a.launch_cpl.differs ? "text-brand-crimson dark:text-brand-crimson-light font-semibold" : "text-brand-mute"}`}>
                                This project's ideal CPL today is {fmtRs(a.launch_cpl.project_ideal_cpl)}{a.launch_cpl.differs ? ", more than 25% away from this one" : ""}. Automation keeps using {fmtRs(a.launch_cpl.project_ideal_cpl)}; change it on the CPL targets screen.
                              </p>
                            </Show>
                            <Show when={a.launch_cpl.confirmed_by}><p class="text-xs text-status-green mt-1">Confirmed by {a.launch_cpl.confirmed_by}.</p></Show>
                          </div>
                        </Show>
                        <Button kind="primary" disabled={busy() === a.id || !!stopOf(a) || (a.launch_cpl && !(Number(cplOf(a)) > 0))}
                          aria-describedby={stopOf(a) ? `stop-${a.id}` : undefined} onClick={() => act(a, true)}>
                          {a.launch_cpl ? "Confirm CPL and approve" : "Approve"}
                        </Button>
                        <Show when={stopOf(a)}>
                          <p id={`stop-${a.id}`} role="status" class="text-[13px] font-semibold text-brand-crimson dark:text-brand-crimson-light">{stopOf(a)}</p>
                        </Show>
                        <input class={inputCls} placeholder="Reason, if rejecting" value={notes()[a.id] || ""}
                          onInput={(e) => setNotes({ ...notes(), [a.id]: e.currentTarget.value })} />
                        <Button kind="danger" disabled={busy() === a.id || (notes()[a.id] || "").trim().length < 3} onClick={() => act(a, false)}>Reject</Button>
                      </div>
                    </Show>
                  </div>
                </Card>
              )}
            </For>
          </div>
        </Show>
      </Show>
      <toast.View />
    </div>
  );
}
