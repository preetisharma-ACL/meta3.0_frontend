import { Show, createResource } from "solid-js";
import { A } from "@solidjs/router";
import { clientSummary } from "../../services/crm";
import { currentRole, fmtInt, fmtRs } from "./ui";

// Client home: today's lead work at a glance, plus "Get more leads" (balance and
// a button to the existing Billing ▸ Add funds flow; minimum top-up applies).
// Renders nothing for any login other than a client admin.
export default function GetMoreLeadsCard() {
  if (currentRole() !== "client") return null;
  const [data] = createResource(() => clientSummary().then((r) => r.data).catch(() => null));
  return (
    <Show when={data()}>
      {(d) => (
        <div class="grid gap-3 md:grid-cols-[2fr_1fr] mb-5">
          <div class="rounded-xl border border-[#e3e5ee] bg-white dark:bg-gray-900 dark:border-gray-700 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <A href="/leads/all" class="block"><p class="text-xs text-[#5d6478]">New leads today</p><p class="text-xl font-semibold">{fmtInt(d().leads_today)}</p></A>
            <A href="/leads/all?tab=unassigned" class="block"><p class="text-xs text-[#5d6478]">Not given to anyone</p><p class="text-xl font-semibold">{fmtInt(d().unassigned)}</p></A>
            <A href="/leads/all" class="block"><p class="text-xs text-[#5d6478]">Not called yet</p><p class={`text-xl font-semibold ${d().not_called ? "text-[#990010]" : ""}`}>{fmtInt(d().not_called)}</p></A>
            <A href="/leads/follow-ups" class="block"><p class="text-xs text-[#5d6478]">Follow-ups today</p><p class="text-xl font-semibold">{fmtInt(d().follow_ups_due_today)}</p></A>
          </div>
          <Show when={d().get_more_leads}>
            {(g) => (
              <div class="rounded-xl p-4 text-white bg-gradient-to-br from-brand-crimson to-brand-crimson-dark shadow-[0_6px_18px_rgba(153,0,16,.25)]">
                <p class="text-sm font-semibold opacity-90">Get more leads</p>
                <p class="mt-1 text-2xl font-bold tabular-nums">{g().balance_available != null ? fmtRs(g().balance_available) : "—"}</p>
                <p class="text-xs opacity-90">balance available · {fmtInt(d().leads_7d)} leads in the last 7 days</p>
                <Show when={g().leads_left != null}>
                  <div class="mt-2 grid grid-cols-2 gap-2">
                    <div class="rounded-lg bg-white/15 px-2.5 py-1.5">
                      <p class="text-[11px] opacity-90">Leads left</p>
                      <p class="text-lg font-bold tabular-nums">{fmtInt(g().leads_left)}</p>
                    </div>
                    <div class="rounded-lg bg-white/15 px-2.5 py-1.5">
                      <p class="text-[11px] opacity-90">Days left</p>
                      <p class="text-lg font-bold tabular-nums">{g().days_left != null ? `~${g().days_left}` : "—"}</p>
                    </div>
                  </div>
                  <p class="mt-1 text-[11px] opacity-80">
                    At {fmtRs(g().price_per_lead)} a lead + 18% GST ({fmtRs(g().price_per_lead_with_gst)}). Replaced and disqualified leads are free.
                    Days left uses your last 7 days ({g().avg_billable_per_day} billable leads a day).
                  </p>
                </Show>
                <A href={g().add_funds_path} class="mt-3 inline-block rounded-lg bg-white text-[#990010] px-3 py-1.5 text-sm font-bold">Add funds</A>
                <p class="mt-2 text-[11px] opacity-80">{g().min_topup_note}</p>
              </div>
            )}
          </Show>
        </div>
      )}
    </Show>
  );
}
