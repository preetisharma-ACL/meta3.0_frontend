import { For, Show, createSignal, createUniqueId, onMount, untrack } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { A } from "@solidjs/router";
import { Button, Card, Loading, PageHeader, isoDay } from "../../components/crm/ui";
import { InlineError, Modal } from "../../components/proposals/ProposalUI";
import CampaignStatusControl from "../../components/CampaignStatusControl";
import {
  FILTER_PARAM, addLawyerOk, getPreReraSettings, meta, openLawyerOk, refreshMeta, saveWording, setTypeSwitch, typeOf, withdrawLawyerOk,
  withdrawLetter,
} from "../../services/preRera";
import { lawyerNote, lawyerOkProblems, switchProblem } from "./preReraLogic";
import {
  BAD, BOX, FileBox, Fold, GOOD, INK, LINK, Labelled, MUTED, Note, OpenFile, Pill, fieldErrors, fmtDay, plural, useNotice,
} from "./bits";
import { ConfirmedDetails, VerifyLetter, WithdrawBox } from "./LetterBox";
import { markHref } from "./ProjectRera";

// Setup ▸ Pre-RERA settings. Admin only (the route, the menu and the server). The two campaign types
// with their switches, the lawyer's written OK each one needs, the wording of the "RERA awaited" line,
// the developers' letters waiting to be read, and the live campaigns that have none.
//
// Both types are off until AAJneeti's lawyer has given a written OK and an admin has uploaded it here.
// The switch is locked until then, and the server refuses it as well. Turning one on or off always
// asks first. Nothing on this page changes anything in Meta, except the Pause button on a campaign,
// which is the one from the Campaigns page.

