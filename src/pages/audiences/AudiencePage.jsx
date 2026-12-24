import { For, Show, createResource, createSignal } from "solid-js";
import { A, useParams, useSearchParams } from "@solidjs/router";
import { Button, Card, Loading, PageHeader, fmtWhen } from "../../components/crm/ui";
import { InlineError, Modal } from "../../components/proposals/ProposalUI";
import { BOX, Fold, INK, LINK, Labelled, MUTED, Note, Pill, fieldErrors, useNotice } from "../prerera/bits";
import { editAudience, getAudience, restartAudience, stopAudience, suggestAudience } from "../../services/audiences";
import { scopeKey } from "../../stores/cmScope";
import { AudienceCard, AudienceChips, CodeLink, NumbersLine, SettingsList } from "../../components/audiences/shared/bits";
import { audienceRules } from "../../components/audiences/shared/feature";
import {
  LIBRARY, compareLine, cplText, cpqlText, costPerVisitText, datesText, dayText, errorWords, howMany, isNew, known, money, newAudiencePath,
  noResults, plural, qualifiedPctText, qualifiedText, settingsOf, shareText, useInLaunchPath, whyNotPickable,
} from "../../components/audiences/shared/words.js";
import { historyNames, rangeOf } from "./audienceLogic";
import { Failed, Gate, GhostLink, Part, Period, PrimaryLink, ProductType, ProjectPick } from "./parts";

// One audience: its settings, why it was made, and where it ran with what result. The settings never change: "Copy and
// change" makes a new code. A campaign manager reads "Another client" as the server sent it: with no link, and nothing
// on this page tells them more.
export default () => {
  const params = useParams();
  return <Gate><Show when={params.code} keyed>{(code) => <Audience code={code} />}</Show></Gate>;
};

