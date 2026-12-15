// Two cards of the launch page that belong to the safety checks (Step 3d):
//
//   SplitCard    another AAJneeti client is live on the same project: where it runs, the ways
//                to keep the two apart, and the split that was agreed. Saving a split changes no
//                campaign; it starts later launches on their own side and check 20 reads it.
//                The campaign manager on the launch agrees it (card.can_agree). Below Tier 1 they
//                are not told who the other client is: that side has no client_id on this screen,
//                and is sent back without one; the server knows whose it is.
//   MonitorCard  what the monitor found on a live campaign the last time it looked, with a
//                Pause button on the findings that deserve one. A person presses it.
import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import { agreeSplit, metaCities, proposeSplit } from "../../services/launch";
import { executeCampaignStatus } from "../../services/campaignStatus";
import { Badge, Button, Card, Field, Modal, fmtRs, fmtWhen, inputCls } from "../../components/crm/ui";
import { Chip, Search } from "./parts";

const places = (p) => {
  const names = (p?.cities || []).map((c) => c.name || c.key).filter(Boolean);
  const pins = Array.isArray(p?.pins) ? p.pins.length : Number(p?.pins || 0);
  if (pins) names.push(`${pins} map pin${pins > 1 ? "s" : ""}`);
  return names.join(", ");
};
const ages = (p) => (p?.age_min || p?.age_max ? `ages ${p.age_min || 18} to ${p.age_max || 65}` : "");
// One side of a split, in words: places, then ages, then the message.
const partLine = (p) => [places(p), ages(p), p?.angle ? `message: ${p.angle}` : ""].filter(Boolean).join(" · ") || "no change";
const pastLine = (n) => {
  if (!n) return "";
  if (n.cpl) return `${fmtRs(n.cpl)} per lead (${n.leads} leads in ${n.days} days)`;
  return Number(n.spend) > 0 ? `no leads yet (${fmtRs(n.spend)} spent in ${n.days} days)` : `no numbers yet`;
};

