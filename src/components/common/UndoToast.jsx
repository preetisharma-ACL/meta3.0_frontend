import { createSignal, Show } from "solid-js";

// ─── Undo toast ───────────────────────────────────────────────────────────────
// The dark bar at the bottom centre that follows a one-click write (Mark paid
// on the Fund requests checkout): the message, and Undo for ten seconds.
// Module-level like NoticeToast, so any screen can fire it; <UndoToast /> is
// mounted by the page that uses it.
//   showUndo({ message, onUndo, ms })
// A second call replaces the first (its Undo is gone with it, which is why the
// "mark all" flow fires ONE toast for the whole batch).
const [toast, setToast] = createSignal(null); // { message, onUndo }
let timer;

export const showUndo = ({ message, onUndo, ms = 10_000 }) => {
  clearTimeout(timer);
  setToast({ message, onUndo });
  timer = setTimeout(() => setToast(null), ms);
};

export const hideUndo = () => {
  clearTimeout(timer);
  setToast(null);
};

export default function UndoToast() {
  const undo = () => {
    const t = toast();
    hideUndo();
    t?.onUndo?.();
  };
  return (
    <Show when={toast()}>
      <div
        role="status"
        class="fixed bottom-6 left-1/2 -translate-x-1/2 z-[95] max-w-[calc(100vw-2rem)] flex items-center gap-4 rounded-2xl bg-[#141826] dark:bg-gray-50 text-white dark:text-[#141826] px-5 py-3 text-sm font-semibold shadow-[0_12px_32px_rgba(20,24,38,.35)]"
      >
        <span class="min-w-0 break-words">{toast().message}</span>
        <Show when={toast().onUndo}>
          <button
            type="button"
            onClick={undo}
            class="flex-none font-extrabold text-[#F0C98A] dark:text-[#990010] hover:underline"
          >
            Undo
          </button>
        </Show>
        <button type="button" onClick={hideUndo} aria-label="Dismiss" class="flex-none opacity-60 hover:opacity-100">
          ✕
        </button>
      </div>
    </Show>
  );
}
