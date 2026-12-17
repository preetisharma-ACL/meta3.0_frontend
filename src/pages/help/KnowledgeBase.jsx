import {
  createSignal, createEffect, createMemo, For, Show,
  onMount, onCleanup, batch,
} from "solid-js";
import { useParams, useNavigate } from "@solidjs/router";
import { currentUser, isAdmin } from "../../stores/currentUser";
import {
  kbStore, fetchArticles, bustArticleCache,
  patchArticle, createArticle, fetchRevisions, restoreRevision,
} from "../../services/kb";
import { marked } from "marked";
import DOMPurify from "dompurify";

// ── Constants ────────────────────────────────────────────────────────────────
const SECTIONS = [
  "Start here", "Home", "Inbox", "Performance", "Leads",
  "Campaigns", "Automation", "Clients", "Money", "Team", "Setup",
];
const ALL_ROLES = [
  "admin", "campaign_manager", "coordination", "accounts",
  "sales", "creative", "client", "client_staff",
];
const CLIENT_ROLES = new Set(["client", "client_staff"]);
const DEFAULT_STAFF_SLUG = "getting-around";
const DEFAULT_CLIENT_SLUG = "using-your-portal";

// ── Helpers ──────────────────────────────────────────────────────────────────
function fmtDate(dt) {
  if (!dt) return "—";
  return new Date(dt).toLocaleDateString("en-IN", {
    day: "numeric", month: "short", year: "numeric",
  });
}

function renderMd(text) {
  if (!text) return "";
  return DOMPurify.sanitize(marked.parse(text));
}

