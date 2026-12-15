import { Show } from "solid-js";
import { isPilotClient } from "../../stores/currentUser";

// ─── "Pilot" badge (Step 5) ───────────────────────────────────────────────────
// A small mark beside a client's name. Shown only while the server has a pilot
// list and this client is on it: changes to Meta, automation, alerts and pushes
// are on for this client in META 3.0. Staff only, because a client login is
// never told the list (see isPilotClient in stores/currentUser).
//
// Give it whatever the row carries: clientId, nomenId or name (any one will do).
export default function PilotBadge(props) {
  return (
    <Show when={isPilotClient({ clientId: props.clientId, nomenId: props.nomenId, name: props.name })}>
      <span
        class={`inline-flex items-center px-1.5 py-px rounded-full text-[10.5px] font-semibold leading-4 whitespace-nowrap align-middle bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:ring-emerald-800 ${props.class ?? "ml-1.5"}`}
        title="In the META 3.0 pilot: changes to Meta, automation and alerts are on for this client."
      >
        Pilot
      </span>
    </Show>
  );
}
