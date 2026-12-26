// Beside a chat: the draft Claude is filling in (DraftPanel), or a change to a live campaign that it
// prepared (ChangePanel), each with its "Before launch" checklist.
//
// The draft itself is read-only here on purpose. It is the same LaunchRequest the launch form edits,
// so anything that needs a hand ("Open in form") is changed there and shows up here on the next
// refresh.
//
// The checklist is the launch form's own card (pages/launch/Checklist.jsx), not a copy of it: the
// same lines, read from and answered through the launch app's endpoints. A line is ticked here by
// the person who is logged in, and their name is kept with it. Claude can read the checklist and say
// which lines are waiting. It cannot tick one, and the server refuses the button Claude offers until
// every line that is not green has a person's answer.
import { For, Show, createEffect, createMemo, createSignal, onMount } from "solid-js";
import { Badge, Card, currentRole, fmtRs } from "../../components/crm/ui";
import { STATUS_TONE, saveLaunch } from "../../services/launch";
import { mediaUrl } from "../../services/chat";
import { alsoGroups, cityText, groupNames, hasPlace, leftOutNames, widerText } from "../../utils/audienceForm";
import Checklist from "../launch/Checklist";
import PrelaunchList, { PreviewBanner } from "../launch/Prelaunch";
import LeadFormPreview from "../launch/LeadFormPreview";
import LaunchPanel from "../../components/prerera/LaunchPanel";
import { createStops, stopsText } from "../launch/preReraRules";
import AudiencePicker from "../../components/audiences/AudiencePicker";
import { AudienceTag } from "../../components/audiences/AudienceTag";
import { audiencesOn, loadAudienceFeature } from "../../components/audiences/shared/feature";

const GENDER = (g) => (g?.[0] === 1 ? "Men" : g?.[0] === 2 ? "Women" : "All genders");
const CTA = {
  LEARN_MORE: "Learn more", SIGN_UP: "Sign up", APPLY_NOW: "Apply now", GET_QUOTE: "Get quote",
  SUBSCRIBE: "Subscribe", DOWNLOAD: "Download",
};
const EDITABLE = ["draft", "failed", "rejected"];

const Row = (p) => (
  <div class="flex items-baseline justify-between gap-3 py-1.5 border-b border-[#F0F3F8] dark:border-gray-800 text-sm">
    <span class="text-[#5d6478] dark:text-gray-400 shrink-0">{p.label}</span>
    <span class={`text-right break-words min-w-0 ${p.value ? "font-semibold text-[#141826] dark:text-gray-100" : "text-[#8f96ad]"}`}>
      {p.value || p.empty || "Not chosen yet"}
    </span>
  </div>
);

// The checklist card reads itself again when its `version` changes. Here that is whenever the chat's
// own picture of the checks moves: Claude edited the draft, somebody did in the form, or a line was
// answered. It does not move on an ordinary refresh, so a note somebody is writing is left alone.
const versionOf = (x) => `${x?.id}|${x?.checks_key}|${x?.checks_left}|${x?.checks_stale}`;

// The line at the top of a card that says the checklist under it is waiting, and takes you there.
const Waiting = (p) => (
  <Show when={p.stale || p.left > 0 || p.held}>
    <button
      type="button"
      class="mb-2 w-full rounded-lg border border-[#F2DFB6] bg-[#FBF3E2] px-3 py-2 text-left text-sm text-[#7a5410]"
      onClick={() => p.go()}
    >
      {p.stale
        ? "This changed after it was last checked. Press “Check again” on the checklist below. ↓"
        : p.left < 1 ? "A line on the checklist below can't be allowed by anybody. Put right what it names first. ↓"
        : `${p.left === 1 ? "1 line" : `${p.left} lines`} on the checklist below still ${p.left === 1 ? "needs" : "need"} your answer. Claude can't answer for you. ↓`}
    </button>
  </Show>
);

