import { For, Show, createSignal, onMount } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import { currentRole, inputCls } from "../crm/ui";
import { PARAM, isStaffRole, preReraOf } from "./preReraLogic";
import { getMeta, meta } from "../../services/preRera";

// ─── The one pre-RERA filter ──────────────────────────────────────────────────
// The same six choices on every screen: All, each type, All pre-RERA, Pre-RERA type not set, Hide
// pre-RERA. The words come from the server (GET /pre-rera/meta/), read once a session.
//
// It keeps its value in the page address as ?pre_rera=, so a link or Back keeps it. The page reads
// it with preReraOf(sp) and sends that with its own list request AND with its download:
//
//   const [sp, setSp] = useSearchParams();
//   listThings({ ...params, pre_rera: preReraOf(sp) })
//   <Filter clear={{ lpage: undefined }} />     clear? other parts of the address to drop on a
//                                               change (the page number); class? replaces the look;
//                                               onChange?(value) for a page that keeps its page
//                                               number elsewhere
//
// A page a client login can open too reads it with usePreRera() instead: undefined for them, whatever
// the address says. A report adds <FilterNote />, so nobody sends on a file that is only a part.
//
// AAJneeti staff only. A client login is shown nothing.
export const usePreRera = () => {
  const [sp] = useSearchParams();
  const staff = isStaffRole(currentRole());
  return () => (staff ? preReraOf(sp) : undefined);
};

export function FilterNote(props) {
  return (
    <Show when={props.on}>
      <p role="status" class={`rounded-lg border border-[#F0DDB3] bg-[#FBF3E2] px-3 py-2 text-[13px] text-[#6d4a0c] dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200 ${props.class ?? ""}`}>
        The pre-RERA filter is on. This report and its downloads count only the campaigns that match it.
        Set it to All for the client's full report.
      </p>
    </Show>
  );
}

export default function Filter(props) {
  const [sp, setSp] = useSearchParams();
  const staff = isStaffRole(currentRole());
  // Without the names there is nothing to choose from: the box is hidden, unless a filter is on already.
  const [noNames, setNoNames] = createSignal(false);
  onMount(() => { if (staff) getMeta().catch(() => setNoNames(true)); });
  const value = () => preReraOf(sp) ?? "all";
  const choices = () => {
    const list = meta()?.filters ?? [];
    // The names have not arrived (or could not be read): the picked choice still shows as on.
    if (!list.length) {
      return [{ key: "all", label: "All" }, ...(value() === "all" ? [] : [{ key: value(), label: "filter on" }])];
    }
    return list;
  };
  const pick = (key) => {
    const next = key === "all" ? undefined : key;
    setSp({ ...props.clear, [PARAM]: next });
    props.onChange?.(next);
  };
  return (
    <Show when={staff && !(noNames() && value() === "all")}>
      <select
        aria-label="Pre-RERA" title="Show or hide pre-RERA campaigns"
        class={`${props.class ?? `${inputCls} !w-auto max-w-full`} ${value() === "all" ? "" : "!border-brand-crimson dark:!border-red-400"}`}
        onChange={(e) => pick(e.currentTarget.value)}
      >
        <For each={choices()}>
          {/* `selected` on the option: the choices are drawn again when the names arrive, and the
              picked one must still show. */}
          {(c) => (
            <option value={c.key} selected={c.key === value()}>
              {c.key === "all" ? `Pre-RERA: ${c.label}` : c.label}
            </option>
          )}
        </For>
      </select>
    </Show>
  );
}
