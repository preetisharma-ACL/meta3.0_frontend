import { createSignal, onCleanup, onMount } from "solid-js";

// Watches which section the person has scrolled to, so the step rail lights up.
// Pass the list of section keys; put id={`meta-${key}`} on each section's wrapper.
export default function useActiveSection(keys) {
  const [active, setActive] = createSignal(keys[0] || null);
  let io;
  onMount(() => {
    const seen = new Map();
    io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => seen.set(e.target.id, e.intersectionRatio));
        let best = null, bestR = 0;
        for (const [id, r] of seen) if (r > bestR) { best = id; bestR = r; }
        if (best) setActive(best.replace(/^meta-/, ""));
      },
      { rootMargin: "-80px 0px -60% 0px", threshold: [0, 0.15, 0.4, 0.75, 1] },
    );
    keys.forEach((k) => { const el = document.getElementById(`meta-${k}`); if (el) io.observe(el); });
  });
  onCleanup(() => io?.disconnect());
  const goTo = (k) => {
    const el = document.getElementById(`meta-${k}`); if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 72;
    window.scrollTo({ top, behavior: "smooth" });
  };
  return { active, goTo };
}
