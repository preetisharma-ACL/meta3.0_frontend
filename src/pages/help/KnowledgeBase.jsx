import { batch, createEffect, createMemo, createSignal, For, on, onMount, Show } from "solid-js";
import { A, useNavigate, useParams } from "@solidjs/router";
import { marked } from "marked";
import DOMPurify from "dompurify";
import AboutChip from "../../components/kb/AboutChip";
import {
  createArticle,
  fetchArticles,
  fetchRevisions,
  kbIsAdmin,
  kbRole,
  kbStore,
  patchArticle,
  refetchArticles,
  restoreRevision,
  searchArticles,
} from "../../services/kb";

// The Knowledge base page (/help and /help/:slug): the section list, one article,
// search, and for admins the editing, the history and "New article".

const SECTIONS = [
  "Start here", "Home", "Inbox", "Performance", "Leads",
  "Campaigns", "Automation", "Clients", "Money", "Team", "Setup",
];
const ROLES = [
  ["admin", "Admin"],
  ["campaign_manager", "Campaign manager"],
  ["coordination", "Coordination"],
  ["accounts", "Accounts"],
  ["sales", "Sales"],
  ["creative", "Creative"],
  ["client", "Client"],
  ["client_staff", "Client sales staff"],
];
const CLIENT_ROLES = new Set(["client", "client_staff"]);
const DEFAULT_STAFF_SLUG = "getting-around";
const DEFAULT_CLIENT_SLUG = "using-your-portal";

// Only what an article needs: headings, paragraphs, lists, bold, italics, links, inline code.
const MD_TAGS = ["h1", "h2", "h3", "h4", "p", "ul", "ol", "li", "strong", "b", "em", "i", "a", "code", "br", "blockquote", "hr"];
const MD_CLASS =
  "text-[14px] leading-[1.65] text-brand-ink/90 dark:text-gray-300 " +
  "[&_h1]:text-[18px] [&_h1]:font-bold [&_h1]:mt-5 [&_h1]:mb-2 [&_h2]:text-[16px] [&_h2]:font-bold [&_h2]:mt-5 [&_h2]:mb-2 " +
  "[&_h3]:text-[15px] [&_h3]:font-semibold [&_h3]:mt-4 [&_h3]:mb-1.5 [&_h4]:font-semibold [&_h4]:mt-3 [&_h4]:mb-1 " +
  "[&_h1]:text-brand-ink [&_h2]:text-brand-ink [&_h3]:text-brand-ink dark:[&_h1]:text-gray-50 dark:[&_h2]:text-gray-50 dark:[&_h3]:text-gray-50 " +
  "[&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-3 [&_li]:mb-1 " +
  "[&_strong]:font-semibold [&_strong]:text-brand-ink dark:[&_strong]:text-gray-100 " +
  "[&_a]:text-brand-crimson dark:[&_a]:text-brand-crimson-light [&_a]:underline " +
  "[&_code]:rounded [&_code]:bg-gray-50 dark:[&_code]:bg-[#1a2036] [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[13px] " +
  "[&_blockquote]:border-l-2 [&_blockquote]:border-brand-line [&_blockquote]:pl-3 [&_hr]:my-4 [&_hr]:border-brand-line dark:[&_hr]:border-[#232a42]";

const renderMd = (text) =>
  text ? DOMPurify.sanitize(marked.parse(String(text)), { ALLOWED_TAGS: MD_TAGS, ALLOWED_ATTR: ["href", "title"] }) : "";

const escapeHtml = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// The title with the searched words marked. Escaped first: this goes in as HTML.
function highlight(text, query) {
  const safe = escapeHtml(text);
  const words = String(query || "").trim().split(/\s+/).filter(Boolean).map(escapeHtml);
  if (!words.length) return safe;
  const pattern = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return safe.replace(pattern, '<mark class="rounded-sm bg-brand-crimson-tint px-0.5 text-brand-crimson dark:bg-[#3a1620] dark:text-brand-crimson-light">$1</mark>');
}

