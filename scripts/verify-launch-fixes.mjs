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
  creativeFor, isImageFile, isStaleError, launchTile, leadFormNeedsText, missingReasons, moneyLine, myLines,
  postsToPrelaunch, prelaunchVisible, ratioCheck, ratioName, showPreviewBanner, slotsFrom, suggestedCplText,
  topUpLabel, topUpOff, twoVideosRequired, whyNew,
} from "../src/pages/launch/launchFixes.js";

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

console.log(failures ? `\n${failures} check(s) FAILED.` : "\nAll launch-fix checks passed.");
process.exit(failures ? 1 : 0);
