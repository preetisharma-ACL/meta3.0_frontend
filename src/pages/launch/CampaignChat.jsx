// Campaign chat — PREVIEW OF THE SHAPE, NOT THE FEATURE.
//
// Alok asked to see and feel the conversation before the backend is built (15 Dec 2026), so
// this panel is the interaction only: the turn-taking, the pacing, what Claude asks for and
// in what order, and what a finished draft looks like at the end.
//
// NOTHING here reaches Claude or Meta. The replies are scripted in this file; no request is
// made, no token is spent, no campaign is created. That is deliberate while the shape is
// being judged — the backend (conversation storage, the Opus loop, the spend cap) comes once
// the shape is right, and this file is then replaced, not extended.
//
// What IS real: every answer typed is captured and shown back in the draft at the end, so the
// panel cannot flatter itself by inventing a tidy conversation the CM did not have.
//
// What the real one will do differently, and why the script does not pretend otherwise:
//   - it will ask only for what it cannot already find, taking the rest from the client's past
//     campaigns the way apps/launch/suggest.py already does;
//   - it will answer out of order, and handle "actually, make it 2000 a day" halfway through;
//   - it will hand the draft to the SAME approval flow that exists now. It will not press the
//     button in Meta: a person does that (handoff rule 3).
import { For, Show, createSignal } from "solid-js";
import { Badge, Button, Drawer, inputCls } from "../../components/crm/ui";

// One step per question. `key` is what the answer fills in the draft at the end.
const STEPS = [
  { key: "brief",
    ask: "Tell me what you're launching — the client and what the campaign is for. Plain words are fine." },
  { key: "city",
    ask: "Which city or area should it run in?" },
  { key: "goal",
    ask: "What counts as a win here — site visits, or calls to the sales team?" },
  { key: "budget",
    ask: "And the daily budget, in rupees?" },
];

const OPENING =
  "I can set up a campaign with you. I'll ask a few things, then show you a draft to check " +
  "before anything is created.";

