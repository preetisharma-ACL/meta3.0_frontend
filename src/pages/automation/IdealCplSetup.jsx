import { For, Show, createResource, createSignal, onCleanup, onMount } from "solid-js";
import {
  getCard, listPairs, nextCard, pairHistory, saveIdealCpl, skipPair,
} from "../../services/cplSetup";
import {
  Badge, Button, Card, Empty, ErrorNote, Loading, Table, Tabs, fmtWhen, inputCls, useToast,
} from "../../components/crm/ui";

// Automation ▸ Set ideal CPLs. Automation skips every campaign whose client + project has no
// ideal CPL, and on 9 Dec 2026 that was 145 of 146 pairs. This screen clears that backlog.
//
// Alok asked for one project on the whole screen, big fonts, easy to read, and the next one
// appearing the moment this one is saved. So: large type throughout (nothing under 18px), a
// Full screen button, Enter to save and S to skip.
//
// What it never does: save a suggestion by itself. A number reaches the database because
// somebody clicked a suggestion or typed one and then pressed Save.

const rupees = (n) =>
  n == null ? "—" : `₹${Math.round(Number(n)).toLocaleString("en-IN")}`;

const TYPE_LABEL = (card) => card?.project?.property_type_label || card?.project?.property_type || "Not set";

// The tiles, in the order Alok listed them. `edit` names the project field a person may type
// into when it is empty — the backend ignores anything that is not one of these.
const TILES = [
  { key: "type", label: "Type", get: (c) => TYPE_LABEL(c) },
  { key: "where", label: "City and locality",
    get: (c) => [c.project.city, c.project.location].filter(Boolean).join(" · ") || "Not set" },
  { key: "starting_price_lakh", label: "Starting price", edit: "starting_price_lakh",
    placeholder: "₹ lakh", get: (c) => (c.project.starting_price_lakh ? `₹${c.project.starting_price_lakh} lakh` : null) },
  { key: "top_price_lakh", label: "Top price", edit: "top_price_lakh",
    placeholder: "₹ lakh", get: (c) => (c.project.top_price_lakh ? `₹${c.project.top_price_lakh} lakh` : null) },
  { key: "configurations", label: "Configurations", edit: "configurations",
    placeholder: "2, 3 BHK", get: (c) => c.project.configurations || null },
  { key: "unit_sizes", label: "Sizes", edit: "unit_sizes",
    placeholder: "1,150–2,400 sq ft", get: (c) => c.project.unit_sizes || null },
  { key: "possession", label: "Possession", edit: "possession",
    placeholder: "Ready to move", get: (c) => c.project.possession || null },
  { key: "rera", label: "RERA", get: (c) => c.project.rera_number || "Not set" },
];

function Progress(props) {
  const p = () => props.progress || { done: 0, total: 0, left: 0 };
  const pctDone = () => (p().total ? Math.round((100 * p().done) / p().total) : 0);
  return (
    <div class="mb-6">
      <div class="flex items-baseline justify-between text-[15px] text-[#5d6478] dark:text-gray-400">
        <span>
          <span class="font-bold text-[#141826] dark:text-gray-100">{p().done} of {p().total}</span> done
        </span>
        <Show when={p().skipped}>
          <span>{p().skipped} skipped for now</span>
        </Show>
      </div>
      <div class="h-1.5 mt-2 rounded-full bg-[#F1F4F9] dark:bg-gray-700 overflow-hidden">
        <div class="h-full rounded-full bg-gradient-to-r from-[#990010] to-[#E8630A]"
          style={{ width: `${pctDone()}%` }} />
      </div>
    </div>
  );
}

