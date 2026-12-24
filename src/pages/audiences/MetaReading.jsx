import { For, Show, createResource } from "solid-js";
import { Fold, INK, MUTED } from "../prerera/bits";
import { fmtWhen } from "../../components/crm/ui";
import { plural } from "../../components/audiences/shared/words.js";
import { metaReading } from "../../services/audiences";

// "Ad accounts we could not read": admin and coordination (the server answers 403 to others). Quiet when all is well.
export default function MetaReading() {
  const [data] = createResource(() => metaReading().then((r) => r?.data ?? null, () => null));
  const failed = () => data()?.accounts_failed ?? [];
  return (
    <Show when={data()}>
      <Show when={failed().length} fallback={
        <p class={`text-[14px] ${MUTED}`}>All ad accounts were read{data().last_run ? `, last on ${fmtWhen(data().last_run)}` : ""}.</p>
      }>
        <Fold class="text-[15px] [&>summary]:py-2.5" title={`${plural(failed().length, "ad account")} could not be read`}>
          {() => (
            <>
              <p class={`text-[14px] ${MUTED}`}>Audiences in {failed().length === 1 ? "it are" : "these are"} missing from the library. We try again every night.</p>
              <ul class="mt-2 divide-y divide-brand-line dark:divide-gray-700 rounded-xl border border-brand-line dark:border-gray-700">
                <For each={failed()}>
                  {(a) => (
                    <li class="px-4 py-2.5">
                      <p class={`text-[14px] font-semibold break-words ${INK}`}>{a.name}</p>
                      <p class={`text-[13px] break-words ${MUTED}`}>{[a.why, a.at ? fmtWhen(a.at) : ""].filter(Boolean).join(" · ")}</p>
                    </li>
                  )}
                </For>
              </ul>
            </>
          )}
        </Fold>
      </Show>
    </Show>
  );
}
