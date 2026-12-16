// Checks the decisions of Automation ▸ Set ideal CPLs against the cases the first version got
// wrong (cross-check of 15 Dec 2026). Run: node scripts/verify-cpl-setup.mjs
//
//  - Keys: a held-down Enter saved project after project, Ctrl+S skipped one, Enter on the
//    focused Skip button SAVED, and a second Enter during a slow Save sent it twice.
//  - No card: the page said "every project has an ideal CPL" whenever it had no card to show —
//    also when the last one was open on a colleague's screen, and when the read had failed.
//  - A refused Save was taken for "somebody else set it" if its message had the word "already".
//
// Imports the real module; no copied logic.

import {
  cardOf, changeNote, cleanCplInput, clientCounts, cplWarning, isConflict, keyAction, progressText,
  queueState, rupees, saveLabel, suggestionOf, waitingLine, waitingTitle,
} from "../src/pages/automation/cplSetupLogic.js";

let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : " " + extra}`);
  if (!cond) failures++;
};
const is = (name, got, want) => check(name, got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const key = (k, tag = "BODY", more = {}) => ({ key: k, target: { tagName: tag }, ...more });

console.log("\nEnter saves");
is("Enter with nothing focused saves", keyAction(key("Enter")), "save");
is("Enter in the ideal CPL box saves", keyAction(key("Enter", "INPUT")), "save");
is("a held-down Enter does not save again", keyAction(key("Enter", "BODY", { repeat: true })), null);
is("Enter while a Save is on its way does nothing", keyAction(key("Enter", "INPUT"), { busy: true }), null);
is("Enter on the focused Skip button is left to the button", keyAction(key("Enter", "BUTTON")), null);
is("Enter on a link is left to the link", keyAction(key("Enter", "A")), null);
is("Enter on \"Based on…\" opens it, it does not save", keyAction(key("Enter", "SUMMARY")), null);
is("Ctrl+Enter is not ours", keyAction(key("Enter", "INPUT", { ctrlKey: true })), null);
is("Enter while an IME is composing is not ours", keyAction(key("Enter", "INPUT", { isComposing: true })), null);
is("a key something else already handled is not ours", keyAction(key("Enter", "BODY", { defaultPrevented: true })), null);
is("Enter saves on a card opened from the list too", keyAction(key("Enter", "INPUT"), { fromList: true }), "save");

console.log("\nS skips");
is("s with nothing focused skips", keyAction(key("s")), "skip");
is("S (caps lock) skips", keyAction(key("S")), "skip");
is("s on a focused button still skips", keyAction(key("s", "BUTTON")), "skip");
is("s typed in a box is a letter", keyAction(key("s", "INPUT")), null);
is("s typed in an editable area is a letter", keyAction({ key: "s", target: { tagName: "DIV", isContentEditable: true } }), null);
is("Ctrl+S is the browser's Save, not Skip", keyAction(key("s", "BODY", { ctrlKey: true })), null);
is("Cmd+S is the browser's Save, not Skip", keyAction(key("s", "BODY", { metaKey: true })), null);
is("Alt+S is not ours", keyAction(key("s", "BODY", { altKey: true })), null);
is("a held-down S does not skip project after project", keyAction(key("s", "BODY", { repeat: true })), null);
is("S while a Skip is on its way does nothing", keyAction(key("s"), { busy: true }), null);
is("a card opened from the list cannot be skipped", keyAction(key("s"), { fromList: true }), null);
is("any other key is not ours", keyAction(key("a")), null);
is("no event at all → nothing, no throw", keyAction(undefined), null);

console.log("\n\"every project has an ideal CPL\" only when the server says none is left");
is("none left → done", queueState({ done: 146, total: 146, left: 0, skipped: 0, with_others: 0 }), "done");
is("one left, open with a colleague → not done", queueState({ done: 145, total: 146, left: 1, with_others: 1 }), "waiting");
is("no counter (the read failed) → not done", queueState(null), "unknown");
is("a counter without `left` → not done", queueState({ done: 3, total: 9 }), "unknown");
is("`left` that is not a number → not done", queueState({ left: "0" }), "unknown");
is("one left reads as one", waitingTitle({ left: 1 }), "1 project still needs an ideal CPL.");
is("three left reads as three", waitingTitle({ left: 3 }), "3 projects still need an ideal CPL.");
is("the one left is with a colleague", waitingLine({ left: 1, with_others: 1 }),
  "A colleague has it open right now. Check again in a few minutes.");
is("all that are left are with colleagues", waitingLine({ left: 2, with_others: 2 }),
  "Colleagues have them open right now. Check again in a few minutes.");
is("some of them are with a colleague", waitingLine({ left: 3, with_others: 2 }),
  "2 of them are open with a colleague right now. Check again in a few minutes.");
is("one of several is with a colleague", waitingLine({ left: 3, with_others: 1 }),
  "1 of them is open with a colleague right now. Check again in a few minutes.");
is("none is with a colleague and still no card", waitingLine({ left: 3 }),
  "None of them could be opened just now. Check again in a few minutes.");

console.log("\n\"somebody else set it\" is the 409 and nothing else");
check("HTTP 409 is the conflict", isConflict({ status: 409, message: "coord@example.com already set ₹500…" }));
check("code already_set is the conflict", isConflict({ code: "already_set" }));
check("code changed (the per-project card) is the conflict", isConflict({ code: "changed" }));
check("a 400 whose message says \"already\" is NOT the conflict",
  !isConflict({ status: 400, code: "bad_details", message: "That is already more than the top price." }));
check("a network error is not the conflict", !isConflict(new Error("Failed to fetch")));
check("no error is not the conflict", !isConflict(undefined));

console.log("\nthe ₹ box and its two warnings");
is("letters and commas are dropped", cleanCplInput("₹ 1,200"), "1200");
is("one decimal point is kept", cleanCplInput("420.50"), "420.50");
is("a second decimal point is dropped", cleanCplInput("4.2.0.5"), "4.205");
is("nothing typed is nothing", cleanCplInput(""), "");
is("null is nothing", cleanCplInput(null), "");
is("₹42 is asked about, with ₹420 offered", cplWarning("42", 200),
  "₹42 is very low for one lead. Did you mean ₹420?");
is("₹49.50 keeps its paise", cplWarning("49.5", null),
  "₹49.50 is very low for one lead. Did you mean ₹495?");
is("more than 3x the likely figure is asked about", cplWarning("700", 200),
  "₹700 is more than 3 times the likely ₹200. Automation will almost never pause this project.");
is("exactly 3x is not more than 3x", cplWarning("600", 200), "");
is("an ordinary number has no warning", cplWarning("420", 200), "");
is("with no suggestion there is nothing to compare with", cplWarning("5000", null), "");
is("an empty box has no warning", cplWarning("", 200), "");
is("rupees are whole when they are whole", rupees(420), "₹420");
is("rupees keep two paise digits when asked", rupees(420.5, 2), "₹420.50");
is("thousands are grouped the Indian way", rupees(125000), "₹1,25,000");
is("no value is a dash, not ₹0", rupees(null), "—");

console.log("\nthe card is one project, for every client selling it (Batch 2 item 1)");
const proj = { id: 7, name: "P" };
const twoKept = { project: proj, ideal_cpl: { value: 400 }, clients: [
  { client_id: 1 }, { client_id: 2, exception: { value: 300 } }, { client_id: 3 }, { client_id: 4, exception: { value: 350 } }, { client_id: 5 },
], progress: { done: 1, total: 4, left: 3 } };
is("2b's { card, progress } still reads", cardOf({ card: twoKept, progress: { left: 3 } }).progress.left, 3);
is("a bare Card reads, with its own progress", cardOf(twoKept).progress.left, 3);
is("a bare Card is the card", cardOf(twoKept).card, twoKept);
is("{ card: null } is no card, not a crash", cardOf({ card: null, progress: { left: 0 } }).card, null);
is("{ card: null } keeps the counter", cardOf({ card: null, progress: { left: 0 } }).progress.left, 0);
is("nothing at all is no card", cardOf(undefined).card, null);
is("nothing at all has no counter (so the page asks, not guesses)", cardOf(undefined).progress, null);
is("five clients, two with their own value: three get the project value", clientCounts(twoKept).updated, 3);
is("the two exceptions are counted", clientCounts(twoKept).kept, 2);
is("a card with no clients counts zero", clientCounts({ project: proj }).total, 0);
is("a first value says nothing about updating", changeNote({ project: proj, ideal_cpl: null, clients: [{}, {}] }, "500"), "");
is("the saved number still in the box says nothing", changeNote(twoKept, "400"), "");
is("the saved number typed with paise is still the same number", changeNote(twoKept, "400.00"), "");
is("an empty box says nothing", changeNote(twoKept, ""), "");
is("a change names who it reaches and who keeps their own",
  changeNote(twoKept, "450"), "This updates 3 clients. 2 clients have their own value and won't change.");
is("one exception reads in the singular",
  changeNote({ ...twoKept, clients: twoKept.clients.slice(0, 2) }, "450"), "This updates 1 client. 1 client has its own value and won't change.");
is("no exception: only the first sentence",
  changeNote({ ...twoKept, clients: [{}, {}, {}] }, "450"), "This updates 3 clients.");
is("the Save button counts the clients it reaches", saveLabel(twoKept), "Save for all 3 clients");
is("one client reads in the singular", saveLabel({ clients: [{}] }), "Save for all 1 client");
is("no clients yet: plain Save", saveLabel({ clients: [] }), "Save");
is("while saving it says so", saveLabel(twoKept, { busy: true }), "Saving…");
is("progress counts projects", progressText({ done: 12, total: 104, left: 92 }), "12 of 104 projects done");
is("one project reads in the singular", progressText({ done: 0, total: 1 }), "0 of 1 project done");
is("no counter reads as zero, not NaN", progressText(null), "0 of 0 projects done");
is("2b's suggestion is used as it is", suggestionOf({ suggestion: { likely: 300 } }).likely, 300);
is("a likely figure alone becomes a suggestion", suggestionOf({ likely_suggestion: "420", peers: [1] }).likely, 420);
is("…with its peers", suggestionOf({ likely_suggestion: "420", peers: [1] }).peers.length, 1);
is("no suggestion at all is null, not a crash", suggestionOf({ project: proj }), null);
is("no card is null", suggestionOf(null), null);

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed.");
process.exit(failures ? 1 : 0);
