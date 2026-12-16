import { For, Show, createResource, createSignal } from "solid-js";
import {
  downloadLearningExport,
  learningRecord,
  learningRecords,
  learningSummary,
} from "../../services/automation";
import {
  Badge, Button, Card, Drawer, Empty, ErrorNote, Loading, PageHeader, Table,
  fmtWhen, inputCls, useToast,
} from "../../components/crm/ui";

// Automation ▸ Learning record. Every AI suggestion and rule action the system made, what the
// person did with it, and what the campaign actually did afterwards. Admin only (Alok, 12 Dec):
// every client's briefs and numbers sit side by side here.
//
// It only reads. Nothing on this screen changes a campaign, a rule or a record — the record is
// append-only, and the backend admin is read-only for the same reason.

const FEATURES = [
  ["", "All"],
  ["quick_suggest", "Quick launch suggestion"],
  ["launch_build", "Launch draft"],
  ["launch_change", "Change to a live campaign"],
  ["brain_rule_action", "Rule action"],
  ["brain_review", "AI second opinion"],
  ["proposal_write", "Proposal copy"],
  ["cpl_setup", "Ideal CPL setup"],
  ["lead_rating", "AI lead rating"],
  ["broker_flag", "Broker flag"],
  ["task", "Task (alert → task)"],
];
const FEATURE_LABEL = Object.fromEntries(FEATURES);

const ACTIONS = ["", "open", "accepted", "edited", "rejected", "ignored", "auto", "expired"];
const TONE = {
  accepted: "green", auto: "green", edited: "gold", rejected: "crimson",
  ignored: "slate", expired: "slate", open: "slate",
};

const rupees = (n) => (n == null ? "—" : `₹${Math.round(Number(n)).toLocaleString("en-IN")}`);
const pct = (n) => (n == null ? "—" : `${n}%`);

// "d7: CPL ₹420 vs suggested ₹380" — the one line that says whether the suggestion held up.
// A checkpoint is a whole window of full days after the decision took effect (d7 = the seven
// days after it), written only once those days are over and their numbers have arrived.
function outcomeLine(row) {
  const o = row.outcome_latest;
  if (!o) return row.outcome_due ? `next check ${row.outcome_due}` : "—";
  const day = o.checkpoint;
  const bits = [];
  if (o.no_delivery) bits.push("no delivery");
  if (o.cpl != null) bits.push(`CPL ${rupees(o.cpl)}`);
  if (o.suggested_cpl != null) bits.push(`vs suggested ${rupees(o.suggested_cpl)}`);
  if (o.leads != null && !o.no_delivery) bits.push(`${o.leads} leads`);
  if (o.qualified_pct != null) bits.push(`${pct(o.qualified_pct)} qualified`);
  // A change or a rule action is "after" against "before" (the same days before it, or 7).
  const before = o.before || o.before_7d;
  if (o.after) {
    if (o.after.no_delivery) bits.push("no delivery after");
    else if (o.after.cpl != null) bits.push(`CPL after ${rupees(o.after.cpl)}`);
    else if (o.after.leads != null) bits.push(`${o.after.leads} leads after`);
    if (before?.cpl != null) bits.push(`before ${rupees(before.cpl)}`);
  }
  if (o.reverted_48h) bits.push("reversed within 48 h");
  return bits.length ? `${day}: ${bits.join(" · ")}` : day;
}

function Json(props) {
  return (
    <pre class="bg-[#F1F4F9] rounded-lg p-3 text-xs overflow-auto max-h-[340px] whitespace-pre-wrap break-words">
      {JSON.stringify(props.value ?? {}, null, 2)}
    </pre>
  );
}

function SummaryCards(props) {
  return (
    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-4">
      <For each={props.cards}>
        {(c) => (
          <Card>
            <div class="p-4">
              <p class="font-semibold">{FEATURE_LABEL[c.feature] || c.feature}</p>
              <p class="text-2xl font-bold mt-1">{c.records}</p>
              <p class="text-xs text-[#5d6478]">
                records{c.open ? ` · ${c.open} still open` : ""}
              </p>
              <div class="flex flex-wrap gap-1 mt-2">
                <Show when={c.accepted_pct != null}>
                  <Badge tone="green">{pct(c.accepted_pct)} accepted</Badge>
                </Show>
                <Show when={c.edited_pct != null}>
                  <Badge tone="gold">{pct(c.edited_pct)} edited</Badge>
                </Show>
                <Show when={c.rejected_pct != null}>
                  <Badge tone="crimson">{pct(c.rejected_pct)} rejected</Badge>
                </Show>
              </div>
              <Show when={c.cpl_d7_vs_suggested_median != null}>
                <p class="text-xs text-[#5d6478] mt-2">
                  Real CPL at day 7 is{" "}
                  <span class="font-semibold text-[#141826]">
                    {c.cpl_d7_vs_suggested_median}×
                  </span>{" "}
                  the suggested one, at the median. Under 1.0 means the suggestions are
                  cautious; over 1.0 means they are optimistic.
                </p>
              </Show>
            </div>
          </Card>
        )}
      </For>
    </div>
  );
}

