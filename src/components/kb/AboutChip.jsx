import { createMemo, Show, createSignal, onCleanup } from "solid-js";
import { useLocation, A } from "@solidjs/router";
import { currentUser } from "../../stores/currentUser";
import { kbStore, resolveArticle, fetchArticles } from "../../services/kb";

export default function AboutChip() {
  if (currentUser.knowledge_base === false) return null;

  const loc = useLocation();
  const role = () => currentUser.role || "admin";

  fetchArticles();

  const article = createMemo(() =>
    resolveArticle(loc.pathname, loc.search, role(), kbStore.articles)
  );

  if (import.meta.env?.DEV) {
    // Log missing articles in dev to help verify coverage
    createMemo(() => {
      if (kbStore.loaded && !article()) {
        console.info("[kb] no article for", loc.pathname);
      }
    });
  }

  const [open, setOpen] = createSignal(false);
  let chipRef, popoverRef;

  const onKey = (e) => {
    if (e.key === "Escape" && open()) { setOpen(false); chipRef?.focus(); }
  };
  document.addEventListener("keydown", onKey);
  onCleanup(() => document.removeEventListener("keydown", onKey));

  const onClickOutside = (e) => {
    if (open() && popoverRef && !popoverRef.contains(e.target) && e.target !== chipRef) {
      setOpen(false);
    }
  };
  document.addEventListener("mousedown", onClickOutside);
  onCleanup(() => document.removeEventListener("mousedown", onClickOutside));

  return (
    <Show when={article()}>
      <div class="relative inline-block">
        <button
          ref={(el) => (chipRef = el)}
          onClick={() => setOpen((v) => !v)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen((v) => !v); }
          }}
          aria-expanded={open()}
          aria-label={`About this page: ${article()?.title}`}
          class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[13px] font-medium cursor-pointer
            border-brand-crimson/20 text-brand-crimson bg-white
            dark:border-brand-crimson/30 dark:text-brand-crimson-light dark:bg-transparent
            hover:bg-brand-crimson/5 dark:hover:bg-brand-crimson/10 transition-colors
            focus:outline-none focus:ring-2 focus:ring-brand-crimson/40"
        >
          <span aria-hidden="true">ⓘ</span> About this page
        </button>

        <Show when={open()}>
          {/* Desktop popover */}
          <div
            ref={(el) => { popoverRef = el; el?.focus(); }}
            tabIndex={-1}
            class="absolute left-0 top-full mt-2 z-50
              w-[min(400px,calc(100vw-2rem))] max-h-[60vh] overflow-y-auto
              bg-white dark:bg-[#1c1c2e] rounded-2xl shadow-xl border border-gray-100 dark:border-gray-700
              hidden sm:block
              focus:outline-none"
          >
            <div class="p-4">
              <p class="text-[15px] font-bold text-brand-ink dark:text-gray-50 mb-2">{article()?.title}</p>
              <p class="text-[14px] leading-[1.55] text-brand-ink/80 dark:text-gray-300">{article()?.short}</p>
              <div class="flex items-center justify-between mt-4 pt-3 border-t border-gray-100 dark:border-gray-700">
                <span class="text-[12px] text-gray-400">Esc to close</span>
                <A
                  href={`/help/${article()?.slug}`}
                  onClick={() => setOpen(false)}
                  class="text-[13px] font-semibold text-brand-crimson hover:underline"
                >
                  Read more in Knowledge base →
                </A>
              </div>
            </div>
          </div>

          {/* Mobile bottom sheet */}
          <div
            class="fixed inset-x-0 bottom-0 z-50 sm:hidden
              bg-white dark:bg-[#1c1c2e] rounded-t-2xl shadow-2xl border-t border-gray-200 dark:border-gray-700 p-4 pb-6"
          >
            <p class="text-[15px] font-bold text-brand-ink dark:text-gray-50 mb-2">{article()?.title}</p>
            <p class="text-[14px] leading-[1.55] text-brand-ink/80 dark:text-gray-300">{article()?.short}</p>
            <div class="flex items-center justify-between mt-4 pt-3 border-t border-gray-100 dark:border-gray-700">
              <span class="text-[12px] text-gray-400">Tap outside to close</span>
              <A
                href={`/help/${article()?.slug}`}
                onClick={() => setOpen(false)}
                class="text-[13px] font-semibold text-brand-crimson hover:underline"
              >
                Read more in Knowledge base →
              </A>
            </div>
          </div>
        </Show>
      </div>
    </Show>
  );
}
