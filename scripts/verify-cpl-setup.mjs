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
  cleanCplInput, cplWarning, isConflict, keyAction, queueState, rupees, waitingLine, waitingTitle,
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

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed.");
process.exit(failures ? 1 : 0);
