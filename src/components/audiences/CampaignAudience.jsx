import { For, Show, createResource, onMount } from "solid-js";
import { A } from "@solidjs/router";
import { campaignAudiences } from "../../services/audiences";
import { INK, LINK, MUTED, Pill } from "../../pages/prerera/bits";
import { CodeLink } from "./shared/bits";
import { audiencesOn, loadAudienceFeature, mayOpenAudiences } from "./shared/feature";
import { audiencePath, newAudiencePath } from "./shared/words";
import { byMeta, canCopy, isAssumed, isKnown, isPlain, spanWords } from "./pickerLogic";

// The "Audience & Targeting" card of a campaign, from what its ad sets really have. AAJneeti staff only: for a client
// login, and while audience tracking is off or can't be read, `children` (the card as it was) shows. A client login sends
// no request: the server would refuse it.

const ADS_MANAGER = "Made in Ads Manager";
const COPY = "inline-flex min-h-[40px] items-center rounded-[10px] border border-brand-line dark:border-gray-600 bg-white dark:bg-gray-800 px-3.5 text-[14px] font-semibold text-brand-ink dark:text-gray-100 hover:bg-[#f3f4f8] dark:hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson";

function AdSet(props) {
  const s = () => props.s;
  return (
    <li class="px-5 py-4">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span class={`text-[14px] break-all ${MUTED}`}>Ad set: {s().name || "no name"}</span>
        <Pill tone={s().running ? "green" : "slate"}>{s().running ? "Running" : "Off"}</Pill>
      </div>
      <p class={`mt-1.5 text-[15px] break-words ${INK}`}>
        <Show when={s().audience?.code} fallback={<span class="font-semibold">{s().line || "The settings are not known."}</span>}>
          <CodeLink a={s().audience} /> <span class="font-semibold">{s().audience.name}</span>
        </Show>
      </p>
      <Show when={s().audience?.code && s().line && s().line !== s().audience.name}><p class={`text-[14px] break-words ${MUTED}`}>{s().line}</p></Show>
      <div class="mt-2 flex flex-wrap items-center gap-1.5 empty:hidden">
        <Show when={!s().audience?.code && isPlain(s()) && isKnown(s())}><Pill>Not in the library</Pill></Show>
        <Show when={!isPlain(s())}><Pill tone="navy">{s().audience?.kind_label || (s().kind === "lookalike" ? "Lookalike" : ADS_MANAGER)}</Pill></Show>
        <Show when={byMeta(s())}><Pill tone="gold">{s().how_label || "Changed by Meta"}</Pill></Show>
        <Show when={isAssumed(s())}><Pill tone="gold">Assumed</Pill></Show>
        <Show when={s().from}><span class={`text-[13px] ${MUTED}`}>{spanWords(s().from)}</span></Show>
      </div>
      <Show when={isAssumed(s())}>
        <p class={`mt-1.5 text-[13px] ${MUTED}`}>Meta shows only today's audience, so for the days before we read it this is assumed.</p>
      </Show>
      <Show when={s().extra?.length}>
        <p class={`mt-2 text-[14px] font-semibold ${INK}`}>Also set in Ads Manager</p>
        <ul class={`list-disc pl-5 text-[14px] ${MUTED}`}><For each={s().extra}>{(x) => <li class="break-words">{x}</li>}</For></ul>
      </Show>
      <Show when={s().earlier?.length}>
        <p class={`mt-2 text-[14px] font-semibold ${INK}`}>Earlier</p>
        <ul class={`space-y-1 text-[14px] ${MUTED}`}>
          <For each={s().earlier}>
            {(e) => (
              <li class="break-words">
                <Show when={e.code}><A href={audiencePath(e.code)} class={`font-mono font-bold whitespace-nowrap ${LINK}`}>{e.code}</A>{" "}</Show>
                {e.line || "Settings not known"}<Show when={spanWords(e.from, e.to)}> · {spanWords(e.from, e.to)}</Show>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </li>
  );
}

export default function CampaignAudience(props) {
  onMount(() => mayOpenAudiences() && loadAudienceFeature());
  const [data] = createResource(() => (audiencesOn() ? props.campaignId : null), (id) => campaignAudiences(id).then((r) => r?.data ?? null, () => null));
  const rows = () => data()?.adsets ?? [];
  return (
    <Show when={data()} fallback={props.children}>
      <section class="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900" aria-labelledby="campaign-audience">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 dark:border-gray-700 px-5 py-4">
          <h2 id="campaign-audience" class="font-semibold text-gray-800 dark:text-white">Audience & Targeting</h2>
          <Show when={data().form && rows().some(canCopy)}>
            <A href={newAudiencePath({ way: "meta", campaign: props.campaignId })} class={COPY}>Copy to the library</A>
          </Show>
        </div>
        <Show when={rows().length} fallback={<p class={`px-5 py-4 text-[14px] ${MUTED}`}>The audience of this campaign has not been read from Meta yet. It is read every night.</p>}>
          <ul class="divide-y divide-gray-200 dark:divide-gray-700"><For each={rows()}>{(s) => <AdSet s={s} />}</For></ul>
        </Show>
      </section>
    </Show>
  );
}
