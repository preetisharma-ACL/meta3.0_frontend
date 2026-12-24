// What the approving admin reads before a pre-RERA launch, or a change to a live one, goes live (24 Dec
// 2026): the type, the project's RERA status and note, the developer, the letter, the public source, the
// lawyer's conditions, the ad text and videos as they will run, the lead form, what still stands in the
// way, and the admin's own ticks. Used in Inbox ▸ Approvals and in the approval card on the launch page.
//
//   <PreReraApproval d={row.pre_rera_card} admin={isAdmin} onTick={(tick) => promise of true} />
//
//   d       the server's block (apps/prerera/launch_views.approval_block)
//   admin   this person is an admin. A Tier 1 manager reads it all and ticks nothing here
//   onlyAd  the ad text, the videos and the lead form alone: the launch page shows the rest already
//
// AAJneeti staff only: the developer's name is in it. Nothing is asked for a client login (the server sends
// them no block), and nothing here approves or allows anything.
import { For, Show, createSignal } from "solid-js";
import { currentRole } from "../../components/crm/ui";
import { isStaffRole } from "../../components/prerera/preReraLogic";
import { Issues, Pill, PublicSource, SETTINGS_HREF, Ticks, markHref } from "../../components/prerera/LaunchPanel";
import { mediaUrl } from "../../services/chat";
import { detailLabel, openLaunchSource, openLetter } from "../../services/preRera";
import { HELP, INK, LINK, MUTE } from "./meta/metaStyle";
import { ONLY_ADMIN, adName, blockerText, hasSource, letterState, mayTick, saidDay, sourceNeeded, standsText, videoOf } from "./preReraRules";

const RED = "text-[#b3261e] dark:text-[#f28b82]";
const BOX = "rounded-md border border-[#dcdfe3] dark:border-[#3e4042]";
const H = `text-[14px] font-bold ${INK}`;
const STATUS_TONE = { unmarked: "red", number_missing: "amber", awaited: "blue", registered: "green" };

const Row = (p) => (
  <div class="py-2 border-b border-[#dcdfe3] dark:border-[#3e4042] last:border-0 sm:grid sm:grid-cols-[170px_minmax(0,1fr)] sm:gap-4">
    <dt class={`text-[13px] font-semibold ${MUTE}`}>{p.label}</dt>
    <dd class={`min-w-0 text-[14px] break-words ${INK}`}>{p.children}</dd>
  </div>
);
const None = (p) => <span class={`font-semibold ${RED}`}>{p.children}</span>;

