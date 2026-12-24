import { Show } from "solid-js";
import { currentRole } from "../crm/ui";
import { isClientRole, isUnset, labelOf, launchedLine } from "./preReraLogic";

// ─── The pre-RERA label ───────────────────────────────────────────────────────
// Beside a campaign, a launch, an approval or a lead: the name of its pre-RERA type, or "Pre-RERA,
// type not set". Give it the row's own `pre_rera` object ({ key, label, ... } or null), exactly as
// the server sent it. It asks the server for nothing, and shows nothing for null.
//
//   <Label preRera={row.pre_rera} />           class? to change the space round it
//
// AAJneeti staff only: a client login is never sent one, and would not be shown one.
const LOOK = {
  pre_rera_eoi: "bg-[#FBF3E2] text-[#8a5f10] ring-[#F0DDB3] dark:bg-amber-900/30 dark:text-status-amber-light dark:ring-amber-800",
  developer_prelaunch: "bg-[#EEF2F7] text-brand-ink ring-[#d3d9e6] dark:bg-[#1A2B45] dark:text-[#A9C1E0] dark:ring-[#2b4468]",
  unset: "bg-white text-brand-crimson ring-brand-crimson dark:bg-transparent dark:text-brand-crimson-light dark:ring-brand-crimson-light",
};

export default function Label(props) {
  const role = currentRole();
  const value = () => labelOf(props.preRera, role);
  const why = () => (isUnset(value())
    ? "This project is marked RERA awaited and nobody has picked this campaign's pre-RERA type yet."
    : launchedLine(value()) || undefined);
  return (
    <Show when={value()}>
      <span title={why()}
            class={`inline-flex max-w-full items-center rounded-md px-2 py-0.5 text-[13px] font-semibold leading-5 align-middle ring-1 ring-inset ${
              LOOK[value().key] ?? LOOK.pre_rera_eoi} ${props.class ?? ""}`}>
        {value().label}
      </span>
    </Show>
  );
}

// "Launched as <type> on <date>": the campaign's own history, on Campaign details. It stays after a
// RERA number is added and the label is gone.
export function LaunchedAs(props) {
  const client = isClientRole(currentRole());
  const line = () => (client ? "" : launchedLine(props.preRera));
  return (
    <Show when={line()}>
      <span class={`text-[13px] text-brand-mute dark:text-gray-400 ${props.class ?? ""}`}>{line()}</span>
    </Show>
  );
}