function Audience(props) {
  const toast = useNotice();
  const [sp, setSp] = useSearchParams();
  const [open, setOpen] = createSignal("");                 // "edit" | "suggest" | ""
  const [busy, setBusy] = createSignal(false);
  const [data, { refetch }] = createResource(
    () => ({ ...rangeOf(sp), _k: scopeKey() }),
    ({ _k, ...range }) => getAudience(props.code, range).then((r) => (r?.data ? { a: r.data } : { error: new Error("") }), (e) => ({ error: e })),
  );
  const a = () => data.latest?.a;
  const n = () => a()?.numbers;
  const may = (what) => a()?.may?.[what] === true;
  const inUse = () => a()?.is_active !== false;
  const flip = async () => {
    if (busy()) return;
    setBusy(true);
    const stop = inUse();
    try {
      const r = await (stop ? stopAudience(props.code) : restartAudience(props.code));
      toast.show(r?.message || (stop ? "Not in use now. Nobody can pick it, and its history stays." : "In use again."));
      await refetch();
    } catch (e) {
      toast.show(errorWords(e, "Could not change it. Try again."), "crimson");
    } finally {
      setBusy(false);
    }
  };
  const changed = (message) => { setOpen(""); toast.show(message); refetch(); };
  const copyCode = async () => {
    try { await navigator.clipboard.writeText(props.code); toast.show("Code copied."); } catch { toast.show("Could not copy. Select the code instead.", "crimson"); }
  };
  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <toast.View />
      <A href={LIBRARY} class={`inline-flex items-center min-h-[40px] text-[14px] font-semibold ${LINK}`}>All audiences</A>
      <Show when={a()} fallback={<Show when={data.latest?.error} fallback={<Loading />}><NotThere error={data.latest.error} onRetry={refetch} /></Show>}>
        <PageHeader title={a().name} />
        <div class="-mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <span class="inline-flex items-center gap-1">
            <span class={`font-mono text-[16px] font-bold ${INK}`}>{a().code}</span>
            <button type="button" class={`px-1.5 min-h-[40px] text-[13px] font-semibold ${LINK}`} aria-label={`Copy the code ${a().code}`} onClick={copyCode}>Copy</button>
          </span>
          <AudienceChips a={a()} />
        </div>
        <div class="mt-3 flex flex-wrap gap-2">
          <Show when={a().pickable}><PrimaryLink href={useInLaunchPath(a().code)}>Use in a new campaign</PrimaryLink></Show>
          <Show when={a().kind === "ads_manager"} fallback={<Show when={a().kind !== "lookalike"}><GhostLink href={newAudiencePath({ way: "hand", from: a().code })}>Copy and change</GhostLink></Show>}>
            <PrimaryLink href={newAudiencePath({ way: "hand", from: a().code })}>Copy the parts we can use</PrimaryLink>
          </Show>
          <Show when={may("suggest") && a().kind === "plain"}><Button type="button" onClick={() => setOpen("suggest")}>Suggest for a project</Button></Show>
          <Show when={may("edit")}><Button type="button" onClick={() => setOpen("edit")}>Edit</Button></Show>
          <Show when={may("stop")}><Button type="button" disabled={busy()} onClick={flip}>{busy() ? "Saving…" : inUse() ? "Stop using" : "Use again"}</Button></Show>
        </div>
        <Show when={whyNotPickable(a())}><Note tone={a().needs_attention ? "crimson" : "gold"} class="mt-4 text-[15px]">{whyNotPickable(a())}</Note></Show>

        <div class="mt-5 grid gap-5 xl:grid-cols-2 items-start">
          <Part title="Settings" sub="These never change. A change makes a new code.">
            <SettingsList rows={a().settings?.length ? a().settings : settingsOf(a().targeting)} />
            <Show when={!a().settings?.length && a().extra?.length}>
              <div class="mt-4 border-t border-brand-line dark:border-gray-700 pt-3">
                <p class={`text-[14px] font-semibold ${INK}`}>Also set in Ads Manager</p>
                <ul class={`mt-1 list-disc pl-5 space-y-0.5 text-[14px] ${INK}`}><For each={a().extra}>{(t) => <li>{t}</li>}</For></ul>
              </div>
            </Show>
          </Part>
          <Part title="Who this is, and why"><Why a={a()} /></Part>
        </div>

        <section class="mt-6" aria-label="Results">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <h2 class={`text-[20px] font-bold ${INK}`}>Results</h2>
            <div class="grid gap-3 w-full sm:w-auto sm:grid-flow-col sm:auto-cols-[minmax(190px,auto)]"><Period sp={sp} set={setSp} rules={audienceRules()} /></div>
          </div>
          <div class={`mt-3 space-y-5 transition-opacity ${data.loading ? "opacity-60" : ""}`} aria-busy={data.loading}>
            <Show when={data.latest?.error}><Failed error={data.latest.error} onRetry={refetch} /></Show>
            <Results n={n()} />
            <Part title="Where it ran"><History rows={a().history ?? []} /></Part>
            <Show when={a().by_creative?.length}><Part title="By creative" sub="The same audience with each video or image."><ByCreative rows={a().by_creative} /></Part></Show>
            <Show when={a().other_cities?.length}>
              <Part title="Same people, other cities" sub="The same settings with another place.">
                <Show when={!noResults(a().other_cities_total)}>
                  <div class="mb-4 rounded-xl bg-[#F8F9FC] dark:bg-gray-800 p-4">
                    <p class={`mb-2 text-[14px] font-semibold ${INK}`}>All cities together</p>
                    <NumbersLine n={a().other_cities_total} />
                  </div>
                </Show>
                <div class="grid gap-3 lg:grid-cols-2"><For each={a().other_cities}>{(o) => <AudienceCard a={o} />}</For></div>
              </Part>
            </Show>
          </div>
        </section>
        <Show when={a().log?.length}>
          <Fold class="mt-6 text-[15px] [&>summary]:py-2.5" title="Who changed what">
            {() => (
              <ul class="space-y-1.5">
                <For each={a().log}>{(l) => <li class={`text-[14px] break-words ${INK}`}><span class={MUTED}>{fmtWhen(l.at)}</span> · {l.who || "META 3.0"}: {l.words}</li>}</For>
              </ul>
            )}
          </Fold>
        </Show>
        <EditBox open={open() === "edit"} a={a()} onClose={() => setOpen("")} onSaved={() => changed("Saved.")} />
        <SuggestBox open={open() === "suggest"} a={a()} onClose={() => setOpen("")} onSaved={changed} />
      </Show>
    </div>
  );
}

