import { For, Show, createEffect, createResource, createSignal, on } from "solid-js";
import { leadSiteVisits, scheduleSiteVisit, siteVisitOutcome, updateSiteVisit } from "../../services/crm";
import { Badge, Button, ErrorNote, Field, Modal, inputCls } from "./ui";
import {
  ACTION_LABELS, safeLink, scheduledForValue, visitActions, visitStatusLabel, visitTone, visitWhen,
} from "../../utils/speedVisits";

// Growth 3: the site visit dialogs, shared by the lead screen and Leads > Site visits.
//
// Only the client's own team changes a visit (the server says so in each visit's can_edit).
// A client's salesperson books visits for themselves; the client admin picks anyone on the team.
// Dates and times are India time; a date alone is a visit whose time was not given.

const ACTION_HELP = {
  done: "The visit happened. The lead moves to Site Visit Done, unless it has already gone further (meeting or booking).",
  no_show: "The buyer did not come. You can book a new date from this visit afterwards.",
  rescheduled: "Pick the new date. Leave it empty if the buyer has not said yet: the visit then shows as Date missing until you add one.",
  cancelled: "The visit is off. The lead's status stays as it is.",
  add_date: "When is the visit? Leave the time empty if it was not given.",
};

const ACTION_TITLES = {
  done: "The visit happened",
  no_show: "The buyer did not come",
  rescheduled: "Reschedule the visit",
  cancelled: "Cancel the visit",
  add_date: "Add the visit's date",
};

// One picker for "who takes the visit". A salesperson sees only themselves, so no picker.
function SalespersonField(props) {
  return (
    <Show when={(props.team?.length ?? 0) > 1}>
      <Field label="Salesperson">
        <select class={inputCls} value={props.value ?? ""} onChange={(e) => props.onChange(e.currentTarget.value)}>
          <option value="">{props.keepLabel ?? "Choose"}</option>
          <For each={props.team}>{(p) => <option value={p.id}>{p.name}</option>}</For>
        </select>
      </Field>
    </Show>
  );
}

function DateTimeFields(props) {
  return (
    <div class="grid grid-cols-2 gap-3">
      <Field label={props.dateLabel ?? "Date"}>
        <input type="date" class={inputCls} value={props.date} onInput={(e) => props.setDate(e.currentTarget.value)} />
      </Field>
      <Field label="Time (optional)">
        <input type="time" class={inputCls} value={props.time} onInput={(e) => props.setTime(e.currentTarget.value)} />
      </Field>
    </div>
  );
}

