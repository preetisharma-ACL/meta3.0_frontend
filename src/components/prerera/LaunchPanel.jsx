// The RERA part of a launch (24 Dec 2026): one panel, used by Quick launch, the Classic form, Create new
// campaign, the chat's draft panel, and an open change to a live campaign.
//
//   <LaunchPanel id={launchId} version={ver()} editable={canEdit} onData={setPre} onChanged={reload} />
//
//   id           the launch. With `changeId` too, the panel is about that change to a live campaign
//   version      the panel reads itself again when this moves (the server sent the draft back)
//   editable     this person may change the launch
//   campaign     { id, name } of the live campaign (a change): its type is set there, as a label
//   projects     the client's projects [{ name, city }], offered first when no project is linked
//   projectName  the project name typed so far
//   onProject    (name) => promise of true when saved: links the launch to that project
//   onData       (answer | null) => …  the page keeps Create off while createStops(answer) is not empty
//   onChanged    something was saved here: the page reads the launch again
//   compact      the narrow column beside a chat
//   onlyTyped    an audience change: the rule is asked only for a campaign that has a pre-RERA type
//
// It shows only what the server says: nothing at all for a project with a RERA number or one that is not
// real estate, and nothing (and no request) for a client login. Every blocker stands until the thing
// itself is done. Nobody can allow one, and there is no button here that would.
//
// For the person who makes the launch it is one click "RERA awaited", one click on a type, and the ad. The
// builder's name is asked once per project, for the one type whose ad must not say it.
import { ErrorBoundary, For, Index, Show, Suspense, createEffect, createMemo, createSignal, createUniqueId, lazy, on, onCleanup, onMount } from "solid-js";
import { currentRole } from "../crm/ui";
import { canWriteCampaigns, isAdmin } from "../../stores/currentUser";
import {
  changePreRera, getMeta, launchPreRera, markProject, meta, saveDeveloper, saveLaunchPreRera, saveReraNumber, statusLabel,
} from "../../services/preRera";
import { createProject, findProjects } from "../../services/launch";
import {
  EOI, PRELAUNCH, changeScope, contentRest, createStops, goToPart, issueText, launchScope, mayChooseType, panelMode, partId, partOf,
  projectMatches, readyText, reraLine, sameProject, saidDay, seeRera, sourceLink, sourceProblem, standsText,
} from "../../pages/launch/preReraRules";
import { BTN_GHOST, BTN_PRIMARY, BTN_SECONDARY, CARD, HELP, INK, INPUT, LABEL, LINK, MUTE, SECTION_H } from "../../pages/launch/meta/metaStyle";
import { AWAITED, developerProblem, markBody } from "../../pages/prerera/preReraLogic";
import { isStaffRole } from "./preReraLogic";
import SetType from "./SetType";

// The admin team's own pieces (src/pages/prerera). Read when they are needed; if one can't be loaded the
// rest of the panel still works (Part below).
const TypeEditor = lazy(() => import("../../pages/prerera/ProjectRera").then((m) => ({ default: m.TypeEditor })));
const TypeSelect = lazy(() => import("../../pages/prerera/bits").then((m) => ({ default: m.TypeSelect })));

export const markHref = (projectId) => `/rera-status?project_id=${projectId}`;
export const SETTINGS_HREF = "/pre-rera-settings";

