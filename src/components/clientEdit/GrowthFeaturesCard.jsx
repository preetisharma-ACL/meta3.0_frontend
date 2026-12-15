import { For, Show, createEffect, createResource, createSignal } from "solid-js";
import { growthFeatures, saveGrowthFeatures } from "../../services/growth";

// Client ▸ Growth features (AAJneeti admins only; the server refuses anybody else).
//
// Which Growth features are switched on for this client. Everything starts off: a client with
// nothing ticked here gets none of them, whatever the server's own switches say. This card is
// saved by its own button, separately from the fields above it, and it sits inside the drawer's
// form, so every button here is type="button" and Enter in the email box does not submit the form.
//
// Props: clientId (the Client's own id, the same one the drawer has)

const HINTS = {
  capi: "Tells Meta which of this client's leads became site visits, meetings and bookings, so Meta can look for more like them. Nothing is sent until the server switches are on as well.",
  buyer_lookalike: "Keeps a Meta audience of this client's own buyers, inside this client's own ad account only, and a lookalike made from it.",
  // Growth 3. Each also needs its server switch, and nothing leaves while messages are switched off.
  speed_alerts: "Tells the salesperson (push and email) when a hot lead has waited 15 working minutes without a call, and the client admin at 30. Never the lead's name in a push.",
  site_visit_reminders: "Reminds the salesperson the day before at 6 pm and 2 hours before each site visit, and asks afterwards whether the visit happened. The buyer's reminder goes by WhatsApp once a provider is chosen.",
  site_visit_lead_email: "Also emails the buyer their site visit reminder (date, time, place). Only with site visit reminders ticked as well.",
  // Growth 4. Each also needs its server switch; nothing leaves while messages are switched off.
  weekly_report: "Every Monday at 10:00, last week's counts by email to the client admin and the addresses below, with a copy to the account manager: leads, projects, feedback, site visits, bookings, speed to lead. Never money, never a lead's name. The client also reads it under Weekly report.",
  low_balance: "Reminds the client admin when the balance is running low (a few days or leads left), at most once every 48 hours and three times in a row, with a payment link when links are switched on. Report only while billing is on the old system.",
};
const LATER = "Comes with a later update. Ticking it now changes nothing yet.";

export default function GrowthFeaturesCard(props) {
  const [data, { mutate }] = createResource(
    () => (props.clientId != null ? String(props.clientId) : null),
    (id) => growthFeatures(id).then((r) => r.data),
  );
  const [ticks, setTicks] = createSignal({});
  const [emails, setEmails] = createSignal("");
  const [saving, setSaving] = createSignal(false);
  const [note, setNote] = createSignal(null);

  createEffect(() => {
    const d = data();
    if (!d) return;
    setTicks({ ...d.features });
    setEmails((d.report_emails || []).join(", "));
  });

  const changed = () => {
    const d = data();
    if (!d) return false;
    return Object.keys(d.features).some((k) => !!ticks()[k] !== !!d.features[k])
      || emails().trim() !== (d.report_emails || []).join(", ");
  };

  const save = async () => {
    setSaving(true);
    setNote(null);
    try {
      const r = await saveGrowthFeatures(props.clientId, { features: ticks(), report_emails: emails() });
      mutate(r.data);
      setNote({ ok: true, text: "Growth features saved." });
    } catch (e) {
      setNote({ ok: false, text: e.message || "Could not save the Growth features." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div class="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
      <p class="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Growth features</p>
      <p class="text-xs leading-relaxed text-[#8f96ad] mt-1 mb-3">
        Admins only. Off until ticked here. Saved with its own button below, not with "Save changes".
      </p>
      <Show when={!data.error} fallback={<p class="text-sm text-[#990010]">{data.error?.message || "Could not load the Growth features."}</p>}>
        <Show when={data()} fallback={<p class="text-sm text-gray-500">Loading…</p>}>
          {(d) => (
            <>
              <div class="space-y-2.5">
                <For each={d().labels}>
                  {(f) => (
                    <label class="flex items-start gap-2.5 text-sm cursor-pointer">
                      <input type="checkbox" class="mt-0.5 accent-[#990010]" checked={!!ticks()[f.key]}
                        onChange={(e) => setTicks({ ...ticks(), [f.key]: e.currentTarget.checked })} />
                      <span>
                        <span class="font-semibold text-[#141826] dark:text-gray-100">{f.label}</span>
                        <span class="block text-xs text-[#8f96ad]">{HINTS[f.key] ?? LATER}</span>
                      </span>
                    </label>
                  )}
                </For>
              </div>
              <label class="block mt-3">
                <span class="block text-sm font-semibold text-[#141826] dark:text-gray-200 mb-1">Weekly report goes to</span>
                <input class="w-full px-3 py-2 rounded-lg border border-[#e3e5ee] dark:border-gray-600 bg-white dark:bg-gray-800 text-sm text-[#141826] dark:text-gray-100"
                  value={emails()} placeholder="owner@example.com, sales@example.com"
                  onInput={(e) => setEmails(e.currentTarget.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
                <span class="block text-xs text-[#8f96ad] mt-1">The weekly report also goes to these addresses, besides the client admin's own email.</span>
              </label>
              <div class="flex flex-wrap items-center gap-3 mt-3">
                <button type="button" disabled={saving() || !changed()} onClick={save}
                  class="px-4 h-9 text-sm font-medium rounded-lg bg-red-800 border border-red-800 text-white hover:bg-red-700 transition disabled:opacity-40 disabled:cursor-not-allowed">
                  {saving() ? "Saving…" : "Save Growth features"}
                </button>
                <Show when={note()}>
                  <span class={`text-sm ${note().ok ? "text-[#15966A]" : "text-[#990010]"}`}>{note().text}</span>
                </Show>
                <Show when={d().updated_by && !note()}>
                  <span class="text-xs text-[#8f96ad]">Last changed by {d().updated_by}.</span>
                </Show>
              </div>
            </>
          )}
        </Show>
      </Show>
    </div>
  );
}
