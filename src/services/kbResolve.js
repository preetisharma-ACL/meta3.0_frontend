// Which article explains a page (knowledge base brief, 2c). Pure: no imports, so
// scripts/verify-kb.mjs runs the same code the chip does.
//
// pathname: "/automation"; search: "?section=rules", "section=rules" or "";
// role: "admin"; articles: the article list.
// opts.tabKey: the tab a TabbedPage is showing. It stands in for the URL's section,
// so a page opened without ?section= gets its first visible tab's article.
// opts.clientDashboard: true on the client dashboard route (/:client-nomen-name).
// The pattern "/:client" stands for that route alone, so it is matched only there
// and never on some other one-segment page that happens to have no article.
//
// 1. Only articles this role may read (and that are published).
// 2. An exact path with a matching ?section= wins.
// 3. Then the exact path without a section.
// 4. Then a pattern (/campaign/:id; ":x" is one segment).
// 5. Ties: the lowest position.
export function resolveArticle(pathname, search, role, articles, opts = {}) {
  if (!pathname || !role || !articles?.length) return null;

  let section = opts.tabKey ?? null;
  if (section == null) {
    section = new URLSearchParams(String(search || "").replace(/^\?/, "")).get("section");
  }

  const withSection = [];
  const exact = [];
  const pattern = [];

  for (const art of articles) {
    if (art.is_published === false || !art.roles?.includes(role)) continue;
    for (const raw of art.paths || []) {
      const [path, query] = raw.split("?");
      if (query != null) {
        if (section != null && path === pathname && new URLSearchParams(query).get("section") === section) {
          withSection.push(art);
        }
      } else if (path.includes(":")) {
        const want = path.split("/");
        const have = pathname.split("/");
        const anyOneSegment = want.length === 2 && want[1].startsWith(":");
        if (anyOneSegment && !opts.clientDashboard) continue;
        if (want.length === have.length && want.every((seg, i) => (seg.startsWith(":") ? have[i] !== "" : seg === have[i]))) {
          pattern.push(art);
        }
      } else if (path === pathname) {
        exact.push(art);
      }
    }
  }

  for (const group of [withSection, exact, pattern]) {
    if (group.length) return group.reduce((a, b) => ((a.position ?? 999) <= (b.position ?? 999) ? a : b));
  }
  return null;
}
