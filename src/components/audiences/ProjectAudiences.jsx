import { For, Show, createResource, createSignal, onMount } from "solid-js";
import { A } from "@solidjs/router";
import { getAudience, pickAudiences, projectAudiences, suggestAudience } from "../../services/audiences";
import { Button } from "../crm/ui";
import { BAD, INK, LINK, MUTED, PANEL, Pill } from "../../pages/prerera/bits";
import AudienceList from "./AudienceList";
import { AudienceChips, CodeLink, NumbersLine } from "./shared/bits";
import { audiencesOn, loadAudienceFeature, mayOpenAudiences } from "./shared/feature";
import { errorWords, newAudiencePath } from "./shared/words";
import { notSuggestedYet, projectLists } from "./pickerLogic";

// Project page: "Audiences used here", best first with their results on this project, then the ones the team suggested.
// A suggested audience comes first in "Choose an audience" of every launch for this project. AAJneeti staff only.

const FIRST = 5;

function Item(props) {
  const a = () => props.a;
  return (
    <li class="py-4 first:pt-0 last:pb-0">
      <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div class="min-w-0 flex-1 basis-64">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1"><CodeLink a={a()} /><AudienceChips a={a()} /><Show when={a().team}><Pill tone="navy">Suggested by the team</Pill></Show></div>
          <p class={`mt-0.5 text-[15px] font-semibold break-words ${INK}`}>{a().name}</p>
          <Show when={a().line && a().line !== a().name}><p class={`text-[14px] break-words ${MUTED}`}>{a().line}</p></Show>
          <Show when={props.numbers}><div class="mt-2 max-w-2xl"><NumbersLine n={a().numbers} /></div></Show>
        </div>
        {props.children}
      </div>
    </li>
  );
}

export default function ProjectAudiences(props) {
  onMount(() => mayOpenAudiences() && loadAudienceFeature());
  const [got, { refetch }] = createResource(() => (audiencesOn() ? props.projectId : null),
    (id) => projectAudiences(id).then((r) => ({ data: r?.data ?? {} }), (error) => ({ error })));
  const lists = () => projectLists(got()?.data);
  const may = () => got()?.data?.may_suggest !== false;
  const [all, setAll] = createSignal(false);
  const [adding, setAdding] = createSignal(false);
  const [busy, setBusy] = createSignal("");
  const [said, setSaid] = createSignal(null);
  const [pick, { refetch: again }] = createResource(() => (adding() ? props.projectId : null),
    (id) => pickAudiences({ project: id }).then((r) => ({ data: { ...r?.data, suggested: notSuggestedYet(r?.data?.suggested), none_text: "Search for the audience you want to suggest." } }), (error) => ({ error })));

  const change = async (a, add) => {
    setBusy(a.code);
    setSaid(null);
    try {
      if (add) await suggestAudience(a.code, [Number(props.projectId)], true);
      else {
        const rest = ((await getAudience(a.code))?.data?.suggested_for ?? []).map((p) => p.id).filter((id) => String(id) !== String(props.projectId));
        await suggestAudience(a.code, rest);
      }
      setSaid({ text: add ? `${a.code} is now suggested for this project.` : `${a.code} is no longer suggested for this project.` });
      setAdding(false);
      await refetch();
    } catch (e) {
      setSaid({ text: errorWords(e), bad: true });
    } finally {
      setBusy("");
    }
  };
  const Toggle = (p) => (
    <Show when={may()}>
      <Show when={p.on} fallback={
        <Show when={p.a.pickable}><Button disabled={!!busy()} onClick={() => change(p.a, true)}>{busy() === p.a.code ? "Saving…" : "Suggest for this project"}</Button></Show>
      }>
        <Button disabled={!!busy()} onClick={() => change(p.a, false)}>{busy() === p.a.code ? "Saving…" : "Stop suggesting"}</Button>
      </Show>
    </Show>
  );
  return (
    <Show when={audiencesOn() && got()}>
      <section class={`${PANEL} mt-6 p-5`} aria-labelledby="project-audiences">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 id="project-audiences" class={`text-[17px] font-bold ${INK}`}>Audiences used here</h2>
          <div class="flex flex-wrap gap-2">
            <Show when={may() && !got().error}>
              <Button aria-expanded={adding()} onClick={() => { setSaid(null); setAdding(!adding()); }}>{adding() ? "Close the library" : "Suggest one from the library"}</Button>
            </Show>
            <A href={newAudiencePath({ way: "claude", project: props.projectId })}
              class="inline-flex min-h-[40px] items-center rounded-[10px] bg-brand-crimson px-3.5 text-sm font-semibold text-white hover:bg-brand-crimson-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson focus-visible:ring-offset-2">
              Suggest audiences with Claude
            </A>
          </div>
        </div>
        <Show when={said()}><p role={said().bad ? "alert" : "status"} class={`mb-3 text-[14px] font-semibold ${said().bad ? BAD : INK}`}>{said().text}</p></Show>
        <Show when={!got().error} fallback={
          <p role="alert" class={`text-[14px] ${BAD}`}>The audiences could not be read just now. <button type="button" class={`min-h-[40px] font-semibold ${LINK}`} onClick={() => refetch()}>Try again</button></p>
        }>
          <Show when={adding()}>
            <div class="mb-5 rounded-xl border border-brand-line dark:border-[#3a4260] p-4">
              <p class={`mb-3 text-[14px] ${MUTED}`}>It then comes first when somebody launches a campaign for this project.</p>
              <AudienceList verb="Suggest" pick={pick()} params={{ project: props.projectId }} busy={busy()} onUse={(a) => change(a, true)} onRetry={again} />
            </div>
          </Show>
          <Show when={lists().used.length} fallback={<p class={`text-[14px] ${MUTED}`}>No audience has run for this project yet.</p>}>
            <ul class="divide-y divide-brand-line dark:divide-[#232a42]">
              <For each={all() ? lists().used : lists().used.slice(0, FIRST)}>{(a) => <Item a={a} numbers><Toggle a={a} on={a.team} /></Item>}</For>
            </ul>
            <Show when={lists().used.length > FIRST}>
              <button type="button" class={`mt-2 min-h-[40px] text-[14px] font-semibold ${LINK}`} onClick={() => setAll(!all())}>{all() ? "Show the best 5" : `Show all ${lists().used.length}`}</button>
            </Show>
          </Show>
          <Show when={lists().suggested.length}>
            <h3 class={`mt-5 mb-3 border-t border-brand-line dark:border-[#232a42] pt-4 text-[15px] font-bold ${INK}`}>Suggested by the team, not used here yet</h3>
            <ul class="divide-y divide-brand-line dark:divide-[#232a42]">
              <For each={lists().suggested}>{(a) => <Item a={a}><Toggle a={a} on /></Item>}</For>
            </ul>
          </Show>
        </Show>
      </section>
    </Show>
  );
}
