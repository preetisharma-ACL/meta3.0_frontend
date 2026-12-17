import { createStore } from "solid-js/store";
import { createRoot } from "solid-js";
import { api } from "../api/api";

// ─── Article store ────────────────────────────────────────────────────────────
// fetchArticles() fires once per session; subsequent calls return the same promise.
const [_store, _set] = createRoot(() => createStore({ loaded: false, articles: [], error: null }));
export const kbStore = _store;

let _promise = null;
export function fetchArticles() {
  if (_store.loaded || _promise) return _promise;
  _promise = api("/kb/articles/")
    .then((res) => {
      const data = Array.isArray(res) ? res : res?.data ?? [];
      _set({ loaded: true, articles: data, error: null });
    })
    .catch((err) => {
      _set({ loaded: true, articles: [], error: err });
      _promise = null;
    });
  return _promise;
}

export function bustArticleCache() {
  _promise = null;
  _set({ loaded: false, articles: [], error: null });
}

// ─── Resolver — §2c matching ──────────────────────────────────────────────────
// pathname: e.g. "/automation"
// search:   e.g. "?section=rules" or "section=rules" or ""
// role:     e.g. "admin"
// articles: array from kbStore
export function resolveArticle(pathname, search, role, articles) {
  if (!pathname || !role || !articles?.length) return null;

  let sectionParam = null;
  const sStr = (search || "").replace(/^\?/, "");
  for (const p of sStr.split("&")) {
    if (p.startsWith("section=")) { sectionParam = p.slice(8); break; }
  }

  const eligible = articles.filter((a) => a.is_published && a.roles?.includes(role));

  const exactWithSection = [];
  const exactNoSection = [];
  const patternMatches = [];

  for (const art of eligible) {
    for (const rawPath of (art.paths || [])) {
      if (rawPath.includes("?")) {
        const [pp, pq] = rawPath.split("?");
        if (pp === pathname && pq === `section=${sectionParam}`) {
          exactWithSection.push(art);
        }
      } else if (rawPath.includes(":")) {
        const regex = new RegExp(
          "^" + rawPath.replace(/:[^/]+/g, "[^/]+") + "$"
        );
        if (regex.test(pathname)) patternMatches.push(art);
      } else {
        if (rawPath === pathname) exactNoSection.push(art);
      }
    }
  }

  for (const group of [exactWithSection, exactNoSection, patternMatches]) {
    if (group.length) return group.reduce((a, b) => (a.position <= b.position ? a : b));
  }
  return null;
}

// ─── Search ───────────────────────────────────────────────────────────────────
export function searchArticles(query, articles) {
  if (!query || !articles?.length) return [];
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return articles.filter((a) => {
    const haystack = `${a.title} ${a.short} ${a.body}`.toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}

// ─── API write helpers ────────────────────────────────────────────────────────
export function patchArticle(slug, payload) {
  return api(`/kb/articles/${slug}/`, { method: "PATCH", body: JSON.stringify(payload) });
}

export function createArticle(payload) {
  return api("/kb/articles/", { method: "POST", body: JSON.stringify(payload) });
}

export function fetchRevisions(slug) {
  return api(`/kb/articles/${slug}/revisions/`);
}

export function restoreRevision(slug, revisionId) {
  return api(`/kb/articles/${slug}/restore/`, { method: "POST", body: JSON.stringify({ revision: revisionId }) });
}