const NotThere = (props) => (
  <Card class="mt-2 px-5 py-12 text-center">
    <p class={`text-[17px] font-semibold ${INK}`}>{props.error?.status === 404 ? "There is no audience with this code." : errorWords(props.error, "Could not open this audience.")}</p>
    <div class="mt-4 flex justify-center gap-2">
      <Show when={props.error?.status !== 404}><Button type="button" onClick={() => props.onRetry()}>Try again</Button></Show>
      <GhostLink href={LIBRARY}>Open the library</GhostLink>
    </div>
  </Card>
);

function Why(props) {
  const a = () => props.a;
  const Row = (p) => <div class="grid gap-1 sm:grid-cols-[140px_minmax(0,1fr)]"><dt class={`text-[14px] ${MUTED}`}>{p.label}</dt><dd class={`text-[15px] break-words ${INK}`}>{p.children}</dd></div>;
  return (
    <>
      <p class={`text-[15px] leading-relaxed whitespace-pre-line break-words ${a().why ? INK : MUTED}`}>{a().why || "Nobody has written why yet. Press Edit to add a line."}</p>
      <dl class="mt-4 space-y-3">
        <Row label="Made by">{[a().made_by || "META 3.0", dayText(a().made_at)].filter(Boolean).join(", ")}</Row>
        <Row label="How">{a().source_label}</Row>
        <Row label="Product type">{a().property_type_label || "Not set"}</Row>
        <Row label="City">{a().city || "Not set"}</Row>
        <Show when={a().based_on}><Row label="Made from"><CodeLink a={a().based_on} /> {a().based_on.name}</Row></Show>
        <Show when={a().made_from_it?.length}>
          <Row label="Made from this"><span class="flex flex-wrap gap-x-3 gap-y-1"><For each={a().made_from_it}>{(o) => <CodeLink a={o} />}</For></span></Row>
        </Show>
        <Show when={a().suggested_for?.length || a().suggested_elsewhere}>
          <Row label="Suggested for">
            <span class="flex flex-wrap items-center gap-1.5">
              <For each={a().suggested_for}>{(p) => <Pill tone="navy" class="!whitespace-normal">{p.name}</Pill>}</For>
              <Show when={a().suggested_elsewhere}><span class={`text-[14px] ${MUTED}`}>{plural(a().suggested_elsewhere, "project")} of other clients</span></Show>
            </span>
          </Row>
        </Show>
      </dl>
    </>
  );
}