function BigCard(props) {
  const card = () => props.card;
  const [cpl, setCpl] = createSignal("");
  const [picked, setPicked] = createSignal("");
  const [details, setDetails] = createSignal({});
  const [confirming, setConfirming] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const toast = useToast();

  // A new project slides in: clear everything typed for the last one, and prefill the ideal CPL
  // box only when this pair already has one (the change-it-later case).
  const reset = () => {
    setCpl(card()?.ideal_cpl != null ? String(card().ideal_cpl) : "");
    setPicked(card()?.ideal_cpl != null ? "typed" : "");
    setDetails(Object.fromEntries(
      Object.entries(card()?.prefilled || {}).map(([k, v]) => [k, String(v.value)])));
    setConfirming("");
  };
  let lastKey = null;
  const syncKey = () => {
    const key = `${card()?.client?.id}:${card()?.project?.id}`;
    if (key !== lastKey) { lastKey = key; reset(); }
    return key;
  };

  const suggestion = () => card()?.suggestion;
  const likely = () => suggestion()?.likely;

  // Two warnings, inline rather than a browser dialog: a CPL under ₹50 is almost always a typo
  // (₹42 instead of ₹420), and one more than 3x the likely figure quietly disables the 2x pause
  // rule for that project, which is the opposite of why the target is being set.
  const warning = () => {
    const v = Number(cpl());
    if (!v) return "";
    if (v < 50) return `₹${v} is very low for a lead. Did you mean ₹${v * 10}?`;
    if (likely() && v > 3 * likely())
      return `₹${v} is more than three times the likely ₹${likely()}. Automation will almost never pause this project.`;
    return "";
  };

  const pick = (which) => {
    const v = suggestion()?.[which];
    if (v == null) return;
    setCpl(String(v));
    setPicked(which);
    setConfirming("");
  };

  const body = () => ({
    client_id: card().client.id,
    project_id: card().project.id,
    ideal_cpl: cpl(),
    picked: picked() || "typed",
    details: details(),
    suggestion: suggestion() || {},
    ai_call_ids: card().ai_call_ids || [],
    previous_cpl: card().ideal_cpl != null ? Number(card().ideal_cpl).toFixed(2) : null,
  });

  const save = async () => {
    if (!cpl() || Number(cpl()) <= 0) { toast.show("Type the ideal CPL first.", "crimson"); return; }
    if (warning() && confirming() !== cpl()) { setConfirming(cpl()); return; }
    setBusy(true);
    try {
      const r = await saveIdealCpl(body());
      toast.show(r.message || "Saved");
      props.onMoved(r.data);
    } catch (e) {
      // 409: somebody else set it a moment ago. Their number stands; move on rather than fight.
      toast.show(e.message, "crimson");
      if (/a moment ago|already/i.test(e.message || "")) props.onSkipPast();
    } finally {
      setBusy(false);
    }
  };

  const skip = async () => {
    setBusy(true);
    try {
      const r = await skipPair({ client_id: card().client.id, project_id: card().project.id,
                                 suggestion: suggestion() || {} });
      toast.show(r.message || "Skipped");
      props.onMoved(r.data);
    } catch (e) {
      toast.show(e.message, "crimson");
    } finally {
      setBusy(false);
    }
  };

  const onKey = (e) => {
    if (e.target.tagName === "INPUT" && e.key !== "Enter") return;
    if (e.key === "Enter") { e.preventDefault(); save(); }
    if ((e.key === "s" || e.key === "S") && e.target.tagName !== "INPUT") { e.preventDefault(); skip(); }
  };
  onMount(() => window.addEventListener("keydown", onKey));
  onCleanup(() => window.removeEventListener("keydown", onKey));

  return (
    <div class="max-w-[1100px] mx-auto text-[18px]" data-key={syncKey()}>
      <Progress progress={props.progress} />

      <h1 class="text-[40px] sm:text-[46px] leading-tight font-bold text-[#141826] dark:text-gray-100">
        {card().project.name}
      </h1>
      <p class="text-[22px] text-[#5d6478] dark:text-gray-400 mt-1">
        {card().client.name}
        <span class="text-[16px] ml-2">({card().client.client_type})</span>
      </p>
      <Show when={card().client.cms?.length}>
        <p class="text-[15px] text-[#5d6478] dark:text-gray-500 mt-1">
          Managed by {card().client.cms.join(", ")}
        </p>
      </Show>

      {/* Facts. An empty one is an input box right in the tile, so the person filling in the
          CPL is the person who fills in what the project actually is. */}
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mt-7">
        <For each={TILES}>
          {(t) => {
            const value = () => t.get(card());
            const pre = () => card().prefilled?.[t.key];
            return (
              <div class="rounded-xl bg-[#F8F9FC] dark:bg-gray-800 p-4">
                <p class="text-[14px] font-semibold text-[#5d6478] dark:text-gray-400 uppercase tracking-wide">
                  {t.label}
                </p>
                <Show
                  when={value() || !t.edit}
                  fallback={
                    <div>
                      <input
                        class={inputCls + " mt-1 !text-[20px]"}
                        placeholder={t.placeholder}
                        value={details()[t.edit] ?? ""}
                        onInput={(e) => setDetails({ ...details(), [t.edit]: e.currentTarget.value })}
                      />
                      <Show when={pre()}>
                        <p class="text-[13px] text-[#B07A14] mt-1">{pre().label}</p>
                      </Show>
                    </div>
                  }
                >
                  <p class="text-[26px] font-semibold text-[#141826] dark:text-gray-100 mt-1 break-words">
                    {value() || "Not set"}
                  </p>
                </Show>
              </div>
            );
          }}
        </For>
      </div>

      {/* What this client is already doing on this project — its own numbers, never folded
          into the suggestion. */}
      <div class="mt-7 rounded-xl border border-[#e3e5ee] dark:border-gray-700 p-4">
        <p class="text-[14px] font-semibold text-[#5d6478] uppercase tracking-wide">
          This client on this project
        </p>
        <Show when={card().numbers?.last_30} fallback={<p class="text-[20px] mt-1">No spend yet.</p>}>
          <div class="flex flex-wrap gap-x-8 gap-y-2 mt-2 text-[20px]">
            <span>30 days: <b>{rupees(card().numbers.last_30.spend)}</b> spent</span>
            <span><b>{card().numbers.last_30.leads}</b> leads</span>
            <span>CPL <b>{rupees(card().numbers.last_30.cpl)}</b></span>
            <span class="text-[#5d6478]">90-day CPL {rupees(card().numbers.last_90?.cpl)}</span>
            <span class="text-[#5d6478]">
              Qualified {card().numbers.qualified_pct == null ? "not available" : `${card().numbers.qualified_pct}%`}
            </span>
            <span class="text-[#5d6478]">{card().numbers.active} active campaign(s)</span>
          </div>
        </Show>
      </div>

      {/* The suggestion. Three buttons, nothing selected until a person presses one. */}
      <div class="mt-7">
        <Show
          when={suggestion()}
          fallback={<p class="text-[20px] text-[#B07A14]">{card().no_suggestion_note}</p>}
        >
          <div class="flex flex-wrap gap-3">
            <For each={[["low", "Low"], ["likely", "Likely"], ["high", "High"]]}>
              {([key, label]) => (
                <button
                  onClick={() => pick(key)}
                  class={`px-6 py-4 rounded-2xl border-2 transition ${
                    picked() === key
                      ? "border-[#990010] bg-[#990010]/5"
                      : key === "likely"
                        ? "border-[#141826] dark:border-gray-300"
                        : "border-[#e3e5ee] dark:border-gray-700"
                  }`}
                >
                  <span class="block text-[14px] font-semibold text-[#5d6478] uppercase">{label}</span>
                  <span class="block text-[32px] font-bold text-[#141826] dark:text-gray-100">
                    {rupees(suggestion()[key])}
                  </span>
                </button>
              )}
            </For>
          </div>
          <p class="text-[16px] text-[#5d6478] dark:text-gray-400 mt-3">
            <Badge tone={suggestion().source === "history" ? "green" : "gold"}>{suggestion().source}</Badge>{" "}
            {suggestion().reason}
          </p>
          <Show when={suggestion().peers?.length}>
            <details class="mt-2 text-[16px]">
              <summary class="cursor-pointer text-[#5d6478]">
                Based on {suggestion().peers.length} past campaign(s)
              </summary>
              <ul class="mt-2 space-y-1">
                <For each={suggestion().peers}>
                  {(p) => (
                    <li class="text-[#5d6478]">
                      {p.label} — CPL {rupees(p.cpl)}, {p.leads} leads, {rupees(p.spend)} spent
                    </li>
                  )}
                </For>
              </ul>
            </details>
          </Show>
        </Show>
      </div>

      {/* The number itself. */}
      <div class="mt-8">
        <label class="block text-[14px] font-semibold text-[#5d6478] uppercase tracking-wide mb-2">
          Ideal CPL for this project
        </label>
        <div class="flex items-center gap-3">
          <span class="text-[40px] font-bold text-[#5d6478]">₹</span>
          <input
            class="w-[260px] text-[40px] font-bold px-4 py-2 rounded-xl border-2 border-[#e3e5ee] dark:border-gray-700 bg-white dark:bg-gray-900 text-[#141826] dark:text-gray-100"
            inputmode="numeric"
            value={cpl()}
            onInput={(e) => { setCpl(e.currentTarget.value.replace(/[^\d.]/g, "")); setPicked("typed"); setConfirming(""); }}
          />
        </div>
        <Show when={warning()}>
          <p class="text-[17px] text-[#B07A14] mt-3">
            {warning()}{" "}
            <Show when={confirming() === cpl()}>
              <b>Press Save again to confirm.</b>
            </Show>
          </p>
        </Show>
      </div>

      <div class="flex flex-wrap gap-3 mt-8 pb-10">
        <button
          onClick={save}
          disabled={busy()}
          class="px-8 py-4 rounded-2xl text-[22px] font-bold text-white bg-gradient-to-r from-[#990010] to-[#E8630A] disabled:opacity-60"
        >
          {busy() ? "Saving…" : "Save and next"}
        </button>
        <button
          onClick={skip}
          disabled={busy()}
          class="px-6 py-4 rounded-2xl text-[20px] font-semibold text-[#5d6478] dark:text-gray-300 border-2 border-[#e3e5ee] dark:border-gray-700"
        >
          Skip
        </button>
        <p class="self-center text-[15px] text-[#5d6478]">Enter saves · S skips</p>
      </div>
    </div>
  );
}