// "Schedule site visit" on a lead. Props: open, leadId, onClose, onSaved(visit), and onNoDate
// (offered when the status list opened it: the status alone, the visit's date missing for now).
export function ScheduleVisitDialog(props) {
  const [info] = createResource(() => (props.open ? props.leadId : null), (id) => leadSiteVisits(id).then((r) => r.data));
  const [date, setDate] = createSignal("");
  const [time, setTime] = createSignal("");
  const [person, setPerson] = createSignal("");
  const [link, setLink] = createSignal("");
  const [note, setNote] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [err, setErr] = createSignal(null);
  createEffect(on(() => props.open, (o) => {
    if (!o) return;
    setDate(""); setTime(""); setPerson(""); setLink(""); setNote(""); setErr(null);
  }));
  createEffect(() => {
    const d = info();
    if (d?.default_salesperson_id && !person()) setPerson(String(d.default_salesperson_id));
  });
  const save = async () => {
    setErr(null);
    const when = scheduledForValue(date(), time());
    if (!when) {
      setErr("Pick the date of the visit.");
      return;
    }
    setBusy(true);
    try {
      const r = await scheduleSiteVisit(props.leadId, {
        scheduled_for: when, salesperson_id: person() || undefined, location_link: link().trim(), note: note().trim(),
      });
      props.onSaved?.(r?.data);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={props.open} title="Schedule site visit" onClose={props.onClose}>
      <ErrorNote error={err() ?? info.error} />
      <Show when={info() && info().can_schedule === false}>
        <p class="text-sm text-[#5d6478] mb-3">Only the client's own team can book a visit for this lead.</p>
      </Show>
      <DateTimeFields date={date()} time={time()} setDate={setDate} setTime={setTime} dateLabel="Date of the visit" />
      <SalespersonField team={info()?.team} value={person()} onChange={setPerson} />
      <Field label="Map link (optional)">
        <input class={inputCls} placeholder="https://maps.google.com/..." value={link()} onInput={(e) => setLink(e.currentTarget.value)} />
      </Field>
      <Field label="Note (optional)">
        <input class={inputCls} value={note()} onInput={(e) => setNote(e.currentTarget.value)} />
      </Field>
      <p class="text-xs text-[#8f96ad] mb-3">
        India time. The lead moves to Site Visit Scheduled. Reminders go only while they are switched on for this client.
      </p>
      <div class="flex flex-wrap justify-end gap-2">
        <Button onClick={props.onClose}>Cancel</Button>
        <Show when={props.onNoDate}>
          <Button disabled={busy()} onClick={() => props.onNoDate()} title="Set the status now and add the date later">
            No date yet
          </Button>
        </Show>
        <Button kind="primary" disabled={busy() || !date() || info()?.can_schedule === false} onClick={save}>
          {busy() ? "Saving…" : "Schedule visit"}
        </Button>
      </div>
    </Modal>
  );
}

// Done / No-show / Reschedule / Cancel / Add date on one visit.
// Props: visit, action (null = closed), team (for a client admin's reschedule), onClose, onSaved(data).
export function VisitActionDialog(props) {
  const [date, setDate] = createSignal("");
  const [time, setTime] = createSignal("");
  const [person, setPerson] = createSignal("");
  const [note, setNote] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [err, setErr] = createSignal(null);
  createEffect(on(() => [props.visit?.id, props.action], () => {
    setDate(""); setTime(""); setPerson(""); setNote(""); setErr(null);
  }));
  const a = () => props.action;
  const needsDate = () => a() === "add_date";
  const save = async () => {
    setErr(null);
    const when = scheduledForValue(date(), time());
    if (needsDate() && !when) {
      setErr("Pick the date of the visit.");
      return;
    }
    setBusy(true);
    try {
      const r = a() === "add_date"
        ? await updateSiteVisit(props.visit.id, { scheduled_for: when })
        : await siteVisitOutcome(props.visit.id, {
          outcome: a(), note: note().trim(),
          ...(a() === "rescheduled" ? { scheduled_for: when || undefined, salesperson_id: person() || undefined } : {}),
        });
      props.onSaved?.(r?.data);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={!!props.visit && !!a()} title={ACTION_TITLES[a()] ?? "Site visit"} onClose={props.onClose}>
      <Show when={props.visit}>
        <p class="text-sm text-[#141826] dark:text-gray-100 mb-1">
          <b>{props.visit.lead_name}</b>{props.visit.project ? ` · ${props.visit.project.name}` : ""}
        </p>
        <p class="text-sm text-[#5d6478] dark:text-gray-400 mb-3">{visitWhen(props.visit)}</p>
        <ErrorNote error={err()} />
        <p class="text-sm text-[#5d6478] dark:text-gray-400 mb-3">{ACTION_HELP[a()]}</p>
        <Show when={a() === "rescheduled" || a() === "add_date"}>
          <DateTimeFields date={date()} time={time()} setDate={setDate} setTime={setTime}
            dateLabel={a() === "rescheduled" ? "New date (optional)" : "Date of the visit"} />
        </Show>
        <Show when={a() === "rescheduled"}>
          <SalespersonField team={props.team} value={person()} onChange={setPerson}
            keepLabel={props.visit.salesperson ? `Keep ${props.visit.salesperson.name}` : "Choose"} />
        </Show>
        <Show when={a() !== "add_date"}>
          <Field label="Note (optional)">
            <input class={inputCls} value={note()} onInput={(e) => setNote(e.currentTarget.value)} />
          </Field>
        </Show>
        <div class="flex justify-end gap-2">
          <Button onClick={props.onClose}>Back</Button>
          <Button kind={a() === "cancelled" || a() === "no_show" ? "danger" : a() === "done" ? "green" : "primary"}
            disabled={busy() || (needsDate() && !date())} onClick={save}>
            {busy() ? "Saving…" : ACTION_LABELS[a()]}
          </Button>
        </div>
      </Show>
    </Modal>
  );
}

// The buttons a visit offers to its own team; nothing for anyone else.
export function VisitButtons(props) {
  return (
    <div class="flex flex-wrap gap-1.5">
      <For each={visitActions(props.visit)}>
        {(act) => (
          <Button class="!min-h-[32px] !px-2.5 !text-xs"
            kind={act === "done" ? "green" : act === "no_show" || act === "cancelled" ? "danger" : "ghost"}
            onClick={(e) => {
              e.stopPropagation();
              props.onAction(props.visit, act);
            }}>
            {ACTION_LABELS[act]}
          </Button>
        )}
      </For>
    </div>
  );
}

// One visit in a list: when, status, who; and its buttons.
export function VisitLine(props) {
  const v = () => props.visit;
  return (
    <div class="py-2.5 border-b border-[#F0F3F8] dark:border-gray-800 last:border-b-0">
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-sm font-semibold text-[#141826] dark:text-gray-100">{visitWhen(v())}</span>
        <Badge tone={visitTone(v().status)}>{visitStatusLabel(v().status)}</Badge>
        <Show when={v().needs_outcome}>
          <Badge tone="gold">Did it happen?</Badge>
        </Show>
      </div>
      <p class="text-xs text-[#5d6478] dark:text-gray-400 mt-0.5">
        {v().project?.name ?? "No project"}
        {v().salesperson ? ` · ${v().salesperson.name}` : " · no salesperson yet"}
        {v().outcome_note ? ` · ${v().outcome_note}` : ""}
      </p>
      <Show when={safeLink(v().location_link)}>
        <a class="text-xs text-[#990010] font-semibold" href={safeLink(v().location_link)} target="_blank" rel="noopener noreferrer">Map</a>
      </Show>
      <Show when={visitActions(v()).length}>
        <div class="mt-2">
          <VisitButtons visit={v()} onAction={props.onAction} />
        </div>
      </Show>
    </div>
  );
}
