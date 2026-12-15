import { For, Show } from "solid-js";
import { Card, Tile } from "../crm/ui";
import {
  NOT_AVAILABLE, changeText, countText, coverageText, leadsLeftText, notAvailableNote, pctText, speedText, stageText,
} from "../../utils/growth4";

// One weekly report as a client reads it in the app (Growth 4). Drawn from the report's counts
// (`data`, the same block the email was made from), never from the email's html. Counts only:
// leads, projects, feedback, stages, speed, replacements, leads left. Never money: no spend, no
// CPL, no margin, no "cost per", no rupee figure. Stage counts read "Not available" under 60%
// feedback coverage, never 0.
//
// Props: data (the report's `data` block)
const STAGES = [
  { key: "qualified", label: "Qualified leads" },
  { key: "visits_scheduled", label: "Site visits scheduled" },
  { key: "visits_done", label: "Site visits done" },
  { key: "bookings", label: "Bookings" },
];

export default function WeeklyReportView(props) {
  const d = () => props.data ?? {};
  const st = () => d().stages ?? {};
  const shown = () => st().available !== false;
  const sp = () => speedText(d().speed);
  return (
    <div class="space-y-4">
      <div>
        <p class="text-xs font-semibold uppercase tracking-wide text-[#8f96ad]">{d().label}</p>
        <h2 class="text-lg font-bold text-[#141826] dark:text-gray-50">{d().client_name}</h2>
      </div>

      <Show when={d().notes?.ai?.length}>
        <Card class="px-4 py-3">
          <For each={d().notes.ai}>{(line) => <p class="text-sm text-[#141826] dark:text-gray-100">{line}</p>}</For>
        </Card>
      </Show>

      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile label="Leads delivered" value={countText(d().leads?.this)} sub={changeText(d().leads ?? {})} />
        <Tile label="Leads with feedback" value={pctText(d().coverage?.this)}
          sub={d().prev_shown ? `Week before: ${pctText(d().coverage?.prev)}` : ""} />
        <Tile label="Qualified leads" value={stageText(st(), "qualified")}
          valueClass={shown() ? undefined : "text-[#8f96ad] dark:text-gray-500 !text-base"} />
        <Tile label="Site visits done" value={stageText(st(), "visits_done")}
          valueClass={shown() ? undefined : "text-[#8f96ad] dark:text-gray-500 !text-base"} />
      </div>

      <Show when={d().coverage?.nudge}>
        <div class="rounded-xl border border-[#E8C97A] bg-[#FBF3E2] dark:bg-amber-900/20 dark:border-amber-800 px-4 py-3">
          <p class="text-sm text-[#5d6478] dark:text-gray-300">
            {coverageText(d().coverage)} Updating each lead's status in META 3.0 (or in your own CRM) helps us find you
            more buyers like your best leads, and shows your site visits and bookings here.
          </p>
        </div>
      </Show>

      <div class="grid lg:grid-cols-2 gap-4">
        <Card class="p-4">
          <p class="text-sm font-semibold text-[#141826] dark:text-gray-100 mb-2">Leads by project</p>
          <Show when={d().projects?.length} fallback={<p class="text-sm text-[#8f96ad]">No leads this week.</p>}>
            <table class="w-full text-sm">
              <tbody>
                <For each={d().projects}>
                  {(p) => (
                    <tr class="border-b border-[#F0F3F8] dark:border-gray-800">
                      <td class="py-1.5 text-[#141826] dark:text-gray-200">{p.name}</td>
                      <td class="py-1.5 text-right tabular-nums font-semibold">{countText(p.leads)}</td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
            <Show when={d().projects_more}>
              <p class="mt-1 text-xs text-[#8f96ad]">and {d().projects_more} more project{d().projects_more === 1 ? "" : "s"}</p>
            </Show>
          </Show>
        </Card>

        <Card class="p-4">
          <p class="text-sm font-semibold text-[#141826] dark:text-gray-100 mb-2">From lead to booking</p>
          <table class="w-full text-sm">
            <thead>
              <tr class="text-left text-[11.5px] uppercase tracking-wide text-[#8f96ad]">
                <th class="py-1 font-bold" />
                <th class="py-1 font-bold text-right">This week</th>
                <Show when={d().prev_shown}><th class="py-1 font-bold text-right">Week before</th></Show>
              </tr>
            </thead>
            <tbody>
              <For each={STAGES}>
                {(s) => (
                  <tr class="border-b border-[#F0F3F8] dark:border-gray-800">
                    <td class="py-1.5 text-[#141826] dark:text-gray-200">{s.label}</td>
                    <td class={`py-1.5 text-right tabular-nums ${stageText(st(), s.key) === NOT_AVAILABLE ? "text-[#8f96ad]" : "font-semibold"}`}>
                      {stageText(st(), s.key)}
                    </td>
                    <Show when={d().prev_shown}>
                      <td class="py-1.5 text-right tabular-nums text-[#5d6478] dark:text-gray-400">{stageText(st(), s.key, "prev")}</td>
                    </Show>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
          <Show when={!shown()}>
            <p class="mt-2 text-xs text-[#8f96ad]">{notAvailableNote(st())}</p>
          </Show>
        </Card>
      </div>

      <Card class="p-4 space-y-1.5 text-sm text-[#141826] dark:text-gray-200">
        <Show when={sp()}>
          <p><span class="font-semibold">Speed to lead:</span> {sp()}</p>
          <Show when={d().speed?.available === false && d().speed?.reason}>
            <p class="text-xs text-[#8f96ad]">{d().speed.reason}</p>
          </Show>
        </Show>
        <p>
          <span class="font-semibold">Replacements given:</span> {countText(d().replacements?.this)}
          <span class="text-[#8f96ad]"> · </span>
          <span class="font-semibold">Disqualified leads:</span> {countText(d().disqualified?.this)}
        </p>
        <Show when={d().balance && leadsLeftText(d().balance)}>
          <p>
            <span class="font-semibold">Your balance:</span> {leadsLeftText(d().balance)}.
            <Show when={d().balance.line}><span class="block text-[#990010] dark:text-red-300">{d().balance.line}</span></Show>
          </p>
        </Show>
      </Card>

      <Show when={d().notes?.cm?.length}>
        <Card class="p-4">
          <p class="text-sm font-semibold text-[#141826] dark:text-gray-100 mb-1.5">What we did this week</p>
          <ul class="list-disc pl-5 space-y-1 text-sm text-[#141826] dark:text-gray-200">
            <For each={d().notes.cm}>{(line) => <li>{line}</li>}</For>
          </ul>
        </Card>
      </Show>
    </div>
  );
}