export default function CampaignChat(props) {
  // turns: {who: "claude" | "cm", text}
  const [turns, setTurns] = createSignal([
    { who: "claude", text: OPENING },
    { who: "claude", text: STEPS[0].ask },
  ]);
  const [answers, setAnswers] = createSignal({});
  const [step, setStep] = createSignal(0);
  const [draft, setDraft] = createSignal(false);
  const [typing, setTyping] = createSignal(false);
  const [text, setText] = createSignal("");

  const say = (who, t) => setTurns((ts) => [...ts, { who, text: t }]);

  // Scripted pause, so the pacing of a real answer can be judged rather than imagined.
  const claudeSays = (t, after = 650) => {
    setTyping(true);
    setTimeout(() => { setTyping(false); say("claude", t); }, after);
  };

  const send = (e) => {
    e?.preventDefault();
    const answer = text().trim();
    if (!answer || typing()) return;
    say("cm", answer);
    setText("");
    const i = step();
    // Past the last question there is no script left. Say so plainly rather than indexing
    // off the end of STEPS, which is what an earlier draft of this file did.
    if (i >= STEPS.length) {
      claudeSays("In the real one I'd change the draft from here and show you what moved. " +
                 "This preview stops at the shape — press \"Start again\" to run it through once more.");
      return;
    }
    setAnswers((a) => ({ ...a, [STEPS[i].key]: answer }));
    if (i + 1 < STEPS.length) {
      setStep(i + 1);
      claudeSays(STEPS[i + 1].ask);
    } else {
      setStep(i + 1);
      claudeSays("Here's the draft. Read it and tell me what to change.", 800);
      setTimeout(() => setDraft(true), 900);
    }
  };

  const restart = () => {
    setTurns([{ who: "claude", text: OPENING }, { who: "claude", text: STEPS[0].ask }]);
    setAnswers({}); setStep(0); setDraft(false); setText("");
  };

  return (
    <Drawer open={props.open} onClose={props.onClose}>
      <div class="flex flex-col h-full">

        {/* Header. The preview badge is not decoration: a CM who finds this panel on the
            site has to know immediately that it does nothing yet. */}
        <div class="px-5 py-4 border-b border-[#e3e5ee] dark:border-gray-700">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-lg font-bold text-[#1A2B45] dark:text-gray-100">Campaign chat</h2>
            <div class="flex items-center gap-2">
              <Badge tone="gold">Preview</Badge>
              <Button onClick={() => props.onClose?.()}>Close</Button>
            </div>
          </div>
          <p class="mt-1 text-[12.5px] text-[#5d6478] dark:text-gray-400">
            Scripted replies, so the shape can be judged. Nothing is sent to Claude or to Meta,
            and no campaign is created.
          </p>
        </div>

        {/* Conversation */}
        <div class="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          <For each={turns()}>{(t) => (
            <div class={`flex ${t.who === "cm" ? "justify-end" : "justify-start"}`}>
              <div class={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                t.who === "cm"
                  ? "bg-[#141826] text-white rounded-br-sm"
                  : "bg-[#F1F4F9] text-[#1A2B45] dark:bg-gray-800 dark:text-gray-200 rounded-bl-sm"}`}>
                {t.text}
              </div>
            </div>
          )}</For>

          <Show when={typing()}>
            <div class="flex justify-start">
              <div class="rounded-2xl rounded-bl-sm bg-[#F1F4F9] dark:bg-gray-800 px-3.5 py-3">
                <span class="inline-flex gap-1">
                  <span class="w-1.5 h-1.5 rounded-full bg-[#5d6478] animate-pulse" />
                  <span class="w-1.5 h-1.5 rounded-full bg-[#5d6478] animate-pulse" />
                  <span class="w-1.5 h-1.5 rounded-full bg-[#5d6478] animate-pulse" />
                </span>
              </div>
            </div>
          </Show>

          {/* The draft. Every value is what the CM typed — nothing is invented here, so the
              panel cannot look cleverer than the conversation actually was. */}
          <Show when={draft()}>
            <div class="rounded-xl border border-[#e3e5ee] dark:border-gray-700 p-4">
              <div class="flex items-center gap-2 mb-3">
                <span class="font-semibold text-[#1A2B45] dark:text-gray-100">Draft campaign</span>
                <Badge tone="navy">Not created</Badge>
              </div>
              <dl class="text-sm space-y-1.5">
                <For each={[
                  ["What for", answers().brief],
                  ["Where", answers().city],
                  ["Counts as a win", answers().goal],
                  ["Per day", answers().budget],
                ]}>{([label, value]) => (
                  <div class="flex gap-3">
                    <dt class="w-36 shrink-0 text-[#5d6478] dark:text-gray-400">{label}</dt>
                    <dd class="text-[#1A2B45] dark:text-gray-200">{value || "—"}</dd>
                  </div>
                )}</For>
              </dl>
              <p class="mt-3 text-[12.5px] text-[#5d6478] dark:text-gray-400">
                In the real one, the audience and the CPL come from this client's best past
                campaigns, the draft opens in the launch form, and a Tier 1 manager or an admin
                approves it before it spends. Claude never presses the button in Meta.
              </p>
              <div class="mt-3 flex gap-2">
                <Button disabled title="The preview creates nothing.">Open as draft</Button>
                <Button onClick={restart}>Start again</Button>
              </div>
            </div>
          </Show>
        </div>

        {/* Composer */}
        <form onSubmit={send} class="px-5 py-3 border-t border-[#e3e5ee] dark:border-gray-700 flex gap-2">
          <input
            class={inputCls}
            placeholder={step() >= STEPS.length ? "Tell me what to change…" : "Type your answer…"}
            value={text()}
            onInput={(e) => setText(e.currentTarget.value)}
          />
          <Button kind="primary" type="submit" disabled={!text().trim() || typing()}>Send</Button>
        </form>
      </div>
    </Drawer>
  );
}
