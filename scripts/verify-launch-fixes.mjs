// Checks the launch screens' part of Batch 2 item 2 (campaign launch fixes, 16 Dec 2026) against the
// contract (b2-contract.md §10): the pre-launch list and its buttons, the auto-fill lines, the lead-form
// preview, the one approval card, the four video tiles with the browser-side aspect check, the one
// preview banner, and the "Per chat launch" tile. Run: node scripts/verify-launch-fixes.mjs
//
// Imports the real module (src/pages/launch/launchFixes.js); no copied logic. The server enforces the
// same rules (apps/launch/prelaunch.py, autofill.py, leadform.py, the creative upload); this checks what
// the screens decide and say.

import { readFileSync } from "node:fs";
import {
  ASPECT_SENTENCE, AUTOFILL_CHANGE, DEFAULT_SLOTS, IMAGES_NOT_ALLOWED, LEAD_FORM_NOTE, NEEDS_ADMIN, PREVIEW_BANNER,
  actionAskText, actionLabel, adsNote, adsTitle, approveBody, autofillText, canFill, canPressAction, cardBadge,
  creativeFor, isImageFile, isStaleError, launchTile, leadFormNeedsText, mayAllow, missingReasons, moneyLine, myLines,
  postsToPrelaunch, prelaunchVisible, ratioCheck, ratioName, showPreviewBanner, slotsFrom, suggestedCplText,
  standingLines, topUpLabel, topUpOff, twoVideosRequired, whyNew,
} from "../src/pages/launch/launchFixes.js";
import {
  approversSay, approveStop, checksForQuestion, contentRest, createStops, EOI, foldRera, isPreReraKey, issueText,
  mayChooseType, needsApprover, noOverride, noOverrideText, panelMode, partOf, PRE_RERA_ACTIONS, PRE_RERA_KEYS,
  PRELAUNCH, projectMatches, readyText, reraLine, sameProject, seeRera, sourceLink, sourceProblem, splitLine,
  stopsText, textExample, videoOf, whoApproves,
} from "../src/pages/launch/preReraRules.js";

