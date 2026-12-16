// Fix 3 (Batch 2 item 2): the Meta lead form made from the brief, shown first as it would look on a
// phone (intro, the questions, the privacy link, the thank-you screen with the client's phone and
// website), with the safety checks run on it and the note that a Meta form can't be edited once made.
// "Create form in Meta" is greyed with the reason while it can't be created: the Meta login lacks
// pages_manage_ads, the client has no privacy policy link, or Meta writes are off on this server.
// On success the form is attached to the draft and the page reads the draft again.
import { For, Show, createResource, createSignal } from "solid-js";
import { Badge, Button, ErrorNote, Loading, Modal } from "../../components/crm/ui";
import { leadFormCreate, leadFormPreview } from "../../services/launch";
import { LEAD_FORM_NOTE, LEVEL_TONE, canCreateLeadForm, leadFormNeedsText } from "./launchFixes";

const Screen = (p) => (
  <div class="rounded-2xl bg-[#F1F4F9] dark:bg-gray-800 p-3 mb-2">
    <p class="text-[10px] uppercase tracking-wide font-bold text-[#8f96ad] mb-1">{p.label}</p>
    {p.children}
  </div>
);

export default function LeadFormPreview(props) {
  const [busy, setBusy] = createSignal(false);
  const [err, setErr] = createSignal(null);
  const [data, { refetch }] = createResource(
    () => (props.open && props.launchId != null ? props.launchId : null),
    (id) => leadFormPreview(id, props.spec || {}).then((r) => r.data).catch((e) => ({ failed: e })),
  );
  const d = () => (data() && !data().failed ? data() : null);
  const pv = () => d()?.preview || {};
  const needs = () => leadFormNeedsText(d()?.needs);

  const create = async () => {
    if (!canCreateLeadForm(d())) return;
    setBusy(true); setErr(null);
    try {
      const r = await leadFormCreate(props.launchId, d().preview);
      props.toast?.show(r.message || `Form “${r.data?.name || pv().name}” created in Meta and attached to this launch.`);
      props.onAttached?.(r.data);
      props.onClose?.();
    } catch (e) {
      setErr(e);
      // 422 carries the checks that failed: show them again from the server's answer when it has them.
      if (e.fields?.checks) refetch();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={props.open} title="Lead form from the brief" wide onClose={() => !busy() && props.onClose?.()}>
      <Show when={d()} fallback={
        <Show when={data()?.failed} fallback={<Loading />}>
          <ErrorNote error={data().failed} />
          <p class="text-sm text-[#5d6478]">The preview could not be built. Close this and try again, or make the form in Ads Manager.</p>
        </Show>
      }>
        <div class="grid gap-4 md:grid-cols-[320px_minmax(0,1fr)]">
          {/* ── the phone ──────────────────────────────────────────── */}
          <div class="mx-auto w-[300px] rounded-[30px] border-[7px] border-[#141826] dark:border-gray-500 bg-white dark:bg-gray-900 p-3 shadow-xl">
            <div class="mx-auto mb-2 h-1.5 w-16 rounded-full bg-[#141826] dark:bg-gray-500" aria-hidden="true" />
            <p class="text-[11px] text-[#8f96ad] truncate mb-2" title={pv().name}>{pv().name}</p>
            <Screen label="Intro">
              <p class="text-sm font-bold text-[#141826] dark:text-gray-50">{pv().intro?.title}</p>
              <p class="text-xs text-[#5d6478] dark:text-gray-400 mt-0.5 whitespace-pre-wrap">{pv().intro?.body}</p>
            </Screen>
            <Screen label="Questions">
              <For each={pv().questions || []}>
                {(q) => (
                  <div class="mb-2 last:mb-0">
                    <p class="text-xs font-semibold text-[#141826] dark:text-gray-100">{q.label}</p>
                    <Show when={q.type === "choice"} fallback={
                      <div class="mt-0.5 rounded-md border border-[#e3e5ee] dark:border-gray-600 bg-white dark:bg-gray-900 px-2 py-1 text-[11px] text-[#8f96ad]">Filled from the person's profile</div>
                    }>
                      <div class="mt-0.5 flex flex-wrap gap-1">
                        <For each={q.options || []}>{(o) => <span class="rounded-full border border-[#e3e5ee] dark:border-gray-600 px-2 py-0.5 text-[11px]">{o}</span>}</For>
                      </div>
                    </Show>
                  </div>
                )}
              </For>
            </Screen>
            <Screen label="Privacy">
              <Show when={pv().privacy_url} fallback={<p class="text-xs text-[#990010]">No privacy policy link yet.</p>}>
                <a class="text-xs text-[#990010] underline break-all" href={pv().privacy_url} target="_blank" rel="noopener">{pv().privacy_url}</a>
              </Show>
            </Screen>
            <Screen label="Thank you">
              <p class="text-sm font-bold text-[#141826] dark:text-gray-50">{pv().thank_you?.title}</p>
              <p class="text-xs text-[#5d6478] dark:text-gray-400 mt-0.5 whitespace-pre-wrap">{pv().thank_you?.body}</p>
              <div class="mt-2 flex gap-1.5">
                <Show when={pv().thank_you?.phone}><span class="rounded-md bg-[#141826] dark:bg-gray-50 px-2 py-1 text-[11px] font-semibold text-white dark:text-[#141826]">Call {pv().thank_you.phone}</span></Show>
                <Show when={pv().thank_you?.website}><span class="rounded-md border border-[#141826] dark:border-gray-300 px-2 py-1 text-[11px] font-semibold truncate max-w-[140px]">{pv().thank_you.website}</span></Show>
              </div>
            </Screen>
          </div>

          {/* ── checks, the note, the button ──────────────────────── */}
          <div class="min-w-0">
            <p class="text-sm text-[#5d6478] dark:text-gray-400 mb-2">
              {pv().form_type === "more_volume" ? "More volume" : "Higher intent"} form, built from the brief: name, phone and city filled from the profile, the budget band from the project's prices, and the best time to call.
            </p>
            <Show when={(d().checks || []).length}>
              <p class="text-xs font-bold uppercase tracking-wide text-[#5d6478] mb-1">What the checks found</p>
              <ul class="mb-3">
                <For each={d().checks}>
                  {(c) => (
                    <li class="py-1.5 border-b border-[#e3e5ee] dark:border-gray-700 last:border-0">
                      <div class="flex items-center gap-2 flex-wrap">
                        <span class="text-sm font-semibold text-[#141826] dark:text-gray-100">{c.title}</span>
                        <Badge tone={LEVEL_TONE[c.level] || "slate"}>{c.level === "block" ? "Must be fixed" : "Worth a look"}</Badge>
                      </div>
                      <p class="text-xs text-[#5d6478] dark:text-gray-400">{c.message}</p>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
            <Show when={!(d().checks || []).length}>
              <p class="text-xs text-[#15966A] mb-3">The checks found nothing wrong with this form.</p>
            </Show>
            <p class="text-xs text-[#B07A14] mb-3">{d().note || LEAD_FORM_NOTE}</p>
            <ErrorNote error={err()} />
            <div class="flex flex-wrap items-center gap-2">
              <Button kind="primary" disabled={!canCreateLeadForm(d()) || busy()} title={needs() || undefined} onClick={create}>
                {busy() ? "Creating…" : "Create form in Meta"}
              </Button>
              <Button disabled={busy()} onClick={() => props.onClose?.()}>Close</Button>
            </div>
            <Show when={!canCreateLeadForm(d()) && needs()}>
              <p class="mt-2 text-xs text-[#990010]">{needs()}</p>
            </Show>
          </div>
        </div>
      </Show>
    </Modal>
  );
}
