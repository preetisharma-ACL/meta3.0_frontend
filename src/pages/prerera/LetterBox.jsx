import { For, Show, createEffect, createResource, createSignal, on, onMount } from "solid-js";
import { Button, Loading, currentRole, isoDay } from "../../components/crm/ui";
import { InlineError, Modal } from "../../components/proposals/ProposalUI";
import {
  PRELAUNCH, addLetter, detailLabel, getMeta, listLetters, meta, openLetter, rowsOf, typeName, verifyLetter, withdrawLetter,
} from "../../services/preRera";
import { LETTER_TICKS, confirmedOf, letterProblems, letterState, mayDecide, mayMark, verifyProblem } from "./preReraLogic";
import { BAD, BOX, FileBox, GOOD, INK, Labelled, MUTED, Note, OpenFile, PANEL, Pill, fieldErrors, fmtDay } from "./bits";

// ─── The developer's letters of one project ───────────────────────────────────
// Every letter with who signed it, what it confirms and whether it counts; the upload form; and, for
// an admin, the three ticks that make it count and "Withdraw".
//
//   <LetterBox projectId={12} projectName="…" developer="…" onChanged={() => …} />
//
//   projectId    the project (required)
//   projectName  named in the boxes
//   developer    the developer's name, put in the company box of a new letter to be checked
//   startOpen    true: the upload form is open from the start
//   onChanged    called after an upload, a verification or a withdrawal, so a launch can check again
//
// Admin, coordination and the client's campaign managers upload; only an admin verifies or withdraws.
// The server decides all of it again. The file is private: it opens through the signed-in request, and
// every opening is logged. A client login, or any other role, is shown nothing.

const today = () => isoDay(new Date());

