import { createResource, onCleanup, Show } from "solid-js";
import { holdChip } from "../../services/kb";

// ─── withFallback(New, Old, probe, key) ──────────────────────────────────────
// A route that has a redesigned screen and the old one behind it. The server
// decides which one shows: `probe` calls one of the new endpoints once, and a
// 404 (the feature is switched off, e.g. HOME_BRIEF_ENABLED=False or
// APPROVALS_REDESIGN_ENABLED=False, or not
// deployed yet) renders the OLD component unchanged. Anything else — data, or
// even another error — renders the NEW component, which shows the error
// itself; falling back on a 500 would hide a real fault behind the old screen.
//
// The probe's answer is handed to New as `initial`, so the first paint costs
// one round-trip, not two. The decision is remembered for the session: the
// switch is a deploy-time setting, and re-probing on every visit would only
// add a request.
const decided = new Map();

// While the probe is out there is no title to put the "About this page" chip
// beside. Holding its place keeps the layout's corner chip from flashing.
function ChipHold() {
  onCleanup(holdChip());
  return null;
}

export default function withFallback(New, Old, probe, key) {
  const name = key || New?.name || "tab";
  return function FallbackTab(props) {
    const [state] = createResource(async () => {
      if (decided.has(name)) return decided.get(name);
      try {
        const initial = await probe();
        const result = { old: false, initial };
        decided.set(name, result);
        return result;
      } catch (err) {
        if (err?.status === 404) {
          const result = { old: true, initial: null };
          decided.set(name, result);
          return result;
        }
        // Not remembered: a network blip must not pin the error to the route
        // for the rest of the session.
        return { old: false, initial: null, error: err };
      }
    });

    return (
      <Show
        when={state()}
        fallback={
          <div class="px-6 py-16 flex justify-center">
            <ChipHold />
            <div class="w-7 h-7 border-[3px] border-[#F3CBD1] border-t-[#990010] rounded-full animate-spin" />
          </div>
        }
      >
        {(s) => (
          <Show when={!s().old} fallback={<Old {...props} />}>
            <New {...props} initial={s().initial} initialError={s().error} />
          </Show>
        )}
      </Show>
    );
  };
}