const RED = "text-[#d93025] dark:text-[#f28b82]";
const AMBER = "text-[#7a5410] dark:text-[#E9AE5C]";
const GREEN = "text-[#117a56] dark:text-[#6fd3ac]";
const PILL = {
  red: "bg-[#fdecea] text-[#b3261e] dark:bg-[#d93025]/20 dark:text-[#f28b82]",
  amber: "bg-[#FBF3E2] text-[#7a5410] dark:bg-amber-900/30 dark:text-[#E9AE5C]",
  green: "bg-[#E9F7F1] text-[#117a56] dark:bg-green-900/30 dark:text-[#6fd3ac]",
  blue: "bg-[#e7f0ff] text-[#0653c2] dark:bg-[#0866ff]/20 dark:text-[#9cc2ff]",
  grey: "bg-[#f0f2f5] text-[#606770] dark:bg-[#3a3b3c] dark:text-[#b0b3b8]",
};
export const Pill = (p) => (
  <span class={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-semibold leading-5 ${PILL[p.tone ?? "grey"]} ${p.class ?? ""}`}>{p.children}</span>
);
const STATUS_TONE = { unmarked: "red", number_missing: "amber", awaited: "blue", registered: "green" };
const byLine = (x) => [x?.by && `by ${x.by}`, x?.at && `on ${saidDay(x.at)}`].filter(Boolean).join(" ");
export const isAdminHere = () => isAdmin() || currentRole() === "admin";

// A piece that is loaded on its own: a word while it comes, a plain sentence when it can't.
const Loaded = (p) => (
  <ErrorBoundary fallback={<p role="alert" class={`text-[14px] ${RED}`}>This part could not be loaded. Reload the page and try again.</p>}>
    <Suspense fallback={<p class={`text-[14px] ${MUTE}`}>Loading…</p>}>{p.children}</Suspense>
  </ErrorBoundary>
);

// The rules of a type, as the server words them.
const Rules = (p) => (
  <ul class={`list-disc pl-5 space-y-0.5 text-[14px] ${INK} ${p.class ?? ""}`}><For each={p.rules || []}>{(r) => <li>{r}</li>}</For></ul>
);
const rulesOf = (key) => (meta()?.types || []).find((t) => t.key === key)?.rules || [];

// Every wording problem: where it is, the words that were found, and why.
export const Issues = (p) => (
  <ul class="space-y-2">
    <For each={p.issues || []}>
      {(x) => (
        <li class="rounded-md border border-[#dcdfe3] dark:border-[#3e4042] px-3 py-2 text-[14px]">
          <p class={INK}>
            <b>{x.where || "In the ad"}</b>
            <Show when={x.found}><span>: <mark class="rounded bg-[#fdecea] px-1 text-[#b3261e] dark:bg-[#d93025]/25 dark:text-[#f8b4ae] break-words" dir="auto">{x.found}</mark></span></Show>
          </p>
          <p class={`mt-0.5 ${MUTE}`}>{issueText(x)}</p>
        </li>
      )}
    </For>
  </ul>
);

// What another list on this page shows in place of the blockers this panel already lists (foldRera).
export const ReraLine = (p) => (
  <li class="flex items-start gap-2.5 py-2.5 border-b border-[#e3e5ee] dark:border-gray-700 last:border-0">
    <span class="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#990010] dark:bg-red-300" aria-hidden="true" />
    <div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
      <span class={`text-[14px] font-semibold ${INK}`}>{reraLine(p.n)}</span>
      <button type="button" class="min-h-[36px] rounded-[10px] border border-[#e3e5ee] bg-white px-3 text-[13px] font-semibold text-[#141826] dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
        onClick={() => goToPart(p.scope, "blockers")}>{seeRera(p.n)}</button>
    </div>
  </li>
);

export default function LaunchPanel(props) {
  const role = currentRole();
  const staff = isStaffRole(role);
  const scope = () => (props.changeId != null ? changeScope(props.changeId) : launchScope(props.id));
  const id = (part) => partId(scope(), part);
  const [d, setD] = createSignal(null);
  const [failed, setFailed] = createSignal("");
  const [busy, setBusy] = createSignal("");                 // which part is saving
  const [said, setSaid] = createSignal(null);               // { part, text, bad } under the part it is about
  let turn = 0;

  const read = async () => {
    if (!staff || (props.id == null && props.changeId == null)) return;
    const mine = ++turn;
    try {
      const r = await (props.changeId != null ? changePreRera(props.changeId) : launchPreRera(props.id));
      if (mine !== turn) return;
      setFailed("");
      setD(props.onlyTyped && !r?.data?.type ? null : r?.data ?? null);
    } catch (e) {
      if (mine !== turn) return;
      // Not for this login, or a server without it: the page stays as it was before.
      if ([403, 404].includes(e?.status)) { setFailed(""); setD(null); } else setFailed(e?.message || "Could not read it.");
    }
  };
  // By value: beside a chat the page is refreshed every few seconds with the same version.
  const moved = createMemo(() => `${props.id}|${props.changeId ?? ""}|${props.version ?? ""}`);
  createEffect(on(moved, () => { read(); }));
  createEffect(on(d, (v) => props.onData?.(v)));
  onMount(() => { if (staff) getMeta().catch(() => {}); });

  // The RERA status and the switches are on their own pages, in a new tab. Coming back here reads it again.
  let readAt = 0;
  const back = async () => {
    if (mode() === "off" || busy() || Date.now() - readAt < 4000) return;
    readAt = Date.now();
    const before = JSON.stringify(d()?.blockers ?? []);
    await read();
    if (JSON.stringify(d()?.blockers ?? []) !== before) props.onChanged?.();
  };
  window.addEventListener("focus", back);
  onCleanup(() => window.removeEventListener("focus", back));

  // Saves, takes the server's answer, and says it under the part it belongs to. True when it worked.
  const save = async (part, call, message) => {
    if (busy()) return false;
    setBusy(part);
    setSaid(null);
    try {
      const r = await call();
      turn += 1;                                            // an older read still on its way is out of date now
      if (r?.data?.blockers) setD(r.data); else await read();
      setSaid({ part, text: message || r?.message || "Saved." });
      props.onChanged?.();
      return true;
    } catch (e) {
      setSaid({ part, text: e?.message || "Could not save. Try again.", bad: true });
      setD((x) => (x ? { ...x } : x));                      // puts the boxes back to what is saved
      return false;
    } finally {
      setBusy("");
    }
  };
  // The answers belong to the launch, and so does the server's reply: for a change it is read again.
  const answer = (part, body, message) => save(part, async () => {
    const r = await saveLaunchPreRera(props.id, body);
    return forChange() ? null : r;
  }, message);
  // The button that was pressed is gone after some saves: the keyboard goes on in the part that comes next.
  const focusPart = (part) => queueMicrotask(() => {
    const el = document.getElementById(id(part));
    (el?.querySelector("input:not([disabled])") ?? el)?.focus({ preventScroll: true });
  });

  const mode = () => (staff ? panelMode(d()) : "off");
  const project = () => d()?.project || null;
  // The page says who may edit it, and the server who may change these answers now (not while it waits).
  const editable = () => !!props.editable && d()?.can_edit !== false;
  const blockers = () => d()?.blockers || [];
  const forChange = () => props.changeId != null;
  const chosen = () => (d()?.types || []).find((t) => t.key === d()?.type) || null;
  const chosenName = () => d()?.type_name || chosen()?.name || "";
  const Part = (p) => (
    <section id={id(p.part)} tabindex="-1" class="mt-5 first:mt-0 scroll-mt-24 focus:outline-none" aria-labelledby={`${id(p.part)}-h`}>
      <h3 id={`${id(p.part)}-h`} class={LABEL}>{p.title}</h3>
      {p.children}
      <Show when={said()?.part === p.part}>
        <p role={said().bad ? "alert" : "status"} class={`mt-2 text-[14px] font-semibold ${said().bad ? RED : GREEN}`}>{said().text}</p>
      </Show>
    </section>
  );

  // ─── The parts ──────────────────────────────────────────────────────────────
  const [number, setNumber] = createSignal(null);           // "" while the box is open
  const saveNumber = async (e) => {
    e.preventDefault();
    const n = (number() || "").trim();
    if (!n) return setSaid({ part: "status", text: "Type the RERA number first.", bad: true });
    if (await save("status", () => saveReraNumber(project().id, n), "RERA number saved. The normal rules apply to this project now.")) setNumber(null);
  };
  const unmarked = () => project()?.rera_status === "unmarked";
  const markAwaited = async () => {
    if (await save("status", () => markProject(project().id, markBody(AWAITED)), "Marked.")) focusPart("type");
  };
  const StatusPart = () => (
    <Part part="status" title="RERA status of the project">
      <div class="flex flex-wrap items-center gap-2">
        <span class={`text-[14px] font-semibold break-words ${INK}`}>{project()?.name}</span>
        <Pill tone={STATUS_TONE[project()?.rera_status]}>{project()?.rera_status_label || "RERA status not marked"}</Pill>
      </div>
      <Show when={project()?.note || project()?.searched_on}>
        <p class={HELP}>
          <Show when={project().searched_on}>State RERA website searched on {saidDay(project().searched_on)}. </Show>{project().note}
        </p>
      </Show>
      <div class="mt-2 flex flex-wrap items-center gap-2">
        <Show when={project()?.can_mark && unmarked()}>
          <button type="button" class={BTN_PRIMARY} disabled={!!busy()} onClick={markAwaited}>
            {busy() === "status" && number() === null ? "Saving…" : statusLabel(AWAITED) || "RERA awaited"}
          </button>
        </Show>
        <Show when={project()?.can_add_number && number() === null}>
          <button type="button" class={BTN_SECONDARY} disabled={!!busy()} onClick={() => { setSaid(null); setNumber(""); }}>Add the RERA number</button>
        </Show>
        <Show when={project()?.can_mark}>
          <a class={`text-[13px] ${LINK}`} href={markHref(project().id)} target="_blank" rel="noopener">
            {unmarked() ? "Add a date or a note (optional), in a new tab" : "Change the RERA status (new tab)"}
          </a>
        </Show>
      </div>
      <Show when={unmarked() && !project()?.can_mark}><p class={HELP}>An admin, coordination or the client's campaign manager marks it.</p></Show>
      <Show when={project()?.rera_status === "number_missing"}>
        <p class={HELP}>
          This project is registered, so it needs its RERA number and not a pre-RERA type.
          <Show when={!project().can_add_number}> An admin or coordination adds the number.</Show>
        </p>
      </Show>
      <Show when={number() !== null}>
        <form class="mt-2 flex flex-wrap items-end gap-2" onSubmit={saveNumber}>
          <label class="block w-full sm:w-72">
            <span class={`block ${LABEL}`}>RERA number</span>
            <input class={INPUT} value={number() || ""} maxLength={100} ref={(el) => queueMicrotask(() => el.focus())}
              onInput={(e) => setNumber(e.currentTarget.value)} />
          </label>
          <button type="submit" class={BTN_PRIMARY} disabled={!!busy()}>{busy() === "status" ? "Saving…" : "Save the number"}</button>
          <button type="button" class={BTN_GHOST} onClick={() => setNumber(null)}>Cancel</button>
        </form>
      </Show>
    </Part>
  );

  const group = createUniqueId();
  const TypePart = () => (
    <Part part="type" title="Pre-RERA type of this campaign">
      <Show when={!forChange()} fallback={
        <Show when={d()?.type} fallback={
          <div>
            <p class={`text-[14px] ${INK}`}>Nobody has set the type of this campaign yet. It is only a label: it approves nothing and changes nothing in Meta.</p>
            <div class="mt-1">
              <Show when={props.campaign?.id} fallback={
                <a class={`text-[14px] ${LINK}`} href={`/campaigns/launch?launch=${props.id}`}>Open the campaign and set its type</a>
              }>
                <SetType campaignId={props.campaign.id} name={props.campaign.name} preRera={{ key: "unset" }} class="!px-0"
                  onSet={() => { read(); props.onChanged?.(); }} />
              </Show>
            </div>
          </div>
        }>
          <TypeCard t={chosen() || { key: d().type, name: chosenName(), is_on: true }} shown />
        </Show>
      }>
        <fieldset disabled={!editable() || !!busy() || !mayChooseType(d())}>
          <legend class="sr-only">Pre-RERA type of this campaign</legend>
          <div class={`grid gap-2 ${props.compact ? "" : "sm:grid-cols-2"}`}>
            <Index each={d()?.types || []}>{(t) => <TypeCard t={t()} />}</Index>
          </div>
        </fieldset>
        <Show when={busy() === "type"}><p class={HELP} role="status">Saving…</p></Show>
      </Show>
    </Part>
  );
  // After a click or a tap the builder's name can be typed at once. After an arrow key the cursor goes back to the
  // choice: the two are switched off while the answer is saved, and lose it.
  let byPointer = false;
  const choose = async (type) => {
    const saved = await answer("type", { type });
    if (saved && byPointer && d()?.developer_needed && project()?.can_mark) return focusPart("developer");
    queueMicrotask(() => document.getElementById(id("type"))?.querySelector("input:checked")?.focus({ preventScroll: true }));
  };
  const TypeCard = (p) => {
    const words = () => (meta()?.types || []).find((x) => x.key === p.t.key);
    const on = () => d()?.type === p.t.key;
    return (
      <label class={`flex items-start gap-2.5 rounded-md border px-3 py-2.5 ${on() ? "border-[#0866ff] bg-[#e7f0ff]/50 dark:bg-[#0866ff]/10" : "border-[#c9cfd6] dark:border-[#3e4042]"} ${p.shown || !editable() ? "" : "cursor-pointer"}`}>
        <Show when={!p.shown}>
          <input type="radio" name={group} class="mt-1 accent-[#0866ff]" checked={on()}
            onClick={(e) => { byPointer = e.detail > 0; }} onChange={() => choose(p.t.key)} />
        </Show>
        <span class="min-w-0">
          <span class={`block text-[14px] font-semibold ${INK}`}>{p.t.name || words()?.name}</span>
          <Show when={words()?.what_for}><span class={`block text-[13px] ${MUTE}`}>{words().what_for}</span></Show>
          <Show when={!p.t.is_on}><span class={`block mt-1 text-[13px] font-semibold ${AMBER}`}>{p.t.why_not || "Switched off."}</span></Show>
        </span>
      </label>
    );
  };

  // Only for the type whose ad must not name the builder, and only until the project has the name.
  const [builder, setBuilder] = createSignal("");
  const builderId = createUniqueId();
  const saveBuilder = async (e) => {
    e.preventDefault();
    const wrong = developerProblem(builder());
    if (wrong) return setSaid({ part: "developer", text: wrong, bad: true });
    if (await save("developer", () => saveDeveloper(project().id, builder().trim()), "Saved.")) focusPart("blockers");
  };
  const DeveloperPart = () => (
    <section id={id("developer")} tabindex="-1" class="mt-3 scroll-mt-24 focus:outline-none">
      <Show when={project()?.can_mark} fallback={
        <p class={`text-[14px] ${INK}`}>The project has no builder's name yet. An admin, coordination or the client's campaign manager adds it.</p>
      }>
        <form onSubmit={saveBuilder} noValidate>
          <label for={builderId} class={`block ${LABEL}`}>Builder's name (the app keeps it out of the ad)</label>
          <div class="flex flex-wrap gap-2 max-w-xl">
            <input id={builderId} class={`${INPUT} !w-auto flex-1 min-w-[180px]`} maxLength={200} autocomplete="off" value={builder()}
              onInput={(e) => setBuilder(e.currentTarget.value)} />
            <button type="submit" class={BTN_PRIMARY} disabled={!!busy()}>{busy() === "developer" ? "Saving…" : "Save"}</button>
          </div>
        </form>
      </Show>
      <Show when={said()?.part === "developer" && said().bad}><p role="alert" class={`mt-2 text-[14px] font-semibold ${RED}`}>{said().text}</p></Show>
    </section>
  );

  // Where the information is already public: one optional link.
  const link = () => d()?.public_source?.url || "";
  const [url, setUrl] = createSignal("");
  const [other, setOther] = createSignal(false);            // "Change it" was pressed
  const linkSaved = async (ok) => { if (await ok) { setUrl(""); setOther(false); } };
  const saveLink = (e) => {
    e.preventDefault();
    const wrong = sourceProblem(url());
    if (wrong) return setSaid({ part: "source", text: wrong, bad: true });
    linkSaved(answer("source", { public_source_url: url().trim() }, "Link saved."));
  };
  const SourcePart = () => (
    <Part part="source" title="Link that shows this is already public (optional)">
      <Show when={link()}>
        <div class={`text-[14px] ${INK}`}>
          <PublicSource source={d().public_source} />
          <Show when={editable() && !other()}>
            <div class="mt-1 flex flex-wrap gap-x-4 text-[13px]">
              <button type="button" class={LINK} onClick={() => setOther(true)}>Change it</button>
              <button type="button" class={LINK} disabled={!!busy()} onClick={() => linkSaved(answer("source", { public_source_url: "" }, "Link removed."))}>Remove it</button>
            </div>
          </Show>
        </div>
      </Show>
      <Show when={editable() && (!link() || other())}>
        <form onSubmit={saveLink} noValidate class="flex flex-wrap gap-2 max-w-xl">
          <input aria-labelledby={`${id("source")}-h`} type="url" class={`${INPUT} !w-auto flex-1 min-w-[180px]`} placeholder="https://" value={url()} maxLength={1000}
            onInput={(e) => setUrl(e.currentTarget.value)} />
          <button type="submit" class={BTN_SECONDARY} disabled={!!busy() || !url().trim()}>{busy() === "source" ? "Saving…" : "Save"}</button>
          <Show when={other()}><button type="button" class={BTN_GHOST} onClick={() => { setOther(false); setUrl(""); }}>Cancel</button></Show>
        </form>
      </Show>
    </Part>
  );

  const RulesPart = () => (
    <details class="mt-5">
      <summary class={`cursor-pointer rounded text-[14px] font-semibold ${INK} focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0866ff]/50`}>
        The line the app adds, and the rules of this type
      </summary>
      <Show when={d()?.line}>
        <blockquote class={`mt-2 rounded-md border-l-4 border-[#0866ff] bg-[#f0f2f5] dark:bg-[#3a3b3c] px-3 py-2 text-[14px] ${INK}`} dir="auto">{d().line}</blockquote>
        <p class={HELP}>The app puts it in once in the ad text and once in the lead form.</p>
      </Show>
      <Show when={rulesOf(d()?.type).length} fallback={<p class={`mt-2 text-[14px] ${MUTE}`}>Reading the rules…</p>}>
        <Rules class="mt-2" rules={rulesOf(d().type)} />
      </Show>
    </details>
  );

  // The button that takes you to the place where one blocker is sorted out. The settings page is an admin's.
  const Fix = (p) => {
    const cls = `text-[14px] ${LINK} text-left`;
    return (
      <Show when={p.b.action} keyed>
        {(a) => (a.kind === "pre_rera_settings"
          ? <Show when={isAdminHere()}><a class={cls} href={SETTINGS_HREF} target="_blank" rel="noopener">{a.label} (new tab)</a></Show>
          : <button type="button" class={cls} onClick={() => goToPart(scope(), partOf(p.b))}>{a.label || "Show me where"}</button>)}
      </Show>
    );
  };
  const wordsOf = (b) => (b.key === "pre_rera_content" ? d()?.issues || [] : []);
  const BlockersPart = () => (
    <Part part="blockers" title={blockers().length ? "What stands in the way" : "Approval"}>
      <Show when={blockers().length} fallback={<p class={`text-[14px] font-semibold ${GREEN}`}>{readyText(d(), editable())}</p>}>
        <ul class="rounded-md border border-[#f3c7c3] dark:border-[#6b2f2b] divide-y divide-[#f3c7c3] dark:divide-[#6b2f2b]">
          <For each={blockers()}>
            {(b) => (
              <li class="px-3 py-2.5">
                <p class={`text-[14px] font-semibold ${INK}`}>{b.title}</p>
                <Show when={wordsOf(b).length} fallback={<><p class={`text-[14px] ${RED}`}>{b.message}</p><Fix b={b} /></>}>
                  <Show when={contentRest(b, wordsOf(b))}><p class={`text-[14px] ${RED}`}>{contentRest(b, wordsOf(b))}</p></Show>
                  <div id={id("words")} tabindex="-1" class="mt-1.5 focus:outline-none"><Issues issues={wordsOf(b)} /></div>
                </Show>
              </li>
            )}
          </For>
        </ul>
        <p class={HELP}>
          {blockers().length > 1 ? "Nobody can allow these, an admin included. Each one goes away when it is done." : "Nobody can allow this, an admin included. It goes away when it is done."}
        </p>
      </Show>
    </Part>
  );

  return (
    <Show when={mode() !== "off" || failed()}>
      <section id={id("panel")} tabindex="-1" aria-labelledby={`${id("panel")}-h`} aria-busy={!!busy()}
        class={`${CARD} ${props.compact ? "p-4 mb-3" : "p-5 mb-4"} scroll-mt-20 focus:outline-none ${props.class ?? ""}`}>
        <Show when={mode() !== "off"} fallback={
          <div role="alert">
            <h2 id={`${id("panel")}-h`} class={SECTION_H}>RERA</h2>
            <p class={`mt-1 text-[14px] ${RED}`}>The RERA part of this launch could not be read. {failed()}</p>
            <button type="button" class={`mt-1 text-[14px] ${LINK}`} onClick={read}>Try again</button>
          </div>
        }>
          <div class="flex flex-wrap items-center gap-2 mb-1">
            <h2 id={`${id("panel")}-h`} class={SECTION_H}>
              {mode() === "project" ? "Choose the project first" : mode() === "type" ? "Set the project type first" : "This project has no RERA number"}
            </h2>
            <Pill tone={blockers().length ? "red" : "green"}>{blockers().length || !editable() ? standsText(blockers().length) : "Ready to send"}</Pill>
            <Show when={mode() === "full" && blockers().length > 1}>
              <button type="button" class={`text-[13px] ${LINK}`} onClick={() => goToPart(scope(), "blockers")}>See them all</button>
            </Show>
          </div>
          <Show when={failed()}><p role="alert" class={`mb-2 text-[14px] ${RED}`}>This could not be read again just now. {failed()} <button type="button" class={LINK} onClick={read}>Try again</button></p></Show>

          <Show when={mode() === "project"}>
            <ProjectPicker id={id("project")} typed={props.projectName} projects={props.projects} editable={editable()} onProject={props.onProject}
              message={blockers().find((b) => b.key === "rera_project")?.message} compact={props.compact} />
          </Show>

          <Show when={mode() === "type"}>
            <p class={`text-[14px] mb-3 ${INK}`}>
              {blockers().find((b) => b.key === "rera_type_of_project")?.message || "Set what type of project this is first."}
            </p>
            <div id={id("project-type")} class="max-w-md">
              <p class={`mb-2 text-[14px] font-semibold ${INK}`}>{project()?.name}</p>
              <Show when={project()?.can_mark !== false} fallback={<p class={HELP}>An admin, coordination or the client's campaign manager sets it.</p>}>
                <Loaded>
                  <TypeEditor row={project() || {}} canEdit onSaved={(_, message) => { props.toast?.show(message); read(); props.onChanged?.(); }} />
                </Loaded>
              </Show>
            </div>
          </Show>

          <Show when={mode() === "full"}>
            <p class={`mb-4 text-[14px] ${MUTE}`}>
              {forChange()
                ? "A new ad, new words, a new ad set or a new form on this campaign follows the same rules as a launch."
                : "A normal launch needs the number. While RERA is awaited, this can run as one of the two pre-RERA types."}
            </p>
            <StatusPart />
            <Show when={mayChooseType(d()) || d()?.type}>
              <TypePart />
              <Show when={d()?.developer_needed} fallback={
                <Show when={d()?.type === PRELAUNCH && project()?.developer_name}>
                  <p class={HELP}>Builder: <b class={INK}>{project().developer_name}</b>. The app keeps it out of the ad.</p>
                </Show>
              }><DeveloperPart /></Show>
            </Show>
            <Show when={d()?.type === EOI && (editable() || link())}><SourcePart /></Show>
            <Show when={d()?.type}><RulesPart /></Show>
            <BlockersPart />
          </Show>
        </Show>
      </section>
    </Show>
  );
}

// The public link of a launch, with who gave it. Also on the approver's card.
export function PublicSource(p) {
  return (
    <>
      <Show when={sourceLink(p.source?.url)} fallback={<p class="break-all">{p.source?.url}</p>}>
        <a class={`${LINK} break-all`} href={sourceLink(p.source.url)} target="_blank" rel="noopener noreferrer">{p.source.url}</a>
      </Show>
      <Show when={byLine(p.source)}><p class={`text-[13px] ${MUTE}`}>Added {byLine(p.source)}</p></Show>
    </>
  );
}

// No project is linked: pick one (this client's first, then all of them), or create it with its type.
function ProjectPicker(p) {
  const [text, setText] = createSignal(p.typed || "");
  const [found, setFound] = createSignal([]);
  const [looking, setLooking] = createSignal(false);
  const [making, setMaking] = createSignal(false);
  const [n, setN] = createSignal({ name: "", city: "", property_type: "" });
  const [busy, setBusy] = createSignal(false);
  const [err, setErr] = createSignal("");
  const box = createUniqueId();
  const base = createUniqueId();
  let timer;
  let turn = 0;
  createEffect(on(() => p.typed, (v) => { if (v && !text()) { setText(v); look(v); } }, { defer: true }));
  onMount(() => { if (text()) look(text()); });
  onCleanup(() => clearTimeout(timer));
  const own = () => (text().trim() ? projectMatches(p.projects, text()) : (p.projects || []).slice(0, 6));
  // This client's own projects first, then everyone's, each name once.
  const shown = () => {
    const seen = new Set();
    return [...own(), ...found()].filter((x) => x?.name && !seen.has(x.name) && seen.add(x.name)).slice(0, 8);
  };
  const look = (v) => {
    clearTimeout(timer);
    const q = v.trim();
    if (q.length < 2) { setFound([]); setLooking(false); return; }
    setLooking(true);
    timer = setTimeout(async () => {
      const mine = ++turn;
      try {
        const rows = await findProjects(q);
        if (mine === turn) setFound(rows);
      } catch {
        if (mine === turn) setFound([]);                    // this client's own projects are still offered
      } finally {
        if (mine === turn) setLooking(false);
      }
    }, 300);
  };
  const use = async (name) => {
    setErr("");
    setBusy(true);
    try {
      if ((await p.onProject?.(name)) === false) setErr("The project could not be put on the launch. Try again.");
    } catch (e) {
      setErr(e?.message || "The project could not be put on the launch. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const startMaking = () => { setN({ name: text().trim(), city: "", property_type: "" }); setErr(""); setMaking(true); };
  const make = async (e) => {
    e.preventDefault();
    const x = { name: n().name.trim(), city: n().city.trim(), property_type: n().property_type };
    if (!x.name || !x.city || !x.property_type) return setErr("Fill in the name, the city and the type.");
    const there = sameProject(shown(), x.name);
    if (there) return use(there.name);
    setErr("");
    setBusy(true);
    try {
      await createProject(x);
    } catch (er) {
      setErr(er?.fields ? Object.values(er.fields).flat().join(" ") || er.message : er?.message || "The project could not be created. Try again.");
      setBusy(false);
      return;
    }
    setMaking(false);
    await use(x.name);
  };
  return (
    <div id={p.id}>
      <p class={`text-[14px] mb-3 ${INK}`}>{p.message || "Choose or create the project first, so that its type and RERA status are known."}</p>
      <Show when={p.editable && p.onProject} fallback={<p class={HELP}>The person who prepares the launch chooses it.</p>}>
        <Show when={!making()} fallback={
          <form onSubmit={make} class={`grid gap-3 ${p.compact ? "" : "sm:grid-cols-2"} max-w-2xl`}>
            <label class="block">
              <span class={`block ${LABEL}`}>Project name</span>
              <input class={INPUT} value={n().name} maxLength={200} onInput={(e) => setN({ ...n(), name: e.currentTarget.value })} />
              <span class={`block ${HELP}`}>Exactly as in the Nomenclature sheet. It is the second part of the campaign name.</span>
            </label>
            <label class="block">
              <span class={`block ${LABEL}`}>City</span>
              <input class={INPUT} value={n().city} maxLength={100} onInput={(e) => setN({ ...n(), city: e.currentTarget.value })} />
            </label>
            <div>
              <label for={`${base}-type`} class={`block ${LABEL}`}>Type of project</label>
              <Loaded>
                <TypeSelect id={`${base}-type`} class={INPUT} value={n().property_type} blank="Pick a type" disabled={busy()}
                  onChange={(v) => setN({ ...n(), property_type: v })} />
              </Loaded>
            </div>
            <div class="flex flex-wrap items-end gap-2">
              <button type="submit" class={BTN_PRIMARY} disabled={busy()}>{busy() ? "Saving…" : "Create and use it"}</button>
              <button type="button" class={BTN_GHOST} disabled={busy()} onClick={() => { setMaking(false); setErr(""); }}>Cancel</button>
            </div>
          </form>
        }>
          <label for={box} class={`block ${LABEL}`}>Find the project</label>
          <input id={box} class={`${INPUT} max-w-md`} value={text()} placeholder="Start typing its name" autocomplete="off"
            onInput={(e) => { setText(e.currentTarget.value); look(e.currentTarget.value); }}
            onKeyDown={(e) => { if (e.key !== "Enter") return; e.preventDefault(); const x = sameProject(shown(), text()) || (shown().length === 1 ? shown()[0] : null); if (x) use(x.name); }} />
          <Show when={shown().length}>
            <ul class="mt-2 flex flex-wrap gap-2" aria-label="Projects">
              <For each={shown()}>
                {(x) => (
                  <li><button type="button" class={BTN_SECONDARY} disabled={busy()} onClick={() => use(x.name)}>
                    {x.name}<Show when={x.city}><span class={`ml-1.5 font-normal ${MUTE}`}>{x.city}</span></Show>
                  </button></li>
                )}
              </For>
            </ul>
          </Show>
          <p class={HELP} role="status">
            {looking() ? "Looking…" : text().trim().length > 1 && !shown().length ? "No project with that name." : ""}
          </p>
          <Show when={canWriteCampaigns()} fallback={<p class={HELP}>If it is not there, ask an admin, coordination or a Tier 1 or Tier 2 manager to create it.</p>}>
            <button type="button" class={`mt-1 text-[14px] ${LINK}`} onClick={startMaking}>It is not there: create the project</button>
          </Show>
        </Show>
        <Show when={err()}><p role="alert" class={`mt-2 text-[14px] font-semibold ${RED}`}>{err()}</p></Show>
      </Show>
    </div>
  );
}

// What the page needs beside the panel: is Create off, and why.
export { createStops };
