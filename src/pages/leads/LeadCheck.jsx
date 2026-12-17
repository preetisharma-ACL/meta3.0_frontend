import { createSignal, onMount, onCleanup, For, Show } from "solid-js";
import { A } from "@solidjs/router";
import { leadCheck, fetchMissingLeads, ignoreLeadGap, switchedOff } from "../../services/leadGate";
import { fmtClockShort } from "../../services/home";
import { currentRole, Modal, inputCls } from "../../components/crm/ui";
import { showNotice } from "../../components/common/NoticeToast";
import { errorMessage, loadErrorMessage } from "../../utils/apiErrors";
import AboutChip from "../../components/kb/AboutChip";

// ─── Leads ▸ Lead check: Meta vs CRM (Step 2e, Part B) ───────────────────────
// Every lead Meta counts should be in META 3.0's CRM. A gap means leads are
// being lost somewhere on the way: Pabbly or Zapier stuck, the webhook down, a
// form not mapped, an ingest error. The server compares, per campaign per IST
// day, the lead count the reporting dashboard shows against the Lead rows here,
// and names the missing Meta lead ids where it has them.
//
// EVERY FIGURE IS THE SERVER'S. One card per client with a gap, the campaigns
// inside it, and for admins two buttons per campaign: Fetch missing leads (a
// GET from Meta, so not blocked by META_WRITES_ENABLED; needs leads_retrieval)
// and Ignore for today (reason required; it goes to the learning record).
// "CRM higher than Meta" is shown calmly below and never alerted. The 7-day
// strip per client is the quick history.
//
// Pabbly and Zapier routes cannot be seen from here; a stuck route shows up as
// Meta leads that never reached us, so it appears on this screen as a gap.

const REFRESH_MS = 60_000;

const EYEBROW = "text-[11px] font-bold uppercase tracking-[0.12em] text-brand-grey dark:text-gray-500";
const INK = "text-brand-ink dark:text-gray-50";
const MUTED = "text-brand-mute dark:text-gray-400";
const FAINT = "text-brand-grey dark:text-gray-500";
const RED = "text-brand-crimson dark:text-brand-crimson-light";
const GREEN = "text-status-green dark:text-emerald-300";
const GRADIENT_TEXT =
  "text-brand-crimson dark:text-brand-crimson-light";
const CARD =
  "rounded-[18px] border bg-white dark:bg-[#121729] border-brand-line dark:border-[#232a42] " +
  "shadow-[0_1px_2px_rgba(20,24,38,0.04),0_6px_18px_rgba(20,24,38,0.04)]";
const CARD_RED =
  "rounded-[18px] border bg-gradient-to-b from-white to-[#FDF2F4] border-brand-crimson-pale " +
  "dark:from-[#121729] dark:to-[#1c1420] dark:border-[#5a2630] " +
  "shadow-[0_1px_2px_rgba(20,24,38,0.04),0_6px_18px_rgba(153,0,16,0.08)]";
const BTN_DARK =
  "inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-[13px] font-bold text-white bg-brand-ink hover:bg-[#1f2740] " +
  "dark:bg-gray-50 dark:text-brand-ink dark:hover:bg-white disabled:opacity-50 transition";
const BTN_GHOST =
  "inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-[13px] font-bold border border-brand-line dark:border-[#2a3350] " +
  "text-brand-ink dark:text-gray-100 bg-white dark:bg-transparent hover:bg-[#f3f4f8] dark:hover:bg-[#1a2138] disabled:opacity-50 transition";
const LINK = "text-sm font-semibold text-brand-mute hover:text-brand-ink dark:text-gray-400 dark:hover:text-gray-100 transition-colors";

const text = (v) => (v == null ? "" : String(v));
const int = (v) => (v == null || v === "" ? "—" : Number(v).toLocaleString("en-IN"));
const sinceText = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? `since ${fmtClockShort(iso)}`
    : `since ${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })} ${fmtClockShort(iso)}`;
};
const dayLabel = (ymd) => {
  const d = new Date(`${ymd}T00:00:00`);
  return Number.isNaN(d.getTime()) ? text(ymd) : d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric" });
};