export default function DraftPanel(props) {
  const d = () => props.draft;
  const t = () => d()?.targeting || {};
  // What is missing from the draft itself. The checklist's own lines are on the card below.
  const missing = () => d()?.missing ?? d()?.problems ?? [];
  const left = () => d()?.checks_to_answer ?? d()?.checks_left ?? 0;   // lines a person can answer
  const held = () => (d()?.checks_left || 0) > left() && !stops().length;   // a line nobody may allow, and it is not the RERA part
  const [leadForm, setLeadForm] = createSignal(false);   // the lead-form preview (Fix 3), from the pre-launch list
  // The RERA rule (24 Dec 2026): the same panel as in the forms. Null when it does not apply to the project.
  const [pre, setPre] = createSignal(null);
  const stops = () => (d() && EDITABLE.includes(d().status) ? createStops(pre()) : []);
  const stopsWords = createMemo(() => stopsText(stops(), "This can't be created yet."));
  createEffect(() => props.onStops?.(`launch:${d()?.id}`, stopsWords()));   // the chat's own button waits too
  const linkProject = async (name) => {
    await saveLaunch(d().id, { project_nomen: name, _source: "chat" });
    props.onChanged?.();
    return true;
  };
  // Audience tracking (24 Dec 2026): an audience of the library is chosen here in 2 clicks. The draft says itself
  // whether the server has it on; a person with the draft open is staff, so the settings are asked once.
  onMount(loadAudienceFeature);
  const canPick = () => !!d()?.can_edit && EDITABLE.includes(d().status) && !(d().locked || []).includes("targeting");
  const pickAudience = async (line, offered) => {
    await saveLaunch(d().id, { audience_code: line.code, audience_offered: offered, _source: "chat" });
    await props.onChanged?.();
  };
  let listEl;
  return (
    <>
      {/* Fix 10: the one banner while Meta writes are off (the draft row carries writes_enabled) */}
      <PreviewBanner options={d() && d().writes_enabled !== undefined ? { writes_enabled: d().writes_enabled } : null} class="mb-0" />
      <Card class="p-4 !bg-white dark:!bg-[#242526] !border-[#dcdfe3] dark:!border-[#3e4042]">
        <div class="flex items-center justify-between gap-2 mb-2">
          <h2 class="text-sm font-bold text-[#141826] dark:text-gray-50">The draft</h2>
          <Show when={d()}>
            <a class="text-sm font-semibold text-[#0866ff] hover:underline" href={`/campaigns/launch?launch=${d().id}`}>Open in form →</a>
          </Show>
        </div>
        <Show
          when={d()}
          fallback={
            <p class="text-sm text-[#8f96ad]">
              No draft yet. Claude starts one as soon as it knows the client and the daily budget, and fills it in here as you talk.
            </p>
          }
        >
          <p class="text-sm font-semibold text-[#141826] dark:text-gray-100 break-words">{d().campaign_name || "Not named yet"}</p>
          <div class="mt-1 mb-2 flex flex-wrap items-center gap-1.5">
            <Badge tone={STATUS_TONE[d().status]}>{d().status_label}</Badge>
            <Show when={d().quick}><Badge tone="navy">Quick launch</Badge></Show>
          </div>
          <Show when={d().error}>
            <p class="mb-2 rounded-lg border border-[#f5c6c2] bg-[#fdecea] px-3 py-2 text-sm text-[#d93025] break-words">{d().error}</p>
          </Show>
          <Show when={stops().length}>
            <p class="mb-2 rounded-lg border border-[#f5c6c2] bg-[#fdecea] dark:bg-[#d93025]/15 dark:border-[#6b2f2b] px-3 py-2 text-[13px] font-semibold text-[#b3261e] dark:text-[#f28b82]" role="status">
              {stopsText(stops(), "Claude can't create this yet.")} It is all in the RERA part below.
            </p>
          </Show>
          <Show when={d().checks_shown && !missing().length}>
            <Waiting left={left()} held={held()} stale={d().checks_stale} go={() => listEl?.scrollIntoView({ behavior: "smooth", block: "start" })} />
          </Show>
          {/* Fix 1: the pre-launch list the server saved on the draft (the same dict the forms fetch) */}
          <Show when={EDITABLE.includes(d().status)}>
            <PrelaunchList data={d().prelaunch ?? null} compact toast={props.toast} panel={pre()}
              onLeadForm={() => setLeadForm(true)} onChanged={() => props.onChanged?.()} />
          </Show>

          <Row label="Client" value={d().client_name} />
          <Row label="Project" value={d().project} />
          <Row label="Per day" value={d().daily_budget != null ? fmtRs(d().daily_budget) : ""} empty="Not set yet" />
          <Row label="Ad account" value={d().ad_account_name} />
          <Row label="Facebook Page" value={d().page_name} />
          <Row label="Lead form" value={d().lead_form_name} />
          <Row label="Starts" value={d().start_date} empty="Not set yet" />
          <Show when={d().end_date}><Row label="Ends" value={d().end_date} /></Show>
          <Row label="Suggested CPL" value={d().suggested_cpl != null ? fmtRs(d().suggested_cpl) : ""} empty="No suggestion yet" />
          <Row label="Ideal CPL" value={d().ideal_cpl != null ? fmtRs(d().ideal_cpl) : ""} empty="Not set yet" />

          <p class="mt-3 mb-1 text-[13px] font-semibold text-[#606770] dark:text-[#b0b3b8] uppercase tracking-wide">Audience</p>
          <Show when={audiencesOn()}>
            <div class="mb-2">
              <AudiencePicker on closed audience={d().audience?.state ? d().audience : null} saved={d().targeting} canPick={canPick()}
                project={d().project_id} projectName={d().project} client={d().client_id} launch={d().id} onPick={pickAudience} />
            </div>
          </Show>
          <Show when={hasPlace(t())} fallback={<p class="text-sm text-[#8f96ad]">No city chosen yet.</p>}>
            <div class="flex flex-wrap gap-1.5">
              <For each={[...(t().cities || []), ...(t().places || [])]}>
                {(c) => <span class="rounded-full bg-[#e7f0ff] dark:bg-[#0866ff]/20 px-2.5 py-0.5 text-xs">{cityText(c, " · ")}</span>}
              </For>
              <For each={t().zips || []}>
                {(z) => <span class="rounded-full bg-[#e7f0ff] dark:bg-[#0866ff]/20 px-2.5 py-0.5 text-xs">PIN {z.name}</span>}
              </For>
              <Show when={(t().pins || []).length}>
                <span class="rounded-full bg-[#e7f0ff] dark:bg-[#0866ff]/20 px-2.5 py-0.5 text-xs">{t().pins.length} map pin{t().pins.length > 1 ? "s" : ""}</span>
              </Show>
            </div>
            <Show when={leftOutNames(t()).length}><p class="mt-1.5 text-sm">Left out: {leftOutNames(t()).join(", ")}</p></Show>
            <p class="mt-1.5 text-sm">
              Ages {t().age_min ?? 25} to {t().age_max ?? 65} · {GENDER(t().genders)}
              <Show when={t().advantage_audience}> · Advantage+ audience on</Show>
              <Show when={widerText(t())}> · Meta may go wider on {widerText(t())}</Show>
            </p>
            <Show when={groupNames(t()).length}>
              <div class="mt-1.5 flex flex-wrap gap-1.5">
                <For each={groupNames(t())}>
                  {(name) => <span class="rounded-full bg-[#F1F4F9] dark:bg-gray-800 px-2.5 py-0.5 text-xs">{name}</span>}
                </For>
              </div>
            </Show>
            <For each={alsoGroups(t())}>
              {(g) => <p class="mt-1.5 text-xs">Must also match: {groupNames(g).join(" or ")}</p>}
            </For>
          </Show>

          <p class="mt-3 mb-1 text-[13px] font-semibold text-[#606770] dark:text-[#b0b3b8] uppercase tracking-wide">Ads</p>
          <Show when={d().ads?.length} fallback={<p class="text-sm text-[#8f96ad]">No videos yet. Attach the founder video and the project video in the chat, each for Feed (4:5 or 1:1) and for Stories/Reels (9:16).</p>}>
            <div class="grid grid-cols-2 gap-2">
              <For each={d().ads}>
                {(a) => (
                  <div class="rounded-lg border border-[#e3e5ee] dark:border-gray-600 p-1.5">
                    <Show
                      when={a.thumbnail_url}
                      fallback={
                        <div class="w-full h-16 rounded-md bg-[#F1F4F9] dark:bg-gray-800 flex items-center justify-center text-[11px] text-[#8f96ad]">
                          {a.has_media ? (a.is_video ? "Video" : "Image") : "Missing"}
                        </div>
                      }
                    >
                      <img src={mediaUrl(a.thumbnail_url)} class="w-full h-16 object-cover rounded-md" alt="" />
                    </Show>
                    <p class="mt-1 text-[11px] font-semibold text-[#141826] dark:text-gray-100 truncate">{a.slot_label}</p>
                    <p class="text-[11px] text-[#8f96ad] truncate" title={a.file_name || ""}>{a.file_name || (a.has_media ? "From the library" : "No file yet")}</p>
                  </div>
                )}
              </For>
            </div>
          </Show>

          <p class="mt-3 mb-1 text-[13px] font-semibold text-[#606770] dark:text-[#b0b3b8] uppercase tracking-wide">Ad text</p>
          <Show when={d().primary_text} fallback={<p class="text-sm text-[#8f96ad]">Not written yet.</p>}>
            <p class="text-sm whitespace-pre-wrap break-words" dir="auto">{d().primary_text}</p>
            <Show when={d().headline}><p class="mt-1 text-sm font-semibold break-words" dir="auto">{d().headline}</p></Show>
            <Show when={d().description}><p class="text-xs text-[#5d6478] break-words" dir="auto">{d().description}</p></Show>
            <p class="mt-1 text-xs text-[#8f96ad]">Button: {CTA[d().cta_type] || d().cta_type}</p>
          </Show>

          <p class="mt-3 mb-1 text-[13px] font-semibold text-[#606770] dark:text-[#b0b3b8] uppercase tracking-wide">Still missing from the draft</p>
          <Show
            when={missing().length}
            fallback={
              <p class="text-sm text-[#15966A]">
                {!EDITABLE.includes(d().status)
                  ? "Nothing left to fix here."
                  : stops().length ? "Nothing in the draft itself. The RERA part below has to be done first."
                  : left() || held() || d().checks_stale
                    ? "Nothing. What is left is on the checklist below."
                    : "Nothing, and the checklist is answered. Ask Claude for the “Create paused in Meta” button, or create it from the form."}
              </p>
            }
          >
            <ul class="text-sm text-[#d93025] list-disc pl-5 space-y-0.5"><For each={missing()}>{(x) => <li>{x}</li>}</For></ul>
          </Show>
          <Show when={d().warnings?.length}>
            <ul class="mt-2 text-xs text-[#B07A14] list-disc pl-5 space-y-0.5"><For each={d().warnings}>{(x) => <li>{x}</li>}</For></ul>
          </Show>
        </Show>
      </Card>

      <Show when={d()?.id && ["draft", "failed", "rejected", "waiting_approval"].includes(d().status)}>
        <LaunchPanel compact class="!mb-0" id={d().id} version={`${d().updated_at}|${versionOf(d())}`} editable={!!d().can_edit}
          projectName={d().project} onProject={linkProject}
          onData={setPre} onChanged={() => props.onChanged?.()} toast={props.toast} />
      </Show>

      <Show when={d()}>
        <LeadFormPreview open={leadForm()} launchId={d().id} preReraType={pre()?.type || ""} toast={props.toast} onClose={() => setLeadForm(false)} onAttached={() => props.onChanged?.()} />
      </Show>

      {/* The launch form's own checklist, for the same draft. Shown for the same statuses as there. */}
      <Show when={d()?.checks_shown}>
        <div ref={listEl}>
          <Checklist
            id={d().id}
            class="!p-4 !mb-0"
            toast={props.toast}
            source="chat"
            canEdit={!!d().can_edit}
            canAnswer={d().status === "waiting_approval" && ["admin", "campaign_manager"].includes(currentRole())}
            version={versionOf(d())}
            panel={pre()}
            onAnswered={() => props.onChanged?.()}
          />
        </div>
      </Show>
    </>
  );
}