function AllProjects(props) {
  const [status, setStatus] = createSignal("missing");
  const [q, setQ] = createSignal("");
  const [page, setPage] = createSignal(1);
  const [data] = createResource(() => ({ status: status(), q: q(), page: page() }), (p) => listPairs(p));
  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <div class="flex flex-wrap items-center gap-2 mb-4">
        <For each={[["missing", "Missing"], ["set", "Set"], ["all", "All"]]}>
          {([v, label]) => (
            <button
              class={`px-4 py-2 rounded-full text-[15px] font-semibold ${status() === v ? "bg-[#141826] text-white" : "bg-[#F1F4F9] text-[#5d6478]"}`}
              onClick={() => { setStatus(v); setPage(1); }}
            >
              {label}
            </button>
          )}
        </For>
        <input class={inputCls + " !w-60"} placeholder="Search client or project"
          value={q()} onInput={(e) => { setQ(e.currentTarget.value); setPage(1); }} />
      </div>
      <ErrorNote error={data.error} />
      <Card>
        <Show when={!data.loading || data()} fallback={<Loading />}>
          <Show when={data()?.data?.length} fallback={<Empty>Nothing to show.</Empty>}>
            <Table rows={data().data} cols={[
              { key: "client_name", label: "Client" },
              { key: "project_name", label: "Project",
                render: (r) => (
                  <div><p class="font-semibold">{r.project_name}</p>
                    <p class="text-xs text-[#5d6478]">{[r.property_type, r.city].filter(Boolean).join(" · ")}</p></div>
                ) },
              { key: "ideal_cpl", label: "Ideal CPL",
                render: (r) => (r.ideal_cpl == null
                  ? <Badge tone="crimson">not set</Badge>
                  : <b>{rupees(r.ideal_cpl)}</b>) },
              { key: "set_by", label: "Set by",
                render: (r) => (r.set_by ? <div><p class="text-xs">{r.set_by}</p>
                  <p class="text-xs text-[#5d6478]">{fmtWhen(r.set_at)}</p></div> : "—") },
              { key: "spend_30d", label: "30-day spend", render: (r) => rupees(r.spend_30d) },
              { key: "open", label: "",
                render: (r) => <Button onClick={() => props.onOpen(r)}>
                  {r.ideal_cpl == null ? "Set" : "Change"}
                </Button> },
            ]} />
            <div class="flex justify-end gap-2 p-2">
              <Button disabled={!data().meta?.pagination?.has_prev} onClick={() => setPage(page() - 1)}>Previous</Button>
              <Button disabled={!data().meta?.pagination?.has_next} onClick={() => setPage(page() + 1)}>Next</Button>
            </div>
          </Show>
        </Show>
      </Card>
    </div>
  );
}

