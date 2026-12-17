import { createStore } from "solid-js/store";
import { createRoot, createSignal } from "solid-js";
import { api } from "../api/api";
import { currentUser } from "../stores/currentUser";
import { resolveArticle } from "./kbResolve";

export { resolveArticle };

// Knowledge base: the articles behind the "About this page" chip and the /help page.
// The text lives in the database (backend apps/kb). It is fetched once per session
// and kept here; an edit clears it so the next read fetches again.

const readAuth = () => {
  try {
    return JSON.parse(localStorage.getItem("auth") || "null");
  } catch {
    return null;
  }
};

// False only when /auth/me said KNOWLEDGE_BASE_ENABLED is off.
export const kbEnabled = () => currentUser.knowledge_base !== false;

// The role articles are matched against. A superuser counts as admin (brief 2c rule 1).
export const kbRole = () => {
  if (currentUser.loaded) return currentUser.isSuperuser ? "admin" : currentUser.role;
  const auth = readAuth();
  return auth?.isSuperuser === true ? "admin" : auth?.role ?? null;
};

export const kbIsAdmin = () => kbRole() === "admin";

// ─── Article store ────────────────────────────────────────────────────────────
const [_store, _set] = createRoot(() => createStore({ loaded: false, articles: [], error: null }));
export const kbStore = _store;

let _promise = null;
// One request per session; force = fetch again (after an edit). Never called
// without a signed-in session, so a public page (login, a payment link) cannot
// trigger a 401 and the logout that follows it.
export function fetchArticles(force = false) {
  if (!readAuth()?.token || !kbEnabled()) return Promise.resolve();
  if (_promise) return _promise;
  if (_store.loaded && !force) return Promise.resolve();
  // An admin edits every article, so the admin list also carries the ones written
  // for other roles and the unpublished ones. The chip still filters by role.
  const url = kbIsAdmin() ? "/kb/articles/?all=1" : "/kb/articles/";
  _promise = api(url)
    .then((res) => {
      const data = Array.isArray(res) ? res : res?.data ?? [];
      _set({ loaded: true, articles: Array.isArray(data) ? data : [], error: null });
    })
    .catch((err) => {
      // Keep whatever list is already on screen; only say that the fetch failed.
      _set({ loaded: true, error: err?.message || "The articles could not be loaded." });
    })
    .finally(() => {
      _promise = null;
    });
  return _promise;
}

// After an edit. The old list stays on screen until the new one arrives.
export const refetchArticles = () => fetchArticles(true);

// ─── The tab a TabbedPage is showing ──────────────────────────────────────────
// TabbedPage writes it; every chip reads it. Kept with its pathname so a value
// left by the page just closed is never applied to the next one.
const [_tab, _setTab] = createRoot(() => createSignal(null));
export function setActiveTab(pathname, key) {
  _setTab(key == null ? null : { pathname, key });
}
export function clearActiveTab(pathname) {
  if (_tab()?.pathname === pathname) _setTab(null);
}
export const activeTabKey = (pathname) => (_tab()?.pathname === pathname ? _tab().key : null);

// The article for the page on screen, for the signed-in role.
export function articleForLocation(pathname, search, clientDashboard = false) {
  if (!kbEnabled()) return null;
  return resolveArticle(pathname, search, kbRole(), kbStore.articles, {
    tabKey: activeTabKey(pathname),
    clientDashboard,
  });
}

// ─── One chip per page ────────────────────────────────────────────────────────
// A title can be drawn twice on a tabbed page (the hub's title and the tab's own),
// and some pages have no title at all. Every chip registers here: the first chip a
// page draws is the one shown, and the layout's fallback chip (top right of the
// content) shows only when the page drew none. So a page never has two chips, and
// a page with an article never has none.
const [_chips, _setChips] = createRoot(() => createSignal([]));
let _chipSeq = 0;
export function registerChip(fallback = false) {
  const id = ++_chipSeq;
  _setChips((list) => [...list, { id, fallback }]);
  return id;
}
export function unregisterChip(id) {
  _setChips((list) => list.filter((c) => c.id !== id));
}
// A page that is still loading (it has not drawn its title yet) holds the place
// of its chip, so the layout's corner chip does not appear and then jump.
export function holdChip() {
  const id = registerChip(false);
  return () => unregisterChip(id);
}
export function isShownChip(id) {
  const list = _chips();
  const onPage = list.filter((c) => !c.fallback);
  return (onPage.length ? onPage[0].id : list[0]?.id) === id;
}

// ─── Search (title + short + body, every word must match) ─────────────────────
export function searchArticles(query, articles) {
  const words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length || !articles?.length) return [];
  return articles.filter((a) => {
    const haystack = `${a.title} ${a.short} ${a.body}`.toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}

// ─── API helpers ──────────────────────────────────────────────────────────────
const unwrap = (res) => (res && typeof res === "object" && !Array.isArray(res) && "data" in res ? res.data : res);
const json = (method, body) => ({ method, body: JSON.stringify(body) });

export const patchArticle = (slug, payload) => api(`/kb/articles/${slug}/`, json("PATCH", payload)).then(unwrap);
export const createArticle = (payload) => api("/kb/articles/", json("POST", payload)).then(unwrap);
export const fetchRevisions = (slug) =>
  api(`/kb/articles/${slug}/revisions/`).then((res) => {
    const data = unwrap(res);
    return Array.isArray(data) ? data : [];
  });
export const restoreRevision = (slug, revisionId) =>
  api(`/kb/articles/${slug}/restore/`, json("POST", { revision: revisionId })).then(unwrap);
