import { For, Show, createResource, createSignal } from "solid-js";
import { A } from "@solidjs/router";
import { Button, Loading, currentRole } from "../../components/crm/ui";
import { InlineError } from "../../components/proposals/ProposalUI";
import {
  findReraProject, getMeta, markProject, reraHistory, rowsOf, saveDeveloper, saveProjectType, statusLabel, typeName,
} from "../../services/preRera";
import {
  AWAITED, aliasesOf, developerProblem, historyWord, markBody, mayMark, maySetType, siteLink, typeClearedWarning, typeIsBlank, typeWarning,
} from "./preReraLogic";
import {
  BAD, BOX, Fold, INK, LINK, Labelled, MUTED, Note, PANEL, Pill, STATUS_TONE, TypeSelect, WARN, fieldErrors, fmtDay, orNone, plural,
} from "./bits";

// ─── What a project's RERA status rests on: its type, its developer, its history ─────────────────
// The pieces the marking screen and the project pages share. `big` is the marking screen's 18px.
// The default export is the panel on a project's own page (admin, coordination, campaign managers).
// A client login never sees any of it: these are drawn for the three roles only, and the server
// answers 403 to everyone else.

const size = (big) => (big ? { text: "text-[18px]", label: "text-[18px]", box: `${BOX} !text-[18px]` } : { text: "text-[15px]", label: "text-[14px]", box: BOX });
// Enter in one of these boxes saves this box, not the whole card (the marking screen listens for Enter).
const keepEnter = (e) => { if (e.key === "Enter") e.stopPropagation(); };