// The three ticks an admin gives, after opening the letter here. Used on the letter itself and on the
// admin settings page (letters waiting to be verified).
export function VerifyLetter(props) {
  const [opened, setOpened] = createSignal(false);
  const [ticks, setTicks] = createSignal({});
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const problem = () => verifyProblem(opened(), ticks());
  const save = async () => {
    if (problem() || busy()) return;
    setBusy(true);
    setError("");
    try {
      const r = await verifyLetter(props.letter.id, Object.fromEntries(LETTER_TICKS.map((t) => [t.key, true])));
      props.onDone?.(r?.message || "Letter verified.");
    } catch (e) {
      setError(e?.message || "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <fieldset class="rounded-xl bg-[#F8F9FC] dark:bg-gray-800 px-4 py-3" disabled={busy()}>
      <legend class={`float-left w-full mb-1 text-[14px] font-semibold ${INK}`}>Open the letter, then tick what it says</legend>
      <div class="clear-both">
        <OpenFile open={() => openLetter(props.letter)} onOpened={() => setOpened(true)}>
          Open the letter<Show when={props.letter.file_name}> ({props.letter.file_name})</Show>
        </OpenFile>
        <div class="mt-2 space-y-1.5">
          <For each={LETTER_TICKS}>
            {(t) => (
              <label class={`flex items-start gap-2.5 text-[14px] ${opened() ? `cursor-pointer ${INK}` : MUTED}`}>
                <input type="checkbox" class="mt-0.5 h-[18px] w-[18px] shrink-0 accent-brand-crimson" disabled={!opened()}
                  checked={ticks()[t.key] === true}
                  onChange={(e) => setTicks({ ...ticks(), [t.key]: e.currentTarget.checked })} />
                <span>{t.label}</span>
              </label>
            )}
          </For>
        </div>
        <div class="mt-3 flex flex-wrap items-center gap-3">
          <Button kind="primary" type="button" disabled={busy() || !!problem()} onClick={save}>
            {busy() ? "Saving…" : "Verify this letter"}
          </Button>
          <Show when={problem()}><span class={`text-[13px] ${MUTED}`}>{problem()}</span></Show>
        </div>
        <p class={`mt-2 text-[13px] ${MUTED}`}>If it does not say all three, do not verify it. Withdraw it and ask for a new letter.</p>
        <Show when={error()}><div class="mt-2"><InlineError message={error()} /></div></Show>
      </div>
    </fieldset>
  );
}

// "Why?" before a withdrawal: a reason is required. Used for letters and for the lawyer's OK.
export function WithdrawBox(props) {
  const [reason, setReason] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  createEffect(on(() => props.open, (open) => { if (open) { setReason(""); setError(""); } }));
  const save = async () => {
    if (!reason().trim()) return setError("Say why in a few words.");
    if (busy()) return;
    setBusy(true);
    setError("");
    try {
      await props.onWithdraw(reason().trim());
    } catch (e) {
      setError(e?.message || "Could not withdraw it. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={props.open} busy={busy()} title={props.title} width="max-w-lg" onClose={props.onClose}>
      <p class={`text-[15px] leading-relaxed ${INK}`}>{props.what}</p>
      <Labelled class="mt-4" label="Reason" error={error()}>
        {(a) => (
          <textarea id={a.id} aria-describedby={a.describedby} aria-invalid={a.invalid} rows={3} maxLength={500} class={BOX}
            data-autofocus value={reason()} onInput={(e) => { setReason(e.currentTarget.value); setError(""); }} />
        )}
      </Labelled>
      <div class="mt-5 flex flex-wrap justify-end gap-2">
        <Button type="button" disabled={busy()} onClick={() => props.onClose()}>Cancel</Button>
        <Button type="button" kind="primary" disabled={busy()} onClick={save}>{busy() ? "Withdrawing…" : "Withdraw"}</Button>
      </div>
    </Modal>
  );
}

// What the letter confirms, in its own words. Used under every letter.
export function ConfirmedDetails(props) {
  onMount(() => getMeta().catch(() => {}));
  const rows = () => Object.entries(confirmedOf(props.details));
  return (
    <Show when={rows().length}
      fallback={<p class={`text-[13px] ${MUTED}`}>No project details are recorded from this letter.</p>}>
      <dl class="grid gap-x-4 gap-y-1 text-[14px] sm:grid-cols-[auto,1fr]">
        <For each={rows()}>
          {([key, words]) => (
            <>
              <dt class={MUTED}>{detailLabel(key) || key}</dt>
              <dd class={`break-words ${INK}`}>{words}</dd>
            </>
          )}
        </For>
      </dl>
    </Show>
  );
}

const EMPTY = { developer_company: "", signatory_name: "", signatory_designation: "", signed_on: "" };

function UploadForm(props) {
  const [f, setF] = createSignal({ ...EMPTY, developer_company: props.developer || "" });
  const [details, setDetails] = createSignal({});
  const [file, setFile] = createSignal(null);
  const [errors, setErrors] = createSignal({});
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  onMount(() => getMeta().catch(() => {}));
  const set = (key, value) => {
    setF({ ...f(), [key]: value });
    if (errors()[key]) setErrors({ ...errors(), [key]: undefined });
  };
  const save = async (e) => {
    e.preventDefault();
    if (busy()) return;
    const wrong = letterProblems(f(), file(), today());
    setErrors(wrong);
    setError("");
    if (Object.keys(wrong).length) return;
    setBusy(true);
    try {
      const r = await addLetter({ project_id: props.projectId, ...f(), confirmed_details: confirmedOf(details()) }, file());
      props.onSaved(r?.message || "Letter uploaded. An admin has to verify it before it counts.");
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(err?.message || "Could not upload the letter. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const text = (key, label, max = 160) => (
    <Labelled label={label} error={errors()[key]}>
      {(a) => (
        <input id={a.id} aria-describedby={a.describedby} aria-invalid={a.invalid} class={BOX} maxLength={max}
          value={f()[key]} onInput={(e) => set(key, e.currentTarget.value)} />
      )}
    </Labelled>
  );
  const type2 = () => typeName(PRELAUNCH);
  return (
    <form class={`${PANEL} p-4`} onSubmit={save} noValidate>
      <p class={`mb-3 text-[15px] font-semibold ${INK}`}>Upload a developer's letter</p>
      <fieldset disabled={busy()} class="grid gap-4 sm:grid-cols-2">
        <legend class="sr-only">Who signed the letter</legend>
        {text("developer_company", "Developer company", 200)}
        {text("signatory_name", "Signed by")}
        {text("signatory_designation", "Designation")}
        <Labelled label="Date signed" error={errors().signed_on}>
          {(a) => (
            <input id={a.id} type="date" max={today()} aria-describedby={a.describedby} aria-invalid={a.invalid} class={BOX}
              value={f().signed_on} onInput={(e) => set("signed_on", e.currentTarget.value)} />
          )}
        </Labelled>
        <Labelled class="sm:col-span-2" label="The signed letter" error={errors().file}
          help="PDF, picture or Word document, up to 20 MB. It is kept in a private folder. Client logins can never open it, and every opening is logged.">
          {(a) => (
            <FileBox id={a.id} describedby={a.describedby} invalid={a.invalid}
              onFile={(x) => { setFile(x); setErrors({ ...errors(), file: undefined }); }} />
          )}
        </Labelled>
      </fieldset>
      <fieldset disabled={busy()} class="mt-5">
        <legend class={`text-[15px] font-semibold ${INK}`}>Project details the letter confirms</legend>
        <p class={`mt-0.5 mb-3 text-[13px] ${MUTED}`}>
          Copy the letter's own words, for example "Rs 85 lakh onwards". Leave a box empty when the letter does not say it.
          <Show when={type2()}> {type2()} ads may only say what is written here.</Show>
        </p>
        <div class="grid gap-4 sm:grid-cols-2">
          <For each={meta()?.details ?? []}>
            {(d) => (
              <Labelled label={d.label} optional>
                {(a) => (
                  <input id={a.id} aria-describedby={a.describedby} class={BOX} maxLength={500} value={details()[d.key] ?? ""}
                    onInput={(e) => setDetails({ ...details(), [d.key]: e.currentTarget.value })} />
                )}
              </Labelled>
            )}
          </For>
        </div>
        <Show when={!meta()}><p class={`text-[13px] ${MUTED}`}>Reading the list of details…</p></Show>
      </fieldset>
      <Show when={error()}><div class="mt-4"><InlineError message={error()} /></div></Show>
      <div class="mt-4 flex flex-wrap gap-2">
        <Button kind="primary" type="submit" disabled={busy()}>{busy() ? "Uploading…" : "Upload the letter"}</Button>
        <Button type="button" disabled={busy()} onClick={() => props.onCancel()}>Cancel</Button>
      </div>
    </form>
  );
}

function LetterCard(props) {
  const l = () => props.letter;
  const state = () => letterState(l());
  const admin = mayDecide(currentRole());
  return (
    <li class={`${PANEL} p-4`}>
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="min-w-0">
          <p class={`text-[15px] font-semibold break-words ${INK}`}>{l().developer_company}</p>
          <p class={`text-[14px] ${MUTED}`}>
            Signed by {l().signatory_name}, {l().signatory_designation}, on {fmtDay(l().signed_on)}
          </p>
        </div>
        <Pill tone={state().tone}>{state().label}</Pill>
      </div>
      <div class="mt-3"><ConfirmedDetails details={l().confirmed_details} /></div>
      <p class={`mt-3 text-[13px] ${MUTED}`}>
        Uploaded by {l().uploaded_by || "somebody"}<Show when={l().uploaded_at}> on {fmtDay(l().uploaded_at)}</Show>.
        <Show when={l().verified_at}> <span class={GOOD}>Verified by {l().verified_by || "an admin"} on {fmtDay(l().verified_at)}.</span></Show>
        <Show when={l().withdrawn_at}> <span class={BAD}>Withdrawn on {fmtDay(l().withdrawn_at)}<Show when={l().withdrawn_reason}>: {l().withdrawn_reason}</Show></span></Show>
      </p>
      <Show when={admin && state().key === "waiting"} fallback={
        <div class="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
          <OpenFile open={() => openLetter(l())}>Open the letter</OpenFile>
          <Show when={admin && state().key !== "withdrawn"}>
            <button type="button" class={`text-[14px] font-semibold underline underline-offset-2 ${MUTED} hover:text-brand-crimson`} onClick={() => props.onWithdraw(l())}>Withdraw</button>
          </Show>
        </div>
      }>
        <div class="mt-3"><VerifyLetter letter={l()} onDone={props.onDone} /></div>
        <button type="button" class={`mt-2 text-[14px] font-semibold underline underline-offset-2 ${MUTED} hover:text-brand-crimson`} onClick={() => props.onWithdraw(l())}>Withdraw</button>
      </Show>
    </li>
  );
}

export default function LetterBox(props) {
  const role = currentRole();
  // The answer is { rows } or { error }: a failed read shows its message and never throws into the page.
  const [letters, { refetch }] = createResource(
    () => (mayMark(role) ? props.projectId : null),
    (id) => listLetters(id).then((r) => ({ rows: rowsOf(r) }), (error) => ({ error })),
  );
  const [adding, setAdding] = createSignal(props.startOpen === true);
  const [said, setSaid] = createSignal("");
  const [taking, setTaking] = createSignal(null);       // the letter whose Withdraw box is open
  const rows = () => letters()?.rows ?? [];
  const counts = () => rows().find((l) => l.counts);
  const done = (message) => {
    setSaid(message);
    setAdding(false);
    setTaking(null);
    refetch();
    props.onChanged?.();
  };
  return (
    <Show when={mayMark(role)}>
      <div>
        <Show when={said()}><p role="status" class={`mb-3 text-[14px] font-semibold ${GOOD}`}>{said()}</p></Show>
        <Show when={!letters()?.error} fallback={
          <Note tone="crimson" role="alert">
            {letters()?.error?.message || "Could not read the letters."}{" "}
            <button type="button" class="font-semibold underline" onClick={() => refetch()}>Try again</button>
          </Note>
        }>
          <Show when={letters()} fallback={<Loading />}>
            <Show when={rows().length} fallback={
              <p class={`text-[15px] ${MUTED}`}>No developer's letter for this project yet.</p>
            }>
              <Show when={!counts()}>
                <p class={`mb-2 text-[14px] ${MUTED}`}>None of these counts yet. A letter counts after an admin has verified it.</p>
              </Show>
              <ul class="space-y-3">
                <For each={rows()}>{(l) => <LetterCard letter={l} onDone={done} onWithdraw={setTaking} />}</For>
              </ul>
            </Show>
          </Show>
        </Show>
        <div class="mt-4">
          <Show when={adding()} fallback={
            <Button type="button" onClick={() => { setSaid(""); setAdding(true); }}>Upload a letter</Button>
          }>
            <UploadForm projectId={props.projectId} developer={props.developer} onSaved={done} onCancel={() => setAdding(false)} />
          </Show>
        </div>
        <WithdrawBox open={!!taking()} title="Withdraw this letter?" onClose={() => setTaking(null)}
          what={`${props.projectName ? `${props.projectName}: ` : ""}new launches, resumes and edits that need this letter stop. Live campaigns are not paused.`}
          onWithdraw={async (reason) => { const r = await withdrawLetter(taking().id, reason); done(r?.message || "Letter withdrawn."); }} />
      </div>
    </Show>
  );
}
