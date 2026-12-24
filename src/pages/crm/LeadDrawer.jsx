import { For, Show, createResource, createSignal } from "solid-js";
import {
  addFollowUp,
  doneFollowUp,
  getLead,
  leadSiteVisits,
  logCall,
  saveLeadNotes,
  setLeadStatus,
  unmaskLead,
} from "../../services/crm";
import { AI_TONE, brokerVerdict } from "../../services/leadGate";
import { Badge, Button, Card, Drawer, ErrorNote, Field, Loading, ago, fmtWhen, inputCls } from "../../components/crm/ui";
import { ScheduleVisitDialog, VisitActionDialog, VisitLine } from "../../components/crm/SiteVisitDialogs";
import PreReraLabel from "../../components/prerera/Label";
import LeadNote from "../../components/prerera/LeadNote";

// One lead: contact (masked for AAJneeti logins), source, form answers, quality,
// calls, follow-ups and the client's feedback trail. The client's own admin and
// sales staff can work it here; managers read it.
export default function LeadDrawer(props) {
  const [lead, { refetch, mutate }] = createResource(() => props.leadId, (id) => getLead(id).then((r) => r.data));
  const [err, setErr] = createSignal(null);
  const [busy, setBusy] = createSignal(false);
  const [outcome, setOutcome] = createSignal("connected");
  const [callNote, setCallNote] = createSignal("");
  const [fuAt, setFuAt] = createSignal("");
  const [fuNote, setFuNote] = createSignal("");
  const [unmasked, setUnmasked] = createSignal(null);
  const [reason, setReason] = createSignal("");
  // Growth 3: "Schedule site visit" (from the button, or from choosing Site Visit Scheduled in the
  // status list) and the buttons on each visit. The visit dialogs sit above the drawer.
  const [scheduling, setScheduling] = createSignal(null);   // null | "status" | "button"
  const [visitAct, setVisitAct] = createSignal(null);       // { visit, action }
  const [visitInfo] = createResource(() => (visitAct() ? props.leadId : null), (id) => leadSiteVisits(id).then((r) => r.data));
  const visitSaved = () => {
    setScheduling(null);
    setVisitAct(null);
    refetch();
    props.onChanged?.();
  };

  const run = async (fn) => {
    setErr(null);
    setBusy(true);
    try {
      const r = await fn();
      if (r?.data?.id) mutate(r.data);
      else refetch();
      props.onChanged?.();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  const statuses = () => props.meta?.statuses ?? [];
  const outcomes = () => props.meta?.call_outcomes ?? [];
  const tone = (l) => (l.is_good ? "green" : l.category === "junk" ? "crimson" : "navy");

  return (
    <Drawer open={!!props.leadId} onClose={props.onClose}>
      <div class="p-5">
        <div class="flex items-start justify-between gap-3">
          <Show when={lead()} fallback={<div />}>
            <div>
              <h2 class="text-lg font-bold text-[#141826] dark:text-gray-50">{lead().name}</h2>
              <p class="text-sm text-[#5d6478] mt-0.5">
                {lead().client_name ?? "—"} · {lead().project_name ?? "—"}
              </p>
            </div>
          </Show>
          <button class="text-2xl leading-none text-[#8f96ad] hover:text-[#141826]" onClick={props.onClose}>
            ×
          </button>
        </div>
        <ErrorNote error={err()} />
        <Show when={!lead.loading || lead()} fallback={<Loading />}>
          <Show when={lead()}>
            {(l) => (
              <div class="mt-4 space-y-5">
                {/* A lead of a pre-RERA campaign, for AAJneeti staff: what may not be taken from the enquirer,
                    and who the developer is. First, because it must be read before the call. */}
                <LeadNote note={l().rera_note} />
                {/* Contact */}
                <div class="rounded-xl bg-[#F8FAFC] dark:bg-gray-800 p-4">
                  <div class="flex flex-wrap items-center gap-2 mb-2">
                    {/* "Qualified - Follow Up": the visit happened and the lead has moved on.
                        Hiding either half is how a screen starts lying. */}
                    <Badge tone={tone(l())}>{l().display_status ?? l().status_label}</Badge>
                    <Show when={l().is_repeat}>
                      <Badge tone="gold">Repeat enquiry</Badge>
                    </Show>
                    <Show when={l().quality_score != null}>
                      <Badge tone={l().quality_score >= 70 ? "green" : l().quality_score >= 40 ? "gold" : "crimson"}>
                        Quality {l().quality_score}
                      </Badge>
                    </Show>
                  </div>
                  <p class="text-sm">
                    <span class="font-semibold">Phone:</span>{" "}
                    <Show when={!l().contact_masked} fallback={<span class="tabular-nums">{unmasked()?.phone ?? l().phone}</span>}>
                      <a class="text-[#990010] font-semibold tabular-nums" href={`tel:${l().phone}`}>
                        {l().phone}
                      </a>
                    </Show>
                  </p>
                  <p class="text-sm">
                    <span class="font-semibold">Email:</span> {unmasked()?.email ?? (l().email || "—")}
                  </p>
                  <Show when={l().contact_masked && !unmasked()}>
                    <p class="text-xs text-[#8f96ad] mt-1">Contact details are hidden for AAJneeti logins.</p>
                    <Show when={l().can_unmask}>
                      <div class="mt-2 flex gap-2">
                        <input class={inputCls} placeholder="Reason to see the number (logged)" value={reason()}
                          onInput={(e) => setReason(e.currentTarget.value)} />
                        <Button disabled={busy() || reason().trim().length < 5}
                          onClick={async () => {
                            setErr(null);
                            try {
                              const r = await unmaskLead(l().id, reason());
                              setUnmasked(r.data);
                            } catch (e) {
                              setErr(e);
                            }
                          }}>
                          Show
                        </Button>
                      </div>
                    </Show>
                  </Show>
                  <p class="text-xs text-[#8f96ad] mt-2">
                    Received {fmtWhen(l().received_at)}
                    {l().minutes_to_first_call != null ? ` · first call after ${l().minutes_to_first_call} min` : " · not called yet"}
                    {l().assigned_to ? ` · with ${l().assigned_to.name}` : " · unassigned"}
                  </p>
                </div>

                {/* Source + answers */}
                <div>
                  <h3 class="text-[13px] font-bold uppercase tracking-wide text-[#8f96ad] mb-2">Source</h3>
                  <p class="text-sm">Campaign: {l().campaign_name ?? "—"}</p>
                  <PreReraLabel preRera={l().pre_rera} class="my-1" />
                  <Show when={l().ad_name}>
                    <p class="text-sm">Ad: {l().ad_name}</p>
                  </Show>
                  <Show when={l().creative_code}>
                    <p class="text-sm">Creative: {l().creative_code}</p>
                  </Show>
                  <Show when={l().quality_note}>
                    <p class="text-sm text-[#5d6478]">Why this score: {l().quality_note}</p>
                  </Show>
                  <Show when={Object.keys(l().form_answers ?? {}).length}>
                    <dl class="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                      <For each={Object.entries(l().form_answers)}>
                        {([k, v]) => (
                          <>
                            <dt class="text-[#8f96ad]">{k.replace(/_/g, " ")}</dt>
                            <dd class="text-[#141826] dark:text-gray-200">{String(v)}</dd>
                          </>
                        )}
                      </For>
                    </dl>
                  </Show>
                </div>

                {/* Claude's reading of the answers. Advice: it has changed nothing on this lead. */}
                <Show when={l().ai_rating}>
                  {(a) => (
                    <div class="rounded-xl border border-[#e3e5ee] dark:border-gray-700 p-4">
                      <div class="flex items-center gap-2 mb-2">
                        <p class="text-sm font-semibold">AI rating</p>
                        <Badge tone={AI_TONE[a().intent] ?? "navy"}>{a().intent_label}</Badge>
                        <Show when={a().score != null}>
                          <span class="text-sm tabular-nums text-[#5d6478]">{a().score}/100</span>
                        </Show>
                      </div>
                      <ul class="text-sm list-disc pl-5 space-y-0.5">
                        <For each={a().reasons}>{(line) => <li>{line}</li>}</For>
                      </ul>
                      <Show when={a().first_question}>
                        <p class="text-sm mt-2">
                          <span class="text-[#8f96ad]">Try opening with: </span>
                          <span class="font-semibold">{a().first_question}</span>
                        </p>
                      </Show>
                      <Show when={a().possible_broker}>
                        <p class="text-sm mt-2 text-[#B07A14]">
                          Sounds like a broker{a().broker_reason ? `: ${a().broker_reason}` : ""}.
                        </p>
                      </Show>
                      <p class="text-xs text-[#8f96ad] mt-2">
                        {a().note} &middot; {a().model} &middot; {ago(a().rated_at)}
                      </p>
                    </div>
                  )}
                </Show>

                {/* Possible broker: client-safe text only, and a person decides. */}
                <Show when={l().broker}>
                  {(b) => (
                    <div class="rounded-xl border border-[#E8C97A] bg-[#FFFBF0] dark:bg-gray-800 p-4">
                      <div class="flex items-center gap-2 mb-1">
                        <Badge tone="gold">{b().title}</Badge>
                        <Show when={b().verdict}>
                          <Badge tone={b().verdict === "broker" ? "crimson" : "slate"}>
                            {b().verdict === "broker" ? "Confirmed by your team" : "Marked not a broker"}
                          </Badge>
                        </Show>
                      </div>
                      <For each={b().reasons}>{(line) => <p class="text-sm">{line}</p>}</For>
                      <p class="text-xs text-[#8f96ad] mt-1">
                        This is only a suggestion. Nothing has been changed on the lead.
                      </p>
                      {/* The client's team, and AAJneeti admin or the client's campaign manager. */}
                      <Show when={(l().can_review_broker ?? l().can_work) && !b().verdict}>
                        <div class="flex gap-2 mt-3">
                          <Button kind="primary" disabled={busy()}
                            onClick={() => run(() => brokerVerdict(l().id, "broker"))}>Mark as broker</Button>
                          <Button disabled={busy()}
                            onClick={() => run(() => brokerVerdict(l().id, "not_broker"))}>Not a broker</Button>
                        </div>
                      </Show>
                    </div>
                  )}
                </Show>

                {/* Work it (client side only) */}
                <Show when={l().can_work}>
                  <div class="rounded-xl border border-[#e3e5ee] dark:border-gray-700 p-4 space-y-3">
                    <h3 class="text-[13px] font-bold uppercase tracking-wide text-[#8f96ad]">Update</h3>
                    <Field label="Status">
                      <select class={inputCls} value={l().status} disabled={busy()}
                        onChange={(e) => {
                          const next = e.currentTarget.value;
                          if (next === "site_visit_scheduled") {
                            // The dialog asks for the date; the status changes when it is saved.
                            e.currentTarget.value = l().status;
                            setScheduling("status");
                            return;
                          }
                          run(() => setLeadStatus(l().id, next, ""));
                        }}>
                        <For each={statuses()}>{(s) => <option value={s.value}>{s.label}</option>}</For>
                      </select>
                    </Field>
                    <div class="grid grid-cols-[1fr_auto] gap-2 items-end">
                      <Field label="Log a call">
                        <select class={inputCls} value={outcome()} onChange={(e) => setOutcome(e.currentTarget.value)}>
                          <For each={outcomes()}>{(o) => <option value={o.value}>{o.label}</option>}</For>
                        </select>
                      </Field>
                      <Button kind="primary" class="mb-3" disabled={busy()}
                        onClick={() => run(async () => {
                          const r = await logCall(l().id, outcome(), callNote());
                          setCallNote("");
                          return r;
                        })}>
                        Save call
                      </Button>
                    </div>
                    <input class={inputCls} placeholder="Call note (optional)" value={callNote()}
                      onInput={(e) => setCallNote(e.currentTarget.value)} />
                    <div class="grid grid-cols-2 gap-2 pt-2">
                      <Field label="Follow-up on">
                        <input type="datetime-local" class={inputCls} value={fuAt()} onInput={(e) => setFuAt(e.currentTarget.value)} />
                      </Field>
                      <Field label="What for">
                        <input class={inputCls} value={fuNote()} onInput={(e) => setFuNote(e.currentTarget.value)} />
                      </Field>
                    </div>
                    <Button disabled={busy() || !fuAt()}
                      onClick={() => run(async () => {
                        const r = await addFollowUp(l().id, new Date(fuAt()).toISOString(), fuNote());
                        setFuAt("");
                        setFuNote("");
                        return r;
                      })}>
                      Add follow-up
                    </Button>
                    <Field label="Notes">
                      <textarea class={inputCls} rows="3" value={l().notes ?? ""}
                        onBlur={(e) => e.currentTarget.value !== (l().notes ?? "") && run(() => saveLeadNotes(l().id, e.currentTarget.value))} />
                    </Field>
                  </div>
                </Show>

                {/* Site visits (Growth 3): the client's team works them; everyone else reads. */}
                <Show when={l().site_visits?.length || l().can_work}>
                  <div>
                    <div class="flex items-center justify-between gap-2 mb-1">
                      <h3 class="text-[13px] font-bold uppercase tracking-wide text-[#8f96ad]">Site visits</h3>
                      <Show when={l().can_work}>
                        <Button class="!min-h-[32px] !px-2.5 !text-xs" onClick={() => setScheduling("button")}>
                          Schedule site visit
                        </Button>
                      </Show>
                    </div>
                    <Show when={l().site_visits?.length} fallback={<p class="text-sm text-[#8f96ad]">No site visit booked.</p>}>
                      <For each={l().site_visits}>
                        {(v) => <VisitLine visit={v} onAction={(visit, action) => setVisitAct({ visit, action })} />}
                      </For>
                    </Show>
                  </div>
                </Show>

                {/* Follow-ups */}
                <Show when={l().follow_ups?.length}>
                  <div>
                    <h3 class="text-[13px] font-bold uppercase tracking-wide text-[#8f96ad] mb-2">Follow-ups</h3>
                    <For each={l().follow_ups}>
                      {(f) => (
                        <div class="flex items-center justify-between py-1.5 text-sm border-b border-[#F0F3F8]">
                          <span>
                            {fmtWhen(f.due_at)} · {f.note || "Follow-up"}
                          </span>
                          <Show when={!f.done_at} fallback={<Badge tone="green">Done</Badge>}>
                            <Show when={l().can_work} fallback={<Badge tone="gold">Open</Badge>}>
                              <Button onClick={() => run(() => doneFollowUp(f.id))}>Done</Button>
                            </Show>
                          </Show>
                        </div>
                      )}
                    </For>
                  </div>
                </Show>

                {/* Calls + history */}
                <div>
                  <h3 class="text-[13px] font-bold uppercase tracking-wide text-[#8f96ad] mb-2">Calls</h3>
                  <Show when={l().calls?.length} fallback={<p class="text-sm text-[#8f96ad]">No calls logged.</p>}>
                    <For each={l().calls}>
                      {(c) => (
                        <p class="text-sm py-1 border-b border-[#F0F3F8]">
                          {fmtWhen(c.at)} · <b>{c.outcome_label}</b>
                          {c.by ? ` · ${c.by.name}` : ""}
                          {c.note ? ` · ${c.note}` : ""}
                        </p>
                      )}
                    </For>
                  </Show>
                </div>
                <div>
                  <h3 class="text-[13px] font-bold uppercase tracking-wide text-[#8f96ad] mb-2">Feedback trail</h3>
                  <For each={l().history}>
                    {(h) => (
                      <p class="text-sm py-1 border-b border-[#F0F3F8]">
                        {fmtWhen(h.at)} · {h.from ? `${h.from} → ` : ""}
                        <b>{h.to}</b>
                        {h.by ? ` · ${h.by.name}` : ""}
                        {h.note ? ` · ${h.note}` : ""}
                      </p>
                    )}
                  </For>
                </div>
              </div>
            )}
          </Show>
        </Show>
      </div>
      <ScheduleVisitDialog open={!!scheduling()} leadId={props.leadId} onClose={() => setScheduling(null)}
        onSaved={visitSaved}
        onNoDate={scheduling() === "status"
          ? () => {
            setScheduling(null);
            run(() => setLeadStatus(props.leadId, "site_visit_scheduled", ""));
          }
          : undefined} />
      <VisitActionDialog visit={visitAct()?.visit} action={visitAct()?.action} team={visitInfo()?.team}
        onClose={() => setVisitAct(null)} onSaved={visitSaved} />
    </Drawer>
  );
}
