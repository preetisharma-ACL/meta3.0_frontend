import { For, Show, createComputed, createResource, createSignal, createUniqueId } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { A } from "@solidjs/router";
import { Audience as LaunchAudienceForm } from "../../../pages/launch/parts";
import { BOX, INK, LINK, MUTED, Pill } from "../../../pages/prerera/bits";
import { metaAccounts } from "../../../services/audiences";
import {
  audiencePath, chipsOf, compareLine, compareShort, compareTone, cplText, cpqlText, errorWords, howMany, known, noResults, qualifiedPctText,
  settingsOf,
} from "./words.js";

// The pieces every audience screen shares: the library (src/pages/audiences) and the picker and cards
// (src/components/audiences). Words and rules are in words.js; is the feature on: feature.js.
//   <CodeLink a />            AUD-PLOT-014, a link to its page (plain text with `plain`)
//   <AudienceChips a />       New, Too early, Proven, Running now, Made in Ads Manager, Meta may go wider, ...
//   <NumbersLine n />         CPL, qualified and cost per qualified lead in one row of small figures
//   <AudienceCard a>          code, name, settings, numbers; children = its buttons
//   <SettingsList form />     the settings as a list to read
//   <AudienceForm form onChange />   the launch form's own audience form, with an ad account to search Meta with

export const CodeLink = (props) => (
  <Show when={!props.plain} fallback={<span class={`font-mono text-[14px] font-bold whitespace-nowrap ${INK}`}>{props.a.code}</span>}>
    <A href={audiencePath(props.a.code)} class={`font-mono text-[14px] font-bold whitespace-nowrap ${LINK}`}>{props.a.code}</A>
  </Show>
);

export const AudienceChips = (props) => (
  <Show when={chipsOf(props.a).length}>
    <span class={`inline-flex flex-wrap gap-1.5 ${props.class ?? ""}`}>
      <For each={chipsOf(props.a)}>{(c) => <span title={c.title}><Pill tone={c.tone}>{c.text}</Pill></span>}</For>
    </span>
  </Show>
);

const Figure = (props) => (
  <div class="min-w-0">
    <dt class={`text-[13px] ${MUTED}`}>{props.label}</dt>
    <dd class={`text-[15px] tabular-nums ${known(props.value) ? `font-semibold ${INK}` : MUTED}`}>{props.value}</dd>
  </div>
);
// Leads, CPL, qualified %, cost per qualified lead. "Too early" and "Not available" are said as words.
export const NumbersLine = (props) => (
  <Show when={!noResults(props.n)} fallback={<p class={`text-[14px] ${MUTED}`}>{noResults(props.n)}</p>}>
    <dl class={`grid grid-cols-2 gap-x-4 gap-y-2 ${props.class ?? "sm:grid-cols-4"}`}>
      <Figure label="Leads" value={howMany(props.n.leads)} />
      <Figure label="Cost per lead" value={cplText(props.n)} />
      <Figure label="Qualified" value={qualifiedPctText(props.n)} />
      <Figure label="Cost per qualified lead" value={cpqlText(props.n)} />
    </dl>
    <Show when={props.compare}><p class={`mt-1.5 text-[13px] ${MUTED}`}>{compareLine(props.n)}</p></Show>
  </Show>
);
// props.metric: "cpl" or "cpql", when it stands beside that cost only.
export const CompareChip = (props) => (
  <Show when={compareShort(props.n, props.metric)}><span title={props.n.compare.words}><Pill tone={compareTone(props.n)}>{compareShort(props.n, props.metric)}</Pill></span></Show>
);

// One audience as a card. `plain`: the code is not a link (inside a launch, where leaving loses the page).
export const AudienceCard = (props) => (
  <article class={`rounded-xl border border-brand-line dark:border-[#232a42] bg-white dark:bg-[#121729] p-4 ${props.class ?? ""}`}>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <CodeLink a={props.a} plain={props.plain} />
      <AudienceChips a={props.a} />
    </div>
    <p class={`mt-1 text-[15px] font-semibold break-words ${INK}`}>{props.a.name}</p>
    <p class={`text-[14px] break-words ${MUTED}`}>{props.a.line}</p>
    <Show when={props.reason}><p class={`mt-1 text-[14px] ${INK}`}>{props.reason}</p></Show>
    <Show when={!props.noNumbers}><div class="mt-3"><NumbersLine n={props.a.numbers} /></div></Show>
    <Show when={props.children}><div class="mt-3 flex flex-wrap gap-2">{props.children}</div></Show>
  </article>
);

export const SettingsList = (props) => (
  <dl class="space-y-3">
    <For each={props.rows ?? settingsOf(props.form)}>
      {(s) => (
        <div class="grid gap-1 sm:grid-cols-[140px_minmax(0,1fr)]">
          <dt class={`text-[14px] ${MUTED}`}>{s.label}</dt>
          <dd class={`text-[15px] break-words ${INK}`}>
            <Show when={s.items && s.items.length > 1} fallback={s.items ? s.items[0] : s.value}>
              <ul class="flex flex-wrap gap-1.5">
                <For each={s.items}>{(i) => <li><Pill tone="navy" class="!whitespace-normal">{i}</Pill></li>}</For>
              </ul>
            </Show>
          </dd>
        </div>
      )}
    </For>
  </dl>
);

// The settings to fill in. The form itself is the launch page's. Outside a launch there is no ad account, so the first
// one this person may read is used to search Meta's places and interests; it changes nothing in that account.
export function AudienceForm(props) {
  const id = createUniqueId();
  const [accounts, { refetch }] = createResource(() => !props.acct, () => metaAccounts().then((r) => ({ rows: r?.data?.rows ?? [] }), (e) => ({ rows: [], error: e })));
  const [picked, setPicked] = createSignal("");
  const rows = () => accounts()?.rows ?? [];
  const acct = () => props.acct || picked() || rows()[0]?.id;
  // Kept as a store, so typing a radius changes that one row and doesn't draw it again under the cursor.
  const [f, setF] = createStore({ targeting: {}, ad_category: "" });
  const copy = (v) => JSON.parse(JSON.stringify(v ?? {}));
  createComputed(() => setF("targeting", reconcile(copy(props.form), { key: "key" })));
  const setT = (key, value) => props.onChange(copy({ ...props.form, [key]: value }));
  return (
    <div>
      <Show when={!props.acct && accounts() && !rows().length}>
        <p role="alert" class="mb-3 text-[14px] font-semibold text-brand-crimson dark:text-red-300">
          {accounts().error ? errorWords(accounts().error) : "There is no ad account to search Meta's places, interests and behaviours with."}{" "}
          <button type="button" class={LINK} onClick={() => refetch()}>Try again</button>
        </p>
      </Show>
      <LaunchAudienceForm f={f} setT={setT} acct={acct()} locked={props.locked} />
      <Show when={!props.acct && rows().length > 1}>
        <div class="flex flex-wrap items-center gap-2 text-[13px]">
          <label for={id} class={MUTED}>If nothing is found, search with another ad account:</label>
          <select id={id} class={`${BOX} !w-auto !text-[14px] max-w-full`} value={acct()} onChange={(e) => setPicked(e.currentTarget.value)}>
            <For each={rows()}>{(r) => <option value={r.id}>{r.name}</option>}</For>
          </select>
        </div>
      </Show>
    </div>
  );
}
