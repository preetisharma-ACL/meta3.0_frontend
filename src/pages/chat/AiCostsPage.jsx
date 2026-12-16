// Automation ▸ AI costs (/automation/ai-costs). Admins and Tier 1 managers only.
//
// What every AI feature has cost, from the server's own log of each call (AICallLog): today, the last
// 7 days or this month; by feature, by person and by chat; how many chats, what one costs on average,
// and how much of what Claude read came from its cache (the higher, the cheaper each message is).
//
// Rupees are dollars × the server's AI_USD_INR rate. The limits shown are the server's settings.
import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createResource, createSignal, onMount } from "solid-js";
import { Card, Empty, ErrorNote, Loading, PageHeader, Table, Tabs, Tile, fmtInt, fmtWhen } from "../../components/crm/ui";
import { PURPOSE_LABEL, aiCosts, safe } from "../../services/chat";
import { canSeeAiCosts, currentUser, isAdmin, loadCurrentUser } from "../../stores/currentUser";
import { launchTile } from "../launch/launchFixes";
import { ChatOff } from "./ChatPage";

const PERIODS = [
  { key: "today", label: "Today" },
  { key: "7d", label: "Last 7 days" },
  { key: "month", label: "This month" },
];
// Costs are often a few rupees, so show the paise; fmtRs elsewhere rounds to whole rupees.
const rs = (v) => (v == null || v === "" ? "—"
  : "₹" + Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const usd = (v) => (v == null ? "—" : "$" + Number(v).toFixed(2));

export default function AiCostsPage() {
  onMount(() => loadCurrentUser());
  return (
    <Show when={currentUser.loaded || currentUser.error || canSeeAiCosts()} fallback={<Loading />}>
      <Show when={canSeeAiCosts()} fallback={<ChatOff />}>
        <Costs />
      </Show>
    </Show>
  );
}

function Costs() {
  const [period, setPeriod] = createSignal("today");
  const [data] = createResource(period, (p) => safe(aiCosts(p)));
  const d = () => data()?.data;
  // Fix 11 (Batch 2 item 2): what one chat launch costs, from `summary.launch`; no tile when the server
  // does not send it.
  const launch = () => launchTile(d()?.summary) || launchTile(d());
  const pct = () => {
    const cap = Number(d()?.caps?.daily_inr || 0);
    return cap > 0 ? Math.min(100, Math.round((Number(d().caps.spent_today_inr) * 100) / cap)) : null;
  };
  const chatCols = [
    // Only an admin can open someone else's chat; a Tier 1 manager sees the numbers.
    { key: "title", label: "Chat", render: (r) => (isAdmin()
      ? <a class="font-semibold text-brand-crimson dark:text-brand-crimson-light" href={`/campaigns/chat?thread=${r.id}`}>{r.title || "Untitled"}</a>
      : <span class="font-semibold">{r.title || "Untitled"}</span>) },
    { key: "client", label: "Client", render: (r) => (
      <span>{r.client || "—"}<Show when={r.client}><PilotBadge name={r.client} /></Show></span>
    ) },
    { key: "user", label: "By" },
    { key: "turns", label: "Messages", class: "tabular-nums" },
    { key: "calls", label: "Calls to Claude", class: "tabular-nums" },
    { key: "inr", label: "Cost", class: "tabular-nums", render: (r) => rs(r.inr) },
    { key: "started", label: "Started", render: (r) => fmtWhen(r.started) },
  ];

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader
        title="AI costs"
        sub="What Claude has cost, counted from every call the server made. Campaign chat has its own limits: one for the whole company per day, one per person per day and one per chat."
      />
      <Tabs tabs={PERIODS} value={period()} onChange={setPeriod} />
      <ErrorNote error={data()?.failed} />
      <Show when={d()} fallback={<Show when={data.loading}><Loading /></Show>}>
        <div class={`grid grid-cols-2 ${launch() ? "lg:grid-cols-5" : "lg:grid-cols-4"} gap-3 mb-4`}>
          <Tile label="All AI features" value={rs(d().total.inr)} sub={`${usd(d().total.usd)} · ${fmtInt(d().total.calls)} calls`} />
          <Tile label="Campaign chats" value={fmtInt(d().chat.chats)} sub={`${rs(d().chat.inr)} in ${fmtInt(d().chat.calls)} calls`} />
          <Tile label="Average per chat" value={rs(d().chat.average_inr_per_chat)} sub={`Limit per chat ${rs(d().caps.thread_inr)}`} />
          <Tile label="Read from cache" value={d().chat.cache_hit_pct == null ? "—" : `${d().chat.cache_hit_pct}%`}
            sub="Of what Claude read in chats. Higher is cheaper." />
          <Show when={launch()}>{(t) => <Tile label={t().label} value={t().value} sub={t().sub} />}</Show>
        </div>

        <Card class="p-4 mb-4">
          <p class="text-sm font-semibold text-brand-ink dark:text-gray-100">
            Chat spend today: {rs(d().caps.spent_today_inr)}
            <Show when={pct() != null}> of {rs(d().caps.daily_inr)} ({pct()}%)</Show>
          </p>
          <Show when={pct() != null}>
            <div class="mt-2 h-2 rounded-full bg-[#F1F4F9] dark:bg-gray-800 overflow-hidden">
              <div class={`h-full rounded-full ${pct() >= 100 ? "bg-brand-crimson" : pct() >= 80 ? "bg-status-amber" : "bg-status-green"}`} style={{ width: `${pct()}%` }} />
            </div>
          </Show>
          <p class="mt-2 text-xs text-brand-mute">
            When the day's limit is used up, new chat messages are refused until tomorrow and Quick launch still works. Admins get an alert at 80% and at 100%.
            One person may use {rs(d().caps.user_daily_inr)} a day (admins have no personal limit). $1 is counted as ₹{d().usd_inr}.
          </p>
        </Card>

        <div class="grid lg:grid-cols-2 gap-4 mb-4">
          <Card>
            <h2 class="px-4 pt-3 text-sm font-bold text-brand-ink dark:text-gray-50">By feature</h2>
            <Show when={d().by_purpose.length} fallback={<Empty>No AI calls in this period.</Empty>}>
              <Table
                rows={d().by_purpose}
                cols={[
                  { key: "purpose", label: "Feature", render: (r) => PURPOSE_LABEL[r.purpose] || r.purpose },
                  { key: "calls", label: "Calls", class: "tabular-nums" },
                  { key: "inr", label: "Cost", class: "tabular-nums", render: (r) => rs(r.inr) },
                  { key: "tokens", label: "Read / written (tokens)", class: "tabular-nums text-xs",
                    render: (r) => `${fmtInt(r.input_tokens + r.cache_read_tokens + r.cache_write_tokens)} / ${fmtInt(r.output_tokens)}` },
                ]}
              />
            </Show>
          </Card>
          <Card>
            <h2 class="px-4 pt-3 text-sm font-bold text-brand-ink dark:text-gray-50">By person</h2>
            <Show when={d().by_user.length} fallback={<Empty>No AI calls in this period.</Empty>}>
              <Table
                rows={d().by_user}
                cols={[
                  { key: "name", label: "Person", render: (r) => (r.user_id ? r.name : "The system (scheduled jobs)") },
                  { key: "calls", label: "Calls", class: "tabular-nums" },
                  { key: "inr", label: "Cost", class: "tabular-nums", render: (r) => rs(r.inr) },
                ]}
              />
            </Show>
          </Card>
        </div>

        <Card class="mb-4">
          <h2 class="px-4 pt-3 text-sm font-bold text-brand-ink dark:text-gray-50">Launch chats</h2>
          <Show when={d().launch_threads.length} fallback={<Empty>No launch chats in this period.</Empty>}>
            <Table rows={d().launch_threads} cols={chatCols} />
          </Show>
        </Card>
        <Show when={d().other_threads.length}>
          <Card>
            <h2 class="px-4 pt-3 text-sm font-bold text-brand-ink dark:text-gray-50">Chats about a campaign</h2>
            <Table rows={d().other_threads} cols={chatCols} />
          </Card>
        </Show>
      </Show>
    </div>
  );
}
