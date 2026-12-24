import { Show, createUniqueId } from "solid-js";
import MetaStepRail from "./MetaStepRail";
import { SURFACE, BTN_PRIMARY, BTN_GHOST, BTN_SECONDARY, MUTE, INK } from "./metaStyle";

// Page shell for the four Create new campaign screens. Three columns:
//   left: step rail (hidden under lg: a top bar at the top of the content)
//   middle: the form / draft (what each screen puts here)
//   right: the ad preview (optional)
// And a sticky "Publish" bar at the bottom, like Ads Manager's.
//
// Props:
//   header:    (JSX) the top row: AAJneeti logo in a pill, title, status, buttons.
//              The whole app's brand bar is above this; this is the item-level header.
//   rail:      { active, done, blocked, onPick } for MetaStepRail
//   preview:   (JSX) the right column; a draft without media leaves this empty
//   publish:   { label, onClick, disabled?, left?, right? } — the floating button
//              and any explain text. Left is what to show on the left (status
//              sentences, problems summary), right is extra buttons (Discard).
//              `why` is why the button is off: its own line, never cut short.
//   compact?:  remove the max-width (the chat side panel uses this)
export default function MetaShell(props) {
  return (
    <div class={`-mx-4 sm:-mx-6 lg:-mx-8 -my-6 min-h-screen ${SURFACE}`}>
      <div class={`mx-auto px-4 sm:px-6 lg:px-8 pt-5 ${props.compact ? "" : "max-w-[1440px]"}`}>
        <div class="mb-4 empty:hidden">{props.header}</div>
        <Show when={props.rail}>
          <div class="lg:hidden mb-3">
            <MetaStepRail {...props.rail} compact />
          </div>
        </Show>
        <div class="flex flex-col lg:flex-row lg:items-start gap-5 pb-8">
          <Show when={props.rail}>
            <MetaStepRail {...props.rail} />
          </Show>
          <main class="flex-1 min-w-0">{props.children}</main>
          {props.preview}
        </div>
      </div>
      <Show when={props.publish}>
        <PublishBar bar={props.publish} />
      </Show>
    </div>
  );
}

function PublishBar(props) {
  const b = () => props.bar;
  const whyId = createUniqueId();
  return (
    <div class="sticky bottom-0 z-30 border-t border-[#dcdfe3] dark:border-[#3e4042] bg-white/95 dark:bg-[#242526]/95 backdrop-blur">
      <div class="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
        <div class={b().why ? "min-w-0 basis-full sm:basis-0 sm:flex-1" : "flex-1 min-w-0"}>
          <Show when={b().why} fallback={<div class={`text-[13px] truncate ${MUTE}`}>{b().left}</div>}>
            <p id={whyId} role="status" class="text-[13px] font-semibold text-[#d93025] dark:text-[#f28b82]">{b().why}</p>
          </Show>
        </div>
        <div class="flex items-center gap-2">
          {b().right}
          <Show when={b().secondary}>
            <button type="button" class={BTN_SECONDARY} onClick={() => b().onSecondary?.()} disabled={b().secondaryDisabled}>
              {b().secondary}
            </button>
          </Show>
          <Show when={b().onClick}>
            <button type="button" class={BTN_PRIMARY} onClick={() => b().onClick?.()} disabled={b().disabled}
              title={b().why || b().title} aria-label={b().label} aria-describedby={b().why ? whyId : undefined}>
              {b().label}
            </button>
          </Show>
        </div>
      </div>
    </div>
  );
}

// Small branded pill that sits in the item-level header to keep "this is
// AAJneeti, not Meta" visible. The logo is read-only; no onClick.
export function AajneetiMark() {
  return (
    <span class="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#990010]/10 text-[#990010] dark:text-[#E4566A]">
      <span class="text-[12px] font-bold tracking-wider">AAJneeti META 3.0</span>
    </span>
  );
}