let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : " " + extra}`);
  if (!cond) failures++;
};
const is = (name, got, want) => check(name, got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const src = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

console.log("\nFix 10: one banner, only when the server says writes are off");
is("the sentence", PREVIEW_BANNER, "Preview: nothing is sent to Meta");
is("writes off → banner", showPreviewBanner({ writes_enabled: false }), true);
is("writes on → none", showPreviewBanner({ writes_enabled: true }), false);
is("no answer yet → none", showPreviewBanner(undefined), false);
is("an older server without the flag → none", showPreviewBanner({}), false);

console.log("\nFix 1: the pre-launch list shows nothing new while the switch is off");
is("enabled: false → nothing", prelaunchVisible({ enabled: false, blockers: [], warnings: [] }), false);
is("no answer (404) → nothing", prelaunchVisible(null), false);
is("empty lists and no money line → nothing", prelaunchVisible({ enabled: true, blockers: [], warnings: [], money: {} }), false);
is("a blocker → shown", prelaunchVisible({ enabled: true, blockers: [{ key: "rera" }], warnings: [] }), true);
is("only the money line → shown", prelaunchVisible({ enabled: true, blockers: [], warnings: [], money: { line: "Balance ₹1" } }), true);
is("why_new is shown as sent", whyNew({ why_new: "you changed the city from Noida to Pune" }), "you changed the city from Noida to Pune");
is("no why_new → empty", whyNew({}), "");

console.log("\nFix 6/7/9: who may press which button (the server has the final say)");
is("Add client to pilot: admin", canPressAction({ kind: "add_to_pilot" }, "admin"), true);
is("…not a campaign manager", canPressAction({ kind: "add_to_pilot" }, "campaign_manager"), false);
is("Allow area: admin only", canPressAction({ kind: "allow_area" }, "coordination"), false);
is("Add to sheet: coordination", canPressAction({ kind: "add_nomen" }, "coordination"), true);
is("Add to sheet: a CM may press (it makes a task for coordination)", canPressAction({ kind: "add_nomen" }, "campaign_manager"), true);
is("Add RERA number: coordination", canPressAction({ kind: "add_rera" }, "coordination"), true);
is("…not a campaign manager", canPressAction({ kind: "add_rera" }, "campaign_manager"), false);
is("admin_only from the server wins over the table", canPressAction({ kind: "add_nomen", admin_only: true }, "coordination"), false);
is("Ask for ideal CPL: anyone on the screen", canPressAction({ kind: "ask_ideal_cpl" }, "campaign_manager"), true);
is("Request funds: anyone on the screen", canPressAction({ kind: "request_funds" }, "campaign_manager"), true);
is("the sentence for an admin-only button", actionAskText({ kind: "allow_area" }), "Only an admin can do this.");
is("the sentence under Add RERA number for a CM", actionAskText({ kind: "add_rera" }), "An admin or coordination adds the RERA number.");
is("buttons that POST prelaunch/action/", ["add_to_pilot", "allow_area", "add_nomen", "add_rera"].every(postsToPrelaunch), true);
is("buttons with their own flow do not", ["ask_ideal_cpl", "create_lead_form", "request_funds", "top_up"].some(postsToPrelaunch), false);
is("the server's label wins", actionLabel({ kind: "add_nomen", label: "Add to the Nomenclature sheet" }), "Add to the Nomenclature sheet");
is("else the screen's", actionLabel({ kind: "add_rera" }), "Add RERA number");

console.log("\nFix 8: the money line and Top up");
is("the server's line is shown as sent",
  moneyLine({ line: "Balance ₹42,000 · Ad account ₹8,000 · enough for 28 days at this budget" }),
  "Balance ₹42,000 · Ad account ₹8,000 · enough for 28 days at this budget");
is("built from the parts when the line is missing",
  moneyLine({ balance_inr: "42000.00", wallet_inr: "8000.00", days_at_budget: 28 }), "Balance ₹42,000 · Ad account ₹8,000 · enough for 28 days at this budget");
is("no money → nothing", moneyLine(null), "");
is("Top up switched off on the preview", topUpLabel({ kind: "top_up", payload: { available: false } }), "Top up (switched off)");
is("…and the button is off", topUpOff({ kind: "top_up", payload: { available: false } }), true);
is("Top up available", topUpLabel({ kind: "top_up", payload: { available: true } }), "Top up");

console.log("\nFix 2: auto-fill goes into empty fields only, never the ideal CPL box");
const acct = { value: 12, label: "Deeksha", source_text: "last account for this client", confidence: "high" };
is("the line under a filled field", autofillText("ad_account", acct), "Using Deeksha, last account for this client.");
is("the word on the button", AUTOFILL_CHANGE, "Change?");
is("an empty ad account is filled", canFill("ad_account", acct, { ad_account_id: "" }), true);
is("a chosen ad account is left alone", canFill("ad_account", acct, { ad_account_id: 7 }), false);
is("a null value fills nothing", canFill("page", null, { page_id: "" }), false);
is("geo fills an empty audience", canFill("geo", { value: { cities: [{ key: "1", name: "Noida" }] } }, { targeting: { cities: [], pins: [] } }), true);
is("geo leaves a chosen city alone", canFill("geo", { value: { cities: [] } }, { targeting: { cities: [{ key: "2" }] } }), false);
is("the ideal CPL is never filled", canFill("ideal_cpl", { value: "300.00" }, { ideal_cpl: "" }), false);
is("a geo line names the cities", autofillText("geo", { value: { cities: [{ name: "Noida" }, { name: "Ghaziabad" }], pins: [] }, source_text: "same as the last launch for this project" }),
  "Using Noida, Ghaziabad, same as the last launch for this project.");
is("an age line reads as ages", autofillText("age", { value: { age_min: 25, age_max: 55 }, source_text: "same as the last launch for this project" }),
  "Using ages 25 to 55, same as the last launch for this project.");
is("the suggestion is a suggestion", suggestedCplText({ value: "280.00", source_text: "Quick launch suggestion (not filled)" }), "Suggested ₹280 (Quick launch suggestion (not filled)).");
is("no suggestion → nothing", suggestedCplText(null), "");

console.log("\nFix 3: why Create form in Meta is greyed");
is("needs the Meta permission", leadFormNeedsText("pages_manage_ads"), "Needs Meta permission (pages_manage_ads)");
check("needs the privacy link: says where to add it", leadFormNeedsText("privacy_url").includes("privacy policy link") && leadFormNeedsText("privacy_url").includes("Approved Meta assets"));
is("writes off", leadFormNeedsText("writes_off"), "Switched off on this server");
is("nothing needed → no sentence", leadFormNeedsText(null), "");
is("the note about forms", LEAD_FORM_NOTE, "Meta forms can't be edited after creation. A change means a new form; the old one can be archived.");

console.log("\nFix 4: one approval card");
const card = {
  version: "abc", can_approve: true, waits_for_admin: false, stale: false,
  lines: [
    { key: "balance", title: "Balance", level: "block", needs_admin: false, needs_note: true, reason_draft: "Client confirmed a top-up on Monday", answered: null },
    { key: "area", title: "Area", level: "block", needs_admin: true, needs_note: true, reason_draft: "", answered: null },
    { key: "copy", title: "Ad text", level: "warn", needs_admin: false, needs_note: false, reason_draft: "", answered: { answer: "confirmed", by: "R" } },
  ],
};
is("a campaign manager answers the lines that need no admin", myLines(card, false).map((l) => l.key).join(","), "balance");
is("an admin answers every open line", myLines(card, true).map((l) => l.key).join(","), "balance,area");
is("the body carries the version and the drafted reason", JSON.stringify(approveBody(card, {}, false)), JSON.stringify({ version: "abc", reasons: { balance: "Client confirmed a top-up on Monday" } }));
is("a typed reason wins over the draft", approveBody(card, { balance: "Paid today" }, false).reasons.balance, "Paid today");
is("an admin without a reason for the admin line is stopped", missingReasons(card, {}, true).join(","), "area");
is("…and goes through once it is typed", missingReasons(card, { area: "Inside the project's area, checked on the map" }, true).length, 0);
is("409 stale is told apart", isStaleError({ status: 409, code: "stale" }), true);
is("another 409 is not", isStaleError({ status: 409, code: "busy" }), false);
is("the badge", NEEDS_ADMIN, "Needs admin");
is("the card's badge counts the open blocks", JSON.stringify(cardBadge(card)), JSON.stringify({ tone: "crimson", text: "2 must be answered" }));
is("nothing open → green", cardBadge({ lines: [] }).tone, "green");

console.log("\nFix 5: four video tiles, the right shape for each, no images");
is("four tiles by default", DEFAULT_SLOTS.length, 4);
is("founder and project, feed and story", DEFAULT_SLOTS.map((s) => `${s.slot}:${s.placement}`).join(","), "founder:feed,founder:story,project:feed,project:story");
is("the server's slots win", slotsFrom({ slots: [{ slot: "founder", placement: "feed", label: "Founder video · Feed", ratio: "4:5 or 1:1" }] })[0].label, "Founder video · Feed");
is("…a server without them → the default four", slotsFrom({}).length, 4);
is("two videos required by default", twoVideosRequired({}), true);
is("the new switch name", twoVideosRequired({ two_videos_required: false }), false);
is("the old name still read", twoVideosRequired({ three_formats_required: false }), false);
is("a creative without a placement is a feed one", creativeFor([{ slot: "founder", file_name: "a.mp4" }], { slot: "founder", placement: "feed" })?.file_name, "a.mp4");
is("…and not a story one", creativeFor([{ slot: "founder", file_name: "a.mp4" }], { slot: "founder", placement: "story" }), null);
is("1080×1350 is 4:5", ratioName(1080, 1350), "4:5");
is("1080×1080 is 1:1", ratioName(1080, 1080), "1:1");
is("1080×1920 is 9:16", ratioName(1080, 1920), "9:16");
is("1920×1080 is 16:9", ratioName(1920, 1080), "16:9");
is("4:5 passes for Feed", ratioCheck(1080, 1350, "feed").ok, true);
is("1:1 passes for Feed", ratioCheck(1080, 1080, "feed").ok, true);
is("9:16 passes for Stories/Reels", ratioCheck(1080, 1920, "story").ok, true);
is("16:9 is refused for Feed, with the server's sentence", ratioCheck(1920, 1080, "feed").message, "This video is 16:9. Feed needs 4:5 or 1:1; Stories/Reels needs 9:16.");
is("4:5 is refused for Stories/Reels", ratioCheck(1080, 1350, "story").ok, false);
is("within 2 % passes (1080×1340 for 4:5)", ratioCheck(1080, 1340, "feed").ok, true);
is("outside 2 % is refused (1080×1300 for 4:5)", ratioCheck(1080, 1300, "feed").ok, false);
is("a size the browser could not read passes to the server", ratioCheck(undefined, undefined, "feed").ok, true);
is("the sentence builder", ASPECT_SENTENCE("4:3"), "This video is 4:3. Feed needs 4:5 or 1:1; Stories/Reels needs 9:16.");
is("images are refused with the server's sentence", IMAGES_NOT_ALLOWED, "A launch starts with video ads only. Images can be added later through Edit launched campaign.");
is("a JPEG is an image", isImageFile({ type: "image/jpeg", name: "a.jpg" }), true);
is("a PNG with no type is an image", isImageFile({ type: "", name: "a.PNG" }), true);
is("an MP4 is not", isImageFile({ type: "video/mp4", name: "a.mp4" }), false);
is("the step title", adsTitle(true), "The four videos");
check("the step note names both sizes", adsNote(true).includes("4:5 or 1:1") && adsNote(true).includes("9:16"));

console.log("\nFix 11: the Per chat launch tile");
is("no summary.launch → no tile", launchTile({}), null);
is("no summary at all → no tile", launchTile(undefined), null);
const tile = launchTile({ launch: { chats: 7, cost_per_launch_inr: "18.50", cache_hit_pct: 72 } });
is("the label", tile.label, "Per chat launch");
is("the cost in rupees with paise", tile.value, "₹18.50");
is("cache and chats on the second line", tile.sub, "72% read from cache · 7 chats");

console.log("\nThe screens");
const editor = src("../src/pages/launch/LaunchEditor.jsx");
const create = src("../src/pages/launch/CreatePage.jsx");
const draft = src("../src/pages/chat/DraftPanel.jsx");
const list = src("../src/pages/launch/LaunchPage.jsx");
const checklist = src("../src/pages/launch/Checklist.jsx");
const approvals = src("../src/pages/automation/ApprovalsPage.jsx");
const costs = src("../src/pages/chat/AiCostsPage.jsx");
const changes = src("../src/pages/launch/LaunchChanges.jsx");
const service = src("../src/services/launch.js");
check("the editor, the create page and the chat draft panel show the pre-launch list", [editor, create, draft].every((t) => t.includes("<PrelaunchList")));
check("…fetched when client and project are both set", editor.includes("l().client_id && l().project_id") || (editor.includes("projectId={l().project_id}") && editor.includes("clientId={l().client_id}")));
check("…and read again on every save (version)", editor.includes("version={ver()}") && create.includes("version={ver()}"));
check("the chat panel shows the list from the draft's prelaunch field", draft.includes("data={d().prelaunch"));
check("the one banner is on the list, the editor, the create page and the chat panel", [list, editor, create, draft].every((t) => t.includes("<PreviewBanner")));
check("the old preview sentences are gone", !list.includes("switched off on this server (preview)") && !changes.includes("Changes to Meta are switched off on this server. You can prepare"));
check("the editor and the create page auto-fill once, into empty fields", editor.includes("autofill(cid, pid, props.id)") && create.includes("autofill(cid, pid, props.id)"));
check("…with the Change? line under each filled field", [editor, create].every((t) => t.includes('<Using k="ad_account" />') && t.includes('<Using k="page" />') && t.includes('<Using k="lead_form" />') && t.includes('<Using k="geo" />')));
check("…and the ideal CPL box is never written by it", !editor.includes('take("ideal_cpl"') && !create.includes('take("ideal_cpl"'));
check("Create lead form sits next to the form picker on both pages", editor.includes("Create lead form") && create.includes("Create lead form"));
check("…and the chat panel opens the same preview from the list", draft.includes("<LeadFormPreview") && draft.includes("onLeadForm={() => setLeadForm(true)}"));
check("the checklist shows the one approval card for a launch, the old lines for a change", checklist.includes("<ApprovalCard") && checklist.includes("<Show when={forChange()} fallback={"));
check("the approvals page uses the same card for launch_checks", approvals.includes("<ApprovalCard") && approvals.includes("a.launch_checks.launch_id"));
check("the video is measured in the browser before upload", editor.includes("videoWidth") && editor.includes("videoHeight") && editor.includes("measureVideo(file)"));
check("…refused locally for the wrong shape and for images", editor.includes("ratioCheck(dims?.width, dims?.height, placement())") && editor.includes("IMAGES_NOT_ALLOWED"));
check("…and width/height travel with the upload to creatives/<slot>/?placement=", service.includes("creatives/${slot}/${qs({ placement })}") && editor.includes("uploadCreative(p.l.id, p.s.slot, placement(), file, dims || {}"));
check("the tiles come from options.slots", editor.includes("slotsFrom(o())") && create.includes("slotsFrom(o())"));
check("no static image tile at launch", !editor.includes('slot: "static"') && !editor.includes("image/jpeg,image/png"));
check("the AI costs page has the Per chat launch tile", costs.includes("launchTile("));
check("every new call goes through services/launch.js", ["prelaunch", "prelaunchAction", "autofill", "leadFormPreview", "leadFormCreate", "approvalCard", "approveCard"].every((n) => new RegExp(`export const ${n} = `).test(service)));

// ─── Pre-RERA campaigns (24 Dec 2026) ─────────────────────────────────────────
// The rule itself is on the server (apps/prerera/gate.py). These are the decisions of the screens.
const same = (name, got, want) => is(name, JSON.stringify(got), JSON.stringify(want));
const noComments = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

console.log("\nPre-RERA: when the panel shows, and which part comes first");
is("a project with its RERA number, or not real estate → nothing", panelMode({ applies: false, project: { id: 1, property_type: "residential" }, blockers: [] }), "off");
is("no answer (another login, an older server) → nothing", panelMode(null), "off");
is("no project linked → choose or create it first", panelMode({ applies: false, project: null, blockers: [{ key: "rera_project" }] }), "project");
is("a blank project type → asked before the rest", panelMode({ applies: true, project: { id: 1, property_type: "" }, blockers: [{ key: "rera_type_of_project" }] }), "type");
is("a real-estate project with no number → the whole panel", panelMode({ applies: true, project: { id: 1, property_type: "plot" }, blockers: [] }), "full");
is("a type is chosen only while RERA is awaited", ["awaited", "unmarked", "number_missing"].map((s) => mayChooseType({ project: { rera_status: s } })).join(), "true,false,false");
check("every key of the server's gate has its place in the panel", ["rera_project", "rera_type_of_project", "rera_status", "rera_number", "pre_rera_type", "pre_rera_switch", "pre_rera_developer", "pre_rera_content"].every((k) => PRE_RERA_KEYS.includes(k) && partOf({ key: k }) !== "blockers"));
same("the keys of the letter, the question and the ticks are gone", PRE_RERA_KEYS.filter((k) => /asked|letter|source|ticks/.test(k)), []);
same("...and so are their buttons", PRE_RERA_ACTIONS.filter((k) => /asked|letter|source|ticks/.test(k)), []);
is("the older RERA number line keeps its own rules", isPreReraKey("rera"), false);

console.log("\nPre-RERA: Create stays off while a blocker stands, and says why");
is("a blocker stops it", createStops({ blockers: [{ key: "pre_rera_switch" }] }).length, 1);
is("nothing in the way: it can be sent", createStops({ blockers: [] }).length + createStops(null).length, 0);
is("the first reason, and how many more", stopsText([{ message: "Mark it first." }, {}, {}]), "Create is off. Mark it first. 2 more things stand in the way.");
is("nothing in the way → no sentence", stopsText([]), "");
is("the wording problems are listed one by one, so the sentence above them does not say them again",
  contentRest({ message: "Headline: no size. Ad text: no price. Add the public words too." }, [{ message: "Headline: no size." }, { message: "Ad text: no price." }]), "Add the public words too.");
is("...and with no list the server's sentence is there as it is", contentRest({ message: "Take the price out." }, []), "Take the price out.");
is("a wording problem does not repeat its place", issueText({ where: "Headline", message: "Headline: this type may not show a size." }), "This type may not show a size.");
is("…and a message without it stays whole", issueText({ where: "Headline", message: "No price here." }), "No price here.");

console.log("\nPre-RERA: nobody can allow a line, an admin included");
const reraCard = { version: "v", lines: [
  { key: "pre_rera_developer", level: "block", needs_admin: true, needs_note: true, reason_draft: "please", answered: null },
  { key: "rera_status", level: "block", answered: null }, { key: "any_new_one", level: "block", no_override: true, answered: null },
  { key: "budget", level: "warn", needs_note: true, reason_draft: "Agreed.", answered: null }] };
same("an admin's Approve leaves them out", Object.keys(approveBody(reraCard, { pre_rera_developer: "because" }, true).reasons), ["budget"]);
same("no reason is asked for them", missingReasons({ ...reraCard, lines: reraCard.lines.slice(0, 3) }, {}, true), []);
is("they are counted as standing in the way", cardBadge(reraCard).text, "3 things stand in the way");
is("…until the thing itself is done", standingLines({ lines: [reraCard.lines[3]] }).length, 0);
check("a form that asks for an ID has its own sentence, not the RERA one", !/RERA/.test(noOverrideText({ key: "lead_form", no_override: true })) && /RERA/.test(noOverrideText({ key: "pre_rera" })));
is("the checklist's own pre-RERA line is one of them", [isPreReraKey("pre_rera"), partOf({ key: "pre_rera" })].join(), "true,words");
is("a line of another check can still be answered", noOverride({ key: "budget" }), false);
is("their buttons are never posted to prelaunch/action/", PRE_RERA_ACTIONS.some(postsToPrelaunch), false);
is("the list shows them with the pre-launch switch off too", prelaunchVisible({ enabled: false, blockers: [{ key: "rera_status" }], warnings: [] }), true);

console.log("\nPre-RERA: one line per list where the RERA part is on the page");
const five = { blockers: ["rera_status", "pre_rera_type", "pre_rera_switch", "pre_rera_developer", "pre_rera_content"].map((key) => ({ key, level: "block" })) };
const listed = [...five.blockers, { key: "lead_form", level: "block", no_override: true }, { key: "rera", level: "block" }, { key: "balance", level: "warn" }];
is("five RERA lines are one line, with the panel's number", reraLine(foldRera(listed, five).n), "RERA: 5 things stand in the way");
same("every other line stays as it is, a form that asks for an ID too", foldRera(listed, five).lines.map((l) => l.key), ["lead_form", "rera", "balance"]);
is("the checklist's own line says the same number as the panel", foldRera([{ key: "pre_rera", level: "block" }], five).n, 5);
is("one thing is one thing", [reraLine(1), seeRera(1)].join(". "), "RERA: 1 thing stands in the way. See it in the RERA part");
is("no panel on the page → every line in full", foldRera(listed, null).lines.length, listed.length);
is("a panel with nothing in the way → an old line stays readable", foldRera([{ key: "pre_rera", level: "block" }], { blockers: [] }).lines.length, 1);
is("a line that is fine is not counted", foldRera([{ key: "pre_rera", level: "ok" }], five).n, 0);
is("a launch with no RERA line has no such line", foldRera([{ key: "budget", level: "block" }], five).n, 0);
is("a line is known by its key, never by its words", foldRera([{ key: "budget", level: "block", title: "RERA status not marked" }], five).n, 0);

console.log("\nPre-RERA: who can approve is the server's list, never a role");
const waits = { applies: true, type: EOI, needs_approver: true, approvers: ["Alok", "Rishabh", "Gaurav"], blockers: [] };
is("with nothing in the way Approve can be pressed", approveStop({ state: "ready", d: waits }), "");
is("a blocker keeps Approve off, with the server's sentence", approveStop({ state: "ready", d: { ...waits, blockers: [{ key: "pre_rera_switch", message: "It is switched off." }] } }), "This can't be approved yet. It is switched off.");
check("details that could not be read keep it off too", approveStop({ state: "failed" }).includes("could not be read"));
is("who can, from the names", approversSay(waits.approvers), "Alok, Rishabh or Gaurav can approve this.");
is("...or from the server's own words", approversSay("Alok, Rishabh, Gaurav or Vinisha", "it"), "Alok, Rishabh, Gaurav or Vinisha can approve it.");
is("an empty list means nobody", approversSay([]), "Nobody is on the pre-RERA approval list yet, so nobody can approve this.");
check("no names in the answer: still no role is named", !/admin|Tier 1/.test(approversSay(null)));
is("ready to send", readyText(waits, true), "Ready to send. Alok, Rishabh or Gaurav can approve it.");
is("already sent", readyText(waits, false), "Alok, Rishabh or Gaurav can approve it.");
is("approved", readyText({ ...waits, decision: { approved: true, by: "Alok", at: "2026-12-24" } }, false), "Approved by Alok on 24 Dec 2026.");
is("a pre-RERA launch needs one of them, a normal one does not", [needsApprover(waits), needsApprover({ applies: true, type: PRELAUNCH }), needsApprover({ applies: false, type: "" }), needsApprover(null)].join(), "true,true,false,false");
is("whose approval a waiting launch needs", whoApproves({ listed: true, names: waits.approvers }), "Alok, Rishabh or Gaurav can approve this.");
is("a normal one reads as before", whoApproves({ listed: false }), "A Tier 1 manager or an admin approves it.");
is("the lines that need an admin: on a pre-RERA launch the server says who may answer them, an admin or not",
  [mayAllow({ approver_only: true, may_allow: false }, true), mayAllow({ approver_only: true }, true), mayAllow({ approver_only: true, may_allow: true }, false)].join(), "false,false,true");
is("...and on a normal one it is an admin", [mayAllow({}, true), mayAllow({ may_allow: true }, false)].join(), "true,false");
is("a video plays from this server or a web address only", [videoOf({ is_video: true, file_url: "/media/a.mp4" }).play, videoOf({ is_video: true, file_url: "javascript:alert(1)" }).play, videoOf({ is_video: true, file_url: "//evil.test/a.mp4" }).play].join("|"), "/media/a.mp4||");

console.log("\nPre-RERA: the public link, the project and the lead form");
is("a whole address is a link", sourceLink(" https://example.test/a "), "https://example.test/a");
is("anything else is never one", ["example.test", "javascript:alert(1)", "https://"].map(sourceLink).join(""), "");
check("each has its own sentence", sourceProblem("") !== "" && sourceProblem("example.test") !== "" && sourceProblem("https://example.test") === "");
is("a project is linked by its exact name", [sameProject([{ name: "Palm" }], "Palm ")?.name, sameProject([{ name: "Palm" }], "palm")].join(), "Palm,");
same("names that start with what was typed come first", projectMatches([{ name: "Old Palm" }, { name: "Palm" }], "pal").map((p) => p.name), ["Palm", "Old Palm"]);
is("a refused question shows its reason beside it", checksForQuestion([{ question: "aadhaar", level: "block" }, { question: "x" }], { key: "aadhaar", label: "Aadhaar" }).length, 1);
is("…also when the server names it only by its words", checksForQuestion([{ level: "block", message: '"Your PAN number" can\'t be asked.' }], { key: "q1", label: "Your PAN number" }).length, 1);
same("the required line is marked where it stands", splitLine("Hello. LINE. Bye", "LINE."), ["Hello. ", "LINE.", " Bye"]);
check("the example text of a pre-RERA launch shows no price or size", !/BHK|₹|lakh/i.test(textExample(EOI)) && /BHK/.test(textExample("")));

console.log("\nPre-RERA: the screens");
const panel = src("../src/components/prerera/LaunchPanel.jsx");
const approvalPart = src("../src/pages/launch/PreReraApproval.jsx");
const cardPage = src("../src/pages/launch/ApprovalCard.jsx");
const prelaunchList = src("../src/pages/launch/Prelaunch.jsx");
const formPreview = src("../src/pages/launch/LeadFormPreview.jsx");
const rules = src("../src/pages/launch/preReraRules.js");
const app = src("../src/App.jsx");
check("one panel in Quick launch and the Classic form, the create page, the chat and an open change", [editor, create, draft, changes].every((t) => t.includes("<LaunchPanel")));
check("Create waits for it in each", [editor, create, draft, changes].every((t) => t.includes("createStops(")));
is("each of them tells the lists beside it what the panel says", [editor, create, draft, changes].map((t) => (t.match(/panel=\{pre\(\)\}/g) || []).length).join(), "2,2,3,1");
check("the approvals page has no panel, so its card keeps the full lines", !/panel=\{/.test(approvals));
check("its links go to pages that exist", ["/rera-status", "/pre-rera-settings"].every((p) => app.includes(`path="${p}"`) && panel.includes(p)));
check("the panel asks nothing for a client login", /if \(!staff \|\| /.test(panel) && panel.includes("const staff = isStaffRole(role)"));
check("…nor does the approval part show one anything", approvalPart.includes("(staff ? props.d : null)"));
check("the pre-launch list has a button for these lines and no Needs admin badge", prelaunchList.includes("isPreReraAction(") && prelaunchList.includes("isPreReraKey("));
check("the approval shows the type, status, builder, public link, details, what to look at, ads and form", ["type_name", "rera_status_label", "developer_name", "<PublicSource", "d().details", "look_at", "d().ads", "lead_form"].every((w) => approvalPart.includes(w)));
check("the approvals page keeps Approve off with the reason, and names who can", approvals.includes("!!stopOf(a)") && approvals.includes("approversSay(") && approvals.includes("<PreReraApproval"));
check("the panel is one click each: RERA awaited, then the type, then the public link only for the first type",
  panel.includes("markBody(AWAITED)") && panel.includes('answer("type", { type })') && /when=\{[^}]*type === EOI/.test(panel));
check("the builder's name is asked for only when the server says so", /when=\{[^}]*developer_needed/.test(panel));
same("no letter, file, question or tick on the launch or on its approval", Object.entries({ panel, approvalPart, rules, cardPage })
  .filter(([, t]) => /type="file"|type="checkbox"|letterhead|developer_asked|lawyer|<Ticks|LetterBox|FileBox|needs_admin === true|ONLY_ADMIN/.test(noComments(t))).map(([k]) => k), []);
check("a Tier 1 manager keeps the lines that are theirs to answer on a draft", cardPage.includes("props.oneByOne") && checklist.includes("oneByOne={oldLines()}"));
check("the filter and the label are on the launch list and on Approvals", [list, approvals].every((t) => t.includes("<Filter") && t.includes("<Label")));
check("a live campaign's type is set as a label only", changes.includes("<SetType") && changes.includes("changes nothing in Meta"));
check("the lead form preview knows the type and says why it is held", formPreview.includes("preReraType") && formPreview.includes("held") && formPreview.includes("checksForQuestion("));
const mine = { panel, approvalPart, rules, cardPage, prelaunchList, formPreview, editor, create, changes, approvals, list, checklist, draft };
same("the types' names are never typed in", Object.keys(mine).filter((k) => /Pre-RERA EOI|Developer-?\s?Requested\s+Pre-?\s?Launch/i.test(noComments(mine[k]))), []);
same('nothing calls a type "RERA compliant", "legal" or "safe"', Object.keys(mine).filter((k) => /RERA[- ]compliant|\blegal(ly)?\b|\bsafe to\b|\bis safe\b/i.test(noComments(mine[k]))), []);

console.log(failures ? `\n${failures} check(s) FAILED.` : "\nAll launch-fix checks passed.");
process.exit(failures ? 1 : 0);
