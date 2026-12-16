import { createSignal, createEffect, Show } from "solid-js";
import { PayerPopover, initials } from "./checkoutBits";

// ─── "Paying as" pill ─────────────────────────────────────────────────────────
// The one place the person says who is paying. A round avatar with initials,
// then "Paying as <full name> ▾"; the picker holds the payers list plus a typed
// name. Saved on the server per login, so it follows them to another computer.
//
// props.ask: a line such as "Who is paying? We'll remember it." — when set, the
// picker opens on its own (the first Mark paid with nothing saved yet) and
// closing it without a pick calls props.onCancelAsk.
export default function PayingAsPill(props) {
  const [open, setOpen] = createSignal(false);
  createEffect(() => {
    if (props.ask) setOpen(true);
  });
  const close = () => {
    setOpen(false);
    if (props.ask) props.onCancelAsk?.();
  };
  const name = () => props.payer?.()?.display_name || "";

  return (
    <div class="relative">
      <button
        type="button"
        aria-expanded={open()}
        onClick={() => (open() ? close() : setOpen(true))}
        class={`inline-flex items-center gap-2.5 pl-1.5 pr-3.5 py-1.5 rounded-full bg-white dark:bg-[#121729] border shadow-[0_1px_2px_rgba(20,24,38,0.05),0_4px_12px_rgba(20,24,38,0.05)] text-sm transition-colors ${
          props.ask ? "border-brand-crimson ring-2 ring-brand-crimson/20" : "border-[#e3e5ee] dark:border-[#232a42] hover:border-[#c3c8d4] dark:hover:border-[#2a3350]"
        }`}
      >
        <span class="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-extrabold text-white bg-gradient-to-br from-brand-crimson to-brand-crimson-dark">
          {name() ? initials(name()) : "?"}
        </span>
        <span class="text-[#5d6478] dark:text-gray-400">
          <Show when={name()} fallback={<span class="font-bold text-[#141826] dark:text-gray-50">Who is paying?</span>}>
            Paying as <span class="font-bold text-[#141826] dark:text-gray-50">{name()}</span>
          </Show>
        </span>
        <span class="text-[10px] text-[#5d6478] dark:text-gray-400" aria-hidden="true">
          ▾
        </span>
      </button>
      <Show when={open()}>
        <PayerPopover
          payers={props.payers}
          title={props.ask || null}
          currentId={props.payer?.()?.payer_id ?? null}
          onPick={(p) => {
            setOpen(false);
            props.onPick(p);
          }}
          onClose={close}
        />
      </Show>
    </div>
  );
}