// ── one campaign line inside a client card ───────────────────────────────────
function CampaignLine(props) {
  const c = () => props.campaign;
  const [busy, setBusy] = createSignal(null); // "fetch" | "ignore"
  const [problem, setProblem] = createSignal(null);
  const [asking, setAsking] = createSignal(false);
  const [reason, setReason] = createSignal("");

  const fetchNow = async () => {
    setBusy("fetch");
    setProblem(null);
    try {
      const r = await fetchMissingLeads(c().campaign_id);
      const d = r?.data ?? r ?? {};
      showNotice(
        `${c().name || "Campaign"}: fetched ${int(d.fetched)}, ingested ${int(d.ingested)}${d.note ? `. ${d.note}` : "."}`,
      );
      props.onChanged();
    } catch (err) {
      // 422 needs_leads_retrieval: the server's sentence is the whole answer.
      setProblem(errorMessage(err, "Couldn't fetch the missing leads."));
    } finally {
      setBusy(null);
    }
  };

  const ignore = async () => {
    const why = reason().trim();
    if (!why) return;
    setBusy("ignore");
    setProblem(null);
    try {
      await ignoreLeadGap(c().campaign_id, why);
      setAsking(false);
      setReason("");
      showNotice(`${c().name || "Campaign"}: ignored for today.`);
      props.onChanged();
    } catch (err) {
      setProblem(errorMessage(err, "Couldn't ignore this gap."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <li class="py-3 first:pt-0 last:pb-0">
      <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div class="min-w-0 flex-1">
          <p class={`text-sm font-semibold ${INK} break-words`}>
            {text(c().name) || `Campaign ${text(c().campaign_id)}`}
            <Show when={c().ignored_today}>
              <span class="ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#F1F4F9] text-brand-mute dark:bg-gray-800 dark:text-gray-400">
                ignored today
              </span>
            </Show>
          </p>
          <p class={`text-xs ${MUTED} tabular-nums`}>
            Meta {int(c().meta_count)} · CRM {int(c().crm_count)} ·{" "}
            <span class={`font-bold ${Number(c().gap) > 0 ? RED : GREEN}`}>gap {int(c().gap)}</span>
            <Show when={sinceText(c().since)}> · {sinceText(c().since)}</Show>
          </p>
          <Show when={Array.isArray(c().missing_meta_ids) && c().missing_meta_ids.length}>
            <p class={`mt-1.5 text-[11px] ${FAINT}`}>Missing Meta lead ids</p>
            <div class="mt-1 flex flex-wrap gap-1">
              <For each={c().missing_meta_ids}>
                {(id) => (
                  <code class="px-1.5 py-0.5 rounded bg-[#F1F4F9] dark:bg-gray-800 text-[11px] text-brand-ink dark:text-gray-200">
                    {text(id)}
                  </code>
                )}
              </For>
            </div>
          </Show>
        </div>
        <Show when={props.canFetch}>
          <div class="flex items-center gap-2 flex-none">
            <button type="button" class={BTN_DARK} disabled={busy() != null} onClick={fetchNow}>
              {busy() === "fetch" ? "Fetching…" : "Fetch missing leads"}
            </button>
            <button type="button" class={BTN_GHOST} disabled={busy() != null || c().ignored_today} onClick={() => setAsking(true)}>
              Ignore for today
            </button>
          </div>
        </Show>
      </div>
      <Show when={problem()}>
        <p role="alert" class={`mt-2 text-sm ${RED}`}>{problem()}</p>
      </Show>

      <Modal open={asking()} title="Ignore this gap for today" onClose={() => !busy() && setAsking(false)}>
        <p class={`text-sm ${MUTED} mb-3`}>
          {text(c().name) || "This campaign"} drops off the list until tomorrow. The reason is kept in the learning record.
        </p>
        <label class="block mb-3">
          <span class={`block text-[12.5px] font-semibold ${MUTED} mb-1`}>Reason (required)</span>
          <textarea
            class={`${inputCls} min-h-[90px]`}
            value={reason()}
            onInput={(e) => setReason(e.currentTarget.value)}
            placeholder="For example: leads come in by hand for this form"
          />
        </label>
        <div class="flex justify-end gap-2">
          <button type="button" class={BTN_GHOST} disabled={busy() != null} onClick={() => setAsking(false)}>
            Cancel
          </button>
          <button type="button" class={BTN_DARK} disabled={!reason().trim() || busy() != null} onClick={ignore}>
            {busy() === "ignore" ? "Saving…" : "Ignore for today"}
          </button>
        </div>
      </Modal>
    </li>
  );
}

// ── one client card ───────────────────────────────────────────────────────────
function ClientCard(props) {
  const cl = () => props.client;
  return (
    <article class={`${CARD_RED} px-5 py-4`}>
      <header class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <p class={EYEBROW}>Client</p>
          <h3 class={`text-[17px] font-bold ${INK}`}>{text(cl().client) || `#${text(cl().client_id)}`}</h3>
          <Show when={sinceText(cl().since)}>
            <p class={`text-xs ${FAINT}`}>Gap open {sinceText(cl().since)}</p>
          </Show>
        </div>
        <div class="text-right">
          <p class={`text-[28px] leading-none font-extrabold tabular-nums ${RED}`}>{int(cl().gap)}</p>
          <p class={`mt-1 text-xs font-semibold ${FAINT}`}>missing today</p>
        </div>
      </header>
      <div class="mt-4 space-y-4">
        <For each={cl().projects ?? []}>
          {(p) => (
            <section class="rounded-xl border border-brand-line dark:border-[#2a3350] bg-white/70 dark:bg-brand-navy/60 px-4 py-3">
              <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p class={`text-sm font-bold ${INK}`}>{text(p.project) || `Project ${text(p.project_id)}`}</p>
                <p class={`text-xs ${MUTED} tabular-nums`}>
                  Meta <b class={INK}>{int(p.meta_count)}</b> · CRM <b class={INK}>{int(p.crm_count)}</b> ·{" "}
                  <span class={`font-bold ${Number(p.gap) > 0 ? RED : GREEN}`}>gap {int(p.gap)}</span>
                </p>
              </div>
              <ul class="mt-3 divide-y divide-brand-line dark:divide-[#2a3350]">
                <For each={p.campaigns ?? []}>
                  {(c) => <CampaignLine campaign={c} canFetch={props.canFetch} onChanged={props.onChanged} />}
                </For>
              </ul>
            </section>
          )}
        </For>
      </div>
    </article>
  );
}

// ── the page ──────────────────────────────────────────────────────────────────
export default function LeadCheck() {
  const role = currentRole();
  const [data, setData] = createSignal(null);
  const [error, setError] = createSignal(null);
  const [off, setOff] = createSignal(false);
  const [loading, setLoading] = createSignal(false);

  let seq = 0;
  const load = async () => {
    const mine = ++seq;
    setLoading(true);
    try {
      const r = await leadCheck();
      if (mine !== seq) return;
      setData(r?.data ?? r);
      setError(null);
      setOff(false);
    } catch (err) {
      if (mine !== seq) return;
      if (switchedOff(err)) setOff(true);
      else setError(loadErrorMessage(err, "Couldn't load the lead check."));
    } finally {
      if (mine === seq) setLoading(false);
    }
  };
  onMount(() => {
    load();
    const t = setInterval(() => {
      if (!document.hidden) load();
    }, REFRESH_MS);
    onCleanup(() => clearInterval(t));
  });

  const d = () => data() ?? {};
  const clients = () => (Array.isArray(d().clients) ? d().clients : []).filter((c) => Number(c?.gap) > 0);
  const crmHigher = () => (Array.isArray(d().crm_higher) ? d().crm_higher : []);
  const strip = () => (Array.isArray(d().strip) ? d().strip : []);
  const missing = () => Number(d().missing_today) || 0;
  const canFetch = () => !!d().can_fetch && role === "admin";
  const dateLabel = () => {
    const ymd = text(d().date);
    const dt = new Date(`${ymd}T00:00:00`);
    return Number.isNaN(dt.getTime()) ? "" : dt.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
  };
  const yesterday = () => d().yesterday ?? {};

  return (
    <div class="font-sans min-h-screen bg-gray-50 dark:bg-gray-900 px-6 lg:px-14 pt-8 pb-16">
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div class="flex flex-wrap items-end justify-between gap-4 mb-7">
        <div class="min-w-0">
          <p class={EYEBROW}>
            Leads · Lead check · Meta vs CRM
            <Show when={dateLabel()}> · {dateLabel()}</Show>
          </p>
          <div class="flex items-center gap-2 flex-wrap">
          <h1 class={`mt-1.5 text-[34px] leading-[1.1] font-extrabold tracking-tight ${INK}`}>
            <Show when={data()} fallback={off() ? "Lead check is not on this server yet." : "Lead check"}>
              <Show
                when={d().switched_on !== false}
                fallback="Lead check: not switched on for any client yet"
              >
                <Show when={missing() > 0} fallback="All leads match Meta">
                  <span class={GRADIENT_TEXT}>
                    {int(missing())} {missing() === 1 ? "lead" : "leads"}
                  </span>{" "}
                  missing today
                </Show>
              </Show>
            </Show>
          </h1>
          <AboutChip />
        </div>
          <p class={`mt-2 text-[15px] ${MUTED} max-w-3xl`}>
            Every lead Meta counts should be in the CRM. A gap means leads are being lost on the way: Pabbly or Zapier
            stuck, the webhook down, a form not mapped, or an ingest error.
          </p>
          <Show when={data()}>
            <p class={`mt-1 text-sm ${FAINT}`}>
              <Show when={yesterday().status === "match"}>
                <span class={`${GREEN} font-bold`}>✓</span> Yesterday's leads match Meta.{" "}
              </Show>
              <Show when={yesterday().status === "gap"}>
                <span class={`${RED} font-bold`}>Yesterday: {int(yesterday().gap)} leads missing.</span>{" "}
              </Show>
              <Show when={d().rule === "list"}>Checking the clients on the list (LEAD_CHECK_CLIENT_IDS).</Show>
              <Show when={d().rule === "live_intake"}>Checking every client with a live intake route (a lead in the last 7 days).</Show>
              <Show when={d().leads_retrieval === false && role === "admin"}>
                {" "}The Meta token has no leads_retrieval, so missing leads cannot be fetched from here.
              </Show>
            </p>
          </Show>
        </div>
        <button type="button" disabled={loading()} onClick={load} class={`${LINK} px-2 py-2.5 disabled:opacity-50`}>
          {loading() ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <Show when={error()}>
        <div role="alert" class="mb-6 rounded-[18px] border border-[#F0C2C9] bg-[#FDF2F4] dark:border-red-900/50 dark:bg-red-950/25 px-5 py-4 text-sm text-[#8C1F2C] dark:text-red-200">
          {error()}
        </div>
      </Show>

      <Show when={off()}>
        <div class={`${CARD} px-5 py-5 text-sm ${MUTED}`}>
          The server answered 404 for the lead check: it is not deployed yet, or switched off. Nothing is compared until it is on.
        </div>
      </Show>

      <Show when={data()} fallback={<Show when={!error() && !off()}><p class={`text-sm ${FAINT}`}>Loading the lead check…</p></Show>}>
        {/* ── Clients with a gap ─────────────────────────────────────────── */}
        <Show when={clients().length}>
          <section class="mb-8">
            <header class="flex items-center gap-2 mb-3 px-1">
              <span class="w-2 h-2 rounded-full flex-none bg-[#e8352e]" aria-hidden="true" />
              <h2 class={EYEBROW}>Clients with a gap · {clients().length}</h2>
            </header>
            <div class="space-y-4">
              <For each={clients()}>{(cl) => <ClientCard client={cl} canFetch={canFetch()} onChanged={load} />}</For>
            </div>
          </section>
        </Show>

        {/* ── CRM higher than Meta: logged, shown calmly, never alerted ───── */}
        <Show when={crmHigher().length}>
          <section class="mb-8">
            <h2 class={`${EYEBROW} mb-3 px-1`}>CRM higher than Meta · {crmHigher().length}</h2>
            <div class={`${CARD} px-5 py-4`}>
              <p class={`text-sm ${MUTED} mb-3`}>
                Usually a lead entered by hand, or Meta revising its count down. Nothing is lost here, so this is never alerted.
              </p>
              <ul class="divide-y divide-brand-line dark:divide-[#232a42]">
                <For each={crmHigher()}>
                  {(r) => (
                    <li class="py-2 first:pt-0 last:pb-0 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
                      <span class={`min-w-0 ${INK}`}>
                        <b>{text(r.client)}</b>
                        <Show when={text(r.name)}> · {text(r.name)}</Show>
                      </span>
                      <span class={`${MUTED} tabular-nums`}>
                        CRM {int(r.crm_count)} · Meta {int(r.meta_count)}
                      </span>
                    </li>
                  )}
                </For>
              </ul>
            </div>
          </section>
        </Show>

        {/* ── Last 7 days, per client ─────────────────────────────────────── */}
        <Show when={strip().length}>
          <section class="mb-8">
            <h2 class={`${EYEBROW} mb-3 px-1`}>Last 7 days</h2>
            <div class={`${CARD} px-5 py-4 overflow-x-auto`}>
              <ul class="divide-y divide-brand-line dark:divide-[#232a42] min-w-[560px]">
                <For each={strip()}>
                  {(row) => (
                    <li class="py-2.5 first:pt-0 last:pb-0 flex items-center gap-3">
                      <span class={`w-44 flex-none truncate text-sm font-semibold ${INK}`} title={text(row.client)}>
                        {text(row.client) || `#${text(row.client_id)}`}
                      </span>
                      <div class="flex-1 grid grid-cols-7 gap-1.5">
                        <For each={row.days ?? []}>
                          {(day) => (
                            <div
                              class={`rounded-lg px-2 py-1.5 text-center text-[12px] font-bold tabular-nums ${
                                day.status === "gap"
                                  ? "bg-brand-crimson-tint text-brand-crimson dark:bg-red-900/30 dark:text-red-300"
                                  : day.status === "match"
                                    ? "bg-[#E9F7F1] text-status-green dark:bg-green-900/30 dark:text-green-300"
                                    : "bg-[#F1F4F9] text-brand-grey dark:bg-gray-800 dark:text-gray-500"
                              }`}
                              title={text(day.date)}
                            >
                              <span class={`block text-[10px] font-semibold ${FAINT}`}>{dayLabel(day.date)}</span>
                              {day.status === "gap" ? `gap ${int(day.gap)}` : day.status === "match" ? "✓" : "–"}
                            </div>
                          )}
                        </For>
                      </div>
                    </li>
                  )}
                </For>
              </ul>
            </div>
          </section>
        </Show>

        <div class={`${CARD} px-5 py-4 text-sm ${MUTED}`}>
          <b class={INK}>Pabbly and Zapier routes cannot be seen from here.</b> A stuck route shows up as Meta leads that never
          reached us, so it appears on this screen as a gap. Our own deliveries to clients' CRMs are on{" "}
          <A href="/leads/intake?section=deliveries&failing=1" class={`font-bold ${INK} hover:underline`}>
            LeadsGate ▸ Leads not delivered
          </A>
          .
        </div>
      </Show>
    </div>
  );
}