// ─── Numbers ──────────────────────────────────────────────────────────────────
const Big = (props) => (
  <Card class="px-4 py-3.5">
    <p class={`text-[13px] font-semibold ${MUTED}`}>{props.label}</p>
    <p class={`mt-1 ${known(props.value) ? `text-[20px] font-semibold tabular-nums ${INK}` : `text-[16px] ${MUTED}`}`}>{props.value}</p>
  </Card>
);
function Results(props) {
  const n = () => props.n;
  return (
    <Show when={!noResults(n())} fallback={<Card class="px-5 py-8 text-center"><p class={`text-[15px] ${MUTED}`}>{noResults(n())}.{isNew(n()) ? " Results come here once a campaign has run with it." : " Choose a longer period to see older results."}</p></Card>}>
      <div>
        <div class="grid gap-3 grid-cols-2 lg:grid-cols-4">
          <Big label="Spend" value={money(n().spend)} />
          <Big label="Leads" value={howMany(n().leads)} />
          <Big label="Cost per lead" value={cplText(n())} />
          <Big label="Cost per qualified lead" value={cpqlText(n())} />
        </div>
        <Show when={compareLine(n())}><p class={`mt-3 text-[15px] font-semibold ${INK}`}>{compareLine(n())}</p></Show>
        <Show when={n().assumed}><p class={`mt-1 text-[14px] ${MUTED}`}>Some of these results are assumed: Meta shows only today's audience of an old ad set.</p></Show>
        <Fold class="mt-3 text-[15px] [&>summary]:py-2.5" title="More numbers">
          {() => (
            <dl class="grid gap-x-6 gap-y-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
              <For each={[
                ["Leads per day", n().leads_per_day != null ? Number(n().leads_per_day).toFixed(1) : howMany(null)], ["Qualified leads", qualifiedText(n())],
                ["Qualified", qualifiedPctText(n())], ["Leads with feedback", shareText(n().feedback_pct)], ["Site visits", howMany(n().visits)],
                ["Cost per site visit", costPerVisitText(n())], ["Bookings", howMany(n().bookings)], ["Brokers", shareText(n().broker_pct)], ["Junk", shareText(n().junk_pct)],
                ["Used in", `${plural(n().campaigns ?? 0, "campaign")}, ${plural(n().projects ?? 0, "project")}, ${plural(n().clients ?? 0, "client")}`],
              ]}>
                {([label, value]) => <div><dt class={`text-[13px] ${MUTED}`}>{label}</dt><dd class={`text-[15px] ${known(value) ? `font-semibold ${INK}` : MUTED}`}>{value}</dd></div>}
              </For>
            </dl>
          )}
        </Fold>
      </div>
    </Show>
  );
}

const TH = "px-3 py-2.5 font-semibold whitespace-nowrap";
const TD = "px-3 py-3 align-top text-[14px]";
const Num = (props) => <td class={`${TD} text-right tabular-nums ${known(props.text) ? INK : MUTED}`}>{props.text}</td>;
// What makes a row different: still running, changed by Meta itself, or only assumed.
const marks = (r) => [
  r.running && { text: "Running now", tone: "green" },
  r.how === "meta" && { text: r.how_label || "Changed by Meta", tone: "navy" },
  r.sure === "assumed" && { text: "Assumed", tone: "gold", title: r.sure_label },
  r.sure === "unknown" && { text: "Not known", tone: "gold", title: r.sure_label },
].filter(Boolean);
const Marks = (props) => <Show when={marks(props.r).length}><span class="mt-1 flex flex-wrap gap-1.5"><For each={marks(props.r)}>{(m) => <span title={m.title}><Pill tone={m.tone}>{m.text}</Pill></span>}</For></span></Show>;
const Named = (props) => <Show when={props.of.href} fallback={props.of.text}><A class={LINK} href={props.of.href}>{props.of.text}</A></Show>;

