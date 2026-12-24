import { For, Show, createEffect, createResource, createSignal, createUniqueId, on, onCleanup, onMount, untrack } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { A } from "@solidjs/router";
import { Button, Card, Loading, PageHeader } from "../../components/crm/ui";
import { InlineError, Modal } from "../../components/proposals/ProposalUI";
import {
  FILTER_PARAM, addPerson, getPreReraSettings, peopleCandidates, refreshMeta, removePerson, rowsOf, saveWording, setPersonSwitch,
  setTypeSwitch,
} from "../../services/preRera";
import { canBeSwitcher, namesOf, switchLocked } from "./preReraLogic";
import { BOX, Fold, GOOD, INK, LINK, Labelled, MUTED, Note, Pill, fieldErrors, fmtDay, useNotice } from "./bits";

// Setup ▸ Pre-RERA settings. Admin only (the route, the menu and the server). The two campaign types
// with their switches, the people who can approve one, and the wording of the "RERA awaited" line.
//
// Opening the page and changing the wording is any admin's. Switching a type and changing the list are
// not: the server says with every answer whether this person may (can_switch, can_manage), and refuses
// it as well. Turning a type on or off always asks once. Nothing on this page changes anything in Meta.

const Section = (props) => (
  <Card class="p-5">
    <h2 class={`text-[18px] font-bold ${INK}`}>{props.title}</h2>
    <Show when={props.sub}><p class={`mt-1 text-[14px] ${MUTED}`}>{props.sub}</p></Show>
    <div class="mt-4">{props.children}</div>
  </Card>
);

