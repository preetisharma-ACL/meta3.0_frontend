import { Show, createEffect, createMemo, createResource, createSignal, on as watch, untrack } from "solid-js";
import { audienceInCity, audienceSettings, pickAudiences } from "../../services/audiences";
import { Button } from "../crm/ui";
import { BAD, INK, LINK, MUTED, WARN } from "../../pages/prerera/bits";
import AudienceList from "./AudienceList";
import { audienceAnswered, audienceInfo, loadAudienceFeature, setAudienceInfo } from "./shared/feature";
import { audiencePath, errorFields, errorWords } from "./shared/words";
import {
  MUST_PICK_WORDS, audienceNow, cityWords, formInOtherCity, lineOf, offeredCodes, pickParams, sectionView, suggestions,
} from "./pickerLogic";

// ─── "Choose an audience", round the audience form of a launch or a change ────
// Used in Create new campaign, the full form, Quick launch, the chat's draft panel, and a change to a live
// campaign. It goes round the form that is there; with `on` false it shows that form and nothing else.
//
//   on                the server's options say audiences_on
//   audience          the launch's or change's own `audience`: { code, name, line, state, words } | null
//   saved, value      the settings as saved, and as they are in the form now (left out where there is no form)
//   project, projectName, client, launch, propertyType, city    what the suggestions are for
//   canPick           the audience may still be changed here
//   onPick            (line, offered codes) => promise. Saves it; an error is shown here
//   readonlyReason    why it can't be changed here, when that is worth a line
//   waitingFor        a code from the address that is filled in once the project is chosen
//   closed            a narrow place: the picker waits behind its button
//   replacing         the audience of a live ad set is being changed: the picker is open from the start
//   quiet             the form waits behind "Set it yourself"; quietLine says what is in it now
//   children          the form as it is today. The page locks it when nobody may type here (useAudience below)
//
// Read everything through props.x: a page hands over getters, and a value taken out once would stand still.

// The server's own sentence about the code ("AUD-PLOT-014 is not in use any more. Choose another one.") wins.
const saidWhy = (e) => [errorFields(e).audience_code].flat()[0] || errorWords(e, "This audience could not be used. Try again.");
export const canTypeAudience = () => audienceInfo()?.may_type !== false;
// For a page with an audience form. `on` is a getter. ready(): it is known whether this person may type one, so a
// value the page fills in by itself (autofill) does not run into "must pick from the library". The admin's switch is
// read again for every launch that is opened, without blanking what is known meanwhile; settled() is over after that.
export function useAudience(on) {
  let asked = Promise.resolve();
  createEffect(() => {
    if (!on()) return;
    asked = untrack(audienceInfo) ? audienceSettings().then((r) => setAudienceInfo(r?.data), () => {}) : loadAudienceFeature();
  });
  return { settled: () => asked, ready: () => !on() || !!audienceInfo() || audienceAnswered(), typeLocked: () => !!on() && !canTypeAudience() };
}
// ?audience=AUD-PLOT-014 on the launch pages: filled in once, when the client and the project are both chosen.
//   code()  the code still to fill in    ready()  it can be saved now    pick(code) => promise    done()  drop it from the address
// wait() is over when it is saved (or refused), so that the page's own autofill comes after it.
export function useArrivingAudience({ code, ready, pick, done, say }) {
  let busy = Promise.resolve();
  let tried = "";
  createEffect(() => {
    const c = code();
    if (!c || c === tried || !ready()) return;
    tried = c;
    busy = pick(c).then(() => say(`${c} is filled in.`), (e) => say(saidWhy(e), "crimson")).then(done);
  });
  return { wait: () => busy };
}

