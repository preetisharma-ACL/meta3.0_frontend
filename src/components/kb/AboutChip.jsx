import { createEffect, createMemo, createSignal, on, onCleanup, Show } from "solid-js";
import { Portal } from "solid-js/web";
import { A, useLocation } from "@solidjs/router";
import { articleForLocation, fetchArticles, isShownChip, registerChip, unregisterChip } from "../../services/kb";

// The "ⓘ About this page" pill beside a page title, and the note it opens.
// It shows the article that explains the page on screen for the signed-in role,
// and draws nothing when there is none. Only one chip is ever shown per page
// (see registerChip in services/kb.js). `fallback` marks the layout's own chip,
// which shows only on a page that drew no chip itself. `clientDashboard` is set
// by the client dashboard page, the one route the "/:client" pattern stands for.
const NOTE_WIDTH = 400;

export default function AboutChip(props) {
  const id = registerChip(props.fallback === true);
  onCleanup(() => unregisterChip(id));

  const loc = useLocation();
  fetchArticles();

  const article = createMemo(() =>
    isShownChip(id) ? articleForLocation(loc.pathname, loc.search, props.clientDashboard === true) : null,
  );

  if (import.meta.env?.DEV) {
    createEffect(() => {
      if (isShownChip(id) && !article()) console.info("[kb] no article for", loc.pathname + loc.search);
    });
  }

  const [open, setOpen] = createSignal(false);
  const [pos, setPos] = createSignal({ top: 0, left: 0, arrow: 24 });
  let chipRef;
  let noteRef;
  let sheetRef;

  const place = () => {
    if (!chipRef) return;
    const r = chipRef.getBoundingClientRect();
    const width = Math.min(NOTE_WIDTH, window.innerWidth - 32);
    const left = Math.max(16, Math.min(r.left, window.innerWidth - width - 16));
    setPos({ top: r.bottom + 10, left, arrow: Math.max(18, Math.min(r.left + r.width / 2 - left, width - 18)) });
  };

  const close = (refocus) => {
    if (!open()) return;
    setOpen(false);
    if (refocus) chipRef?.focus();
  };
  const toggle = () => {
    if (open()) return close(true);
    place();
    setOpen(true);
    // Focus moves into the note (the visible one: popover on desktop, sheet on a phone).
    requestAnimationFrame(() => {
      const el = [noteRef, sheetRef].find((n) => n && n.getClientRects().length > 0);
      el?.focus();
    });
  };

  const onKey = (e) => {
    if (e.key === "Escape") close(true);
  };
  const onDown = (e) => {
    if (!open()) return;
    const t = e.target;
    if (chipRef?.contains(t) || noteRef?.contains(t) || sheetRef?.contains(t)) return;
    close(false);
  };
  const onMove = () => open() && place();
  document.addEventListener("keydown", onKey);
  document.addEventListener("mousedown", onDown);
  window.addEventListener("resize", onMove);
  window.addEventListener("scroll", onMove, true);
  onCleanup(() => {
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("mousedown", onDown);
    window.removeEventListener("resize", onMove);
    window.removeEventListener("scroll", onMove, true);
  });

  // Going to another page or another tab closes the note.
  createEffect(on(() => loc.pathname + loc.search, () => setOpen(false), { defer: true }));

  const Note = () => (
    <>
      <p class="text-[15px] font-bold text-brand-ink dark:text-gray-50 mb-2">{article()?.title}</p>
      <p class="text-[14px] leading-[1.55] text-brand-ink/80 dark:text-gray-300">{article()?.short}</p>
      <div class="flex items-center justify-between gap-3 mt-4 pt-3 border-t border-brand-line dark:border-[#232a42]">
        <span class="text-[13px] text-brand-mute dark:text-gray-400">
          <span class="hidden sm:inline">Esc to close</span>
          <button type="button" class="sm:hidden underline" onClick={() => close(true)}>Close</button>
        </span>
        <A
          href={`/help/${article()?.slug}`}
          onClick={() => setOpen(false)}
          class="text-[13px] font-semibold text-brand-crimson dark:text-brand-crimson-light hover:underline"
        >
          Read more in Knowledge base →
        </A>
      </div>
    </>
  );

  return (
    <Show when={article()}>
      <button
        type="button"
        ref={chipRef}
        data-kb-chip={article()?.slug}
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open()}
        class={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-[3px] text-[13px] font-medium leading-5 tracking-normal
          border-brand-crimson-pale bg-white text-brand-crimson hover:bg-brand-crimson-tint
          dark:border-[#232a42] dark:bg-[#121729] dark:text-brand-crimson-light dark:hover:bg-[#1a2036]
          transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson/40 ${props.class ?? ""}`}
      >
        <span aria-hidden="true">ⓘ</span> About this page
      </button>

      <Show when={open()}>
        <Portal>
          {/* Desktop: a note under the chip, with a small arrow. */}
          <div
            ref={noteRef}
            role="dialog"
            aria-label={`About this page: ${article()?.title}`}
            tabIndex={-1}
            style={{ top: `${pos().top}px`, left: `${pos().left}px`, width: `min(${NOTE_WIDTH}px, calc(100vw - 2rem))` }}
            class="hidden sm:block fixed z-[80] max-h-[60vh] overflow-visible rounded-2xl border border-brand-line dark:border-[#232a42]
              bg-white dark:bg-[#121729] shadow-[0_18px_40px_-18px_rgba(20,24,38,0.35)] focus:outline-none"
          >
            <span
              aria-hidden="true"
              style={{ left: `${pos().arrow - 6}px` }}
              class="absolute -top-[7px] h-3 w-3 rotate-45 border-l border-t border-brand-line dark:border-[#232a42] bg-white dark:bg-[#121729]"
            />
            <div class="max-h-[60vh] overflow-y-auto p-4 text-left font-normal normal-case tracking-normal">
              <Note />
            </div>
          </div>

          {/* Under 640px: a sheet from the bottom of the screen. */}
          <div class="sm:hidden fixed inset-0 z-[80] bg-[#141826]/40" onClick={() => close(false)} />
          <div
            ref={sheetRef}
            role="dialog"
            aria-label={`About this page: ${article()?.title}`}
            tabIndex={-1}
            class="sm:hidden fixed inset-x-0 bottom-0 z-[81] max-h-[70vh] overflow-y-auto rounded-t-2xl border-t border-brand-line dark:border-[#232a42]
              bg-white dark:bg-[#121729] p-4 pb-6 text-left shadow-2xl focus:outline-none"
          >
            <Note />
          </div>
        </Portal>
      </Show>
    </Show>
  );
}
