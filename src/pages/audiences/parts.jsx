import { For, Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { A } from "@solidjs/router";
import { Button, Card, Empty, Loading } from "../../components/crm/ui";
import { BOX, INK, LINK, Labelled, MUTED, Note } from "../prerera/bits";
import { findProjects } from "../../services/launch";
import { checkAudience, createAudience } from "../../services/audiences";
import { AudienceCard } from "../../components/audiences/shared/bits";
import { audienceAnswered, audienceFailed, audiencesOn, loadAudienceFeature, productTypes } from "../../components/audiences/shared/feature";
import { audiencePath, errorWords, useInLaunchPath } from "../../components/audiences/shared/words.js";
import { PERIODS, saveSteps, usualPeriod } from "./audienceLogic";

// Pieces the three audience pages share: the gate, the way to save, and small boxes.

// Shut while the feature is off (the server says so), whatever address was typed.
export const Gate = (props) => {
  onMount(() => loadAudienceFeature());
  return (
    <Show when={audiencesOn()} fallback={
      <div class="px-4 sm:px-6 lg:px-8 py-6">
        <Show when={audienceAnswered()} fallback={<Loading />}>
          <Card><Empty>
            <Show when={audienceFailed()} fallback="Audiences are not switched on yet.">
              <span role="alert">{errorWords(audienceFailed(), "Could not open audiences.")}</span>{" "}
              <button type="button" class={LINK} onClick={() => loadAudienceFeature(true)}>Try again</button>
            </Show>
          </Empty></Card>
        </Show>
      </div>
    }>{props.children}</Show>
  );
};

export const LINK_BTN =
  "inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[40px] rounded-[10px] text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson";
export const PrimaryLink = (props) => (
  <A href={props.href} class={`${LINK_BTN} bg-brand-crimson hover:bg-brand-crimson-dark text-white ${props.class ?? ""}`}>{props.children}</A>
);
export const GhostLink = (props) => (
  <A href={props.href} class={`${LINK_BTN} bg-white dark:bg-gray-800 border border-brand-line dark:border-gray-600 text-brand-ink dark:text-gray-100 hover:bg-[#f3f4f8] dark:hover:bg-gray-700 ${props.class ?? ""}`}>{props.children}</A>
);

export const Failed = (props) => (
  <Show when={props.error}>
    <Note tone="crimson" role="alert" class={`text-[15px] ${props.class ?? ""}`}>
      {errorWords(props.error, props.fallback ?? "Could not read this. Try again.")}
      <Show when={props.onRetry}>{" "}<button type="button" class="font-semibold underline" onClick={() => props.onRetry()}>Try again</button></Show>
    </Note>
  </Show>
);

// A box to choose from. props.list: [{ value, label }]; props.any: what it says with nothing chosen.
export const Choose = (props) => (
  <Labelled label={props.label} class={`min-w-0 ${props.class ?? ""}`} labelClass="text-[13px]" optional={props.optional}>
    {(a) => (
      <select id={a.id} class={`${BOX} min-h-[40px]`} onChange={(e) => props.onChange(e.currentTarget.value)}>
        <option value="" selected={!props.value}>{props.any}</option>
        <Show when={props.value && !(props.list ?? []).some((o) => String(o.value) === String(props.value))}>
          <option value={props.value} selected>{props.valueLabel ?? props.value}</option>
        </Show>
        <For each={props.list ?? []}>{(o) => <option value={o.value} selected={String(o.value) === String(props.value ?? "")}>{o.label}</option>}</For>
      </select>
    )}
  </Labelled>
);
export const ProductType = (props) => (
  <Choose label="Product type" any={props.any ?? "Not set"} list={productTypes()} value={props.value} onChange={props.onChange} optional={props.optional} class={props.class} />
);

// The period, with two dates when they are chosen by hand. props.sp / props.set: the page's address.
export const Period = (props) => (
  <>
    <Choose label="Period" any={usualPeriod(props.rules)} list={PERIODS} value={props.sp.period} onChange={(v) => props.set({ period: v || undefined, from: undefined, to: undefined })} />
    <Show when={props.sp.period === "dates"}>
      <div class="grid grid-cols-2 gap-3 min-w-0">
        <For each={[["from", "From"], ["to", "To"]]}>
          {([key, label]) => (
            <Labelled label={label} labelClass="text-[13px]" class="min-w-0">
              {(a) => <input id={a.id} type="date" class={`${BOX} min-h-[40px]`} value={props.sp[key] ?? ""} onChange={(e) => props.set({ [key]: e.currentTarget.value || undefined })} />}
            </Labelled>
          )}
        </For>
      </div>
    </Show>
  </>
);

// ─── Saving one audience ──────────────────────────────────────────────────────
// Always the same three steps: check, ask when one is nearly the same, save. `body()` is what is saved, read when the
// button is pressed. state().step: "" | "saving" | "refused" | "existing" | "similar" | "error" | "saved".
export function useSaver(body, onSaved) {
  const [state, setState] = createSignal({ step: "" });
  const busy = () => state().step === "saving";
  const save = async (sure = false) => {
    if (busy()) return state();
    setState({ step: "saving" });
    const next = await saveSteps(body(), sure, checkAudience, createAudience);
    setState(next);
    if (next.step === "saved") onSaved?.(next.audience);
    return next;
  };
  return { state, busy, save, reset: () => setState({ step: "" }) };
}

// What came of it, under the button.
export function SaveResult(props) {
  const s = () => props.saver.state();
  let box;
  // The answer can be lower than the screen on a phone.
  createEffect(() => { if (["similar", "existing", "saved"].includes(s().step)) queueMicrotask(() => box?.scrollIntoView?.({ block: "nearest", behavior: "smooth" })); });
  return (
    <div aria-live="polite" ref={box}>
      <Show when={s().step === "refused" || s().step === "error"}>
        <Note tone="crimson" class="mt-3 text-[15px]">{s().message}</Note>
      </Show>
      <Show when={s().step === "existing"}>
        <Note tone="gold" class="mt-3 text-[15px]">
          <p class="font-semibold">{s().message}</p>
          <p class="mt-0.5">{s().audience.name}</p>
          <div class="mt-3 flex flex-wrap gap-2">
            <GhostLink href={audiencePath(s().audience.code)}>Open {s().audience.code}</GhostLink>
            <Show when={s().audience.pickable}><GhostLink href={useInLaunchPath(s().audience.code)}>Use in a new campaign</GhostLink></Show>
          </div>
        </Note>
      </Show>
      <Show when={s().step === "similar"}>
        <div class="mt-3 rounded-xl border border-[#F2DFB6] bg-[#FBF3E2] dark:border-amber-800 dark:bg-amber-900/20 p-4" role="group" aria-label="Nearly the same">
          <p class={`text-[15px] font-semibold ${INK}`}>We already have one that is nearly the same.</p>
          <p class={`text-[14px] ${INK}`}>Using it again keeps its results together.</p>
          <div class="mt-3 space-y-3">
            <For each={s().similar}>
              {(a) => <AudienceCard a={a}><GhostLink href={audiencePath(a.code)}>Open this one</GhostLink></AudienceCard>}
            </For>
          </div>
          <Button type="button" class="mt-3" onClick={() => props.saver.save(true)}>Save mine as a new one</Button>
        </div>
      </Show>
      <Show when={s().step === "saved"}>
        <div class="mt-3 rounded-xl border border-[#C6EBDB] bg-[#E9F7F1] dark:border-green-800 dark:bg-green-900/20 p-4">
          <p class={`text-[15px] font-semibold ${INK}`}>Saved. Its code is <span class="font-mono whitespace-nowrap">{s().audience.code}</span>.</p>
          <Show when={props.note}><p class={`text-[14px] ${INK}`}>{props.note}</p></Show>
          <div class="mt-3 flex flex-wrap gap-2">
            <PrimaryLink href={useInLaunchPath(s().audience.code)}>Use in a new campaign</PrimaryLink>
            <GhostLink href={audiencePath(s().audience.code)}>Open it</GhostLink>
          </div>
        </div>
      </Show>
    </div>
  );
}

export const LeftOut = (props) => (
  <Show when={props.items?.length}>
    <Note tone="gold" class={`text-[14px] ${props.class ?? ""}`}>
      <p class="font-semibold">Left out, because a launch here can't use it:</p>
      <ul class="mt-1 list-disc pl-5 space-y-0.5"><For each={props.items}>{(t) => <li>{t}</li>}</For></ul>
    </Note>
  </Show>
);
export const Part = (props) => (
  <Card class={`p-4 sm:p-5 ${props.class ?? ""}`}>
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-0">
        <h2 class={`text-[18px] font-bold ${INK}`}>{props.title}</h2>
        <Show when={props.sub}><p class={`mt-0.5 text-[14px] ${MUTED}`}>{props.sub}</p></Show>
      </div>
      {props.actions}
    </div>
    <div class="mt-4">{props.children}</div>
  </Card>
);

// Type to search a project; pick one. props.value: { id, name, city, property_type } or null.
export function ProjectPick(props) {
  const [q, setQ] = createSignal("");
  const [found, setFound] = createSignal(null);                 // null = nothing asked yet
  let timer, asked = 0;
  onCleanup(() => clearTimeout(timer));
  const look = (v) => {
    setQ(v);
    clearTimeout(timer);
    if (v.trim().length < 2) return setFound(null);
    timer = setTimeout(async () => {
      const mine = ++asked;
      const r = await findProjects(v.trim()).then((rows) => ({ rows }), (e) => ({ rows: [], error: e }));
      if (mine === asked) setFound(r);
    }, 300);
  };
  const pick = (p) => { asked++; props.onPick(p); setQ(""); setFound(null); };
  return (
    <Labelled label={props.label ?? "Project"} optional={props.optional} help={props.value ? undefined : props.help} class={props.class}>
      {(a) => (
        <Show when={!props.value} fallback={
          <div class="flex items-center justify-between gap-2 rounded-lg border border-brand-line dark:border-gray-600 bg-[#F8F9FC] dark:bg-gray-800 pl-3 pr-1 min-h-[42px]">
            <span class={`min-w-0 break-words text-[15px] font-semibold ${INK}`}>{props.value.name}</span>
            <button type="button" id={a.id} class={`shrink-0 px-2 min-h-[40px] text-[14px] font-semibold ${LINK}`} disabled={props.disabled} onClick={() => props.onPick(null)}>Change</button>
          </div>
        }>
          <div class="relative">
            <input id={a.id} type="search" autocomplete="off" aria-describedby={a.describedby} class={`${BOX} min-h-[42px]`} placeholder="Type a project's name" disabled={props.disabled} value={q()}
              data-autofocus={props.autofocus ? "" : undefined} onInput={(e) => look(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Escape" && found()) { e.stopPropagation(); setFound(null); } }} />
            <Show when={found()}>
              <div class="absolute z-30 mt-1 w-full max-h-72 overflow-y-auto rounded-lg border border-brand-line dark:border-gray-600 bg-white dark:bg-gray-800 shadow-lg">
                <Show when={found().rows.length} fallback={<p role="status" class={`px-3 py-2.5 text-[14px] ${MUTED}`}>{found().error ? errorWords(found().error) : "No project with this name."}</p>}>
                  <ul>
                    <For each={found().rows}>
                      {(p) => (
                        <li>
                          <button type="button" class="block w-full min-h-[44px] px-3 py-2 text-left hover:bg-[#f3f4f8] dark:hover:bg-gray-700 focus:outline-none focus-visible:bg-[#f3f4f8] dark:focus-visible:bg-gray-700" onClick={() => pick(p)}>
                            <span class={`block text-[15px] font-semibold ${INK}`}>{p.name}</span>
                            <span class={`block text-[13px] ${MUTED}`}>{p.city || "City not set"}</span>
                          </button>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
              </div>
            </Show>
          </div>
        </Show>
      )}
    </Labelled>
  );
}
