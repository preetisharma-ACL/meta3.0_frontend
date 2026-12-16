import { Show } from "solid-js";

// ─── "Showing N from Home · clear" ───────────────────────────────────────────
// Home's buttons land on a page with ids in the URL (?ids=…, Step 2e contract
// §5). Where the page already had a filter, the ids go into it; where it had
// none, this chip sits above the list and the page filters client-side by the
// ids. Clear drops the ids from the URL and the page shows everything again.
//   <FromHomeChip count={n} what="campaigns" onClear={() => setSp({ ids: undefined })} />
export default function FromHomeChip(props) {
  return (
    <Show when={props.when ?? true}>
      <div class="mb-3 inline-flex items-center gap-2 rounded-full border border-brand-crimson-pale dark:border-[#5a2630] bg-[#FDF2F4] dark:bg-[#1c1420] px-3 py-1.5 text-[13px] font-semibold text-[#141826] dark:text-gray-100">
        <span class="w-1.5 h-1.5 rounded-full bg-gradient-to-br from-brand-crimson to-brand-crimson-dark" aria-hidden="true" />
        <span>
          {props.label ?? `Showing ${props.count ?? 0} ${props.what ?? "from Home"}${props.what ? " from Home" : ""}`}
        </span>
        <button
          type="button"
          onClick={() => props.onClear?.()}
          class="text-[#5d6478] hover:text-[#990010] dark:text-gray-400 dark:hover:text-[#E4566A] font-bold"
        >
          · clear
        </button>
      </div>
    </Show>
  );
}