export function SplitCard(p) {
  const card = () => p.l.split;
  const [busy, setBusy] = createSignal("");
  const [edit, setEdit] = createStore({ open: false, option: "", title: "", note: "", parts: [] });
  const mineId = () => p.l.client_id;
  const who = (part) => (String(part.client_id) === String(mineId()) ? "This client" : "The other client");

  const agree = async (body) => {
    setBusy("agree");
    try {
      const r = await agreeSplit(p.l.id, body);
      p.onChange(r.data);
      setEdit("open", false);
      p.toast.show(r.message || "Split saved.");
    } catch (e) {
      p.toast.show(e.message, "crimson");
    } finally {
      setBusy("");
    }
  };
  const ask = async () => {
    setBusy("ask");
    try {
      const r = await proposeSplit(p.l.id);
      if (r.data?.card) p.onChange({ ...p.l, split: r.data.card });
      p.toast.show(r.message || (r.data?.proposal ? "Here is a suggestion. You decide." : "No suggestion this time."), r.data?.proposal ? "green" : "crimson");
    } catch (e) {
      p.toast.show(e.message, "crimson");
    } finally {
      setBusy("");
    }
  };
  const openEdit = (o) => setEdit({
    open: true, option: o?.key || "", title: o?.title || "Split by hand", note: "",
    parts: JSON.parse(JSON.stringify(o?.parts || [
      { client_id: mineId(), cities: [], pins: [], age_min: null, age_max: null, angle: "" },
      { client_id: card().other?.client_id, cities: [], pins: [], age_min: null, age_max: null, angle: "" },
    ])),
  });
  const num = (v) => (v === "" || v == null ? null : Number(v));

  const Option = (q) => (
    <li class="rounded-xl border border-[#e3e5ee] dark:border-gray-700 p-3">
      <div class="flex items-center gap-2 flex-wrap">
        <span class="text-sm font-semibold text-[#141826] dark:text-gray-100">{q.o.title}</span>
        <Badge tone={q.o.from_ai ? "navy" : q.o.strength === "strongest" ? "green" : "slate"}>{q.o.strength}</Badge>
        <Show when={q.recommended}><Badge tone="gold">Claude's pick</Badge></Show>
      </div>
      <p class="text-sm text-[#5d6478] dark:text-gray-400 mt-1">{q.o.why}</p>
      <ul class="mt-1.5 text-sm space-y-0.5">
        <For each={q.o.parts || []}>{(part) => <li><b>{who(part)}:</b> {partLine(part)}</li>}</For>
      </ul>
      <Show when={card().can_agree}>
        <div class="flex items-center gap-2 mt-2 flex-wrap">
          <Show when={!q.o.needs_editing}>
            <Button class="!min-h-[34px]" kind="primary" disabled={!!busy()} onClick={() => agree({ option: q.o.key })}>
              {busy() === "agree" ? "Saving…" : "Agree this split"}
            </Button>
          </Show>
          <Button class="!min-h-[34px]" disabled={!!busy()} onClick={() => openEdit(q.o)}>
            {q.o.needs_editing ? "Fill it in, then agree" : "Change it first"}
          </Button>
        </div>
      </Show>
    </li>
  );

  return (
    <Show when={card()}>
      <Card class="p-5 mb-4">
        <div class="flex items-center gap-2.5 flex-wrap mb-1">
          <h2 class="text-base font-bold text-[#141826] dark:text-gray-50">Another AAJneeti client on this project</h2>
          <Show when={card().split} fallback={<Badge tone="gold">No split agreed</Badge>}>
            <Badge tone={card().split.kept ? "green" : "gold"}>{card().split.kept ? "Split agreed and kept" : "Split agreed, not kept"}</Badge>
          </Show>
          <Badge tone="slate">Staff only</Badge>
        </div>
        <p class="text-xs text-[#8f96ad] mb-3">
          Two advertisers aiming at the same people bid against each other, and both pay more per lead.
          Keep them apart with a split. To run anyway, tick the “other clients” line on the checklist with a reason.
          Nothing here changes a campaign.
        </p>

        <Show when={card().split}>
          <div class="mb-3 rounded-lg bg-[#E9F7F1] dark:bg-green-900/20 px-3 py-2 text-sm">
            <p><b>Split agreed</b> on {fmtWhen(card().split.agreed_at)}<Show when={card().split.agreed_by}> by {card().split.agreed_by}</Show>.</p>
            <ul class="mt-1 space-y-0.5"><For each={card().split.parts || []}>{(part) => <li><b>{who(part)}:</b> {partLine(part)}</li>}</For></ul>
            <Show when={card().split.note}><p class="mt-1 text-xs text-[#5d6478]">Note: “{card().split.note}”</p></Show>
            <Show when={!card().split.kept}>
              <p class="mt-1 text-[#B07A14]">This launch's audience does not keep to its side. Change the audience, or agree a new split.</p>
            </Show>
          </div>
        </Show>

        <Show when={(card().other?.campaigns || []).length}>
          <h3 class="text-xs font-bold uppercase tracking-wide text-[#5d6478] mb-1.5">Live now</h3>
          <ul class="text-sm space-y-1 mb-2">
            <For each={card().other.campaigns}>{(c) => (
              <li>
                <b>{c.client}</b><PilotBadge name={c.client} /> · {c.campaign}
                <span class="text-[#5d6478]">
                  {" "}· {c.area_known ? [places(c) || "no place read", ages(c)].filter(Boolean).join(" · ") : "area not known (not launched from META 3.0)"}
                  <Show when={c.daily_budget}> · {fmtRs(c.daily_budget)}/day</Show>
                  <Show when={c.angle}> · starts “{c.angle}”</Show>
                </span>
              </li>
            )}</For>
          </ul>
          <p class="text-xs text-[#5d6478] mb-3">
            Past numbers. This client: {pastLine(card().mine?.past)}. The other client: {pastLine(card().other?.past)}.
          </p>
        </Show>

        <Show when={(card().options || []).length}>
          <h3 class="text-xs font-bold uppercase tracking-wide text-[#5d6478] mb-1.5">Ways to split</h3>
          <ul class="grid md:grid-cols-2 gap-2.5 mb-3">
            <For each={card().options}>{(o) => <Option o={o} />}</For>
          </ul>
        </Show>

        <Show when={(card().proposal?.options || []).length}>
          <h3 class="text-xs font-bold uppercase tracking-wide text-[#5d6478] mb-1.5">Claude's suggestion · {fmtWhen(card().proposal.at)}</h3>
          <Show when={card().proposal.note}><p class="text-sm text-[#5d6478] mb-1.5">{card().proposal.note}</p></Show>
          <ul class="grid md:grid-cols-2 gap-2.5 mb-3">
            <For each={card().proposal.options}>{(o) => <Option o={o} recommended={card().proposal.recommended === o.key} />}</For>
          </ul>
        </Show>

        <div class="flex items-center gap-2 flex-wrap">
          <Show when={card().can_agree && (card().other?.campaigns || []).length}>
            <Button class="!min-h-[34px]" disabled={!!busy()} onClick={() => openEdit(null)}>Split by hand</Button>
          </Show>
          <Show when={card().ai && p.editable && (card().other?.campaigns || []).length}>
            <Button class="!min-h-[34px]" disabled={!!busy()} onClick={ask}>{busy() === "ask" ? "Asking…" : "Ask Claude for a split"}</Button>
          </Show>
          <Show when={card().can_agree && (card().other?.campaigns || []).length}>
            <span class="text-xs text-[#5d6478]">You decide the split. It is saved with your name and the date, and the approver sees it.</span>
          </Show>
          <Show when={!card().can_agree}>
            <span class="text-xs text-[#5d6478]">Only a campaign manager on this launch, or the person who approves it, can agree a split.</span>
          </Show>
        </div>
      </Card>

      <Modal open={edit.open} wide title={edit.title} onClose={() => setEdit("open", false)}>
        <p class="text-sm text-[#5d6478] mb-3">Say who takes what. Leave a line empty where the two sides stay the same.</p>
        <div class="grid md:grid-cols-2 gap-4">
          <For each={edit.parts}>{(part, i) => (
            <div class="rounded-xl border border-[#e3e5ee] dark:border-gray-700 p-3">
              <p class="text-sm font-bold mb-2">{who(part)}</p>
              <Field label="Places">
                <Search acct={p.acct} find={metaCities} placeholder="Type a city or locality"
                  onPick={(c) => !part.cities.some((x) => x.key === c.key) && setEdit("parts", i(), "cities", [...part.cities, { key: c.key, name: c.name, region: c.region || "", radius: 17 }])}
                  label={(c) => `${c.name}${c.region ? ", " + c.region : ""}`} />
                <div class="flex flex-wrap gap-2 mt-2">
                  <For each={part.cities}>{(c, j) => (
                    <Chip onRemove={() => setEdit("parts", i(), "cities", part.cities.filter((_, k) => k !== j()))}>{c.name || c.key}</Chip>
                  )}</For>
                  <Show when={(part.pins || []).length}>
                    <Chip onRemove={() => setEdit("parts", i(), "pins", [])}>{part.pins.length} map pin{part.pins.length > 1 ? "s" : ""}</Chip>
                  </Show>
                </div>
              </Field>
              <div class="grid grid-cols-2 gap-x-3">
                <Field label="Age from">
                  <input class={inputCls} type="number" min="18" max="65" value={part.age_min ?? ""} onInput={(e) => setEdit("parts", i(), "age_min", num(e.currentTarget.value))} />
                </Field>
                <Field label="Age to">
                  <input class={inputCls} type="number" min="18" max="65" value={part.age_max ?? ""} onInput={(e) => setEdit("parts", i(), "age_max", num(e.currentTarget.value))} />
                </Field>
              </div>
              <Field label="What the ads lead with (optional)">
                <input class={inputCls} value={part.angle || ""} maxlength="140" placeholder="e.g. price-led" onInput={(e) => setEdit("parts", i(), "angle", e.currentTarget.value)} />
              </Field>
            </div>
          )}</For>
        </div>
        <Field label="Note (optional). Who agreed, and when you spoke.">
          <input class={inputCls} value={edit.note} maxlength="300" onInput={(e) => setEdit("note", e.currentTarget.value)} />
        </Field>
        <div class="flex justify-end gap-2">
          <Button onClick={() => setEdit("open", false)}>Cancel</Button>
          <Button kind="primary" disabled={!!busy()} onClick={() => agree({ parts: edit.parts, option: edit.option, note: edit.note })}>
            {busy() === "agree" ? "Saving…" : "Agree this split"}
          </Button>
        </div>
      </Modal>
    </Show>
  );
}

