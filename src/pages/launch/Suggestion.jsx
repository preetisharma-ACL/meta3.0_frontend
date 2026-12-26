// Quick launch: the "Suggest audience and CPL" button and what comes back (backend apps/launch/suggest.py).
// The suggestion comes from the best past campaigns and, when the AI part is switched on, from Claude
// reading the ad text. Nothing here changes the launch by itself: "Use this audience" and "Use ₹X as
// ideal CPL" fill the normal fields, which stay editable. The budget is never filled in.
import { For, Show, createSignal } from "solid-js";
import { CPL_SOURCE_LABEL } from "../../services/launch";
import { alsoGroups, blankLeftOut, cityText, groupNames, leftOutNames, leftOutOf } from "../../utils/audienceForm";
import { Badge, Button, Field, fmtInt, fmtRs, fmtWhen, inputCls } from "../../components/crm/ui";

const SOURCE = {
  history: ["from past campaigns", "navy"],
  ai: ["AI", "gold"],
  project: ["the project's city", "slate"],
};
const LEVEL = {
  a: "same client and project", b: "same project", c: "same city and project type", d: "same project type",
};
const GENDER = (g) => (g?.[0] === 1 ? "Men" : g?.[0] === 2 ? "Women" : "All genders");

export default function SuggestionPanel(p) {
  const s = () => p.l.suggestion;
  const t = () => s()?.targeting;
  const why = () => t()?.why || {};
  // What the CM took out of the suggestion before using it: {"c:<city key>": true, "i:<interest id>": true}
  const [gone, setGone] = createSignal({});
  // The project's city and type decide which past campaigns count when the project itself has none.
  // null = not typed here: follow the project, or what was typed for the last suggestion.
  const [cityIn, setCityIn] = createSignal(null);
  const [typeIn, setTypeIn] = createSignal(null);
  const city = () => cityIn() ?? (p.project?.city || s()?.inputs?.city || p.l.project_city || "");
  const ptype = () => typeIn() ?? (p.project?.property_type || s()?.inputs?.property_type || p.l.project_property_type || "");

  const cities = () => (t()?.cities || []).filter((c) => !gone()["c:" + c.key]);
  const places = () => (t()?.places || []).filter((c) => !gone()["p:" + c.key]);
  const zips = () => (t()?.zips || []).filter((z) => !gone()["z:" + z.key]);
  const interests = () => (t()?.interests || []).filter((i) => !gone()["i:" + i.id]);
  const behaviors = () => (t()?.behaviors || []).filter((i) => !gone()["b:" + i.id]);
  const also = () => alsoGroups(t()).filter((_, n) => !gone()["a:" + n]);
  const tag = (kind, k) => SOURCE[why()[kind]?.[k]?.source] || SOURCE.history;
  const fieldTag = (k) => SOURCE[why()[k]?.source] || SOURCE.history;
  const drop = (k) => setGone({ ...gone(), [k]: true });

  const ask = () => {
    setGone({});
    p.onSuggest({ city: city().trim(), property_type: ptype() });
  };
  const useAudience = () => {
    const x = t();
    const next = {
      cities: cities().map((c) => ({ key: c.key, name: c.name, region: c.region, radius: c.radius, ...(c.city_only ? { city_only: true } : {}) })),
      interests: interests().map((i) => ({ id: i.id, name: i.name })),
      behaviors: behaviors().map((i) => ({ id: i.id, name: i.name })),
      places: places(), also: also(), pins: x.pins || [],          // said also when empty: what the form had before must go
      zips: zips(), left_out: gone().out ? blankLeftOut() : leftOutOf(x), wider: [],      // "Meta may go wider" is never suggested
    };
    ["age_min", "age_max", "genders", "advantage_audience"].forEach((k) => x[k] != null && (next[k] = x[k]));
    p.onUseAudience(next);
  };

  return (
    <div>
      <div class="grid sm:grid-cols-3 gap-x-4">
        <Field label="Ticket size: starting price in ₹ lakh (optional)">
          <input class={inputCls} type="number" min="0" step="1" disabled={!p.editable} value={p.f.ticket_size_lakh ?? ""}
            onInput={(e) => p.set("ticket_size_lakh", e.currentTarget.value)} placeholder="e.g. 85" />
        </Field>
        <Field label="Project's city">
          <input class={inputCls} disabled={!p.editable} value={city()} onInput={(e) => setCityIn(e.currentTarget.value)} placeholder="e.g. Ghaziabad" />
        </Field>
        <Field label="Project type">
          <select class={inputCls} disabled={!p.editable} value={ptype()} onChange={(e) => setTypeIn(e.currentTarget.value)}>
            <option value="">Not set</option>
            <For each={p.opts.property_types || []}>{(x) => <option value={x.value} selected={x.value === ptype()}>{x.label}</option>}</For>
          </select>
        </Field>
      </div>
      <div class="flex flex-wrap items-center gap-3 mb-1">
        <Button kind="primary" disabled={!p.editable || !p.acct || !!p.busy} onClick={ask}>
          {p.busy === "suggest" ? "Reading past campaigns…" : s() ? "Suggest again" : "Suggest audience and CPL"}
        </Button>
        <span class="text-xs text-[#8f96ad]">
          {!p.acct ? "Choose the ad account first." : p.l.ai_suggest
            ? "Looks at the best past campaigns and has the AI read the ad text. It only reads: nothing is sent to Meta."
            : "Looks at the best past campaigns. It only reads: nothing is sent to Meta."}
        </span>
      </div>
      <p class="text-xs text-[#8f96ad] mb-3">The city and type are used only to find similar past campaigns for a project that has not run before.</p>

      <Show when={s()}>
        <div class="rounded-xl border border-[#e3e5ee] dark:border-gray-600 p-4 mb-3">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h3 class="text-sm font-bold text-[#141826] dark:text-gray-50">Suggestion</h3>
            <span class="text-xs text-[#8f96ad]">{s().at ? `Made ${fmtWhen(s().at)}` : ""}</span>
          </div>
          <Show when={s().notes?.length}>
            <ul class="text-xs text-[#5d6478] mb-3 space-y-0.5"><For each={s().notes}>{(n) => <li>{n}</li>}</For></ul>
          </Show>

          {/* ── Audience ── */}
          <p class="text-[12.5px] font-semibold text-[#5d6478] mb-1">Audience</p>
          <Show when={t()} fallback={<p class="text-sm text-[#8f96ad] mb-3">Nothing to suggest. Fill the audience by hand {p.audienceAbove ? "above" : "below"}.</p>}>
            <div class="flex flex-wrap gap-2 mb-2">
              <For each={cities()} fallback={<span class="text-sm text-[#8f96ad]">No cities suggested.</span>}>
                {(c) => (
                  <span class="inline-flex items-center gap-1.5 rounded-full bg-[#EEF2F7] dark:bg-[#1A2B45] px-2.5 py-1 text-sm">
                    {cityText(c, " · ")} <Badge tone={tag("cities", c.key)[1]}>{tag("cities", c.key)[0]}</Badge>
                    <button class="text-[#8f96ad] hover:text-[#990010]" title="Leave this out" onClick={() => drop("c:" + c.key)}>×</button>
                  </span>
                )}
              </For>
              <For each={places()}>
                {(c) => (
                  <span class="inline-flex items-center gap-1.5 rounded-full bg-[#EEF2F7] dark:bg-[#1A2B45] px-2.5 py-1 text-sm">
                    {c.name} · {c.radius} km <Badge tone="navy">from past campaigns</Badge>
                    <button type="button" aria-label={`Leave out ${c.name}`} class="text-[#8f96ad] hover:text-[#990010]" title="Leave this out" onClick={() => drop("p:" + c.key)}>×</button>
                  </span>
                )}
              </For>
              <For each={zips()}>
                {(z) => (
                  <span class="inline-flex items-center gap-1.5 rounded-full bg-[#EEF2F7] dark:bg-[#1A2B45] px-2.5 py-1 text-sm">
                    PIN {z.name} <Badge tone="navy">from past campaigns</Badge>
                    <button type="button" aria-label={`Leave out PIN code ${z.name}`} class="text-[#8f96ad] hover:text-[#990010]" title="Leave this out" onClick={() => drop("z:" + z.key)}>×</button>
                  </span>
                )}
              </For>
              <Show when={leftOutNames(t()).length && !gone().out}>
                <span class="inline-flex items-center gap-1.5 rounded-full bg-[#EEF2F7] dark:bg-[#1A2B45] px-2.5 py-1 text-sm">
                  Left out: {leftOutNames(t()).join(", ")} <Badge tone="navy">from past campaigns</Badge>
                  <button type="button" aria-label="Don't leave these places out" class="text-[#8f96ad] hover:text-[#990010]" title="Don't use this" onClick={() => drop("out")}>×</button>
                </span>
              </Show>
              <Show when={t().pins?.length}>
                <span class="inline-flex items-center gap-1.5 rounded-full bg-[#EEF2F7] dark:bg-[#1A2B45] px-2.5 py-1 text-sm">
                  {t().pins.length} map pin{t().pins.length > 1 ? "s" : ""} <Badge tone="navy">from past campaigns</Badge>
                </span>
              </Show>
            </div>
            <Show when={t().age_min != null}>
              <p class="text-sm mb-2">
                Ages {t().age_min} to {t().age_max} · {GENDER(t().genders)} <Badge tone={fieldTag("age")[1]}>{fieldTag("age")[0]}</Badge>
                <Show when={why().genders?.agreed === false}><span class="text-xs text-[#8f96ad]"> (past campaigns differ on gender, so all)</span></Show>
                <Show when={t().advantage_audience}><span class="text-xs text-[#5d6478]"> · Advantage+ audience on</span></Show>
              </p>
            </Show>
            <div class="flex flex-wrap gap-2 mb-3">
              <For each={behaviors()}>
                {(i) => (
                  <span class="inline-flex items-center gap-1.5 rounded-full bg-[#EEF2F7] dark:bg-[#1A2B45] px-2.5 py-1 text-sm">
                    {i.name} <Badge tone="navy">behaviour, from past campaigns</Badge>
                    <button type="button" aria-label={`Leave out ${i.name}`} class="text-[#8f96ad] hover:text-[#990010]" title="Leave this out" onClick={() => drop("b:" + i.id)}>×</button>
                  </span>
                )}
              </For>
              <For each={alsoGroups(t())}>
                {(g, n) => (
                  <Show when={!gone()["a:" + n()]}>
                    <span class="inline-flex items-center gap-1.5 rounded-full bg-[#EEF2F7] dark:bg-[#1A2B45] px-2.5 py-1 text-sm">
                      Must also match: {groupNames(g).join(" or ")}
                      <button type="button" aria-label="Leave this group out" class="text-[#8f96ad] hover:text-[#990010]" title="Leave this out" onClick={() => drop("a:" + n())}>×</button>
                    </span>
                  </Show>
                )}
              </For>
              <For each={interests()} fallback={<Show when={!behaviors().length}><span class="text-sm text-[#8f96ad]">No interests suggested.</span></Show>}>
                {(i) => (
                  <span class="inline-flex items-center gap-1.5 rounded-full bg-[#EEF2F7] dark:bg-[#1A2B45] px-2.5 py-1 text-sm">
                    {i.name} <Badge tone={tag("interests", i.id)[1]}>{tag("interests", i.id)[0]}</Badge>
                    <button class="text-[#8f96ad] hover:text-[#990010]" title="Leave this out" onClick={() => drop("i:" + i.id)}>×</button>
                  </span>
                )}
              </For>
            </div>
            <Show when={p.editable && !p.audienceLocked}>
              <Button disabled={!!p.busy || !(cities().length || zips().length || places().length || t().pins?.length)} onClick={useAudience}>Use this audience</Button>
              <span class="ml-2 text-xs text-[#8f96ad]">Fills the audience {p.audienceAbove ? "above" : "below"}. You can still change it there.</span>
            </Show>
          </Show>

          {/* ── CPL ── */}
          <p class="text-[12.5px] font-semibold text-[#5d6478] mt-4 mb-1">CPL (ad spend ÷ leads, the number Automation's 2x pause rule uses)</p>
          <Show when={s().cpl} fallback={<p class="text-sm text-[#8f96ad]">No CPL to suggest. Type the ideal CPL yourself.</p>}>
            <p class="text-sm">
              Low {fmtRs(s().cpl.low)} · <b>likely {fmtRs(s().cpl.likely)}</b> · high {fmtRs(s().cpl.high)}{" "}
              <Badge tone={s().cpl.source === "ai" ? "gold" : "navy"}>{CPL_SOURCE_LABEL[s().cpl.source] || s().cpl.source}</Badge>
            </p>
            <p class="text-xs text-[#5d6478] mt-0.5">{s().cpl.reason}</p>
            <Show when={s().cpl.source === "history" && s().cpl.ai_likely}>
              <p class="text-xs text-[#5d6478] mt-0.5">For comparison, the AI's reading of the ad text: {fmtRs(s().cpl.ai_likely)}.</p>
            </Show>
            <Show when={p.editable}>
              <div class="mt-2">
                <Button disabled={!!p.busy} onClick={() => p.onUseCpl(s().cpl.likely)}>Use {fmtRs(s().cpl.likely)} as ideal CPL</Button>
              </div>
            </Show>
            <Show when={s().budget_hint}>
              <p class="text-xs text-[#8f96ad] mt-2">About {fmtRs(s().budget_hint)} a day would bring around 5 leads a day at the likely CPL. This is only a guide: you type the budget.</p>
            </Show>
          </Show>

          {/* ── Based on ── */}
          <Show when={s().peers?.length}>
            <p class="text-[12.5px] font-semibold text-[#5d6478] mt-4 mb-1">Based on</p>
            <ul class="text-sm space-y-1">
              <For each={s().peers}>
                {(x) => (
                  <li class="flex flex-wrap items-baseline gap-x-2">
                    <span class={x.other_client ? "italic text-[#5d6478]" : "font-semibold break-all"}>{x.label}</span>
                    <span class="text-xs text-[#5d6478] tabular-nums">CPL {fmtRs(x.cpl)} · {fmtInt(x.leads)} leads · {fmtRs(x.spend)} spent · {LEVEL[x.level] || ""}</span>
                    <Show when={!x.audience}><span class="text-xs text-[#B07A14]">audience not readable in Meta</span></Show>
                    <Show when={!x.in_cpl}><span class="text-xs text-[#8f96ad]">used for the audience only</span></Show>
                  </li>
                )}
              </For>
            </ul>
          </Show>

          {/* ── Team notes: what the team has told Claude to remember for this client (Guidance) ── */}
          <Show when={s().team_notes?.length}>
            <p class="text-[12.5px] font-semibold text-[#5d6478] mt-4 mb-1">Team notes</p>
            <ul class="text-sm space-y-1 list-disc pl-5">
              <For each={s().team_notes}>
                {(n) => <li dir="auto">{n.text} <span class="text-xs text-[#8f96ad]">({n.scope_label})</span></li>}
              </For>
            </ul>
          </Show>

          {/* ── AI notes ── */}
          <p class="text-[12.5px] font-semibold text-[#5d6478] mt-4 mb-1">AI notes</p>
          <Show when={s().ai?.used} fallback={<p class="text-sm text-[#8f96ad]">{s().ai?.skipped_reason || "AI was off for this suggestion."}</p>}>
            <p class="text-sm">{s().ai.buyer_summary}</p>
            <Show when={s().ai.age_min != null && why().age?.source !== "ai"}>
              <p class="text-xs text-[#5d6478] mt-0.5">From the ad text alone it would aim at ages {s().ai.age_min} to {s().ai.age_max}, {GENDER(s().ai.genders).toLowerCase()}.</p>
            </Show>
            <Show when={s().ai.copy_warnings?.length}>
              <ul class="mt-1 text-sm text-[#B07A14] list-disc pl-5"><For each={s().ai.copy_warnings}>{(w) => <li>{w}</li>}</For></ul>
            </Show>
          </Show>
        </div>
      </Show>

      {/* ── The CM's own number: filled by the button above or typed ── */}
      <div class="grid sm:grid-cols-3 gap-x-4">
        <Field label="Ideal CPL (₹): needed, the approver confirms it">
          <input class={inputCls} type="number" min="1" disabled={!p.editable} value={p.f.ideal_cpl ?? ""}
            onInput={(e) => p.set("ideal_cpl", e.currentTarget.value)} placeholder="Use the suggestion or type" />
        </Field>
        <div class="sm:col-span-2 text-xs text-[#5d6478] sm:pt-7">
          <Show when={p.l.ideal_cpl && p.l.cpl_source}><p>Saved: {fmtRs(p.l.ideal_cpl)}, {CPL_SOURCE_LABEL[p.l.cpl_source] || p.l.cpl_source}.</p></Show>
          <Show when={p.l.project_ideal_cpl} fallback={<p>This project has no ideal CPL yet. Once the approver confirms yours, it becomes the project's.</p>}>
            <p>This project already has an ideal CPL of {fmtRs(p.l.project_ideal_cpl)}, and Automation keeps using that. Yours is shown to the approver next to it.</p>
          </Show>
          <Show when={p.l.cpl_confirmed_by}><p class="text-[#15966A]">Confirmed by {p.l.cpl_confirmed_by}.</p></Show>
        </div>
      </div>
    </div>
  );
}
