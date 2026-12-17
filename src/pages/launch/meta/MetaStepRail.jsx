import { For, Show } from "solid-js";
import { RAIL_GROUPS, META_SECTION, MUTE } from "./metaStyle";

// Left step rail for the Create new campaign screens (Batch 2 item 4).
// Three groups in Meta's order: Campaign → Ad set → Ad. Each lists its sections.
// The active step is the one you scrolled to; finished steps get a tick; a step
// with a blocker gets a red dot.
//
// Props:
//   active:    "project" | "budget" | ... (the open section's key)
//   done:      Set<string> — sections whose fields the server considers filled
//   blocked:   Set<string> — sections with a red Pre-launch blocker
//   onPick(k): jump to that section (scrolls the page to an anchor)
//   compact?:  on small screens the rail becomes a top bar
export default function MetaStepRail(props) {
  const picked = props.active || null;
  const done = props.done || new Set();
  const blocked = props.blocked || new Set();
  const groupState = (g) => {
    if (g.sections.some((s) => blocked.has(s))) return "blocked";
    if (g.sections.every((s) => done.has(s))) return "done";
    if (g.sections.some((s) => s === picked)) return "active";
    return "todo";
  };
  return (
    <nav aria-label="Create new campaign steps" class={props.compact
      ? "flex gap-2 overflow-x-auto pb-2"
      : "hidden lg:block w-[220px] shrink-0 sticky top-4 self-start"}>
      <For each={RAIL_GROUPS}>
        {(g) => {
          const state = groupState(g);
          return (
            <div class={props.compact ? "shrink-0 min-w-[200px]" : "mb-5"}>
              <div class="flex items-center gap-2 mb-1.5">
                <span class={`inline-flex items-center justify-center h-6 w-6 rounded-full text-[12px] font-bold ${
                  state === "done"
                    ? "bg-[#36a420] text-white"
                    : state === "blocked"
                      ? "bg-[#d93025] text-white"
                      : state === "active"
                        ? "bg-[#0866ff] text-white"
                        : "border border-[#c9cfd6] bg-white text-[#606770] dark:border-[#3e4042] dark:bg-[#242526] dark:text-[#b0b3b8]"
                }`}>
                  <Show when={state === "done"} fallback={state === "blocked" ? "!" : RAIL_GROUPS.indexOf(g) + 1}>
                    ✓
                  </Show>
                </span>
                <span class="text-[14px] font-semibold text-[#1c1e21] dark:text-[#e4e6eb]">{g.name}</span>
              </div>
              <p class={`text-[12.5px] ${MUTE} mb-1.5 ml-8`}>{g.hint}</p>
              <ul class="ml-8 space-y-0.5">
                <For each={g.sections}>
                  {(s) => {
                    const active = s === picked;
                    const d = done.has(s);
                    const b = blocked.has(s);
                    return (
                      <li>
                        <button type="button"
                          class={`block w-full text-left px-2 py-1 rounded-md text-[13px] ${
                            active
                              ? "bg-[#e7f0ff] text-[#0866ff] font-semibold dark:bg-[#0866ff]/20 dark:text-[#9cc2ff]"
                              : "text-[#606770] hover:text-[#1c1e21] hover:bg-[#f0f2f5] dark:text-[#b0b3b8] dark:hover:text-[#e4e6eb] dark:hover:bg-[#3e4042]"
                          }`}
                          onClick={() => props.onPick?.(s)}
                        >
                          <span class="inline-flex items-center gap-1.5">
                            <Show when={b} fallback={
                              <Show when={d}>
                                <span aria-hidden class="h-1.5 w-1.5 rounded-full bg-[#36a420]" />
                              </Show>
                            }>
                              <span aria-hidden class="h-1.5 w-1.5 rounded-full bg-[#d93025]" />
                            </Show>
                            {META_SECTION[s] || s}
                          </span>
                        </button>
                      </li>
                    );
                  }}
                </For>
              </ul>
            </div>
          );
        }}
      </For>
    </nav>
  );
}

// Which rail group a section belongs to. For the sticky "Publish" bar: when the
// Ad group is active or every group is done, that's when the Publish area is
// the one being worked on.
export function groupOf(sectionKey) {
  for (const g of RAIL_GROUPS) if (g.sections.includes(sectionKey)) return g.key;
  return null;
}
