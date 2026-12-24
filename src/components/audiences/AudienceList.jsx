import { For, Show, createResource, createSignal, createUniqueId, onCleanup } from "solid-js";
import { pickAudiences } from "../../services/audiences";
import { BAD, BOX, INK, LINK, MUTED } from "../../pages/prerera/bits";
import { AudienceChips } from "./shared/bits";
import { errorWords, resultLine } from "./shared/words";
import {
  COULD_NOT_READ, COULD_NOT_READ_PICK_ONLY, NOTHING_FOUND, NO_PROJECT, NO_SUGGESTIONS, NO_SUGGESTIONS_PICK_ONLY, cityWords, otherCity, pickParams, pickRows, suggestions,
} from "./pickerLogic";

// Up to 3 suggestions and a search over the library. One press on a row uses that audience.
//
//   pick       the answer of GET pick/ for this place: { data } | { error } | undefined while it is read
//   params     what pick/ is asked for (project, client, launch, ...), for the search
//   onUse      (line) => …        onCity (line) => …  "Use these people with <city>" (left out: not offered)
//   busy       the code being used now, "" when none. A word before it says which button: "city:AUD-…"
//   canType    the person may also set the audience by hand
//   now        the code that is chosen already: not suggested again
//   verb       what a press does, "Use" (a launch) or "Suggest" (a project)

const FOCUS = "focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson";

function Row(props) {
  const a = () => props.a;
  const verb = () => props.verb ?? "Use";
  const working = () => props.busy === a().code;
  const cityWorking = () => props.busy === `city:${a().code}`;
  return (
    <li class="rounded-xl border border-brand-line dark:border-[#3a4260] bg-white dark:bg-[#121729] overflow-hidden">
      <button type="button" disabled={!!props.busy} onClick={() => props.onUse(a())}
        class={`group flex w-full items-start gap-3 rounded-xl p-3 text-left hover:bg-brand-crimson-tint/50 dark:hover:bg-red-900/10 disabled:cursor-wait ${FOCUS} focus-visible:ring-inset`}>
        <span class="block min-w-0 flex-1">
          <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span class={`font-mono text-[14px] font-bold whitespace-nowrap ${INK}`}>{a().code}</span>
            <AudienceChips a={a()} />
          </span>
          <span class={`mt-0.5 block text-[15px] font-semibold break-words ${INK}`}>{a().name}</span>
          <Show when={a().line && a().line !== a().name}><span class={`block text-[14px] break-words ${MUTED}`}>{a().line}</span></Show>
          <span class={`mt-1 block text-[14px] break-words ${INK}`}>
            <span class="font-semibold">{resultLine(a())}</span>
            <Show when={a().reason_text}><span class={MUTED}> · {a().reason_text}</span></Show>
          </span>
        </span>
        <span aria-hidden="true" class="mt-0.5 inline-flex min-h-[40px] shrink-0 items-center rounded-[10px] bg-brand-crimson px-4 text-[14px] font-semibold text-white group-hover:bg-brand-crimson-dark">
          {working() ? "Wait…" : verb()}
        </span>
      </button>
      <Show when={props.onCity && otherCity(a(), props.projectCity)}>
        <div class="flex flex-wrap items-center gap-x-2 border-t border-brand-line dark:border-[#3a4260] px-3 py-1">
          <span class={`text-[14px] ${MUTED}`}>Made for {a().city}.</span>
          <button type="button" disabled={!!props.busy} class={`min-h-[40px] text-left text-[14px] font-semibold ${LINK}`} onClick={() => props.onCity(a())}>
            {cityWorking() ? "Making it…" : cityWords(props.projectCity)}
          </button>
        </div>
      </Show>
    </li>
  );
}

export default function AudienceList(props) {
  const id = createUniqueId();
  const [typed, setTyped] = createSignal("");
  const [term, setTerm] = createSignal("");
  let timer;
  onCleanup(() => clearTimeout(timer));
  const look = (v, now) => {
    setTyped(v);
    clearTimeout(timer);
    const q = v.trim();
    if (q.length < 2) return setTerm("");
    timer = setTimeout(() => setTerm(q), now ? 0 : 300);
  };
  const [found, { refetch }] = createResource(() => term() || null, (q) => pickAudiences(pickParams(props.params, q))
    .then((r) => ({ q, rows: pickRows(r?.data?.results) }), (error) => ({ q, rows: [], error })));

  const data = () => props.pick?.data;
  const suggested = () => suggestions(data()?.suggested, props.now);
  const nothing = () => data()?.none_text || (!props.params?.project && !props.params?.projectName && !props.params?.propertyType ? NO_PROJECT
    : props.canType ? NO_SUGGESTIONS : NO_SUGGESTIONS_PICK_ONLY);
  const Rows = (p) => (
    <ul class="space-y-2">
      <For each={p.rows}>
        {(a) => <Row a={a} busy={props.busy} verb={props.verb} projectCity={data()?.project_city} onUse={props.onUse} onCity={props.onCity} />}
      </For>
    </ul>
  );
  const Failed = (p) => (
    <p role="alert" class={`text-[14px] ${BAD}`}>
      {props.canType ? COULD_NOT_READ : COULD_NOT_READ_PICK_ONLY}{" "}
      <button type="button" class={`min-h-[40px] font-semibold ${LINK}`} title={errorWords(p.error)} onClick={() => p.again()}>Try again</button>
    </p>
  );
  return (
    <div>
      <label for={id} class="sr-only">Search the library</label>
      <input id={id} type="search" autocomplete="off" class={`${BOX} min-h-[42px] mb-3`} placeholder="Search by name, code or city" value={typed()}
        onInput={(e) => look(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); look(e.currentTarget.value, true); }
          if (e.key === "Escape" && typed()) { e.stopPropagation(); look(""); }
        }} />
      <Show when={term()} fallback={
        <Show when={props.pick} fallback={<p class={`py-2 text-[14px] ${MUTED}`} role="status">Reading the library…</p>}>
          <Show when={!props.pick.error} fallback={<Failed error={props.pick.error} again={() => props.onRetry?.()} />}>
            <Show when={suggested().length} fallback={<p class={`text-[14px] ${MUTED}`}>{nothing()}</p>}>
              <Rows rows={suggested()} />
            </Show>
          </Show>
        </Show>
      }>
        <Show when={found()?.q === term() && !found.loading} fallback={<p class={`py-2 text-[14px] ${MUTED}`} role="status">Searching…</p>}>
          <Show when={!found().error} fallback={<Failed error={found().error} again={refetch} />}>
            <p class={`mb-2 text-[13px] ${MUTED}`} role="status">{found().rows.length ? `${found().rows.length} found for "${found().q}"` : NOTHING_FOUND}</p>
            <Rows rows={found().rows} />
          </Show>
        </Show>
      </Show>
    </div>
  );
}