function highlight(text, q) {
  if (!q) return text;
  const words = q.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return text;
  const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(${words.map(esc).join("|")})`, "gi");
  return text.replace(
    pattern,
    "<mark class='bg-yellow-100 text-yellow-900 dark:bg-yellow-900/30 dark:text-yellow-200 rounded-sm px-0.5'>$1</mark>",
  );
}

function openPathOf(paths) {
  return (paths || []).find((p) => !p.split("?")[0].includes(":")) || null;
}

function wordCount(text) {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

// ── EditForm ─────────────────────────────────────────────────────────────────
function EditForm(props) {
  const a = props.article;
  const [title, setTitle] = createSignal(a?.title || "");
  const [short, setShort] = createSignal(a?.short || "");
  const [body, setBody] = createSignal(a?.body || "");
  const [pathsTxt, setPathsTxt] = createSignal((a?.paths || []).join("\n"));
  const [roleSet, setRoleSet] = createSignal(new Set(a?.roles || []));
  const [relatedList, setRelatedList] = createSignal(a?.related || []);
  const [section, setSection] = createSignal(a?.section || SECTIONS[0]);
  const [position, setPosition] = createSignal(a?.position ?? 0);
  const [published, setPublished] = createSignal(a?.is_published !== false);
  const [note, setNote] = createSignal("");
  const [preview, setPreview] = createSignal(false);
  const [saving, setSaving] = createSignal(false);
  const [err, setErr] = createSignal("");

  const toggleRole = (r) =>
    setRoleSet((prev) => {
      const s = new Set(prev);
      s.has(r) ? s.delete(r) : s.add(r);
      return s;
    });

  const toggleRelated = (slug) =>
    setRelatedList((prev) =>
      prev.includes(slug) ? prev.filter((x) => x !== slug) : [...prev, slug],
    );

  const handleSave = async () => {
    setSaving(true);
    setErr("");
    try {
      await props.onSave({
        title: title(),
        short: short(),
        body: body(),
        paths: pathsTxt().split("\n").map((s) => s.trim()).filter(Boolean),
        roles: [...roleSet()],
        related: relatedList(),
        section: section(),
        position: position(),
        is_published: published(),
        note: note() || undefined,
      });
    } catch (e) {
      setErr(e.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const shortWc = createMemo(() => wordCount(short()));
  const inp =
    "w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-[14px] bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-crimson/30";

  return (
    <div class="space-y-4">
      <div>
        <label class="block text-[13px] font-medium text-gray-600 dark:text-gray-400 mb-1">Title</label>
        <input class={inp} value={title()} onInput={(e) => setTitle(e.target.value)} />
      </div>

      <div>
        <div class="flex justify-between mb-1">
          <label class="text-[13px] font-medium text-gray-600 dark:text-gray-400">Short note (popover)</label>
          <span class={`text-[12px] font-medium ${shortWc() > 60 ? "text-amber-500" : "text-gray-400"}`}>
            {shortWc()} words
          </span>
        </div>
        <textarea class={`${inp} resize-none`} rows={3} value={short()} onInput={(e) => setShort(e.target.value)} />
      </div>

      <div>
        <div class="flex items-center justify-between mb-1">
          <label class="text-[13px] font-medium text-gray-600 dark:text-gray-400">Body (Markdown)</label>
          <button
            type="button"
            onClick={() => setPreview((p) => !p)}
            class="text-[12px] text-brand-crimson hover:underline"
          >
            {preview() ? "Edit" : "Preview"}
          </button>
        </div>
        <Show
          when={preview()}
          fallback={
            <textarea
              class={`${inp} font-mono text-[13px] resize-y`}
              rows={8}
              value={body()}
              onInput={(e) => setBody(e.target.value)}
            />
          }
        >
          <div
            class="border border-gray-200 dark:border-gray-700 rounded-lg p-3 prose dark:prose-invert prose-sm max-w-none min-h-[120px] text-[13px]"
            innerHTML={renderMd(body())}
          />
        </Show>
      </div>

      <div>
        <label class="block text-[13px] font-medium text-gray-600 dark:text-gray-400 mb-1">
          Pages it explains (one per line)
        </label>
        <textarea
          class={`${inp} font-mono text-[13px] resize-none`}
          rows={3}
          value={pathsTxt()}
          onInput={(e) => setPathsTxt(e.target.value)}
        />
      </div>

      <div>
        <label class="block text-[13px] font-medium text-gray-600 dark:text-gray-400 mb-2">Who can read it</label>
        <div class="flex flex-wrap gap-x-4 gap-y-1.5">
          <For each={ALL_ROLES}>
            {(r) => (
              <label class="flex items-center gap-1.5 text-[13px] text-gray-700 dark:text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={roleSet().has(r)}
                  onChange={() => toggleRole(r)}
                  class="rounded border-gray-300 text-brand-crimson focus:ring-brand-crimson/30"
                />
                {r.replace(/_/g, " ")}
              </label>
            )}
          </For>
        </div>
      </div>

      <div>
        <label class="block text-[13px] font-medium text-gray-600 dark:text-gray-400 mb-2">Related articles</label>
        <div class="max-h-40 overflow-y-auto border border-gray-200 dark:border-gray-700 rounded-lg p-2 space-y-0.5">
          <For each={props.allArticles.filter((x) => x.slug !== a?.slug)}>
            {(x) => (
              <label class="flex items-center gap-2 text-[13px] text-gray-700 dark:text-gray-300 cursor-pointer py-0.5">
                <input
                  type="checkbox"
                  checked={relatedList().includes(x.slug)}
                  onChange={() => toggleRelated(x.slug)}
                  class="rounded border-gray-300 text-brand-crimson focus:ring-brand-crimson/30"
                />
                {x.title}
              </label>
            )}
          </For>
        </div>
      </div>

      <div class="flex gap-4">
        <div class="flex-1">
          <label class="block text-[13px] font-medium text-gray-600 dark:text-gray-400 mb-1">Section</label>
          <select class={inp} value={section()} onChange={(e) => setSection(e.target.value)}>
            <For each={SECTIONS}>{(s) => <option value={s}>{s}</option>}</For>
          </select>
        </div>
        <div class="w-24">
          <label class="block text-[13px] font-medium text-gray-600 dark:text-gray-400 mb-1">Position</label>
          <input
            type="number"
            class={inp}
            value={position()}
            onInput={(e) => setPosition(Number(e.target.value))}
          />
        </div>
      </div>

      <div>
        <label class="block text-[13px] font-medium text-gray-600 dark:text-gray-400 mb-1">
          What changed (optional)
        </label>
        <input
          class={inp}
          value={note()}
          onInput={(e) => setNote(e.target.value)}
          placeholder="e.g. clarified the budget guard section"
        />
      </div>

      <div class="flex items-center gap-2">
        <input
          id="kb-pub"
          type="checkbox"
          checked={published()}
          onChange={(e) => setPublished(e.target.checked)}
          class="rounded border-gray-300 text-brand-crimson focus:ring-brand-crimson/30"
        />
        <label for="kb-pub" class="text-[13px] text-gray-700 dark:text-gray-300 cursor-pointer">
          Published
        </label>
      </div>

      <Show when={err()}>
        <p class="text-[13px] text-red-600 dark:text-red-400">{err()}</p>
      </Show>

      <div class="flex gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
        <button
          onClick={handleSave}
          disabled={saving()}
          class="px-4 py-2 rounded-lg bg-brand-crimson text-white text-[13px] font-semibold hover:bg-brand-crimson-dark disabled:opacity-50"
        >
          {saving() ? "Saving…" : "Save"}
        </button>
        <button
          onClick={props.onCancel}
          class="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-[13px] text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// ── History panel ─────────────────────────────────────────────────────────────
function HistoryPanel(props) {
  const [revs, setRevs] = createSignal([]);
  const [loading, setLoading] = createSignal(true);
  const [viewRev, setViewRev] = createSignal(null);
  const [restoring, setRestoring] = createSignal(null);

  onMount(async () => {
    try {
      const data = await fetchRevisions(props.slug);
      setRevs(data);
    } finally {
      setLoading(false);
    }
  });

  const doRestore = async (rev) => {
    if (!confirm(`Restore revision from ${fmtDate(rev.edited_at)}? A new revision will be created.`)) return;
    setRestoring(rev.id);
    try {
      await restoreRevision(props.slug, rev.id);
      await bustArticleCache();
      fetchArticles();
      props.onClose();
    } catch (e) {
      alert(e.message || "Restore failed");
    } finally {
      setRestoring(null);
    }
  };

  return (
    <div class="border-t border-gray-100 dark:border-gray-800 mt-6 pt-4">
      <div class="flex items-center justify-between mb-3">
        <h3 class="text-[14px] font-semibold text-gray-900 dark:text-white">Revision history</h3>
        <button onClick={props.onClose} class="text-[12px] text-gray-500 hover:text-gray-700 dark:hover:text-gray-300">
          Close history
        </button>
      </div>

      <Show when={loading()}>
        <p class="text-[13px] text-gray-400">Loading…</p>
      </Show>

      <Show when={!loading()}>
        <Show when={viewRev()}>
          {(rev) => (
            <div class="p-3 border border-gray-200 dark:border-gray-700 rounded-lg mb-3">
              <p class="text-[11px] text-gray-400 mb-2">
                {rev().note || "No note"} · {fmtDate(rev().edited_at)}
                {rev().edited_by && ` · ${rev().edited_by.first_name} ${rev().edited_by.last_name}`}
              </p>
              <h4 class="text-[14px] font-semibold mb-1 text-gray-900 dark:text-white">{rev().title}</h4>
              <p class="text-[13px] text-gray-600 dark:text-gray-400 italic mb-2">{rev().short}</p>
              <div
                class="text-[13px] prose dark:prose-invert prose-sm max-w-none"
                innerHTML={renderMd(rev().body)}
              />
              <button
                onClick={() => setViewRev(null)}
                class="mt-2 text-[12px] text-gray-500 hover:text-brand-crimson"
              >
                ← Back to list
              </button>
            </div>
          )}
        </Show>

        <Show when={!viewRev()}>
          <div class="space-y-0">
            <For each={revs()}>
              {(rev) => (
                <div class="flex items-center justify-between py-2.5 border-b border-gray-100 dark:border-gray-800 last:border-0">
                  <div>
                    <p class="text-[13px] text-gray-700 dark:text-gray-300">
                      {rev.note || <span class="text-gray-400">—</span>}
                    </p>
                    <p class="text-[11px] text-gray-400 mt-0.5">
                      {fmtDate(rev.edited_at)}
                      {rev.edited_by ? ` · ${rev.edited_by.first_name} ${rev.edited_by.last_name}` : ""}
                    </p>
                  </div>
                  <div class="flex gap-3 flex-shrink-0 ml-4">
                    <button
                      onClick={() => setViewRev(rev)}
                      class="text-[12px] text-gray-500 hover:text-brand-crimson"
                    >
                      View
                    </button>
                    <button
                      onClick={() => doRestore(rev)}
                      disabled={!!restoring()}
                      class="text-[12px] text-brand-crimson hover:underline disabled:opacity-40"
                    >
                      {restoring() === rev.id ? "…" : "Restore"}
                    </button>
                  </div>
                </div>
              )}
            </For>
            <Show when={!revs().length}>
              <p class="text-[13px] text-gray-400">No revisions yet.</p>
            </Show>
          </div>
        </Show>
      </Show>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function KnowledgeBase() {
  const params = useParams();
  const navigate = useNavigate();

  const [query, setQuery] = createSignal("");
  const [editing, setEditing] = createSignal(false);
  const [creating, setCreating] = createSignal(false);
  const [showHistory, setShowHistory] = createSignal(false);

  onMount(() => fetchArticles());

  const articles = createMemo(() => kbStore.articles || []);
  const role = () => currentUser.role || "client";

  const defaultSlug = createMemo(() =>
    CLIENT_ROLES.has(role()) ? DEFAULT_CLIENT_SLUG : DEFAULT_STAFF_SLUG,
  );

  const activeSlug = createMemo(() => params.slug || defaultSlug());

  const activeArticle = createMemo(
    () => articles().find((a) => a.slug === activeSlug()) || articles()[0] || null,
  );

  // ── Article list ─────────────────────────────────────────────────────────
  const filteredSections = createMemo(() => {
    const q = query().trim().toLowerCase();
    if (!q) {
      return SECTIONS.map((s) => ({
        section: s,
        items: articles()
          .filter((a) => a.section === s)
          .sort((a, b) => a.position - b.position),
      })).filter((g) => g.items.length > 0);
    }
    const words = q.split(/\s+/).filter(Boolean);
    const matches = articles().filter((a) => {
      const text = `${a.title} ${a.short} ${a.body}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
    return [
      {
        section: `${matches.length} result${matches.length !== 1 ? "s" : ""}`,
        items: matches,
      },
    ];
  });

  // ── Navigate ─────────────────────────────────────────────────────────────
  const goTo = (slug) => {
    batch(() => {
      setEditing(false);
      setCreating(false);
      setShowHistory(false);
    });
    navigate(`/help/${slug}`);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      const first = filteredSections()[0]?.items[0];
      if (first) goTo(first.slug);
    }
  };

  // ── Admin: save ───────────────────────────────────────────────────────────
  const handleSave = async (payload) => {
    if (creating()) {
      const slug = payload.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      await createArticle({ ...payload, slug });
    } else {
      await patchArticle(activeArticle().slug, payload);
    }
    await bustArticleCache();
    fetchArticles();
    batch(() => {
      setEditing(false);
      setCreating(false);
      setShowHistory(false);
    });
  };

  // ── Rendered body HTML ────────────────────────────────────────────────────
  const bodyHtml = createMemo(() => renderMd(activeArticle()?.body || ""));

  const updatedBy = createMemo(() => {
    const ub = activeArticle()?.updated_by;
    if (!ub) return "";
    return `${ub.first_name || ""} ${ub.last_name || ""}`.trim();
  });

  const openPath = createMemo(() => openPathOf(activeArticle()?.paths));

  // ── Related article titles ────────────────────────────────────────────────
  const relatedArticles = createMemo(() =>
    (activeArticle()?.related || [])
      .map((slug) => articles().find((a) => a.slug === slug))
      .filter(Boolean),
  );

  return (
    <div class="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      {/* Page header */}
      <div class="mb-5">
        <p class="text-[11px] uppercase tracking-widest font-semibold text-gray-400 dark:text-gray-500 mb-0.5">
          Help
        </p>
        <h1 class="text-2xl font-bold text-gray-900 dark:text-white leading-tight mb-3">
          Knowledge base
        </h1>
        <input
          type="search"
          placeholder="Search articles…"
          class="w-full max-w-sm border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-[14px] bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-crimson/30"
          value={query()}
          onInput={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
        />
      </div>

      <Show when={kbStore.error}>
        <p class="text-[13px] text-red-600 dark:text-red-400 mb-4">
          Could not load articles. {kbStore.error}
        </p>
      </Show>

      {/* Two-column layout */}
      <div class="flex gap-6 items-start">
        {/* Left: article list (desktop) */}
        <div class="w-56 flex-shrink-0 hidden sm:block">
          <div class="space-y-4">
            <For each={filteredSections()}>
              {(group) => (
                <div>
                  <p class="text-[11px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500 px-2 mb-1">
                    {group.section}
                  </p>
                  <div class="space-y-0.5">
                    <For each={group.items}>
                      {(a) => (
                        <button
                          onClick={() => goTo(a.slug)}
                          class={`w-full text-left px-2.5 py-1.5 rounded-lg text-[13px] leading-snug transition-colors ${
                            activeSlug() === a.slug
                              ? "bg-brand-crimson-tint text-brand-crimson font-medium"
                              : "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
                          }`}
                          innerHTML={highlight(a.title, query())}
                        />
                      )}
                    </For>
                  </div>
                </div>
              )}
            </For>

            <Show when={isAdmin()}>
              <button
                onClick={() => {
                  setCreating(true);
                  setEditing(true);
                  setShowHistory(false);
                }}
                class="w-full text-left px-2.5 py-1.5 rounded-lg text-[13px] text-brand-crimson hover:bg-brand-crimson-tint border border-dashed border-brand-crimson/30"
              >
                + New article
              </button>
            </Show>
          </div>
        </div>

        {/* Right: article / edit form */}
        <div class="flex-1 min-w-0">
          <Show when={!kbStore.loaded}>
            <p class="text-[13px] text-gray-400">Loading…</p>
          </Show>

          <Show when={kbStore.loaded && !activeArticle()}>
            <p class="text-[13px] text-gray-400">No article found.</p>
          </Show>

          <Show when={kbStore.loaded && activeArticle()}>
            {(article) => (
              <>
                {/* Article view */}
                <Show when={!editing()}>
                  <div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 p-5 sm:p-6">
                    {/* Title + admin buttons */}
                    <div class="flex items-start justify-between gap-3 mb-1">
                      <h2 class="text-[18px] font-bold text-gray-900 dark:text-white leading-tight">
                        {article().title}
                      </h2>
                      <Show when={isAdmin()}>
                        <div class="flex gap-3 flex-shrink-0">
                          <button
                            onClick={() => {
                              setEditing(true);
                              setCreating(false);
                              setShowHistory(false);
                            }}
                            class="text-[12px] text-brand-crimson hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => setShowHistory((h) => !h)}
                            class={`text-[12px] hover:underline ${
                              showHistory()
                                ? "text-brand-crimson"
                                : "text-gray-500 dark:text-gray-400"
                            }`}
                          >
                            History
                          </button>
                        </div>
                      </Show>
                    </div>

                    {/* Meta line */}
                    <p class="text-[12px] text-gray-400 mb-4">
                      {article().section}
                      <Show when={article().updated_at}>
                        {" · Updated "}
                        {fmtDate(article().updated_at)}
                        <Show when={updatedBy()}>
                          {" by "}
                          {updatedBy()}
                        </Show>
                      </Show>
                    </p>

                    {/* Short note with crimson left rule */}
                    <div class="border-l-[3px] border-brand-crimson pl-4 mb-5">
                      <p class="text-[14px] leading-[1.6] text-gray-700 dark:text-gray-300">
                        {article().short}
                      </p>
                    </div>

                    {/* Body */}
                    <Show when={article().body}>
                      <div
                        class="text-[14px] leading-[1.6] text-gray-700 dark:text-gray-300 prose dark:prose-invert prose-sm max-w-none mb-5 [&_a]:text-brand-crimson [&_a]:underline [&_a:hover]:text-brand-crimson-dark"
                        innerHTML={bodyHtml()}
                        onClick={(e) => {
                          const link = e.target.closest("a");
                          if (link) {
                            const href = link.getAttribute("href");
                            if (href?.startsWith("/")) {
                              e.preventDefault();
                              navigate(href);
                            }
                          }
                        }}
                      />
                    </Show>

                    {/* Related */}
                    <Show when={relatedArticles().length > 0}>
                      <div class="mb-5">
                        <p class="text-[11px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500 mb-2">
                          Related
                        </p>
                        <div class="flex flex-wrap gap-x-4 gap-y-1">
                          <For each={relatedArticles()}>
                            {(rel) => (
                              <button
                                onClick={() => goTo(rel.slug)}
                                class="text-[13px] text-brand-crimson hover:underline"
                              >
                                {rel.title}
                              </button>
                            )}
                          </For>
                        </div>
                      </div>
                    </Show>

                    {/* Open page button */}
                    <Show when={openPath()}>
                      {(path) => (
                        <button
                          onClick={() => navigate(path())}
                          class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-crimson text-white text-[13px] font-semibold hover:bg-brand-crimson-dark transition-colors"
                        >
                          Open this page →
                        </button>
                      )}
                    </Show>

                    {/* History panel */}
                    <Show when={showHistory()}>
                      <HistoryPanel
                        slug={article().slug}
                        onClose={() => setShowHistory(false)}
                      />
                    </Show>
                  </div>
                </Show>

                {/* Edit form */}
                <Show when={editing()}>
                  <div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 p-5 sm:p-6">
                    <h2 class="text-[16px] font-bold text-gray-900 dark:text-white mb-4">
                      {creating() ? "New article" : `Edit: ${article().title}`}
                    </h2>
                    <EditForm
                      article={creating() ? null : article()}
                      allArticles={articles()}
                      onSave={handleSave}
                      onCancel={() => {
                        setEditing(false);
                        setCreating(false);
                      }}
                    />
                  </div>
                </Show>
              </>
            )}
          </Show>
        </div>
      </div>
    </div>
  );
}