export default function PreReraApproval(props) {
  const staff = isStaffRole(currentRole());
  const d = () => (staff ? props.d : null);
  const [busy, setBusy] = createSignal(false);
  const [err, setErr] = createSignal("");
  // Private files: fetched with the login and opened in a new tab.
  const open = async (call) => {
    setBusy(true);
    setErr("");
    try { await call(); } catch (e) { setErr(e?.message || "The file could not be opened."); } finally { setBusy(false); }
  };
  const tick = async (t) => {
    setBusy(true);
    setErr("");
    try { return (await props.onTick?.(t)) !== false; } catch (e) { setErr(e?.message || "Could not save the tick."); return false; } finally { setBusy(false); }
  };
  const blockers = () => d()?.blockers || [];
  const project = () => d()?.project || {};

  return (
    <Show when={d()}>
      <section class={`${props.class ?? "mt-2"} ${BOX} bg-white dark:bg-[#242526] p-3 sm:p-4`} aria-label={props.onlyAd ? "The ad as it will run" : "Pre-RERA details"}>
        <Show when={d().error}><p role="alert" class={`mb-2 text-[14px] font-semibold ${RED}`}>{d().error}</p></Show>
        <Show when={!props.onlyAd}>
          <div class="mb-1 flex flex-wrap items-center gap-2">
            <h3 class={H}>{props.admin ? "Read this before you approve" : "Pre-RERA details"}</h3>
            <Show when={!d().error}><Pill tone={blockers().length ? "red" : "green"}>{standsText(blockers().length)}</Pill></Show>
          </div>
          <Show when={!props.admin}><p class={`mb-1 text-[14px] font-semibold ${INK}`}>{ONLY_ADMIN} It is a pre-RERA campaign, so a Tier 1 manager is not enough.</p></Show>
          <Show when={d().project}>
            <Facts />
          </Show>
        </Show>
        <TheAd />
        <Show when={!props.onlyAd}>
          <Show when={d().issues?.length}>
            <h4 class={`mt-4 mb-1.5 ${H}`}>What breaks the rules of this type</h4>
            <Issues issues={d().issues} />
          </Show>
          <Show when={blockers().length}>
            <h4 class={`mt-4 mb-1.5 ${H}`}>What stands in the way</h4>
            <ul class="rounded-md border border-[#f3c7c3] dark:border-[#6b2f2b] divide-y divide-[#f3c7c3] dark:divide-[#6b2f2b]">
              <For each={blockers()}>
                {(b) => (
                  <li class="px-3 py-2">
                    <p class={`text-[14px] font-semibold ${INK}`}>{b.title}</p>
                    <p class={`text-[14px] ${RED}`}>{blockerText(b, d())}</p>
                    <Show when={props.admin && b.action?.kind === "pre_rera_settings"}>
                      <a class={`text-[14px] ${LINK}`} href={SETTINGS_HREF} target="_blank" rel="noopener">{b.action.label || "Open the pre-RERA settings"} (new tab)</a>
                    </Show>
                    <Show when={(b.action?.kind === "mark_rera" || (props.admin && b.action?.kind === "verify_letter")) && project().id}>
                      <a class={`text-[14px] ${LINK}`} href={markHref(project().id)} target="_blank" rel="noopener">{b.action.label || "Open the project's RERA page"} (new tab)</a>
                    </Show>
                  </li>
                )}
              </For>
            </ul>
            <p class={HELP}>Nobody can allow these, an admin included. Each one goes away when it is done.</p>
          </Show>
          <Show when={d().ticks?.length}>
            <h4 class={`mt-4 mb-1.5 ${H}`}>Ticks</h4>
            <Ticks ticks={d().ticks} busy={busy()} can={(t) => mayTick(t, { admin: !!props.admin })} onTick={tick} />
          </Show>
        </Show>
        <Show when={err()}><p role="alert" class={`mt-2 text-[14px] font-semibold ${RED}`}>{err()}</p></Show>
      </section>
    </Show>
  );

  function Facts() {
    const letter = () => d().letter;
    const theirs = () => Object.entries(letter()?.confirmed_details || {}).filter(([, v]) => v);
    return (
      <dl>
        <Row label="Pre-RERA type">{d().type_name || <None>Not chosen</None>}</Row>
        <Row label="RERA status">
          <span class="flex flex-wrap items-center gap-2">
            <b>{project().name}</b><Pill tone={STATUS_TONE[project().rera_status]}>{project().rera_status_label}</Pill>
          </span>
          <Show when={project().searched_on}><span class={`block mt-0.5 text-[13px] ${MUTE}`}>State RERA website searched on {saidDay(project().searched_on)}</span></Show>
          <Show when={project().note}><span class="block mt-0.5 whitespace-pre-wrap">{project().note}</span></Show>
        </Row>
        <Row label="Developer">
          {project().developer_name || <None>Not filled in</None>}
          <span class={`block text-[13px] ${MUTE}`}>For AAJneeti staff. It is never shown to a client login.</span>
        </Row>
        <Row label="Did the developer ask?">
          {d().developer_asked === true ? "Yes" : d().developer_asked === false ? "No" : <None>Not answered</None>}
        </Row>
        <Row label="Developer's letter">
          <Show when={letter()} fallback={d().developer_asked === true ? <None>No letter on file</None> : "None. It is needed only when the developer asked."}>
            <span class="block">
              {[letter().developer_company, [letter().signatory_name, letter().signatory_designation].filter(Boolean).join(", "), letter().signed_on && `signed on ${saidDay(letter().signed_on)}`].filter(Boolean).join(" · ")}
            </span>
            <span class={`block text-[13px] ${letter().verified_at && !letter().withdrawn_at ? MUTE : `font-semibold ${RED}`}`}>{letterState(letter())}</span>
            <Show when={theirs().length}>
              <span class={`block mt-1 text-[13px] font-semibold ${MUTE}`}>Confirmed in the letter</span>
              <ul class="list-disc pl-5"><For each={theirs()}>{([k, v]) => <li>{detailLabel(k) || k.replace(/_/g, " ")}: “{v}”</li>}</For></ul>
            </Show>
            <button type="button" class={`text-left ${LINK}`} disabled={busy()} onClick={() => open(() => openLetter(letter()))}>
              Open the letter{letter().file_name ? ` (${letter().file_name})` : ""}
            </button>
          </Show>
        </Row>
        <Row label="Public source">
          <Show when={hasSource(d().public_source)} fallback={sourceNeeded(d()) ? <None>Not recorded</None> : "None recorded. This type does not need one."}>
            <PublicSource source={d().public_source} opening={busy()} onOpen={() => open(() => openLaunchSource(d().launch_id, d().public_source.file_name))} />
          </Show>
        </Row>
        <Row label="Lawyer's conditions"><span class="whitespace-pre-wrap">{d().conditions || "None written on the OK on file."}</span></Row>
        <Row label="Facebook Page">{d().page_name || <span class={MUTE}>Not chosen</span>}</Row>
      </dl>
    );
  }

  function TheAd() {
    const form = () => d().lead_form;
    return (
      <>
        <Show when={d().ads}>
          <h4 class={`${props.onlyAd ? "" : "mt-4"} mb-1.5 ${H}`}>{d().ads.length === 1 ? "The ad, as it will run" : `The ${d().ads.length} ads, as they will run`}</h4>
          <Show when={d().ads.length} fallback={<p class={`text-[14px] ${MUTE}`}>No ad in this one.</p>}>
            <ul class="grid gap-3 lg:grid-cols-2">
              <For each={d().ads}>
                {(ad, i) => (
                  <li class={`${BOX} p-3 min-w-0`}>
                    <p class={`text-[13px] font-semibold ${MUTE} break-words`}>{adName(ad, i())}</p>
                    <Show when={ad.video}><Media v={ad.video} name={adName(ad, i())} /></Show>
                    <p class={`mt-2 text-[14px] whitespace-pre-wrap break-words ${INK}`} dir="auto">{ad.primary_text || "No text."}</p>
                    <Show when={ad.headline}><p class={`mt-1.5 text-[14px] font-semibold break-words ${INK}`} dir="auto">{ad.headline}</p></Show>
                    <Show when={ad.description}><p class={`text-[13px] break-words ${MUTE}`} dir="auto">{ad.description}</p></Show>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </Show>
        <Show when={form()}>
          <h4 class={`mt-4 mb-1.5 ${H}`}>Lead form</h4>
          <div class={`${BOX} p-3 text-[14px] ${INK}`}>
            <p class="font-semibold break-words">{form().name || (form().id ? `Form ${form().id}` : "No form chosen")}</p>
            <Show when={form().read} fallback={
              <Show when={form().id}><p class={`mt-1 ${MUTE}`}>Meta could not be asked what is in this form just now. Open it in Meta before you approve.</p></Show>
            }>
              <Show when={form().intro}><p class="mt-1 whitespace-pre-wrap break-words" dir="auto">{form().intro}</p></Show>
              <Show when={form().questions?.length}>
                <p class={`mt-2 text-[13px] font-semibold ${MUTE}`}>Questions</p>
                <ul class="list-disc pl-5">
                  <For each={form().questions}>{(q) => <li>{q.label}<Show when={q.options?.length}><span class={MUTE}>: {q.options.join(", ")}</span></Show></li>}</For>
                </ul>
              </Show>
              <Show when={form().thank_you}>
                <p class={`mt-2 text-[13px] font-semibold ${MUTE}`}>Thank-you page</p>
                <p class="whitespace-pre-wrap break-words" dir="auto">{form().thank_you}</p>
              </Show>
              <Show when={form().website}><p class={`mt-1 break-all ${MUTE}`}>Website: {form().website}</p></Show>
              <Show when={form().privacy_url}><p class={`break-all ${MUTE}`}>Privacy policy: {form().privacy_url}</p></Show>
            </Show>
          </div>
        </Show>
      </>
    );
  }

  // The video itself when its file is on this server; else its picture and where to see it.
  function Media(p) {
    const v = () => videoOf(p.v);
    return (
      <div class="mt-1.5">
        <Show when={v().play} fallback={
          <>
            <Show when={v().picture}><img src={mediaUrl(v().picture)} alt={`Picture of ${p.name}`} loading="lazy" class="max-h-56 rounded-md bg-black/5" /></Show>
            <Show when={p.v.is_video}>
              <p class={`mt-1 text-[13px] ${MUTE}`}>
                This video's file is not on this server, so it can't be played here. Watch it in Meta Ads Manager before you tick.
              </p>
            </Show>
          </>
        }>
          <video controls playsinline preload="metadata" src={mediaUrl(v().play)} poster={mediaUrl(v().picture) || undefined} aria-label={p.name}
            class="max-h-72 w-full rounded-md bg-black" />
        </Show>
        <p class={`mt-1 text-[13px] break-all ${MUTE}`}>{[p.v.library_code, p.v.file_name].filter(Boolean).join(" · ")}</p>
      </div>
    );
  }
}
