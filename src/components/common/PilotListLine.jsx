import { Show } from "solid-js";
import { pilotInfo } from "../../stores/currentUser";
import { pilotLine, pilotOddEntries } from "../../utils/pilot";

// ─── "Pilot clients" line on the Setup pages (Step 5) ─────────────────────────
// Read-only. While the server has a pilot list (PILOT_CLIENT_IDS in its
// settings), this says who is on it. With no list it shows nothing, because
// then every client works as before. The list cannot be changed here on
// purpose: it is changed only in the server's settings, which makes a change
// deliberate. A client login is never told the list, so it never sees this.
//
// An entry on the list that matches no client (a wrong id, or a typing slip
// such as "12;57") is named on a second line, so it is noticed instead of
// quietly leaving a client out of the pilot.
export default function PilotListLine() {
  const text = () => pilotLine(pilotInfo());
  const odd = () => pilotOddEntries(pilotInfo());
  return (
    <Show when={text()}>
      <div class="px-4 sm:px-6 lg:px-8 pt-2 text-sm text-[#5d6478] dark:text-gray-400">
        <p>{text()}</p>
        <Show when={odd().length}>
          <p class="text-xs text-[#990010] dark:text-red-300 mt-0.5">
            These entries on the list match no client, so they do nothing: {odd().join(", ")}
          </p>
        </Show>
      </div>
    </Show>
  );
}