// The project type, with Change. Leaving real estate also leaves the RERA rule: said before Save.
export function TypeEditor(props) {
  const s = size(props.big);
  const row = () => props.row;
  const [open, setOpen] = createSignal(false);
  const [value, setValue] = createSignal("");
  const [types, setTypes] = createSignal([]);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const editing = () => props.canEdit && (open() || !row().property_type);
  const warning = () => typeWarning(types(), row().property_type, value()) || typeClearedWarning(row().property_type, value());
  const start = () => { setValue(row().property_type || ""); setError(""); setOpen(true); };
  const save = async (e) => {
    e.preventDefault();
    if (busy()) return;
    if (!value()) return setError("Pick the project type.");
    setBusy(true);
    setError("");
    try {
      const r = await saveProjectType(row().id, value());
      setOpen(false);
      props.onSaved(r?.data, r?.message || "Project type saved.");
    } catch (err) {
      setError(err?.message || "Could not save the type. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Show when={editing()} fallback={
      <>
        <p class={`font-semibold break-words ${INK} ${props.big ? "text-[24px]" : s.text}`}>{row().property_type_label || orNone(row().property_type)}</p>
        <Show when={props.canEdit}>
          <button type="button" class={`${LINK} ${props.big ? "text-[18px]" : "text-[14px]"}`} onClick={start}>Change the type</button>
        </Show>
      </>
    }>
      <form onSubmit={save} onKeyDown={keepEnter}>
        <Labelled label={row().property_type ? "New project type" : "Set the project type first"} labelClass={s.label} error={error()}>
          {(a) => (
            <TypeSelect id={a.id} describedby={a.describedby} class={s.box} value={value()} valueLabel={row().property_type_label}
              blank="Pick a type" disabled={busy()} onChange={(v, list) => { setTypes(list); setValue(v); setError(""); }} />
          )}
        </Labelled>
        <Show when={warning()}><p role="status" class={`mt-2 ${s.text} ${WARN}`}>{warning()}</p></Show>
        <div class="mt-2 flex flex-wrap gap-2">
          <Button type="submit" kind="primary" class={props.big ? "!text-[18px] !min-h-[48px]" : ""} disabled={busy() || !value()}>
            {busy() ? "Saving…" : "Save the type"}
          </Button>
          <Show when={row().property_type}>
            <Button type="button" class={props.big ? "!text-[18px] !min-h-[48px]" : ""} disabled={busy()} onClick={() => setOpen(false)}>Cancel</Button>
          </Show>
        </div>
      </form>
    </Show>
  );
}

// Who builds it, and the other names it goes by. Staff only, in both campaign types.
export function DeveloperEditor(props) {
  const s = size(props.big);
  const row = () => props.row;
  const [open, setOpen] = createSignal(false);
  const [name, setName] = createSignal("");
  const [aliases, setAliases] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [errors, setErrors] = createSignal({});
  const [error, setError] = createSignal("");
  const start = () => {
    setName(row().developer_name || "");
    setAliases((row().developer_aliases || []).join(", "));
    setErrors({});
    setError("");
    setOpen(true);
  };
  const save = async (e) => {
    e.preventDefault();
    if (busy()) return;
    if (developerProblem(name())) return setErrors({ developer_name: developerProblem(name()) });
    setBusy(true);
    setErrors({});
    setError("");
    try {
      const r = await saveDeveloper(row().id, name().trim(), aliasesOf(aliases()));
      setOpen(false);
      props.onSaved(r?.data, r?.message || "Developer saved.");
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(err?.message || "Could not save the developer. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Show when={open()} fallback={
      <>
        <p class={`font-semibold break-words ${INK} ${props.big ? "text-[24px]" : s.text}`}>{orNone(row().developer_name)}</p>
        <Show when={row().developer_aliases?.length}>
          <p class={`${props.big ? "text-[18px]" : "text-[14px]"} ${MUTED}`}>Also known as {row().developer_aliases.join(", ")}</p>
        </Show>
        <Show when={props.canEdit}>
          <button type="button" class={`${LINK} ${props.big ? "text-[18px]" : "text-[14px]"}`} onClick={start}>
            {row().developer_name ? "Change the developer" : "Add the developer"}
          </button>
        </Show>
      </>
    }>
      <form onSubmit={save} onKeyDown={keepEnter} class="space-y-3">
        <Labelled label="Developer or builder" labelClass={s.label} error={errors().developer_name}>
          {(a) => (
            <input id={a.id} aria-describedby={a.describedby} aria-invalid={a.invalid} class={s.box} maxLength={200} disabled={busy()}
              ref={(el) => queueMicrotask(() => el.focus())}
              value={name()} onInput={(e) => setName(e.currentTarget.value)} />
          )}
        </Labelled>
        <Labelled label="Other names it is known by" optional labelClass={s.label} help="With a comma between them." error={errors().developer_aliases}>
          {(a) => (
            <input id={a.id} aria-describedby={a.describedby} aria-invalid={a.invalid} class={s.box} maxLength={500} disabled={busy()}
              value={aliases()} onInput={(e) => setAliases(e.currentTarget.value)} />
          )}
        </Labelled>
        <Show when={error()}><InlineError message={error()} /></Show>
        <div class="flex flex-wrap gap-2">
          <Button type="submit" kind="primary" class={props.big ? "!text-[18px] !min-h-[48px]" : ""} disabled={busy()}>{busy() ? "Saving…" : "Save the developer"}</Button>
          <Button type="button" class={props.big ? "!text-[18px] !min-h-[48px]" : ""} disabled={busy()} onClick={() => setOpen(false)}>Cancel</Button>
        </div>
      </form>
    </Show>
  );
}

// The one click of the marking screen, for a list or a project page. Only on a project that is not marked
// yet and that this person may mark; what it is called comes from the server.
export function AwaitedButton(props) {
  getMeta().catch(() => {});
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const label = () => statusLabel(AWAITED) || "RERA awaited";
  const mark = async () => {
    if (busy()) return;
    setBusy(true);
    setError("");
    try {
      const r = await markProject(props.row.id, markBody(AWAITED));
      props.onMarked(r?.data, r?.message || `${props.row.name}: ${label()}.`);
    } catch (e) {
      setError(e?.message || "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Show when={props.row.rera_status === "unmarked" && props.row.can_mark && !typeIsBlank(props.row)}>
      <Button type="button" kind="primary" class="whitespace-nowrap" aria-label={`${label()}: ${props.row.name}`} disabled={busy()} onClick={mark}>
        {busy() ? "Saving…" : label()}
      </Button>
      <Show when={error()}><p role="alert" class={`w-full text-[14px] ${BAD}`}>{error()}</p></Show>
    </Show>
  );
}

// Every change: old value, new value, who, when and the note. Read when it is opened, and again when
// `version` moves (something was saved).
export function ProjectHistory(props) {
  const s = size(props.big);
  return (
    <Fold title="History" class={s.text}>
      {() => <HistoryTable projectId={props.projectId} version={props.version} text={s.text} />}
    </Fold>
  );
}

function HistoryTable(props) {
  getMeta().catch(() => {});                 // the words for the keys; without them the key itself is shown
  const [data, { refetch }] = createResource(
    () => [props.projectId, props.version ?? 0],
    ([id]) => reraHistory(id).then((r) => ({ rows: rowsOf(r) }), (error) => ({ error })),
  );
  const word = (v) => historyWord(v, (k) => statusLabel(k) || typeName(k));
  const th = "px-3 py-2 font-semibold whitespace-nowrap";
  const td = "px-3 py-2 align-top";
  return (
    <Show when={!data()?.error} fallback={
      <Note tone="crimson" role="alert" class={props.text}>
        {data()?.error?.message || "Could not read the history."}{" "}
        <button type="button" class="font-semibold underline" onClick={() => refetch()}>Try again</button>
      </Note>
    }>
      <Show when={data()} fallback={<Loading />}>
        <Show when={data()?.rows?.length} fallback={<p class={MUTED}>Nothing has been changed yet.</p>}>
          <div class={`relative overflow-x-auto ${PANEL}`}>
            <table class={`min-w-full ${props.text} ${INK}`}>
              <thead>
                <tr class={`text-left ${MUTED}`}>
                  <For each={["When", "What", "From", "To", "By", "Note"]}>{(h) => <th scope="col" class={th}>{h}</th>}</For>
                </tr>
              </thead>
              <tbody>
                <For each={data()?.rows}>
                  {(h) => (
                    <tr class="border-t border-brand-line dark:border-gray-700">
                      <td class={`${td} whitespace-nowrap`}>{fmtDay(h.at)}</td>
                      <td class={td}>{h.label || h.what}</td>
                      <td class={td}>{word(h.old) || "Nothing"}</td>
                      <td class={td}>{word(h.new) || "Nothing"}</td>
                      <td class={td}>{h.who || "The system"}</td>
                      <td class={`${td} break-words min-w-[160px]`}>{h.note}</td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </Show>
      </Show>
    </Show>
  );
}

// "Search the RERA website of Uttar Pradesh", only when the server sent a confirmed address.
export function ReraSiteLink(props) {
  return (
    <Show when={siteLink(props.site)}>
      <a href={siteLink(props.site)} target="_blank" rel="noopener noreferrer" class={`font-semibold ${LINK} ${props.class ?? ""}`}>
        Open the RERA website of {props.site.state} (new tab)
      </a>
    </Show>
  );
}

export const markHref = (projectId) => `/rera-status?project_id=${projectId}`;

// ─── The panel on a project's page ────────────────────────────────────────────
//   <ProjectRera projectId={12} projectName="…" />
// Shows nothing for a project outside the RERA rule, and nothing to anybody but the three roles.
export default function ProjectRera(props) {
  const role = currentRole();
  const [data, { mutate, refetch }] = createResource(
    () => (mayMark(role) && props.projectId ? props.projectId : null),
    (id) => findReraProject(id).then((row) => ({ row }), (error) => ({ error })),
  );
  const row = () => data()?.row;
  const [said, setSaid] = createSignal("");
  const [saves, setSaves] = createSignal(0);
  const took = (next, message) => {
    if (next?.id) mutate({ row: next }); else refetch();
    setSaid(message);
    setSaves(saves() + 1);
  };
  const Fact = (p) => (
    <div>
      <p class={`text-[13px] font-medium ${MUTED}`}>{p.label}</p>
      <div class="mt-0.5">{p.children}</div>
    </div>
  );
  return (
    <Show when={mayMark(role)}>
      <Show when={data()?.error}>
        <Note tone="crimson" role="alert">
          Could not read this project's RERA status. {data()?.error?.message}{" "}
          <button type="button" class="font-semibold underline" onClick={() => refetch()}>Try again</button>
        </Note>
      </Show>
      <Show when={row()}>
        <section class={`${PANEL} p-5`} aria-label="RERA status and developer">
          <div class="flex flex-wrap items-center gap-3 mb-4 pb-3 border-b border-brand-line dark:border-gray-700">
            <h2 class={`text-[15px] font-semibold ${INK}`}>RERA status and developer</h2>
            <Pill tone={STATUS_TONE[row().rera_status]}>{row().rera_status_label}</Pill>
            <span class={`text-[13px] ${MUTED}`}>Seen by AAJneeti staff only</span>
          </div>
          <Show when={said()}><p role="status" class="mb-3 text-[14px] font-semibold text-[#0F7350] dark:text-green-300">{said()}</p></Show>
          <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <Show when={!row().property_type}>
              <Fact label="Project type"><TypeEditor row={row()} canEdit={maySetType(row())} onSaved={took} /></Fact>
            </Show>
            <Fact label="RERA number"><p class={`text-[15px] font-semibold break-all ${INK}`}>{orNone(row().rera_number)}</p></Fact>
            <Fact label="Developer"><DeveloperEditor row={row()} canEdit={row().can_edit_developer} onSaved={took} /></Fact>
            <Fact label="Marked">
              <Show when={row().marked_at} fallback={<p class={`text-[15px] ${INK}`}>Nobody has marked it yet</p>}>
                <p class={`text-[15px] ${INK}`}>by {row().marked_by || "somebody"} on {fmtDay(row().marked_at)}</p>
                <Show when={row().searched_on}><p class={`text-[14px] ${MUTED}`}>State RERA website searched on {fmtDay(row().searched_on)}</p></Show>
                <Show when={row().note}><p class={`text-[14px] break-words ${MUTED}`}>{row().note}</p></Show>
              </Show>
            </Fact>
          </div>
          <Show when={row().can_mark || row().can_add_number}>
            <div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px]">
              <AwaitedButton row={row()} onMarked={took} />
              <A href={markHref(row().id)} class={`font-semibold ${LINK}`}>
                {row().rera_status === "unmarked" ? "Other status, a date or a note" : "Change the RERA status"}
              </A>
              <Show when={row().live_campaigns > 0}><span class={MUTED}>{plural(row().live_campaigns, "campaign", "campaigns")} live now</span></Show>
            </div>
          </Show>
          <div class="mt-4"><ProjectHistory projectId={row().id} version={saves()} /></div>
        </section>
      </Show>
    </Show>
  );
}