function History(props) {
  return (
    <Show when={props.rows.length} fallback={<p class={`text-[14px] ${MUTED}`}>It has not run in this period.</p>}>
      <div class="hidden lg:block overflow-x-auto -mx-2">
        <table class="w-full text-left">
          <thead>
            <tr class={`border-b border-brand-line dark:border-gray-700 text-[13px] ${MUTED}`}>
              <th scope="col" class={TH}>Project</th><th scope="col" class={TH}>Client</th><th scope="col" class={TH}>Campaign</th><th scope="col" class={TH}>Dates</th>
              <For each={["Spend", "Leads", "Cost per lead", "Qualified"]}>{(t) => <th scope="col" class={`${TH} text-right`}>{t}</th>}</For>
              <th scope="col" class="px-3 py-2.5 font-semibold text-right">Cost per qualified lead</th>
            </tr>
          </thead>
          <tbody>
            <For each={props.rows}>
              {(r) => (
                <tr class="border-b last:border-0 border-brand-line/60 dark:border-gray-700/70">
                  <td class={`${TD} min-w-[120px] break-words ${INK}`}><Named of={historyNames(r).project} /></td>
                  <td class={`${TD} min-w-[110px] break-words ${INK}`}>{historyNames(r).client}</td>
                  <td class={`${TD} min-w-[180px] max-w-[300px] break-words ${INK}`}><Named of={historyNames(r).campaign} /><Marks r={r} /></td>
                  <td class={`${TD} min-w-[120px] ${INK}`}>{datesText(r)}</td>
                  <Num text={money(r.spend)} /><Num text={howMany(r.leads)} /><Num text={cplText(r)} /><Num text={qualifiedText(r)} /><Num text={cpqlText(r)} />
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </div>
      <ul class="lg:hidden divide-y divide-brand-line dark:divide-gray-700">
        <For each={props.rows}>
          {(r) => (
            <li class="py-4 first:pt-0 last:pb-0">
              <p class={`text-[15px] font-semibold break-words ${INK}`}><Named of={historyNames(r).project} /></p>
              <p class={`text-[14px] break-words ${MUTED}`}>{historyNames(r).client}</p>
              <p class={`text-[14px] break-words ${INK}`}><Named of={historyNames(r).campaign} /></p>
              <p class={`text-[13px] ${MUTED}`}>{datesText(r)}</p>
              <Marks r={r} />
              <SmallNumbers r={r} />
            </li>
          )}
        </For>
      </ul>
    </Show>
  );
}
const SmallNumbers = (props) => (
  <dl class="mt-2 grid grid-cols-2 gap-x-4 gap-y-2">
    <For each={[["Spend", money(props.r.spend)], ["Leads", howMany(props.r.leads)], ["Cost per lead", cplText(props.r)], ["Qualified", qualifiedText(props.r)], ["Cost per qualified lead", cpqlText(props.r)]]}>
      {([label, value]) => <div><dt class={`text-[13px] ${MUTED}`}>{label}</dt><dd class={`text-[15px] tabular-nums ${known(value) ? `font-semibold ${INK}` : MUTED}`}>{value}</dd></div>}
    </For>
  </dl>
);

const creativeName = (r) => r.code || r.title || "Not known which creative";
function ByCreative(props) {
  const Name = (p) => (
    <>
      <span class={`font-semibold ${p.r.code ? "font-mono" : ""}`}>{creativeName(p.r)}</span>
      <Show when={p.r.code && p.r.title}><span class={`block text-[13px] ${MUTED}`}>{p.r.title}</span></Show>
    </>
  );
  return (
    <>
      <div class="hidden md:block overflow-x-auto -mx-2">
        <table class="w-full text-left">
          <thead>
            <tr class={`border-b border-brand-line dark:border-gray-700 text-[13px] ${MUTED}`}>
              <th scope="col" class={TH}>Creative</th>
              <For each={["Spend", "Leads", "Cost per lead", "Qualified", "Cost per qualified lead"]}>{(t) => <th scope="col" class={`${TH} text-right`}>{t}</th>}</For>
            </tr>
          </thead>
          <tbody>
            <For each={props.rows}>
              {(r) => (
                <tr class="border-b last:border-0 border-brand-line/60 dark:border-gray-700/70">
                  <td class={`${TD} break-words ${INK}`}><Name r={r} /></td>
                  <Num text={money(r.spend)} /><Num text={howMany(r.leads)} /><Num text={cplText(r)} /><Num text={qualifiedText(r)} /><Num text={cpqlText(r)} />
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </div>
      <ul class="md:hidden divide-y divide-brand-line dark:divide-gray-700">
        <For each={props.rows}>{(r) => <li class={`py-3 first:pt-0 last:pb-0 text-[15px] break-words ${INK}`}><Name r={r} /><SmallNumbers r={r} /></li>}</For>
      </ul>
    </>
  );
}

// ─── The two boxes ────────────────────────────────────────────────────────────
function EditBox(props) {
  return (
    <Modal open={props.open} busy={false} width="max-w-lg" title="Edit the audience" onClose={() => props.onClose()}>
      <EditForm a={props.a} onClose={props.onClose} onSaved={props.onSaved} />
    </Modal>
  );
}
function EditForm(props) {
  const was = { name: props.a.name ?? "", why: props.a.why ?? "", property_type: props.a.property_type ?? "", city: props.a.city ?? "" };
  const [f, setF] = createSignal(was);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal(null);
  const set = (k) => (v) => setF({ ...f(), [k]: v });
  const errors = () => fieldErrors(error());
  const save = async (e) => {
    e.preventDefault();
    if (busy()) return;
    // Only what was changed is sent, so what somebody else changed meanwhile stays.
    const body = Object.fromEntries(Object.entries(f()).map(([k, v]) => [k, v.trim()]).filter(([k, v]) => v !== was[k]));
    if (!Object.keys(body).length) return props.onClose();
    setBusy(true);
    setError(null);
    try {
      await editAudience(props.a.code, body);
      props.onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form class="space-y-4" onSubmit={save} noValidate>
      <Labelled label="Name" error={errors().name}>{(a) => <input id={a.id} data-autofocus aria-describedby={a.describedby} class={BOX} maxLength={160} value={f().name} onInput={(e) => set("name")(e.currentTarget.value)} />}</Labelled>
      <Labelled label="Who this is, and why" optional error={errors().why}>{(a) => <textarea id={a.id} aria-describedby={a.describedby} class={BOX} rows={4} maxLength={600} value={f().why} onInput={(e) => set("why")(e.currentTarget.value)} />}</Labelled>
      <div class="grid gap-4 sm:grid-cols-2">
        <ProductType value={f().property_type} onChange={set("property_type")} />
        <Labelled label="City" labelClass="text-[13px]" error={errors().city}>{(a) => <input id={a.id} aria-describedby={a.describedby} class={BOX} maxLength={100} value={f().city} onInput={(e) => set("city")(e.currentTarget.value)} />}</Labelled>
      </div>
      <p class={`text-[13px] ${MUTED}`}>The code and the settings stay as they are.</p>
      <Show when={error()}><InlineError message={errorWords(error(), "Could not save. Try again.")} /></Show>
      <div class="flex justify-end gap-2">
        <Button type="button" disabled={busy()} onClick={() => props.onClose()}>Cancel</Button>
        <Button type="submit" kind="primary" disabled={busy()}>{busy() ? "Saving…" : "Save"}</Button>
      </div>
    </form>
  );
}

function SuggestBox(props) {
  return (
    <Modal open={props.open} busy={false} width="max-w-lg" title="Suggest for a project" onClose={() => props.onClose()}>
      <SuggestForm a={props.a} onClose={props.onClose} onSaved={props.onSaved} />
    </Modal>
  );
}
function SuggestForm(props) {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal(null);
  const have = () => props.a.suggested_for ?? [];
  const run = async (projects, add, message) => {
    if (busy()) return;
    setBusy(true);
    setError(null);
    try {
      await suggestAudience(props.a.code, projects, add);
      props.onSaved(message);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="space-y-4">
      <p class={`text-[14px] ${MUTED}`}>It then comes first when somebody launches a campaign for that project.</p>
      <ProjectPick autofocus value={null} onPick={(p) => run([p.id], true, `Suggested for ${p.name}.`)} disabled={busy()} />
      <Show when={error()}><InlineError message={errorWords(error(), "Could not save. Try again.")} /></Show>
      <Show when={have().length} fallback={<div class="h-32" />}>
        <div class="min-h-[128px]">
          <p class={`text-[14px] font-semibold ${INK}`}>Suggested now for</p>
          <ul class="mt-1 divide-y divide-brand-line dark:divide-gray-700">
            <For each={have()}>
              {(p) => (
                <li class="flex items-center justify-between gap-3">
                  <span class={`min-w-0 break-words text-[15px] ${INK}`}>{p.name}</span>
                  <button type="button" class={`shrink-0 px-2 min-h-[44px] text-[14px] font-semibold ${LINK}`} disabled={busy()} aria-label={`Remove ${p.name}`}
                    onClick={() => run(have().filter((x) => x.id !== p.id).map((x) => x.id), false, `No longer suggested for ${p.name}.`)}>Remove</button>
                </li>
              )}
            </For>
          </ul>
        </div>
      </Show>
      <div class="flex justify-end"><Button type="button" disabled={busy()} onClick={() => props.onClose()}>Close</Button></div>
    </div>
  );
}