export default function AudiencePicker(props) {
  const [choosing, setChoosing] = createSignal(null);
  const [editing, setEditing] = createSignal(false);
  const [byHand, setByHand] = createSignal(false);
  const [busy, setBusy] = createSignal("");
  const [error, setError] = createSignal("");
  let openEl;
  let boxEl;

  createEffect(() => props.on && loadAudienceFeature());
  const has = (what) => what in props;                 // reading props.children would build the form once more
  const form = () => props.value ?? props.saved;
  const now = createMemo(() => audienceNow(props.audience, props.saved, form()));
  const view = createMemo(() => sectionView({
    state: now().state, places: !!(form()?.cities?.length || form()?.pins?.length), canPick: !!props.canPick, canType: canTypeAudience(),
    choosing: choosing(), editing: editing(), closed: !!props.closed, replacing: !!props.replacing,
  }));
  const params = () => ({ project: props.project, projectName: props.projectName, client: props.client, launch: props.launch, propertyType: props.propertyType, city: props.city });
  // One text, so that it is read again only when something in it really changed.
  const asked = createMemo(() => (props.on && props.canPick ? JSON.stringify(pickParams(params())) : null));
  const [pick, { refetch }] = createResource(asked, (q) => pickAudiences(JSON.parse(q)).then((r) => ({ data: r?.data ?? {} }), (e) => ({ error: e })));
  const projectCity = () => pick()?.data?.project_city;
  createEffect(watch(() => props.launch, () => { setChoosing(null); setEditing(false); setByHand(false); setError(""); }, { defer: true }));

  const save = async (what, line) => {
    if (busy()) return;
    setBusy(what);
    setError("");
    try {
      const chosen = await line();
      if (!chosen?.code) throw new Error("");
      await props.onPick(chosen, offeredCodes(suggestions(pick()?.data?.suggested, now().code)));
      setChoosing(false);
      setEditing(false);
      setByHand(false);
      // The list is gone and the page is shorter: bring the chosen line back into view.
      queueMicrotask(() => { openEl?.focus({ preventScroll: true }); boxEl?.scrollIntoView({ block: "nearest" }); });
    } catch (e) {
      setError(saidWhy(e));
    } finally {
      setBusy("");
    }
  };
  const use = (line) => save(line.code, async () => line);
  const inCity = (line) => save(`city:${line.code}`, async () => lineOf(await audienceInCity(line.code, projectCity(), props.project || undefined)));
  const edit = () => {
    const next = !editing();
    setEditing(next);
    if (next) setChoosing(false);
  };

  return (
    <Show when={props.on} fallback={props.children}>
      <div>
        <Show when={view().codeRow}>
          <div ref={boxEl} class="scroll-mt-20 scroll-mb-20 rounded-xl border border-brand-line dark:border-[#3a4260] bg-[#F8F9FC] dark:bg-[#121729] p-3">
            <p class={`text-[15px] break-words ${INK}`} role="status">
              <a href={audiencePath(now().code)} target="_blank" rel="noopener" title="Open this audience in a new tab"
                class={`font-mono text-[14px] font-bold whitespace-nowrap ${LINK}`}>{now().code}</a>{" "}
              <span class="font-semibold">{now().name}</span>
            </p>
            <Show when={now().line && now().line !== now().name}><p class={`mt-0.5 text-[14px] break-words ${MUTED}`}>{now().line}</p></Show>
            <Show when={now().words}><p class={`mt-1 text-[14px] font-semibold break-words ${WARN}`}>{now().words}</p></Show>
            <div class="mt-2 flex flex-wrap gap-2 empty:hidden">
              <Show when={view().openLabel}>
                <Button ref={openEl} type="button" disabled={!!busy()} onClick={() => { setEditing(false); setChoosing(true); }}>{view().openLabel}</Button>
              </Show>
              <Show when={view().settingsLabel && has("children")}><Button type="button" disabled={!!busy()} aria-expanded={editing()} onClick={edit}>{view().settingsLabel}</Button></Show>
            </div>
            <Show when={props.canPick && formInOtherCity(form(), projectCity())}>
              <p class={`mt-2 text-[14px] ${MUTED}`}>
                This project is in {projectCity().name}.{" "}
                <button type="button" disabled={!!busy()} class={`min-h-[40px] font-semibold ${LINK}`} onClick={() => inCity(now())}>
                  {busy() === `city:${now().code}` ? "Making it…" : cityWords(projectCity())}
                </button>
              </p>
            </Show>
          </div>
        </Show>
        <Show when={view().newRow}>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-brand-line dark:border-[#3a4260] bg-[#F8F9FC] dark:bg-[#121729] px-3 py-2">
            <p class={`min-w-0 flex-1 basis-48 text-[14px] font-semibold ${INK}`} role="status">{now().words}</p>
            <Show when={view().openLabel}><Button ref={openEl} type="button" onClick={() => setChoosing(true)}>{view().openLabel}</Button></Show>
          </div>
        </Show>
        <Show when={!view().codeRow && !view().newRow && view().openLabel}>
          <Button ref={openEl} type="button" onClick={() => setChoosing(true)}>{view().openLabel}</Button>
        </Show>
        <Show when={props.waitingFor && !view().codeRow}>
          <p class={`mb-2 text-[14px] font-semibold ${INK}`} role="status">{props.waitingFor} is filled in here as soon as the project is chosen.</p>
        </Show>
        <Show when={view().mustPick}><p class={`mt-2 text-[14px] font-semibold ${WARN}`}>{MUST_PICK_WORDS}</p></Show>
        <Show when={!props.canPick && props.readonlyReason}><p class={`mt-2 text-[14px] ${MUTED}`}>{props.readonlyReason}</p></Show>

        <Show when={view().picker}>
          <section class="mt-3 first:mt-0" aria-label="Choose an audience">
            <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 class={`text-[15px] font-bold ${INK}`}>{view().codeRow ? "Choose another audience" : "Choose an audience"}</h3>
              <Show when={view().canHide}>
                <button type="button" class={`min-h-[40px] text-[14px] font-semibold ${LINK}`} onClick={() => setChoosing(false)}>{view().codeRow ? "Keep this one" : "Hide"}</button>
              </Show>
            </div>
            <AudienceList now={now().code} pick={pick()} params={params()} busy={busy()} canType={canTypeAudience()} onUse={use} onCity={inCity} onRetry={refetch} />
          </section>
        </Show>
        <Show when={error()}><p role="alert" class={`mt-2 text-[14px] font-semibold ${BAD}`}>{error()}</p></Show>

        <Show when={view().form && has("children")}>
          <div class="mt-5">
            <Show when={!(props.quiet && !view().codeRow && !view().readOnly && !byHand())} fallback={
              <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Button type="button" onClick={() => setByHand(true)}>Set it yourself</Button>
                <span class={`min-w-0 text-[14px] break-words ${MUTED}`}>{props.quietLine}</span>
              </div>
            }>
              <Show when={!view().codeRow && !view().readOnly}><h3 class={`mb-3 text-[15px] font-bold ${INK}`}>{view().picker ? "Or set it yourself" : "The settings"}</h3></Show>
              {props.children}
            </Show>
          </div>
        </Show>
      </div>
    </Show>
  );
}