// ─── The switch ───────────────────────────────────────────────────────────────
function Switch(props) {
  const id = createUniqueId();
  const t = () => props.type;
  return (
    <div>
      <div class="flex items-center gap-3">
        <button type="button" role="switch" aria-checked={t().is_on} aria-labelledby={`${id}-name`} aria-describedby={`${id}-why`}
          disabled={!!props.locked || props.busy} onClick={() => props.onAsk(!t().is_on)}
          class={`relative h-8 w-14 shrink-0 rounded-full transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-crimson/40 disabled:opacity-50 disabled:cursor-not-allowed ${
            t().is_on ? "bg-status-green" : "bg-[#8f96ad] dark:bg-gray-600"}`}>
          <span class={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${t().is_on ? "left-7" : "left-1"}`} />
        </button>
        <span class={`text-[16px] font-bold ${t().is_on ? GOOD : INK}`}>
          <span id={`${id}-name`} class="sr-only">{t().name}</span>{t().is_on ? "On" : "Off"}
        </span>
      </div>
      <p id={`${id}-why`} class={`mt-1.5 text-[14px] ${MUTED}`}>
        <Show when={t().changed_at}>
          Turned {t().is_on ? "on" : "off"} by {t().changed_by || "somebody"} on {fmtDay(t().changed_at)}.{" "}
        </Show>
        {props.locked}
      </p>
    </div>
  );
}

// One type: what it is for, its switch and its rules.
function TypeCard(props) {
  const t = () => props.type;
  return (
    <Card class="p-5 flex flex-col gap-4">
      <div>
        <h2 class={`text-[20px] font-bold ${INK}`}>{t().name}</h2>
        <p class={`mt-1 text-[14px] ${INK}`}>{t().what_for}</p>
      </div>
      <Switch type={t()} locked={props.locked} busy={props.busy} onAsk={(on) => props.onAsk(t(), on)} />
      <Show when={t().rules?.length}>
        <Fold class="text-[14px]" title="The rules of this type">
          {() => <ul class={`list-disc pl-5 space-y-1 ${MUTED}`}><For each={t().rules}>{(r) => <li>{r}</li>}</For></ul>}
        </Fold>
      </Show>
      <p class={`text-[14px] ${MUTED}`}>
        Turning it off does not pause live campaigns.{" "}
        <A class={`font-semibold ${LINK}`} href={`/campaigns?view=all&${FILTER_PARAM}=${t().key}`}>See its campaigns</A>, where each has its Pause button.
      </p>
    </Card>
  );
}

// ─── Who can approve ──────────────────────────────────────────────────────────
function PersonRow(props) {
  const p = () => props.person;
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const flip = async (e) => {
    const box = e.currentTarget;
    const wanted = box.checked;
    setBusy(true);
    setError("");
    try {
      props.onSaved(await setPersonSwitch(p().user_id, wanted), `${p().name} ${wanted ? "can" : "can't"} switch the types now.`);
    } catch (err) {
      box.checked = !wanted;
      setError(err?.message || "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <li class="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 border-t border-brand-line dark:border-gray-700 first:border-0">
      <div class="min-w-[220px] flex-1">
        <p class={`text-[16px] font-semibold break-words ${INK}`}>{p().name}</p>
        <p class={`text-[14px] break-words ${MUTED}`}>{[p().role_label, p().email].filter(Boolean).join(" · ")}</p>
        <Show when={p().is_active === false}><p class={`text-[14px] font-semibold ${INK}`}>This login doesn't work now, so it can't approve.</p></Show>
        <Show when={error()}><p role="alert" class="text-[14px] text-brand-crimson dark:text-red-300">{error()}</p></Show>
      </div>
      <Show when={props.canManage && canBeSwitcher(p())} fallback={<Show when={p().can_switch}><Pill tone="navy">Can switch the types</Pill></Show>}>
        <label class={`inline-flex items-center gap-2 text-[14px] cursor-pointer ${INK}`}>
          <input type="checkbox" class="h-[18px] w-[18px] accent-brand-crimson" checked={p().can_switch} disabled={busy()} onChange={flip} />
          Can switch the types on and off
        </label>
      </Show>
      <Show when={props.canManage && !p().can_manage}>
        <Button type="button" disabled={busy()} aria-label={`Remove ${p().name}`} onClick={() => props.onRemove(p())}>Remove</Button>
      </Show>
    </li>
  );
}

// Staff logins that are not on the list yet. The server searches, and sends 20 at most.
function AddPerson(props) {
  const [q, setQ] = createSignal("");
  const [asked, setAsked] = createSignal("");
  const [busy, setBusy] = createSignal(null);                 // the user_id being added
  const [error, setError] = createSignal("");
  let timer;
  onCleanup(() => clearTimeout(timer));
  const [found, { refetch }] = createResource(
    () => ({ q: asked() }),
    (s) => peopleCandidates(s.q).then((r) => ({ rows: rowsOf(r) }), (e) => ({ error: e })),
  );
  // Somebody was added or taken off: the people who are left to choose from changed with it.
  createEffect(on(() => props.count, () => refetch(), { defer: true }));
  const add = async (person) => {
    if (busy() != null) return;
    setBusy(person.user_id);
    setError("");
    try {
      props.onSaved(await addPerson(person.user_id), `${person.name} can approve now.`);
    } catch (e) {
      setError(e?.message || "Could not add this person. Try again.");
    } finally {
      setBusy(null);
    }
  };
  const rows = () => found.latest?.rows ?? [];
  return (
    <div>
      <Labelled label="Search a name or an email" help="AAJneeti logins: admin, coordination and campaign managers.">
        {(a) => (
          <input id={a.id} type="search" autocomplete="off" aria-describedby={a.describedby} class={`${BOX} max-w-[420px]`} value={q()}
            onInput={(e) => { const v = e.currentTarget.value; setQ(v); clearTimeout(timer); timer = setTimeout(() => setAsked(v.trim()), 300); }} />
        )}
      </Labelled>
      <Show when={error()}><div class="mt-3"><InlineError message={error()} /></div></Show>
      <Show when={!found.latest?.error} fallback={
        <p role="alert" class={`mt-3 text-[14px] ${INK}`}>
          {found.latest?.error?.message || "Could not read the people."}{" "}
          <button type="button" class={`font-semibold ${LINK}`} onClick={() => refetch()}>Try again</button>
        </p>
      }>
        <Show when={found.latest} fallback={<p class={`mt-3 text-[14px] ${MUTED}`}>Loading…</p>}>
          <Show when={rows().length} fallback={<p class={`mt-3 text-[14px] ${MUTED}`}>Nobody else matches.</p>}>
            <ul class="mt-3 max-h-[320px] overflow-y-auto rounded-xl border border-brand-line dark:border-gray-700 px-4">
              <For each={rows()}>
                {(person) => (
                  <li class="flex flex-wrap items-center justify-between gap-3 py-2.5 border-t border-brand-line dark:border-gray-700 first:border-0">
                    <div class="min-w-0">
                      <p class={`text-[15px] font-semibold break-words ${INK}`}>{person.name}</p>
                      <p class={`text-[13px] break-words ${MUTED}`}>{[person.role_label, person.email].filter(Boolean).join(" · ")}</p>
                    </div>
                    <Button type="button" aria-label={`Add ${person.name}`} disabled={busy() != null} onClick={() => add(person)}>
                      {busy() === person.user_id ? "Adding…" : "Add"}
                    </Button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </Show>
      </Show>
    </div>
  );
}

function WhoCanApprove(props) {
  const people = () => props.people;
  const managers = () => namesOf(people().filter((p) => p.can_manage && p.is_active !== false).map((p) => p.name));
  return (
    <Section title="Who can approve"
      sub="Only these people can approve or reject a pre-RERA campaign, or a change to one. No other login can, not even an admin.">
      <Show when={people().length} fallback={
        <Note tone="gold" role="note">Nobody is on the list, so nobody can approve a pre-RERA campaign.</Note>
      }>
        <ul>
          <For each={people()}>
            {(p) => <PersonRow person={p} canManage={props.canManage} onSaved={props.onSaved} onRemove={props.onRemove} />}
          </For>
        </ul>
      </Show>
      <Show when={props.canManage} fallback={<Show when={managers()}><p class={`mt-3 text-[14px] ${MUTED}`}>Only {managers()} can change this list.</p></Show>}>
        <Fold class="mt-4 text-[15px]" title="Add somebody">{() => <AddPerson count={people().length} onSaved={props.onSaved} />}</Fold>
      </Show>
    </Section>
  );
}

// ─── The wording ──────────────────────────────────────────────────────────────
function WordingForm(props) {
  const [en, setEn] = createSignal(untrack(() => props.lineEn) || "");
  const [hi, setHi] = createSignal(untrack(() => props.lineHi) || "");
  const [busy, setBusy] = createSignal(false);
  const [errors, setErrors] = createSignal({});
  const [error, setError] = createSignal("");
  const changed = () => en().trim() !== (props.lineEn || "").trim() || hi().trim() !== (props.lineHi || "").trim();
  const save = async (e) => {
    e.preventDefault();
    if (busy() || !changed()) return;
    const wrong = {};
    if (!en().trim()) wrong.line_en = "The English line can't be empty.";
    if (!hi().trim()) wrong.line_hi = "The Hindi line can't be empty.";
    setErrors(wrong);
    setError("");
    if (Object.keys(wrong).length) return;
    setBusy(true);
    try {
      const r = await saveWording(en().trim(), hi().trim());
      props.onSaved(r, "Wording saved.");
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(err?.message || "Could not save the wording. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} noValidate>
      <div class="grid gap-4 lg:grid-cols-2">
        <Labelled label="English" error={errors().line_en}>
          {(a) => <textarea id={a.id} rows={3} maxLength={300} aria-describedby={a.describedby} aria-invalid={a.invalid} class={BOX} disabled={busy()} value={en()}
            onInput={(e) => setEn(e.currentTarget.value)} />}
        </Labelled>
        <Labelled label="Hindi" error={errors().line_hi}>
          {(a) => <textarea id={a.id} lang="hi" rows={3} maxLength={300} aria-describedby={a.describedby} aria-invalid={a.invalid} class={BOX} disabled={busy()} value={hi()}
            onInput={(e) => setHi(e.currentTarget.value)} />}
        </Labelled>
      </div>
      <Show when={error()}><div class="mt-3"><InlineError message={error()} /></div></Show>
      <Button kind="primary" type="submit" class="mt-4" disabled={busy() || !changed()}>{busy() ? "Saving…" : "Save the wording"}</Button>
    </form>
  );
}

// ─── The page ─────────────────────────────────────────────────────────────────
export default function PreReraSettings() {
  const toast = useNotice();
  const [data, setData] = createSignal(null);
  // Rows keep their place when the page is read again, so a ticked box keeps the keyboard's focus.
  const [lists, setLists] = createStore({ types: [], people: [] });
  const [failed, setFailed] = createSignal(null);
  const [asking, setAsking] = createSignal(null);             // { type, on } while the switch box is open
  const [removing, setRemoving] = createSignal(null);         // the person, while that box is open
  const [busy, setBusy] = createSignal(false);
  const [askError, setAskError] = createSignal("");

  const show = (d) => {
    setLists("types", reconcile(d.types ?? [], { key: "key" }));
    setLists("people", reconcile(d.people ?? [], { key: "user_id" }));
    setData(d);
    setFailed(null);
  };
  const load = async () => {
    setFailed(null);
    try {
      const d = (await getPreReraSettings())?.data;
      if (!d) throw new Error("Could not read the settings.");
      show(d);
    } catch (e) {
      setFailed(e);
    }
  };
  onMount(load);
  // Every save answers the settings again. The other screens read the switches and the line from meta/.
  const saved = (r, message) => {
    if (r?.data?.types) show(r.data); else load();
    refreshMeta().catch(() => {});
    toast.show(r?.message || message);
  };

  const run = async (send, message, close) => {
    setBusy(true);
    setAskError("");
    try {
      const r = await send();
      close();
      saved(r, message);
    } catch (e) {
      setAskError(e?.message || "Could not change it. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const flip = () => {
    const { type, on } = asking();
    run(() => setTypeSwitch(type.key, on), `${type.name} is ${on ? "on" : "off"}.`, () => setAsking(null));
  };
  const remove = () => {
    const person = removing();
    run(() => removePerson(person.user_id), `${person.name} can't approve any more.`, () => setRemoving(null));
  };
  const locked = () => switchLocked(data());

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6 max-w-[1280px]">
      <toast.View />
      <PageHeader title="Pre-RERA settings"
        sub="Campaigns for projects whose RERA registration has not come yet: the two types, who can approve one, and the line the app adds." />
      <Show when={failed()}>
        <Note tone="crimson" role="alert" class="mb-4 text-[15px]">
          {failed().message || "Could not read the settings."}{" "}
          <button type="button" class="font-semibold underline" onClick={load}>Try again</button>
        </Note>
      </Show>
      <Show when={data()} fallback={<Show when={!failed()}><Loading /></Show>}>
        <div class="space-y-5">
          <div class="grid gap-5 lg:grid-cols-2 items-start">
            <For each={lists.types}>
              {(t) => <TypeCard type={t} locked={locked()} busy={busy()} onAsk={(type, on) => { setAskError(""); setAsking({ type, on }); }} />}
            </For>
          </div>

          <WhoCanApprove people={lists.people} canManage={data().can_manage === true} onSaved={saved}
            onRemove={(p) => { setAskError(""); setRemoving({ user_id: p.user_id, name: p.name }); }} />

          <Section title={'The "RERA awaited" line'}
            sub="The app adds it once to the ad text and once to the introduction of the lead form of every pre-RERA campaign.">
            {/* Made again when the saved words change, so the boxes always start from what is saved. */}
            <Show when={`${data().line_en}\n${data().line_hi}`} keyed>
              {() => <WordingForm lineEn={data().line_en} lineHi={data().line_hi} onSaved={saved} />}
            </Show>
          </Section>
        </div>
      </Show>

      <Modal open={!!asking()} busy={busy()} width="max-w-lg" title={asking() ? `Turn ${asking().type.name} ${asking().on ? "on" : "off"}?` : ""} onClose={() => setAsking(null)}>
        <Show when={asking()}>
          <div class={`space-y-3 text-[15px] leading-relaxed ${INK}`}>
            <Show when={asking().on} fallback={
              <p>New launches, resumes and edits of this type stop at once. Live campaigns are not paused: pause them yourself on the Campaigns page.</p>
            }>
              <p>Campaigns of this type can then be launched. Every one still needs the approval of somebody on the list.</p>
            </Show>
            <p class={`text-[14px] ${MUTED}`}>This is logged with your name.</p>
          </div>
          <Show when={askError()}><div class="mt-3"><InlineError message={askError()} /></div></Show>
          <div class="mt-5 flex flex-wrap justify-end gap-2">
            <Button type="button" data-autofocus disabled={busy()} onClick={() => setAsking(null)}>Cancel</Button>
            <Button type="button" kind="primary" disabled={busy()} onClick={flip}>
              {busy() ? "Saving…" : asking().on ? "Yes, turn it on" : "Yes, turn it off"}
            </Button>
          </div>
        </Show>
      </Modal>

      <Modal open={!!removing()} busy={busy()} width="max-w-lg" title={removing() ? `Remove ${removing().name}?` : ""} onClose={() => setRemoving(null)}>
        <Show when={removing()}>
          <p class={`text-[15px] leading-relaxed ${INK}`}>{removing().name} can't approve pre-RERA campaigns after this. What was approved already stays approved.</p>
          <Show when={askError()}><div class="mt-3"><InlineError message={askError()} /></div></Show>
          <div class="mt-5 flex flex-wrap justify-end gap-2">
            <Button type="button" data-autofocus disabled={busy()} onClick={() => setRemoving(null)}>Cancel</Button>
            <Button type="button" kind="primary" disabled={busy()} onClick={remove}>{busy() ? "Removing…" : "Yes, remove"}</Button>
          </div>
        </Show>
      </Modal>
    </div>
  );
}
