// What the approver reads before a pre-RERA launch, or a change to a live one, goes live (24 Dec 2026): the
// type, the project and its status, the builder, the details the ad gives, what to look at, the ad text and
// videos as they will run, the lead form, and what still stands in the way. Used in Inbox ▸ Approvals and in
// the approval card on the launch page. The Approve button is the page's own, once, under all of it.
//
//   <PreReraApproval d={row.pre_rera_card} />
//
//   d       the server's block (apps/prerera/launch_views.approval_block). `can_approve` is about this person
//   onlyAd  the details, what to look at, the ad text, the videos and the lead form: the launch page shows
//           the rest already
//
// AAJneeti staff only: the builder's name is in it. Nothing is asked for a client login (the server sends
// them no block), and nothing here approves or allows anything.
import { For, Show } from "solid-js";
import { currentRole } from "../../components/crm/ui";
import { isStaffRole } from "../../components/prerera/preReraLogic";
import { Issues, Pill, PublicSource, SETTINGS_HREF, isAdminHere, markHref } from "../../components/prerera/LaunchPanel";
import { mediaUrl } from "../../services/chat";
import { HELP, INK, LINK, MUTE } from "./meta/metaStyle";
import { adName, contentRest, saidDay, standsText, videoOf } from "./preReraRules";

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

export default function PreReraApproval(props) {
  const staff = isStaffRole(currentRole());
  const d = () => (staff ? props.d : null);
  const blockers = () => d()?.blockers || [];
  const project = () => d()?.project || {};
  const wordsOf = (b) => (b.key === "pre_rera_content" ? d()?.issues || [] : []);

  return (
    <Show when={d()}>
      <section class={`${props.class ?? "mt-2"} ${BOX} bg-white dark:bg-[#242526] p-3 sm:p-4`} aria-label={props.onlyAd ? "The ad as it will run" : "Pre-RERA details"}>
        <Show when={d().error}><p role="alert" class={`mb-2 text-[14px] font-semibold ${RED}`}>{d().error}</p></Show>
        <Show when={!props.onlyAd}>
          <div class="mb-1 flex flex-wrap items-center gap-2">
            <h3 class={H}>{d().can_approve ? "Read this before you approve" : "Pre-RERA details"}</h3>
            <Show when={!d().error}><Pill tone={blockers().length ? "red" : "green"}>{standsText(blockers().length)}</Pill></Show>
          </div>
          <Show when={d().project}><Facts /></Show>
        </Show>
        <LookAt />
        <Details />
        <TheAd />
        <Show when={!props.onlyAd && blockers().length}>
          <h4 class={`mt-4 mb-1.5 ${H}`}>What stands in the way</h4>
          <ul class="rounded-md border border-[#f3c7c3] dark:border-[#6b2f2b] divide-y divide-[#f3c7c3] dark:divide-[#6b2f2b]">
            <For each={blockers()}>
              {(b) => (
                <li class="px-3 py-2">
                  <p class={`text-[14px] font-semibold ${INK}`}>{b.title}</p>
                  <Show when={wordsOf(b).length} fallback={<p class={`text-[14px] ${RED}`}>{b.message}</p>}>
                    <Show when={contentRest(b, wordsOf(b))}><p class={`text-[14px] ${RED}`}>{contentRest(b, wordsOf(b))}</p></Show>
                    <div class="mt-1.5"><Issues issues={wordsOf(b)} /></div>
                  </Show>
                  <Show when={b.action?.kind === "pre_rera_settings" && isAdminHere()}>
                    <a class={`text-[14px] ${LINK}`} href={SETTINGS_HREF} target="_blank" rel="noopener">{b.action.label} (new tab)</a>
                  </Show>
                  <Show when={b.action?.kind === "mark_rera" && project().can_mark}>
                    <a class={`text-[14px] ${LINK}`} href={markHref(project().id)} target="_blank" rel="noopener">{b.action.label} (new tab)</a>
                  </Show>
                </li>
              )}
            </For>
          </ul>
          <p class={HELP}>Nobody can allow these, an admin included. Each one goes away when it is done.</p>
        </Show>
      </section>
    </Show>
  );

  function Facts() {
    return (
      <dl>
        <Row label="Type">{d().type_name}</Row>
        <Row label="Project">
          <span class="flex flex-wrap items-center gap-2">
            <b>{project().name}</b><Pill tone={STATUS_TONE[project().rera_status]}>{project().rera_status_label}</Pill>
          </span>
          <Show when={project().searched_on}><span class={`block mt-0.5 text-[13px] ${MUTE}`}>State RERA website searched on {saidDay(project().searched_on)}</span></Show>
          <Show when={project().note}><span class="block mt-0.5 whitespace-pre-wrap">{project().note}</span></Show>
        </Row>
        <Row label="Builder">
          {project().developer_name || <span class={MUTE}>Not filled in</span>}
          <span class={`block text-[13px] ${MUTE}`}>For AAJneeti staff. It is never shown to a client login.</span>
        </Row>
        <Show when={d().public_source?.url}><Row label="Already public here"><PublicSource source={d().public_source} /></Row></Show>
        <Show when={d().page_name}><Row label="Facebook Page">{d().page_name}</Row></Show>
      </dl>
    );
  }

  // Never blocks anything, so it has to be seen: the approver is the only check on these.
  function LookAt() {
    return (
      <Show when={d().look_at?.length}>
        <div class="mt-3 rounded-md border-2 border-[#E0A73A] bg-[#FBF3E2] dark:border-[#8a6a2a] dark:bg-[#E9AE5C]/10 px-3 py-2.5">
          <h4 class="text-[15px] font-bold text-[#6d4b0c] dark:text-[#f3cf97]">Look at this before you approve</h4>
          <ul class={`mt-1 list-disc pl-5 space-y-1 text-[14px] ${INK}`}><For each={d().look_at}>{(x) => <li class="break-words">{x}</li>}</For></ul>
        </div>
      </Show>
    );
  }

  // Every size, price, amenity and the rest that the ad gives, as it was typed, and where.
  function Details() {
    return (
      <Show when={d().details?.length}>
        <div class="mt-3 rounded-md border-2 border-[#0866ff]/50 bg-[#e7f0ff]/60 dark:border-[#0866ff]/60 dark:bg-[#0866ff]/10 px-3 py-2.5">
          <h4 class={`text-[15px] font-bold ${INK}`}>Details in this ad</h4>
          <dl class="mt-1 divide-y divide-[#0866ff]/15">
            <For each={d().details}>
              {(x) => (
                <div class="py-1.5 sm:grid sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-4">
                  <dt class={`text-[14px] font-semibold ${MUTE}`}>{x.label}</dt>
                  <dd class={`min-w-0 text-[14px] ${INK}`}>
                    <For each={x.found}>
                      {(f) => <p class="break-words"><b dir="auto">{f.text}</b> <span class={`text-[13px] ${MUTE}`}>{f.where}</span></p>}
                    </For>
                  </dd>
                </div>
              )}
            </For>
          </dl>
        </div>
      </Show>
    );
  }

  function TheAd() {
    const form = () => d().lead_form;
    return (
      <>
        <Show when={d().ads}>
          <h4 class={`${props.onlyAd && !d().look_at?.length && !d().details?.length ? "" : "mt-4"} mb-1.5 ${H}`}>{d().ads.length === 1 ? "The ad, as it will run" : `The ${d().ads.length} ads, as they will run`}</h4>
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
                This video's file is not on this server, so it can't be played here. Watch it in Meta Ads Manager before you approve.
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