function fmtDate(dt) {
  if (!dt) return "";
  const d = new Date(dt);
  if (d.toDateString() === new Date().toDateString()) return "today";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
const fmtWhen = (dt) =>
  dt ? new Date(dt).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";
const personName = (p) => (p ? `${p.first_name || ""} ${p.last_name || ""}`.trim() : "");
const wordCount = (text) => (String(text || "").trim() ? String(text).trim().split(/\s+/).length : 0);
const slugify = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
// The first page the article explains that can be opened as it is (no :param in it).
const openPathOf = (paths) => (paths || []).find((p) => !p.split("?")[0].includes(":")) || null;

const CARD = "rounded-[18px] border border-brand-line dark:border-[#232a42] bg-white dark:bg-[#121729] shadow-[0_1px_2px_rgba(20,24,38,0.04)]";
const INPUT =
  "w-full rounded-lg border border-brand-line dark:border-[#232a42] bg-white dark:bg-[#0a0d18] px-3 py-2 text-[14px] text-brand-ink dark:text-gray-100 " +
  "placeholder:text-brand-grey focus:outline-none focus:ring-2 focus:ring-brand-crimson/30";
const LABEL = "block text-[13px] font-semibold text-brand-mute dark:text-gray-400 mb-1";
const LINK = "text-[13px] font-semibold text-brand-crimson dark:text-brand-crimson-light hover:underline";
const CHECK = "rounded border-brand-line text-brand-crimson focus:ring-brand-crimson/30";

// ── Edit form (also "New article") ───────────────────────────────────────────
function EditForm(props) {
  const a = props.article; // null when creating
  const [title, setTitle] = createSignal(a?.title || "");
  const [slug, setSlug] = createSignal("");
  const [short, setShort] = createSignal(a?.short || "");
  const [body, setBody] = createSignal(a?.body || "");
  const [pathsTxt, setPathsTxt] = createSignal((a?.paths || []).join("\n"));
  const [roles, setRoles] = createSignal(a?.roles || ["admin"]);
  const [related, setRelated] = createSignal(a?.related || []);
  const [section, setSection] = createSignal(a?.section || SECTIONS[0]);
  const [published, setPublished] = createSignal(a ? a.is_published !== false : true);
  const [note, setNote] = createSignal("");
  const [preview, setPreview] = createSignal(false);
  const [saving, setSaving] = createSignal(false);
  const [err, setErr] = createSignal("");

  const toggleIn = (setter) => (value) => setter((list) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]));
  const toggleRole = toggleIn(setRoles);
  const toggleRelated = toggleIn(setRelated);
  const words = createMemo(() => wordCount(short()));

  const save = async () => {
    setErr("");
    if (!title().trim()) return setErr("Give the article a title.");
    if (!short().trim()) return setErr("Write the short note. It is what the chip shows.");
    if (short().length > 600) return setErr("The short note is over 600 characters. Move the detail to the body.");
    if (!roles().length) return setErr("Tick at least one role that can read it.");
    const payload = {
      title: title().trim(),
      short: short().trim(),
      body: body(),
      paths: pathsTxt().split("\n").map((s) => s.trim()).filter(Boolean),
      roles: roles(),
      related: related(),
      is_published: published(),
      note: note().trim(),
    };
    if (!a) {
      payload.slug = slugify(slug() || title());
      payload.section = section();
      if (!payload.slug) return setErr("The article needs a short name for its address.");
    }
    setSaving(true);
    try {
      await props.onSave(payload);
    } catch (e) {
      const fields = e?.data?.errors || e?.data?.error?.fields || e?.fields;
      setErr(
        fields && typeof fields === "object"
          ? Object.entries(fields).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(" ") : v}`).join(" ")
          : e?.message || "The article could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div class="space-y-4">
      <div>
        <label class={LABEL} for="kb-title">Title</label>
        <input id="kb-title" class={INPUT} maxLength={120} value={title()} onInput={(e) => setTitle(e.target.value)} />
      </div>

      <Show when={!a}>
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class={LABEL} for="kb-slug">Address (/help/…)</label>
            <input id="kb-slug" class={INPUT} placeholder={slugify(title()) || "made from the title"} value={slug()} onInput={(e) => setSlug(e.target.value)} />
          </div>
          <div>
            <label class={LABEL} for="kb-section">Section</label>
            <select id="kb-section" class={INPUT} value={section()} onChange={(e) => setSection(e.target.value)}>
              <For each={SECTIONS}>{(s) => <option value={s}>{s}</option>}</For>
            </select>
          </div>
        </div>
      </Show>

      <div>
        <div class="flex items-baseline justify-between">
          <label class={LABEL} for="kb-short">Short note (what the chip shows)</label>
          <span class={`text-[13px] font-semibold ${words() > 60 ? "text-status-amber" : "text-brand-mute dark:text-gray-400"}`}>
            {words()} {words() === 1 ? "word" : "words"}
            <Show when={words() > 60}> · keep it under 60</Show>
          </span>
        </div>
        <textarea id="kb-short" class={`${INPUT} resize-y`} rows={3} value={short()} onInput={(e) => setShort(e.target.value)} />
      </div>

      <div>
        <div class="flex items-baseline justify-between">
          <label class={LABEL} for="kb-body">Body (Markdown)</label>
          <button type="button" class={LINK} onClick={() => setPreview((p) => !p)}>
            {preview() ? "Back to editing" : "Preview"}
          </button>
        </div>
        <Show
          when={preview()}
          fallback={
            <textarea id="kb-body" class={`${INPUT} resize-y font-mono text-[13px]`} rows={12} value={body()} onInput={(e) => setBody(e.target.value)} />
          }
        >
          <div class={`min-h-[140px] rounded-lg border border-brand-line dark:border-[#232a42] p-3 ${MD_CLASS}`} innerHTML={renderMd(body())} />
        </Show>
      </div>

      <div>
        <span class={LABEL}>Related articles</span>
        <div class="max-h-44 overflow-y-auto rounded-lg border border-brand-line dark:border-[#232a42] p-2">
          <For each={props.allArticles.filter((x) => x.slug !== a?.slug)}>
            {(x) => (
              <label class="flex cursor-pointer items-center gap-2 py-0.5 text-[13px] text-brand-ink dark:text-gray-300">
                <input type="checkbox" class={CHECK} checked={related().includes(x.slug)} onChange={() => toggleRelated(x.slug)} />
                {x.title}
              </label>
            )}
          </For>
        </div>
      </div>

      <div>
        <span class={LABEL}>Who can read it</span>
        <div class="flex flex-wrap gap-x-5 gap-y-1.5">
          <For each={ROLES}>
            {([key, label]) => (
              <label class="flex cursor-pointer items-center gap-1.5 text-[13px] text-brand-ink dark:text-gray-300">
                <input type="checkbox" class={CHECK} checked={roles().includes(key)} onChange={() => toggleRole(key)} />
                {label}
              </label>
            )}
          </For>
        </div>
      </div>

      <div>
        <label class={LABEL} for="kb-paths">Pages it explains (one per line, for example /campaigns or /automation?section=rules)</label>
        <textarea id="kb-paths" class={`${INPUT} resize-y font-mono text-[13px]`} rows={3} value={pathsTxt()} onInput={(e) => setPathsTxt(e.target.value)} />
      </div>

      <label class="flex cursor-pointer items-center gap-2 text-[13px] text-brand-ink dark:text-gray-300">
        <input type="checkbox" class={CHECK} checked={published()} onChange={(e) => setPublished(e.target.checked)} />
        Published (untick to hide it from everyone but admins)
      </label>

      <div>
        <label class={LABEL} for="kb-note">What changed</label>
        <input id="kb-note" class={INPUT} maxLength={200} placeholder="A few words for the history" value={note()} onInput={(e) => setNote(e.target.value)} />
      </div>

      <Show when={err()}>
        <p role="alert" class="text-[13px] font-medium text-brand-crimson dark:text-brand-crimson-light">{err()}</p>
      </Show>

      <div class="flex gap-2 border-t border-brand-line dark:border-[#232a42] pt-4">
        <button
          type="button"
          onClick={save}
          disabled={saving()}
          class="rounded-lg bg-brand-crimson px-4 py-2 text-[13px] font-semibold text-white hover:bg-brand-crimson-dark disabled:opacity-50"
        >
          {saving() ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          onClick={props.onCancel}
          class="rounded-lg border border-brand-line dark:border-[#232a42] px-4 py-2 text-[13px] font-semibold text-brand-ink dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-[#1a2036]"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// ── History (admin): the revisions, newest first ─────────────────────────────
function HistoryPanel(props) {
  const [revs, setRevs] = createSignal([]);
  const [state, setState] = createSignal("loading"); // loading | ready | error
  const [viewing, setViewing] = createSignal(null);
  const [restoring, setRestoring] = createSignal(null);
  const [err, setErr] = createSignal("");

  onMount(async () => {
    try {
      const list = await fetchRevisions(props.slug);
      setRevs([...list].sort((x, y) => new Date(y.edited_at) - new Date(x.edited_at)));
      setState("ready");
    } catch (e) {
      setErr(e?.message || "The history could not be loaded.");
      setState("error");
    }
  });

  const restore = async (rev) => {
    if (!window.confirm(`Restore the version of ${fmtWhen(rev.edited_at)}? The current text is kept in the history.`)) return;
    setRestoring(rev.id);
    setErr("");
    try {
      await restoreRevision(props.slug, rev.id);
      await props.onRestored();
    } catch (e) {
      setErr(e?.message || "That version could not be restored.");
    } finally {
      setRestoring(null);
    }
  };

  return (
    <div class="mt-6 border-t border-brand-line dark:border-[#232a42] pt-4">
      <div class="mb-2 flex items-center justify-between">
        <h3 class="text-[14px] font-bold text-brand-ink dark:text-gray-50">History</h3>
        <button type="button" class={LINK} onClick={props.onClose}>Close history</button>
      </div>
      <Show when={err()}>
        <p role="alert" class="mb-2 text-[13px] font-medium text-brand-crimson dark:text-brand-crimson-light">{err()}</p>
      </Show>
      <Show when={state() === "loading"}>
        <p class="text-[13px] text-brand-mute dark:text-gray-400">Loading…</p>
      </Show>
      <Show when={state() === "ready"}>
        <Show
          when={viewing()}
          fallback={
            <Show when={revs().length} fallback={<p class="text-[13px] text-brand-mute dark:text-gray-400">No earlier versions.</p>}>
              <ul>
                <For each={revs()}>
                  {(rev) => (
                    <li class="flex items-center justify-between gap-4 border-b border-brand-line/70 dark:border-[#232a42] py-2.5 last:border-0">
                      <div class="min-w-0">
                        <p class="text-[13px] text-brand-ink dark:text-gray-200">{rev.note || "No note"}</p>
                        <p class="text-[13px] text-brand-mute dark:text-gray-400">
                          {fmtWhen(rev.edited_at)}
                          <Show when={personName(rev.edited_by)}> · {personName(rev.edited_by)}</Show>
                        </p>
                      </div>
                      <div class="flex flex-shrink-0 gap-4">
                        <button type="button" class={LINK} onClick={() => setViewing(rev)}>View</button>
                        <button type="button" class={`${LINK} disabled:opacity-40`} disabled={restoring() != null} onClick={() => restore(rev)}>
                          {restoring() === rev.id ? "Restoring…" : "Restore"}
                        </button>
                      </div>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
          }
        >
          {(rev) => (
            <div class="rounded-lg border border-brand-line dark:border-[#232a42] p-4">
              <p class="mb-2 text-[13px] text-brand-mute dark:text-gray-400">
                {fmtWhen(rev().edited_at)}
                <Show when={personName(rev().edited_by)}> · {personName(rev().edited_by)}</Show>
                {" · "}{rev().note || "No note"}
              </p>
              <h4 class="mb-2 text-[15px] font-bold text-brand-ink dark:text-gray-50">{rev().title}</h4>
              <p class="mb-3 border-l-[3px] border-brand-crimson pl-3 text-[14px] leading-[1.6] text-brand-ink/90 dark:text-gray-300">{rev().short}</p>
              <div class={MD_CLASS} innerHTML={renderMd(rev().body)} />
              <button type="button" class={`${LINK} mt-2`} onClick={() => setViewing(null)}>← Back to the list</button>
            </div>
          )}
        </Show>
      </Show>
    </div>
  );
}

// ── The page ─────────────────────────────────────────────────────────────────
export default function KnowledgeBase() {
  const params = useParams();
  const navigate = useNavigate();

  const [query, setQuery] = createSignal("");
  const [mode, setMode] = createSignal("read"); // read | edit | new
  const [showHistory, setShowHistory] = createSignal(false);
  const [listOpen, setListOpen] = createSignal(false); // phones: the article list is folded away

  onMount(() => fetchArticles());

  const role = () => kbRole();
  const isAdmin = () => kbIsAdmin();
  // An admin's list also carries articles written for other roles, and hidden ones.
  const articles = createMemo(() => kbStore.articles || []);
  const defaultSlug = () => (CLIENT_ROLES.has(role()) ? DEFAULT_CLIENT_SLUG : DEFAULT_STAFF_SLUG);
  const bySlug = (slug) => articles().find((a) => a.slug === slug);
  const active = createMemo(() => bySlug(params.slug) || bySlug(defaultSlug()) || articles()[0] || null);

  // Opening another article leaves editing and the history.
  createEffect(on(() => params.slug, () => batch(() => { setMode("read"); setShowHistory(false); setListOpen(false); }), { defer: true }));

  const searching = () => query().trim().length > 0;
  const matches = createMemo(() => searchArticles(query(), articles()));
  const groups = createMemo(() =>
    SECTIONS.map((section) => ({
      section,
      items: articles().filter((a) => a.section === section).sort((x, y) => (x.position ?? 0) - (y.position ?? 0)),
    })).filter((g) => g.items.length),
  );

  const onSearchKey = (e) => {
    if (e.key === "Enter" && matches()[0]) navigate(`/help/${matches()[0].slug}`);
  };

  const save = async (payload) => {
    if (mode() === "new") {
      const made = await createArticle(payload);
      await refetchArticles();
      setMode("read");
      navigate(`/help/${made?.slug || payload.slug}`);
      return;
    }
    await patchArticle(active().slug, payload);
    await refetchArticles();
    setMode("read");
  };

  // A small tag in the admin's list for an article the admin role is not a reader of.
  const tagOf = (a) => {
    if (a.is_published === false) return "Hidden";
    if (!isAdmin() || a.roles?.includes("admin")) return null;
    return a.roles?.every((r) => CLIENT_ROLES.has(r)) ? "Client" : "Other roles";
  };

  const Row = (p) => (
    <A
      href={`/help/${p.article.slug}`}
      class={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[13px] leading-snug transition-colors ${
        active()?.slug === p.article.slug && mode() !== "new"
          ? "bg-brand-crimson-tint font-semibold text-brand-crimson dark:bg-[#3a1620] dark:text-brand-crimson-light"
          : "text-brand-mute hover:bg-gray-50 hover:text-brand-ink dark:text-gray-400 dark:hover:bg-[#1a2036] dark:hover:text-gray-100"
      }`}
    >
      <span innerHTML={highlight(p.article.title, p.query)} />
      <Show when={tagOf(p.article)}>
        <span class="flex-shrink-0 rounded-full border border-brand-line px-1.5 text-[13px] font-medium text-brand-grey dark:border-[#232a42]">{tagOf(p.article)}</span>
      </Show>
    </A>
  );

  const followBodyLink = (e) => {
    const link = e.target.closest?.("a");
    const href = link?.getAttribute("href");
    if (!href) return;
    e.preventDefault();
    if (href.startsWith("/")) navigate(href);
    else if (/^https?:\/\//i.test(href)) window.open(href, "_blank", "noopener,noreferrer");
  };

  return (
    <div class="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div class="mb-5">
        <p class="mb-0.5 text-[13px] font-bold uppercase tracking-[0.14em] text-brand-grey">Help</p>
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="text-[clamp(24px,3vw,30px)] font-extrabold leading-tight tracking-tight text-brand-ink dark:text-gray-50">Knowledge base</h1>
          <AboutChip />
        </div>
        <input
          type="search"
          aria-label="Search the knowledge base"
          placeholder="Search the knowledge base"
          class={`${INPUT} mt-3 max-w-md`}
          value={query()}
          onInput={(e) => setQuery(e.target.value)}
          onKeyDown={onSearchKey}
        />
      </div>

      <Show when={kbStore.error}>
        <p role="alert" class="mb-4 text-[13px] font-medium text-brand-crimson dark:text-brand-crimson-light">
          The articles could not be loaded. {kbStore.error}
        </p>
      </Show>

      <div class="flex flex-col gap-5 sm:flex-row sm:items-start sm:gap-6">
        {/* Left: the sections and their articles (folded away on a phone until asked for) */}
        <nav aria-label="Articles" class="w-full flex-shrink-0 sm:w-60">
          <button
            type="button"
            class="mb-2 flex w-full items-center justify-between rounded-lg border border-brand-line px-3 py-2 text-[14px] font-semibold text-brand-ink dark:border-[#232a42] dark:text-gray-100 sm:hidden"
            aria-expanded={listOpen() || searching()}
            onClick={() => setListOpen((v) => !v)}
          >
            All articles <span aria-hidden="true">{listOpen() || searching() ? "▴" : "▾"}</span>
          </button>
          <div class={`${listOpen() || searching() ? "block" : "hidden"} space-y-4 sm:block`}>
            <Show
              when={searching()}
              fallback={
                <For each={groups()}>
                  {(g) => (
                    <div>
                      <p class="mb-1 px-2.5 text-[13px] font-bold uppercase tracking-[0.1em] text-brand-grey">{g.section}</p>
                      <div class="space-y-0.5">
                        <For each={g.items}>{(a) => <Row article={a} query="" />}</For>
                      </div>
                    </div>
                  )}
                </For>
              }
            >
              <div>
                <p class="mb-1 px-2.5 text-[13px] font-bold uppercase tracking-[0.1em] text-brand-grey">
                  {matches().length} {matches().length === 1 ? "article" : "articles"} found
                </p>
                <div class="space-y-0.5">
                  <For each={matches()}>{(a) => <Row article={a} query={query()} />}</For>
                </div>
                <Show when={kbStore.loaded && !matches().length}>
                  <p class="px-2.5 text-[13px] text-brand-mute dark:text-gray-400">Nothing matches. Try fewer or other words.</p>
                </Show>
              </div>
            </Show>

            <Show when={isAdmin()}>
              <button
                type="button"
                onClick={() => batch(() => { setMode("new"); setShowHistory(false); setListOpen(false); })}
                class="w-full rounded-lg border border-dashed border-brand-crimson-pale px-2.5 py-1.5 text-left text-[13px] font-semibold text-brand-crimson hover:bg-brand-crimson-tint dark:border-[#232a42] dark:text-brand-crimson-light dark:hover:bg-[#1a2036]"
              >
                + New article
              </button>
            </Show>
          </div>
        </nav>

        {/* Right: the article, or the form */}
        <div class="min-w-0 flex-1">
          <Show when={!kbStore.loaded}>
            <p class="text-[14px] text-brand-mute dark:text-gray-400">Loading…</p>
          </Show>

          <Show when={mode() === "new"}>
            <div class={`${CARD} p-5 sm:p-6`}>
              <h2 class="mb-4 text-[18px] font-bold text-brand-ink dark:text-gray-50">New article</h2>
              <EditForm article={null} allArticles={articles()} onSave={save} onCancel={() => setMode("read")} />
            </div>
          </Show>

          <Show when={kbStore.loaded && mode() !== "new" && !active()}>
            <p class="text-[14px] text-brand-mute dark:text-gray-400">There are no articles for your login yet.</p>
          </Show>

          <Show when={kbStore.loaded && mode() !== "new" ? active() : null} keyed>
            {(article) => (
              <div class={`${CARD} p-5 sm:p-6`}>
                <Show
                  when={mode() === "edit"}
                  fallback={
                    <>
                      <div class="mb-1 flex items-start justify-between gap-3">
                        <h2 class="text-[20px] font-bold leading-tight text-brand-ink dark:text-gray-50">{article.title}</h2>
                        <Show when={isAdmin()}>
                          <div class="flex flex-shrink-0 gap-4 pt-1">
                            <button type="button" class={LINK} onClick={() => batch(() => { setMode("edit"); setShowHistory(false); })}>Edit</button>
                            <button type="button" class={LINK} onClick={() => setShowHistory((v) => !v)}>History</button>
                          </div>
                        </Show>
                      </div>

                      <p class="mb-4 text-[13px] text-brand-mute dark:text-gray-400">
                        {article.section}
                        <Show when={article.updated_at}>
                          {" · Updated "}{fmtDate(article.updated_at)}
                          <Show when={personName(article.updated_by)}> by {personName(article.updated_by)}</Show>
                        </Show>
                        <Show when={article.is_published === false}> · Hidden (not published)</Show>
                      </p>

                      <p class="mb-5 border-l-[3px] border-brand-crimson pl-4 text-[15px] leading-[1.6] text-brand-ink dark:text-gray-200">{article.short}</p>

                      <Show when={article.body}>
                        <div class={`mb-5 ${MD_CLASS}`} innerHTML={renderMd(article.body)} onClick={followBodyLink} />
                      </Show>

                      <Show when={(article.related || []).map(bySlug).filter(Boolean).length}>
                        <div class="mb-5">
                          <p class="mb-1.5 text-[13px] font-bold uppercase tracking-[0.1em] text-brand-grey">Related</p>
                          <div class="flex flex-wrap gap-x-4 gap-y-1">
                            <For each={(article.related || []).map(bySlug).filter(Boolean)}>
                              {(rel) => <A href={`/help/${rel.slug}`} class={LINK}>{rel.title}</A>}
                            </For>
                          </div>
                        </div>
                      </Show>

                      <Show when={openPathOf(article.paths)}>
                        {(path) => (
                          <A
                            href={path()}
                            class="inline-flex items-center gap-1.5 rounded-lg bg-brand-crimson px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-brand-crimson-dark"
                          >
                            Open this page →
                          </A>
                        )}
                      </Show>

                      <Show when={showHistory()}>
                        <HistoryPanel
                          slug={article.slug}
                          onClose={() => setShowHistory(false)}
                          onRestored={async () => { await refetchArticles(); setShowHistory(false); }}
                        />
                      </Show>
                    </>
                  }
                >
                  <h2 class="mb-4 text-[18px] font-bold text-brand-ink dark:text-gray-50">Edit: {article.title}</h2>
                  <EditForm article={article} allArticles={articles()} onSave={save} onCancel={() => setMode("read")} />
                </Show>
              </div>
            )}
          </Show>
        </div>
      </div>
    </div>
  );
}
