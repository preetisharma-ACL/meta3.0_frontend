import { createEffect, createSignal, on, onCleanup, Show } from "solid-js";
import { useLocation } from "@solidjs/router";
import AboutChip from "./AboutChip";

// Some routed pages draw no title, so there is nothing to put the chip beside.
// The layout draws this one at the top right of the content for them. It shows
// only when the page drew no chip of its own (services/kb.js keeps count), and
// only once the page has had a moment to draw its header, so it never flashes
// on a page whose title arrives with its data.
export default function KbFallbackChip() {
  const loc = useLocation();
  const [settled, setSettled] = createSignal(false);
  let timer;
  createEffect(
    on(
      () => loc.pathname,
      () => {
        setSettled(false);
        clearTimeout(timer);
        timer = setTimeout(() => setSettled(true), 700);
      },
    ),
  );
  onCleanup(() => clearTimeout(timer));
  return (
    <div data-kb-fallback class="absolute right-4 sm:right-6 lg:right-8 top-3 z-[5]" classList={{ hidden: !settled() }}>
      <AboutChip fallback />
    </div>
  );
}
