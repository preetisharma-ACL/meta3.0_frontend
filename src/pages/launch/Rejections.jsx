import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createResource, createSignal } from "solid-js";
import { decideRejection, rejections } from "../../services/launch";
import {
  Badge, Button, Card, Empty, ErrorNote, Loading, PageHeader, fmtWhen, useToast,
} from "../../components/crm/ui";

// ─── Ads Meta turned down ────────────────────────────────────────────────────
// The monitor finds a disapproved ad within the hour and tells the team first. The
// campaign manager then decides what the client hears: either the plain-language
// line below, or nothing at all because they are replacing the ad right now. If
// nobody decides, the client is told anyway after the waiting time on the server —
// so this screen is about being first, not about hiding anything.

export default function Rejections(props) {
  const toast = useToast();
  const [onlyOpen, setOnlyOpen] = createSignal(true);
  const [err, setErr] = createSignal(null);
  const [busy, setBusy] = createSignal(0);
  // The source is an object, not the flag itself: createResource skips a falsy source, so
  // "Everything" (false) would never be fetched.
  const [data, { mutate, refetch }] = createResource(
    () => ({ pending: onlyOpen() }), (q) => rejections(q.pending).then((r) => r.data));

  const decide = async (r, tell) => {
    if (tell && !confirm(`Tell ${r.client_name} now?\n\nThey will read: “${r.client_will_read}”`)) return;
    setBusy(r.id); setErr(null);
    try {
      const res = await decideRejection(r.id, tell);
      mutate((rows) => (rows || []).map((x) => (x.id === r.id ? res.data : x)));
      toast.show(res.message || "Noted.");
    } catch (e) { setErr(e); toast.show(e.message, "crimson"); } finally { setBusy(0); }
  };

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader
        title="Ads Meta turned down"
        sub="Checked every hour on live campaigns. You hear it first; you decide whether the client hears it now or after you have replaced the ad."
        actions={
          <div class="flex gap-2">
            <Button onClick={() => refetch()}>Refresh</Button>
            <Button onClick={props.onBack}>Back to campaigns</Button>
          </div>
        }
      />
      <ErrorNote error={err()} />
      <div class="flex flex-wrap gap-2 mb-4">
        <For each={[[true, "Waiting for you"], [false, "Everything"]]}>
          {([v, label]) => (
            <button
              class={`px-3 py-1.5 rounded-full text-sm font-semibold border ${onlyOpen() === v ? "bg-brand-ink text-white border-brand-ink" : "bg-white dark:bg-gray-800 border-brand-line dark:border-gray-600 text-brand-mute"}`}
              onClick={() => setOnlyOpen(v)}
            >
              {label}
            </button>
          )}
        </For>
      </div>

      <Show when={!data.loading || data()} fallback={<Loading />}>
        <Show when={(data() || []).length} fallback={
          <Empty>{onlyOpen() ? "Nothing waiting. Meta has not turned down any ad you still have to decide about." : "Meta has not turned down any ad on your campaigns."}</Empty>
        }>
          <div class="space-y-3">
            <For each={data()}>{(r) => (
              <Card class="p-5">
                <div class="flex items-start justify-between gap-3 flex-wrap">
                  <div class="min-w-0">
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="text-sm font-bold text-brand-ink dark:text-gray-50">{r.campaign_name}</span>
                      <Badge tone="navy">{r.client_name}</Badge>
                      <PilotBadge name={r.client_name} class="" />
                      <Badge tone="crimson">{r.effective_status === "WITH_ISSUES" ? "Has a problem" : "Turned down"}</Badge>
                      <Show when={r.client_told_at} fallback={
                        <Show when={r.cm_decision !== "pending"}>
                          <Badge tone="slate">{r.cm_decision_label}</Badge>
                        </Show>
                      }>
                        <Badge tone="gold">Client told · {fmtWhen(r.client_told_at)}</Badge>
                      </Show>
                    </div>
                    <p class="text-xs text-brand-grey mt-0.5">
                      {r.ad_name || `Ad ${r.meta_ad_id}`}<Show when={r.creative_code}> · creative {r.creative_code}</Show> · found {fmtWhen(r.found_at)}
                    </p>
                    <p class="text-sm mt-2 text-brand-crimson dark:text-brand-crimson-light"><b>Meta's words:</b> {r.reason || "Meta gave no reason."}</p>
                    <p class="text-sm mt-1"><b>What the client would read:</b> {r.client_will_read}</p>
                    <Show when={r.decided_by}>
                      <p class="text-xs text-brand-grey mt-1">{r.cm_decision_label} by {r.decided_by} · {fmtWhen(r.decided_at)}</p>
                    </Show>
                  </div>
                  <Show when={!r.client_told_at && r.cm_decision === "pending"}>
                    <div class="flex items-center gap-2 shrink-0">
                      <Button class="!min-h-[34px]" disabled={busy() === r.id} onClick={() => decide(r, false)}>
                        Don't tell, I'm fixing it now
                      </Button>
                      <Button class="!min-h-[34px]" kind="primary" disabled={busy() === r.id} onClick={() => decide(r, true)}>
                        OK, tell the client
                      </Button>
                    </div>
                  </Show>
                </div>
                <Show when={r.launch_id}>
                  <a class="inline-block mt-2 text-xs font-semibold text-brand-crimson dark:text-brand-crimson-light underline"
                    href={`/campaigns/launch?launch=${r.launch_id}`}>Open the campaign</a>
                </Show>
              </Card>
            )}</For>
          </div>
        </Show>
      </Show>
      <toast.View />
    </div>
  );
}