// A change to a campaign that is already in Meta (new text, a new audience, another ad or ad set),
// prepared in this chat and not sent yet. Its checklist is the change's own.
export function ChangePanel(props) {
  const c = () => props.change;
  const left = () => c().checks_to_answer ?? c().checks_left ?? 0;
  const held = () => (c().checks_left || 0) > left() && !stops().length;
  // New words, a new ad or a new ad set on a project with no RERA number: the same rules as a launch.
  const [pre, setPre] = createSignal(null);
  const stops = () => createStops(pre());
  const stopsWords = createMemo(() => stopsText(stops(), "This can't be sent yet."));
  createEffect(() => props.onStops?.(`change:${c().id}`, stopsWords()));
  let listEl;
  return (
    <>
      <Card class="p-4">
        <div class="flex items-center justify-between gap-2 mb-2">
          <h2 class="text-sm font-bold text-[#141826] dark:text-gray-50">The change</h2>
          <a class="text-sm font-semibold text-[#990010]" href={`/campaigns/launch?launch=${c().launch_id}`}>Open in form →</a>
        </div>
        <p class="text-sm font-semibold text-[#141826] dark:text-gray-100 break-words" dir="auto">{c().summary}</p>
        <p class="mt-0.5 text-xs text-[#5d6478] break-words">{c().campaign_name}</p>
        <AudienceTag audience={c().audience} class="mt-1" />
        <div class="mt-1 mb-2 flex flex-wrap items-center gap-1.5">
          <Badge tone={STATUS_TONE[c().status] || "slate"}>{c().status_label}</Badge>
          <Show when={c().needs_approval}><Badge tone="navy">Goes to approval</Badge></Show>
        </div>
        <Show when={c().error}>
          <p class="mb-2 rounded-lg border border-[#F3CBD1] bg-[#fbe9ea] px-3 py-2 text-sm text-[#990010] break-words">{c().error}</p>
        </Show>
        <Show when={stops().length}>
          <p class="mb-2 rounded-lg border border-[#f5c6c2] bg-[#fdecea] dark:bg-[#d93025]/15 dark:border-[#6b2f2b] px-3 py-2 text-[13px] font-semibold text-[#b3261e] dark:text-[#f28b82]" role="status">
            {stopsText(stops(), "This can't be sent yet.")} It is all in the RERA part below.
          </p>
        </Show>
        <Show
          when={c().missing?.length}
          fallback={
            <Show
              when={c().checks_shown && (left() || held() || c().checks_stale)}
              fallback={<Show when={!stops().length}><p class="text-sm text-[#15966A]">Nothing left. Press the button Claude offered, or ask Claude for it.</p></Show>}
            >
              <Waiting left={left()} held={held()} stale={c().checks_stale} go={() => listEl?.scrollIntoView({ behavior: "smooth", block: "start" })} />
            </Show>
          }
        >
          <p class="mb-1 text-[12.5px] font-semibold text-[#5d6478]">Still missing from the change</p>
          <ul class="text-sm text-[#990010] list-disc pl-5 space-y-0.5"><For each={c().missing}>{(x) => <li>{x}</li>}</For></ul>
        </Show>
      </Card>

      <LaunchPanel compact class="!mb-0" id={c().launch_id} changeId={c().id} onlyTyped={c().kind === "edit_audience"} editable={!!c().can_edit} version={`${versionOf(c())}|${c().summary}`}
        onData={setPre} onChanged={() => props.onChanged?.()} toast={props.toast} />

      <Show when={c().checks_shown}>
        <div ref={listEl}>
          <Checklist
            changeId={c().id}
            title="Before this change goes to Meta"
            class="!p-4 !mb-0"
            toast={props.toast}
            source="chat"
            canEdit={!!c().can_edit}
            version={versionOf(c())}
            panel={pre()}
            onAnswered={() => props.onChanged?.()}
          />
        </div>
      </Show>
    </>
  );
}