export default function IdealCplSetup() {
  const [tab, setTab] = createSignal("one");
  const [card, setCard] = createSignal(null);
  const [progress, setProgress] = createSignal(null);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal(null);
  const [history, setHistory] = createSignal(null);

  const load = async (fn) => {
    setLoading(true);
    setError(null);
    try {
      const r = await fn();
      setCard(r.data.card);
      setProgress(r.data.progress);
      setHistory(null);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  };

  onMount(() => load(nextCard));

  const openPair = async (row) => {
    setTab("one");
    await load(() => getCard(row.client_id, row.project_id));
    try {
      setHistory((await pairHistory(row.client_id, row.project_id)).data);
    } catch {
      setHistory(null);
    }
  };

  const moved = (data) => {
    setCard(data.card);
    setProgress(data.progress);
    setHistory(null);
  };

  const fullscreen = () => {
    const el = document.documentElement;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else el.requestFullscreen?.();
  };

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div>
          <h2 class="text-2xl font-bold text-[#141826] dark:text-gray-100">Set ideal CPLs</h2>
          <p class="text-[15px] text-[#5d6478] dark:text-gray-400">
            Automation skips any campaign whose project has no ideal CPL, so this is what turns it on.
            One project at a time.
          </p>
        </div>
        <Button onClick={fullscreen}>Full screen</Button>
      </div>

      <Tabs
        tabs={[{ key: "one", label: "One by one" }, { key: "all", label: "All projects" }]}
        value={tab()} onChange={setTab}
      />

      <Show when={tab() === "one"}>
        <ErrorNote error={error()} />
        <Show when={!loading()} fallback={<Loading />}>
          <Show
            when={card()}
            fallback={
              <div class="max-w-[1100px] mx-auto py-16 text-center">
                <p class="text-[28px] font-bold text-[#141826] dark:text-gray-100">
                  Every project in scope has an ideal CPL.
                </p>
                <p class="text-[18px] text-[#5d6478] mt-2">
                  Nothing left in the queue. Use <b>All projects</b> to change one.
                </p>
              </div>
            }
          >
            <BigCard
              card={card()}
              progress={progress()}
              onMoved={moved}
              onSkipPast={() => load(nextCard)}
            />
            <Show when={history()?.length}>
              <div class="max-w-[1100px] mx-auto pb-10">
                <p class="text-[14px] font-semibold text-[#5d6478] uppercase tracking-wide mb-2">
                  What has been set before
                </p>
                <Card>
                  <Table rows={history()} cols={[
                    { key: "at", label: "When", render: (h) => fmtWhen(h.at) },
                    { key: "action", label: "What" },
                    { key: "previous_cpl", label: "From", render: (h) => rupees(h.previous_cpl) },
                    { key: "chosen_cpl", label: "To", render: (h) => rupees(h.chosen_cpl) },
                    { key: "by", label: "By", render: (h) => h.by || "—" },
                    { key: "note", label: "Note" },
                  ]} />
                </Card>
              </div>
            </Show>
          </Show>
        </Show>
      </Show>

      <Show when={tab() === "all"}>
        <AllProjects onOpen={openPair} />
      </Show>
    </div>
  );
}