export default function LearningRecordPage() {
  const [feature, setFeature] = createSignal("");
  const [action, setAction] = createSignal("");
  const [from, setFrom] = createSignal("");
  const [to, setTo] = createSignal("");
  const [clientId, setClientId] = createSignal("");
  const [page, setPage] = createSignal(1);
  const [openId, setOpenId] = createSignal(null);
  const [busy, setBusy] = createSignal(false);
  const [noAiText, setNoAiText] = createSignal(false);
  const toast = useToast();

  const filters = () => ({
    feature: feature(), action: action(), from: from(), to: to(), client_id: clientId(),
  });
  const [data] = createResource(() => ({ ...filters(), page: page() }), (p) => learningRecords(p));
  const [cards] = createResource(filters, (p) => learningSummary(p).then((r) => r.data));
  const [one] = createResource(openId, (id) => learningRecord(id).then((r) => r.data));

  const reset = (fn) => (v) => { fn(v); setPage(1); };

  const exportNow = async () => {
    setBusy(true);
    try {
      // The same filters the table is showing, the action chips included.
      const rows = await downloadLearningExport({
        ...filters(), ...(noAiText() ? { exclude_ai_text: 1 } : {}),
      });
      const what = noAiText() ? " without the AI's own text" : "";
      toast.show(rows ? `${rows} records exported${what}.` : `Export downloaded${what}.`);
    } catch (e) {
      toast.show(e.message, "crimson");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader
        title="Learning record"
        sub="What the AI and the rules suggested, what people did with it, and what the campaigns did next. Nothing here can be edited: the record is kept as it happened."
      />

      <div class="flex flex-wrap items-end gap-2 mb-4">
        <label class="text-xs text-[#5d6478]">
          Feature
          <select class={inputCls + " !w-auto block"} value={feature()}
            onInput={(e) => reset(setFeature)(e.currentTarget.value)}>
            <For each={FEATURES}>{([v, label]) => <option value={v}>{label}</option>}</For>
          </select>
        </label>
        <label class="text-xs text-[#5d6478]">
          From
          <input type="date" class={inputCls + " !w-auto block"} value={from()}
            onInput={(e) => reset(setFrom)(e.currentTarget.value)} />
        </label>
        <label class="text-xs text-[#5d6478]">
          To
          <input type="date" class={inputCls + " !w-auto block"} value={to()}
            onInput={(e) => reset(setTo)(e.currentTarget.value)} />
        </label>
        <label class="text-xs text-[#5d6478]">
          Client id
          <input class={inputCls + " !w-24 block"} value={clientId()} placeholder="any"
            onInput={(e) => reset(setClientId)(e.currentTarget.value.replace(/\D/g, ""))} />
        </label>
        <Button onClick={exportNow} disabled={busy()}>
          {busy() ? "Preparing…" : "Export"}
        </Button>
        <label
          class="flex items-center gap-2 text-xs text-[#5d6478] pb-2 cursor-pointer"
          title="Leaves out the words the AI wrote (its notes, summaries and proposal drafts). Keeps what people typed, what they decided and changed, and what the campaigns did."
        >
          <input type="checkbox" checked={noAiText()}
            onChange={(e) => setNoAiText(e.currentTarget.checked)} />
          Exclude AI text
        </label>
      </div>
      <p class="text-xs text-[#5d6478] -mt-2 mb-4">
        Export downloads the records these filters show
        {action() ? `, "${action()}" only` : ""}
        {noAiText() ? ", without the text the AI wrote" : ""}. Every export is logged.
      </p>

      <div class="flex flex-wrap gap-1 mb-3">
        <For each={ACTIONS}>
          {(s) => (
            <button
              class={`px-3 py-1 rounded-full text-xs font-semibold ${action() === s ? "bg-[#141826] text-white" : "bg-[#F1F4F9] text-[#5d6478]"}`}
              onClick={() => { setAction(s); setPage(1); }}
            >
              {s || "all"}
            </button>
          )}
        </For>
      </div>

      <Show when={cards()?.length}>
        <SummaryCards cards={cards()} />
      </Show>

      <ErrorNote error={data.error} />
      <Card>
        <Show when={!data.loading || data()} fallback={<Loading />}>
          <Show
            when={data()?.data?.length}
            fallback={<Empty>Nothing recorded for these filters yet.</Empty>}
          >
            <Table
              rows={data().data}
              cols={[
                { key: "created_at", label: "When", render: (r) => fmtWhen(r.created_at) },
                {
                  key: "feature", label: "Feature",
                  render: (r) => (
                    <div>
                      <p class="font-semibold">{FEATURE_LABEL[r.feature] || r.feature}</p>
                      <p class="text-xs text-[#5d6478]">{r.origin}{r.model ? ` · ${r.model}` : ""}</p>
                    </div>
                  ),
                },
                {
                  key: "subject", label: "Subject",
                  render: (r) => (
                    <div class="max-w-[220px]">
                      <p class="truncate text-xs font-mono">{r.subject}</p>
                      <Show when={r.client_id}>
                        <p class="text-xs text-[#5d6478]">client {r.client_id}</p>
                      </Show>
                    </div>
                  ),
                },
                {
                  key: "action", label: "What happened",
                  render: (r) => (
                    <div>
                      <Badge tone={TONE[r.action] || "slate"}>{r.action}</Badge>
                      <Show when={r.undone}>
                        {" "}<Badge tone="crimson">undone later</Badge>
                      </Show>
                      <Show when={r.actor_role}>
                        <p class="text-xs text-[#5d6478] mt-0.5">by {r.actor_role}</p>
                      </Show>
                    </div>
                  ),
                },
                {
                  key: "outcome", label: "Outcome",
                  render: (r) => <p class="text-xs max-w-[260px]">{outcomeLine(r)}</p>,
                },
                {
                  key: "open", label: "",
                  render: (r) => <Button onClick={() => setOpenId(r.id)}>Open</Button>,
                },
              ]}
            />
            <div class="flex items-center justify-between gap-2 p-2">
              <p class="text-xs text-[#5d6478]">
                {data().meta?.pagination?.total} records
              </p>
              <div class="flex gap-2">
                <Button disabled={!data().meta?.pagination?.has_prev} onClick={() => setPage(page() - 1)}>Previous</Button>
                <Button disabled={!data().meta?.pagination?.has_next} onClick={() => setPage(page() + 1)}>Next</Button>
              </div>
            </div>
          </Show>
        </Show>
      </Card>

      {/* Drawer takes no title of its own: its children are the whole panel. */}
      <Drawer open={!!openId()} onClose={() => setOpenId(null)}>
        <div class="px-5 py-4 border-b border-[#e3e5ee] dark:border-gray-700 flex items-center justify-between gap-2">
          <h2 class="text-lg font-bold text-[#1A2B45] dark:text-gray-100">Record</h2>
          <Button onClick={() => setOpenId(null)}>Close</Button>
        </div>
        <Show when={one()} fallback={<Loading />}>
          <div class="space-y-4 text-sm p-5">
            <div class="flex flex-wrap gap-2 items-center">
              <Badge tone={TONE[one().action || "open"] || "slate"}>{one().action || "open"}</Badge>
              <Show when={(one().tags || []).includes("undone")}>
                <Badge tone="crimson">undone later</Badge>
              </Show>
              <span class="text-xs text-[#5d6478]">
                {FEATURE_LABEL[one().feature] || one().feature} · {fmtWhen(one().created_at)}
                {one().model ? ` · ${one().model}` : ""}
                {one().prompt_version ? ` · prompt ${one().prompt_version}` : ""}
              </span>
            </div>
            <Show when={one().reason}>
              <p class="italic text-[#5d6478]">“{one().reason}”</p>
            </Show>
            <div>
              <p class="font-semibold mb-1">What it was given</p>
              <Json value={one().input} />
            </div>
            <div>
              <p class="font-semibold mb-1">What it proposed</p>
              <Json value={one().suggestion} />
            </div>
            <Show when={Object.keys(one().final || {}).length}>
              <div>
                <p class="font-semibold mb-1">What was done</p>
                <Json value={one().final} />
              </div>
            </Show>
            <Show when={Object.keys(one().diff || {}).length}>
              <div>
                <p class="font-semibold mb-1">What changed</p>
                <Json value={one().diff} />
              </div>
            </Show>
            <div>
              <p class="font-semibold mb-1">What happened afterwards</p>
              <Json value={one().outcome} />
              <Show when={one().outcome_due}>
                <p class="text-xs text-[#5d6478] mt-1">Next check due {one().outcome_due}.</p>
              </Show>
            </div>
          </div>
        </Show>
      </Drawer>
    </div>
  );
}