const FINDING_TONE = { danger: "crimson", warn: "gold" };

export function MonitorCard(p) {
  const w = () => p.l.watch;
  const [busy, setBusy] = createSignal(false);
  const pause = async () => {
    if (!p.l.campaign_id) return p.toast.show("This campaign is not in the Campaigns list yet. Pause it in Ads Manager.", "crimson");
    if (!confirm("Pause this campaign in Meta now? It stops spending until someone resumes it.")) return;
    setBusy(true);
    try {
      await executeCampaignStatus(p.l.campaign_id, "pause");
      p.toast.show("Paused in Meta.");
      p.onDone?.();
    } catch (e) {
      p.toast.show(e.message || "Couldn't pause it.", "crimson");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Show when={w()}>
      <Card class="p-5 mb-4">
        <div class="flex items-center gap-2.5 flex-wrap mb-1">
          <h2 class="text-base font-bold text-[#141826] dark:text-gray-50">After launch</h2>
          <Show when={(w().findings || []).length} fallback={<Badge tone={w().at ? "green" : "slate"}>{w().at ? "Nothing found" : "Not looked at yet"}</Badge>}>
            <Badge tone="crimson">{w().findings.length} found</Badge>
          </Show>
        </div>
        <p class="text-xs text-[#8f96ad] mb-2">
          META compares the live campaign with what was approved: budget, area, ads, lead form and phone numbers.
          <Show when={w().at} fallback={" It looks once the monitor is switched on."}> Last looked {fmtWhen(w().at)}.</Show>
          {" "}It never changes or pauses anything by itself.
        </p>
        <ul>
          <For each={w().findings || []}>{(f) => (
            <li class="py-2 border-b border-[#e3e5ee] dark:border-gray-700 last:border-0 flex items-start justify-between gap-3 flex-wrap">
              <p class="text-sm min-w-0 flex-1"><Badge tone={FINDING_TONE[f.level] || "slate"}>{f.level === "danger" ? "Act now" : "Look"}</Badge> <span class="ml-1">{f.message}</span></p>
              <Show when={f.can_pause}>
                <Button class="!min-h-[34px]" kind="danger" disabled={busy()} onClick={pause}>{busy() ? "Pausing…" : "Pause campaign"}</Button>
              </Show>
            </li>
          )}</For>
        </ul>
      </Card>
    </Show>
  );
}