const today = () => isoDay(new Date());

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
  const why = () => switchProblem(t());
  return (
    <div>
      <div class="flex items-center gap-3">
        <button type="button" role="switch" aria-checked={t().is_on} aria-labelledby={`${id}-name`} aria-describedby={`${id}-why`}
          disabled={!!why() || props.busy} onClick={() => props.onAsk(!t().is_on)}
          class={`relative h-8 w-14 shrink-0 rounded-full transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-crimson/40 disabled:opacity-50 disabled:cursor-not-allowed ${
            t().is_on ? "bg-status-green" : "bg-[#8f96ad] dark:bg-gray-600"}`}>
          <span class={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${t().is_on ? "left-7" : "left-1"}`} />
        </button>
        <span class={`text-[16px] font-bold ${t().is_on ? GOOD : INK}`}>
          <span id={`${id}-name`} class="sr-only">{t().name}</span>{t().is_on ? "On" : "Off"}
        </span>
      </div>
      <p id={`${id}-why`} class={`mt-1.5 text-[14px] ${MUTED}`}>
        <Show when={why()} fallback={
          <Show when={t().changed_at} fallback="Never turned on.">
            Turned {t().is_on ? "on" : "off"} by {t().changed_by || "somebody"} on {fmtDay(t().changed_at)}.
          </Show>
        }>{why()}</Show>
      </p>
    </div>
  );
}

// ─── The lawyer's written OK ──────────────────────────────────────────────────
function OkForm(props) {
  const [f, setF] = createSignal({ lawyer_name: "", given_on: "", conditions: "" });
  const [file, setFile] = createSignal(null);
  const [errors, setErrors] = createSignal({});
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  let formEl;
  const set = (key, value) => { setF({ ...f(), [key]: value }); setErrors({ ...errors(), [key]: undefined }); };
  const save = async (e) => {
    e.preventDefault();
    if (busy()) return;
    const wrong = lawyerOkProblems(f(), file(), today());
    setErrors(wrong);
    setError("");
    if (Object.keys(wrong).length) return;
    setBusy(true);
    try {
      const r = await addLawyerOk({ type: props.type.key, ...f() }, file());
      setF({ lawyer_name: "", given_on: "", conditions: "" });
      setFile(null);
      formEl?.reset();
      props.onSaved(r?.message || "The lawyer's OK is on file.");
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(err?.message || "Could not upload it. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form ref={formEl} onSubmit={save} noValidate>
      <fieldset disabled={busy()} class="grid gap-4 sm:grid-cols-2">
        <legend class="sr-only">The lawyer's written OK for {props.type.name}</legend>
        <Labelled label="Lawyer's name" error={errors().lawyer_name}>
          {(a) => <input id={a.id} aria-describedby={a.describedby} aria-invalid={a.invalid} class={BOX} maxLength={160} value={f().lawyer_name}
            onInput={(e) => set("lawyer_name", e.currentTarget.value)} />}
        </Labelled>
        <Labelled label="Date of the written OK" error={errors().given_on}>
          {(a) => <input id={a.id} type="date" max={today()} aria-describedby={a.describedby} aria-invalid={a.invalid} class={BOX} value={f().given_on}
            onInput={(e) => set("given_on", e.currentTarget.value)} />}
        </Labelled>
        <Labelled class="sm:col-span-2" label="The written OK" error={errors().file}
          help="PDF, picture or Word document, up to 20 MB. Only admins can open it, and every opening is logged.">
          {(a) => <FileBox id={a.id} describedby={a.describedby} invalid={a.invalid}
            onFile={(x) => { setFile(x); setErrors({ ...errors(), file: undefined }); }} />}
        </Labelled>
        <Labelled class="sm:col-span-2" label="Conditions" optional error={errors().conditions}
          help="Anything the lawyer asked for. It is shown on every approval card of this type.">
          {(a) => <textarea id={a.id} rows={4} maxLength={5000} aria-describedby={a.describedby} aria-invalid={a.invalid} class={BOX} value={f().conditions}
            onInput={(e) => set("conditions", e.currentTarget.value)} />}
        </Labelled>
      </fieldset>
      <Show when={error()}><div class="mt-3"><InlineError message={error()} /></div></Show>
      <Button kind="primary" type="submit" class="mt-4" disabled={busy()}>{busy() ? "Uploading…" : "Upload the lawyer's OK"}</Button>
    </form>
  );
}

function OkRow(props) {
  const ok = () => props.ok;
  return (
    <div class={props.past ? "border-t border-brand-line dark:border-gray-700 py-3 first:border-0" : ""}>
      <p class={`text-[15px] font-semibold ${INK}`}>{ok().lawyer_name}, {fmtDay(ok().given_on)}</p>
      <p class={`text-[13px] ${MUTED}`}>Uploaded by {ok().uploaded_by || "somebody"} on {fmtDay(ok().uploaded_at)}</p>
      <Show when={ok().withdrawn_at}>
        <p class={`text-[14px] ${BAD}`}>
          Withdrawn by {ok().withdrawn_by || "an admin"} on {fmtDay(ok().withdrawn_at)}<Show when={ok().withdrawn_reason}>: {ok().withdrawn_reason}</Show>
        </p>
      </Show>
      <Show when={props.past && !ok().withdrawn_at}><p class={`text-[14px] ${MUTED}`}>A newer one took its place.</p></Show>
      <Show when={ok().conditions}
        fallback={<Show when={!props.past}><p class={`mt-2 text-[14px] ${MUTED}`}>No conditions.</p></Show>}>
        <p class={`mt-2 text-[13px] font-semibold ${MUTED}`}>Conditions</p>
        <p class={`text-[14px] whitespace-pre-line break-words ${INK}`}>{ok().conditions}</p>
      </Show>
      <div class="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
        <OpenFile open={() => openLawyerOk(ok())}>Open the file</OpenFile>
        <Show when={!ok().withdrawn_at}>
          <button type="button" class={`text-[14px] font-semibold underline underline-offset-2 ${MUTED} hover:text-brand-crimson`} onClick={() => props.onWithdraw(ok())}>Withdraw this OK</button>
        </Show>
      </div>
    </div>
  );
}

// One type: what it is for, its switch, and its lawyer's OK.
function TypeCard(props) {
  const t = () => props.type;
  const words = () => typeOf(t().key);
  return (
    <Card class="p-5 flex flex-col gap-4">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <h2 class={`text-[20px] font-bold ${INK}`}>{t().name}</h2>
        <Pill tone={t().lawyer_ok ? "green" : "gold"}>{t().lawyer_ok ? "Lawyer's OK on file" : "No lawyer has confirmed it"}</Pill>
      </div>
      <Show when={words()}>
        <div>
          <p class={`text-[14px] ${INK}`}>{words().what_for}</p>
          <ul class={`mt-2 list-disc pl-5 space-y-1 text-[14px] ${MUTED}`}>
            <For each={words().rules}>{(r) => <li>{r}</li>}</For>
          </ul>
        </div>
      </Show>
      <Switch type={t()} busy={props.busy} onAsk={(on) => props.onAsk(t(), on)} />
      <p class={`text-[14px] ${MUTED}`}>
        Turning it off, or withdrawing the OK, does not pause live campaigns.{" "}
        <A class={`font-semibold ${LINK}`} href={`/campaigns?view=all&${FILTER_PARAM}=${t().key}`}>See its campaigns</A>, where each has its Pause button.
      </p>
      <div class="border-t border-brand-line dark:border-gray-700 pt-4">
        <h3 class={`mb-2 text-[16px] font-bold ${INK}`}>Lawyer's written OK</h3>
        <Show when={t().lawyer_ok} fallback={
          <>
            <p class={`mb-3 text-[14px] ${MUTED}`}>There is none on file, so this type can't be turned on.</p>
            <OkForm type={t()} onSaved={props.onSaved} />
          </>
        }>
          <OkRow ok={t().lawyer_ok} onWithdraw={props.onWithdraw} />
          <Fold class="mt-3 text-[14px]" title="Upload a newer OK">
            {() => <OkForm type={t()} onSaved={props.onSaved} />}
          </Fold>
        </Show>
        <Show when={t().past?.length}>
          <Fold class="mt-3 text-[14px]" title={`Earlier ones (${t().past.length})`}>
            {() => <For each={t().past}>{(ok) => <OkRow past ok={ok} onWithdraw={props.onWithdraw} />}</For>}
          </Fold>
        </Show>
      </div>
    </Card>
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
      props.onSaved(r?.message || "Wording saved.", r?.data);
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
  // The two cards stay in place when the page is read again, so what is typed for the other type is kept.
  const [types, setTypes] = createStore({ list: [] });
  const [failed, setFailed] = createSignal(null);
  const [asking, setAsking] = createSignal(null);             // { type, on } while the switch box is open
  const [busy, setBusy] = createSignal(false);
  const [askError, setAskError] = createSignal("");
  const [takingOk, setTakingOk] = createSignal(null);
  const [takingLetter, setTakingLetter] = createSignal(null);

  const load = async () => {
    setFailed(null);
    try {
      const d = (await getPreReraSettings())?.data;
      if (!d) throw new Error("Could not read the settings.");
      setTypes("list", reconcile(d.types ?? [], { key: "key" }));
      setData(d);
    } catch (e) {
      setFailed(e);
    }
  };
  const reload = () => { load(); refreshMeta().catch(() => {}); };
  onMount(reload);
  // After anything that was saved: say so, and read the page again. A failed read then keeps what is on screen.
  const done = (message) => { toast.show(message); reload(); };

  const flip = async () => {
    const { type, on } = asking();
    setBusy(true);
    setAskError("");
    try {
      const r = await setTypeSwitch(type.key, on);
      setAsking(null);
      done(r?.message || `${type.name} is ${on ? "on" : "off"}.`);
    } catch (e) {
      setAskError(e?.message || "Could not change it. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const okTypeName = () => types.list.find((t) => t.key === takingOk()?.type)?.name ?? "";
  const unset = () => meta()?.unset_label || "Type not set";

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6 max-w-[1280px]">
      <toast.View />
      <PageHeader title="Pre-RERA settings"
        sub="Campaigns for projects whose RERA registration has not come yet: what has to be on file before one may run, and the two switches." />
      <Show when={failed()}>
        <Note tone="crimson" role="alert" class="mb-4 text-[15px]">
          {failed().message || "Could not read the settings."}{" "}
          <button type="button" class="font-semibold underline" onClick={load}>Try again</button>
        </Note>
      </Show>
      <Show when={data()} fallback={<Show when={!failed()}><Loading /></Show>}>
        <div class="space-y-5">
          <Show when={lawyerNote(data().types)}><Note tone="gold" role="note">{lawyerNote(data().types)}</Note></Show>

          <div class="grid gap-5 lg:grid-cols-2 items-start">
            <For each={types.list}>
              {(t) => <TypeCard type={t} busy={busy()} onAsk={(type, on) => { setAskError(""); setAsking({ type, on }); }} onSaved={done} onWithdraw={setTakingOk} />}
            </For>
          </div>

          <Section title={`Letters waiting to be verified${data().letters_to_verify?.length ? ` (${data().letters_to_verify.length})` : ""}`}
            sub="Open the letter and tick what it says. It counts only after that.">
            <Show when={data().letters_to_verify?.length} fallback={<p class={`text-[15px] ${MUTED}`}>No letter is waiting.</p>}>
              <ul class="space-y-6">
                <For each={data().letters_to_verify}>
                  {(l) => (
                    <li class="grid gap-4 lg:grid-cols-2">
                      <div class="min-w-0">
                        <A href={markHref(l.project_id)} class={`text-[16px] font-bold break-words ${LINK}`}>{l.project_name}</A>
                        <p class={`mt-1 text-[14px] ${INK}`}>{l.developer_company}. Signed by {l.signatory_name}, {l.signatory_designation}, on {fmtDay(l.signed_on)}.</p>
                        <p class={`mb-3 text-[13px] ${MUTED}`}>Uploaded by {l.uploaded_by || "somebody"} on {fmtDay(l.uploaded_at)}</p>
                        <ConfirmedDetails details={l.confirmed_details} />
                        <p class={`mt-2 text-[13px] ${MUTED}`}>Check that these are the letter's own words.</p>
                      </div>
                      <div>
                        <VerifyLetter letter={l} onDone={done} />
                        <button type="button" class={`mt-2 text-[14px] font-semibold underline underline-offset-2 ${MUTED} hover:text-brand-crimson`} onClick={() => setTakingLetter(l)}>Withdraw this letter</button>
                      </div>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
          </Section>

          <Section title={`Live campaigns with no letter${data().no_letter?.length ? ` (${data().no_letter.length})` : ""}`}
            sub="Pre-RERA campaigns that are running now, on a project with no verified developer's letter. Nothing pauses them by itself.">
            <Show when={data().no_letter?.length} fallback={<p class={`text-[15px] ${MUTED}`}>There is none.</p>}>
              <div class="relative overflow-x-auto">
                <table class={`min-w-full text-[14px] ${INK}`}>
                  <thead>
                    <tr class={`text-left ${MUTED}`}>
                      <For each={["Campaign", "Project", "Type"]}>{(h) => <th scope="col" class="px-3 py-2 font-semibold">{h}</th>}</For>
                      <th scope="col" class="px-3 py-2"><span class="sr-only">Pause</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={data().no_letter}>
                      {(c) => (
                        <tr class="border-t border-brand-line dark:border-gray-700">
                          <td class="px-3 py-2.5 min-w-[200px] break-words"><A href={`/campaign/${c.campaign_id}`} class={`font-semibold ${LINK}`}>{c.name}</A></td>
                          <td class="px-3 py-2.5">{c.project || <span class={MUTED}>Not set</span>}</td>
                          <td class="px-3 py-2.5">{types.list.find((t) => t.key === c.type)?.name || unset()}</td>
                          <td class="px-3 py-2.5"><CampaignStatusControl size="sm" status="active" campaignId={c.campaign_id} campaignName={c.name} onChanged={load} /></td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>
            </Show>
          </Section>

          <Section title={'The "RERA awaited" line'}
            sub="It goes once into the ad text and once into the introduction of the lead form of every pre-RERA campaign. The lawyer may want other words.">
            {/* Made again when the saved words change, so the boxes always start from what is on file. */}
            <Show when={`${data().line_en}\n${data().line_hi}`} keyed>
              {() => <WordingForm lineEn={data().line_en} lineHi={data().line_hi} onSaved={done} />}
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
              <p>Campaigns of this type can then be launched. Every one still needs an admin's approval and everything that has to be on file.</p>
              <p>
                The OK on file is from {asking().type.lawyer_ok?.lawyer_name}, {fmtDay(asking().type.lawyer_ok?.given_on)}.
                <Show when={asking().type.lawyer_ok?.conditions}> The conditions:</Show>
              </p>
              <Show when={asking().type.lawyer_ok?.conditions}>
                <Note class="text-[14px] whitespace-pre-line break-words max-h-[240px] overflow-y-auto">{asking().type.lawyer_ok.conditions}</Note>
              </Show>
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

      <WithdrawBox open={!!takingOk()} title="Withdraw the lawyer's OK?" onClose={() => setTakingOk(null)}
        what={`${okTypeName()} is switched off in the same step, unless it is off already. New launches, resumes and edits of this type stop. Live campaigns are not paused.`}
        onWithdraw={async (reason) => { const r = await withdrawLawyerOk(takingOk().id, reason); setTakingOk(null); done(r?.message || "The lawyer's OK is withdrawn."); }} />
      <WithdrawBox open={!!takingLetter()} title="Withdraw this letter?" onClose={() => setTakingLetter(null)}
        what={`The letter of ${takingLetter()?.developer_company ?? ""} for ${takingLetter()?.project_name ?? ""} will not count. Somebody has to upload a new one.`}
        onWithdraw={async (reason) => { const r = await withdrawLetter(takingLetter().id, reason); setTakingLetter(null); done(r?.message || "Letter withdrawn."); }} />
    </div>
  );
}
