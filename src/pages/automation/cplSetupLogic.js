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
// "Somebody else set it while you had it open" is the 409 (code already_set) and nothing else.
// The first version looked for the word "already" in the message, so any other refusal that
// happened to use the word also threw the card away.
export const isConflict = (e) => e?.status === 409 || e?.code === "already_set";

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
