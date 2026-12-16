// The decisions of Automation ▸ Set ideal CPLs that have a right and a wrong answer, kept out of
// the page so they can be checked without a browser: `npm run verify:cpl-setup`
// (scripts/verify-cpl-setup.mjs imports this file itself, not a copy).

export const num = (n, digits = 0, atLeast = 0) =>
  Number(n).toLocaleString("en-IN", { maximumFractionDigits: digits, minimumFractionDigits: atLeast });

// Whole rupees stay whole; anything else keeps its paise (₹420.50, not ₹420.5).
export const rupees = (n, digits = 0) =>
  n == null ? "—" : `₹${num(n, digits, digits && !Number.isInteger(Number(n)) ? digits : 0)}`;

// ─── Keys ─────────────────────────────────────────────────────────────────────
// Enter saves, S skips. What a key press means: "save", "skip" or null (leave it alone).
//
// The first version saved on every Enter and skipped on every S outside a box. So a held-down
// Enter saved one project after another, Ctrl+S (the browser's Save) skipped a project, Enter on
// the focused Skip button SAVED, and a second Enter during a slow Save sent it twice.
const PRESSES_ITSELF = ["BUTTON", "A", "SUMMARY", "TEXTAREA", "SELECT"];
const TYPING = ["INPUT", "TEXTAREA", "SELECT"];

export const keyAction = (e, { busy = false, fromList = false } = {}) => {
  if (!e || e.defaultPrevented || e.repeat || e.isComposing) return null;
  if (e.ctrlKey || e.metaKey || e.altKey) return null;      // the browser's own shortcuts
  if (busy) return null;                                    // a Save or Skip is on its way
  const tag = e.target?.tagName;
  if (e.key === "Enter") {
    // Enter on a button, a link or "Based on…" presses that thing.
    return PRESSES_ITSELF.includes(tag) ? null : "save";
  }
  if (e.key === "s" || e.key === "S") {
    if (fromList) return null;                              // a card opened from the list has no Skip
    if (TYPING.includes(tag) || e.target?.isContentEditable) return null;   // just a letter
    return "skip";
  }
  return null;
};

// ─── No card ──────────────────────────────────────────────────────────────────
// The queue handed over no card. "done" — every project has an ideal CPL — ONLY when the
// server's own counter says none is left. The first version said "done" whenever there was no
// card: also when the last one was open on a colleague's screen, and also when the read failed.
export const queueState = (progress) => {
  const left = progress?.left;
  if (typeof left !== "number" || !Number.isFinite(left)) return "unknown";
  return left <= 0 ? "done" : "waiting";
};

export const waitingTitle = (progress) =>
  progress?.left === 1
    ? "1 project still needs an ideal CPL."
    : `${progress?.left ?? 0} projects still need an ideal CPL.`;

export const waitingLine = (progress) => {
  const left = progress?.left ?? 0;
  const others = progress?.with_others ?? 0;
  const why =
    others >= left
      ? left === 1 ? "A colleague has it open right now." : "Colleagues have them open right now."
      : others > 0
        ? `${others} of them ${others === 1 ? "is" : "are"} open with a colleague right now.`
        : "None of them could be opened just now.";
  return `${why} Check again in a few minutes.`;
};

// ─── Saving ───────────────────────────────────────────────────────────────────
// "Somebody else set it while you had it open" is the 409 (code already_set in 2b, "changed" since
// the card became per project) and nothing else.
// The first version looked for the word "already" in the message, so any other refusal that
// happened to use the word also threw the card away.
export const isConflict = (e) => e?.status === 409 || e?.code === "already_set" || e?.code === "changed";

// Digits and one decimal point: what the big ₹ box keeps of what is typed or pasted.
export const cleanCplInput = (text) => {
  const kept = String(text ?? "").replace(/[^\d.]/g, "");
  const dot = kept.indexOf(".");
  return dot < 0 ? kept : kept.slice(0, dot + 1) + kept.slice(dot + 1).replace(/\./g, "");
};

// Two warnings, shown in the page, never a browser dialog. Under ₹50 is almost always a typo
// (₹42 for ₹420). More than 3x the likely figure quietly switches off the 2x pause rule for the
// project, which is the opposite of why the ideal CPL is being set.
export const cplWarning = (cpl, likely) => {
  const v = Number(cpl);
  if (!v || !(v > 0)) return "";
  if (v < 50) return `${rupees(v, 2)} is very low for one lead. Did you mean ${rupees(v * 10, 2)}?`;
  if (likely > 0 && v > 3 * likely)
    return `${rupees(v, 2)} is more than 3 times the likely ${rupees(likely)}. Automation will almost never pause this project.`;
  return "";
};

// ─── The card, per project (Batch 2 item 1) ───────────────────────────────────
// What next/, skip/ and save/ hand back: either { card, progress } as in Step 2b, or the Card
// itself (which carries its own progress), or a Card of null when the queue is empty. This
// reads all three the same way, so the page never mistakes a shape for "all done".
export const cardOf = (data) => {
  if (!data || typeof data !== "object") return { card: null, progress: null };
  if ("card" in data) {
    const card = data.card || null;
    return { card, progress: data.progress ?? card?.progress ?? null };
  }
  if (data.project) return { card: data, progress: data.progress ?? null };
  return { card: null, progress: data.progress ?? null };
};

// The suggestion as Step 2b sent it ({ low, likely, high, source, reason, peers, level_text }),
// or, when only the pieces are there, one made from them. Null when there is nothing to suggest.
export const suggestionOf = (card) => {
  if (!card) return null;
  if (card.suggestion && typeof card.suggestion === "object") return card.suggestion;
  const likely = Number(card.likely_suggestion);
  if (!(likely > 0)) return null;
  return {
    likely,
    low: card.low_suggestion != null ? Number(card.low_suggestion) : undefined,
    high: card.high_suggestion != null ? Number(card.high_suggestion) : undefined,
    source: card.suggestion_source || "history",
    reason: card.suggestion_reason || "",
    peers: Array.isArray(card.peers) ? card.peers : [],
    level_text: card.level_text || "",
  };
};

// The clients the project value reaches, and the ones it does not.
export const clientCounts = (card) => {
  const clients = Array.isArray(card?.clients) ? card.clients : [];
  const kept = clients.filter((c) => c.exception).length;
  return { total: clients.length, updated: clients.length - kept, kept };
};

// Before a CHANGE to an existing project value, the page says who it reaches, inline. Nothing
// for a first value (there can be no exception before the project has a value) or while the
// box still shows the saved number.
export const changeNote = (card, typed) => {
  const now = card?.ideal_cpl?.value;
  if (now == null) return "";
  const v = Number(typed);
  if (!(v > 0) || v === Number(now)) return "";
  const { updated, kept } = clientCounts(card);
  const who = `This updates ${updated} ${updated === 1 ? "client" : "clients"}.`;
  if (!kept) return who;
  return `${who} ${kept} ${kept === 1 ? "client has its" : "clients have their"} own value and won't change.`;
};

// "Save for all 5 clients" — the project value is for everyone selling it, said out loud.
export const saveLabel = (card, { busy = false } = {}) => {
  if (busy) return "Saving…";
  const { updated } = clientCounts(card);
  if (updated <= 0) return "Save";
  return `Save for all ${updated} ${updated === 1 ? "client" : "clients"}`;
};

// "12 of 104 projects done"
export const progressText = (progress) => {
  const done = Number(progress?.done ?? 0);
  const total = Number(progress?.total ?? 0);
  return `${done} of ${total} ${total === 1 ? "project" : "projects"} done`;
};
