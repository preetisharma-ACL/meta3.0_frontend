// Checks the Create new campaign page's words and rules (B14): the three-way switch, what is never left to
// Claude, the lines under the ideal CPL and the cost cap box, where a row of the launch list opens, the
// 7-day columns, "My campaigns", and draft names.
// Run: node scripts/verify-create-page.mjs
//
// Imports the real module; no copied logic. The server enforces the same rules (apps/launch/create.py,
// apps/launch/costcap.py, tested in apps/launch/tests_create_page.py); this checks what the screen says.

import { readFileSync } from "node:fs";
import {
  AI_LINE, CPL_FROM, MODES, MODE_LABEL, NEVER_AI, TONE_CLASS, costCapText, mineByDefault, pauseText, rowName, rowOpens,
  showResults,
} from "../src/utils/createCampaign.js";

let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : " " + extra}`);
  if (!cond) failures++;
};
const is = (name, got, want) => check(name, got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const src = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

console.log("\nThe three-way switch");
is("three modes, in order", MODES.join(","), "type,describe,ai");
is("their labels", MODES.map((m) => MODE_LABEL[m]).join(" / "), "Type / Describe / Let AI decide");
is("a section left to Claude says so", AI_LINE, "Claude will choose, based on past campaigns and the brief");
is("never Claude's: the client and project, the budget, the ads",
  Object.keys(NEVER_AI).sort().join(","), "ads,budget,project");

console.log("\nThe ideal CPL and the cost cap box (B14.3), in the spec's words");
is("the cost cap line, as the CPL is typed",
  costCapText("600"), "Meta will try to keep each lead near ₹600, but may spend less or get fewer leads if that's too low.");
is("the cost cap line before a CPL is typed", costCapText(""), "Meta will try to keep each lead near ₹X, but may spend less or get fewer leads if that's too low.");
is("the pause line, at twice the CPL",
  pauseText("600"), "Automation will pause this campaign if CPL goes above ₹1,200 after 4+ leads.");
is("the pause line in Indian digits", pauseText(75000), "Automation will pause this campaign if CPL goes above ₹1,50,000 after 4+ leads.");
is("the pause line before a CPL is typed", pauseText(""), "Automation will pause this campaign if CPL goes above ₹2X after 4+ leads.");
is("a zero is not a CPL", pauseText("0"), "Automation will pause this campaign if CPL goes above ₹2X after 4+ leads.");
is("where a prefilled CPL came from", CPL_FROM.project, "from the project's ideal CPL");

console.log("\nWhere a row of the launch list opens (B14.4)");
const live = { id: 5, status: "live", campaign_id: 77 };
is("a live row opens Campaign Details", JSON.stringify(rowOpens(live, true)), JSON.stringify({ campaign: 77 }));
is("also with the chat off", JSON.stringify(rowOpens(live, false)), JSON.stringify({ campaign: 77 }));
is("a live row without its campaign opens the form", JSON.stringify(rowOpens({ id: 5, status: "live" }, true)), JSON.stringify({ launch: 5 }));
const draft = { id: 9, status: "draft", create_page: true };
is("a draft of the new page opens there", JSON.stringify(rowOpens(draft, true)), JSON.stringify({ create: 9 }));
is("...but in the form while the chat is off", JSON.stringify(rowOpens(draft, false)), JSON.stringify({ launch: 9 }));
is("one waiting for approval opens the form", JSON.stringify(rowOpens({ ...draft, status: "waiting_approval" }, true)), JSON.stringify({ launch: 9 }));
is("a classic draft opens the form", JSON.stringify(rowOpens({ id: 3, status: "draft" }, true)), JSON.stringify({ launch: 3 }));

console.log("\nThe 7-day columns and My campaigns");
check("shown on Open and on Live", showResults("") && showResults("live"));
check("not on Drafts, Waiting or Needs a fix", !showResults("draft") && !showResults("waiting_approval") && !showResults("failed,rejected"));
check("CPL vs ideal uses the dashboard's four colours", ["green", "amber", "red", "grey"].every((k) => TONE_CLASS[k]));
check("My campaigns starts on for a campaign manager", mineByDefault("campaign_manager"));
check("...and off for an admin", !mineByDefault("admin"));

console.log("\nDraft names (B14.5)");
is("the server's words for a draft with no project or budget",
  rowName({ campaign_name: "", display_name: "AlphaBuilders · project not chosen · budget not set" }),
  "AlphaBuilders · project not chosen · budget not set");
is("a named campaign keeps its name",
  rowName({ campaign_name: "AlphaBuilders | Sky Towers | 300 | 15th Dec | Riya |", display_name: "AlphaBuilders | Sky Towers | 300 | 15th Dec | Riya |" }),
  "AlphaBuilders | Sky Towers | 300 | 15th Dec | Riya |");

console.log("\nThe screens");
const list = src("../src/pages/launch/LaunchPage.jsx");
check("the list offers Create new campaign while the chat is on", /Create new campaign<\/Button>/.test(list));
check("...and keeps Quick launch ('New campaign') and the full form while it is off", /New campaign<\/Button>/.test(list) && /Full form<\/Button>/.test(list));
check("the Analyse button opens the campaign's chat", list.includes("/campaign/${r.campaign_id}?chat=1") && list.includes(">Analyse<"));
check("the no-data line is the spec's", list.includes("No data yet. Check that Meta sync is running."));
const page = src("../src/pages/launch/CreatePage.jsx");
check("the page has the way back to the classic form", page.includes("Switch to classic form"));
check("the cost cap box carries the spec's label", page.includes("Optimise for this CPL in Meta"));
check("the page never ticks a checklist line itself (the Checklist card is the person's)", !/answerCheck\(/.test(page));
check("the page has no Create button of its own: Create is Claude's card after the plan", !/createInMeta/.test(page));
const approvals = src("../src/pages/automation/ApprovalsPage.jsx");
check("the approval card shows the plan and the points disagreed on", approvals.includes("Plan we agreed") && approvals.includes("Points we disagreed on"));

console.log("\nA project with no RERA number (24 Dec 2026)");
const panelAt = page.indexOf("<LaunchPanel"), listAt = page.indexOf("<PrelaunchList"), formAt = page.indexOf('<Section s="project"');
check("the RERA part is the first thing on the page, before the project's own section", panelAt > 0 && panelAt < listAt && listAt < formAt);
check("…with the project chosen or created there when none is linked", /<LaunchPanel[^]{0,400}onProject=\{linkProject\}/.test(page));
check("the bar and the Create card both say why it can't be created yet", page.includes(`why: stopsText(stops(), "This can't be created yet.")`) && page.includes(`stopsText(stops(), "Claude can't create this yet.")`));
check("the example for the ad text follows the chosen type", page.includes("textExample(") && page.includes("within the rules of the chosen type"));
check("who approves it comes from the server's answer", page.includes("whoApproves({ listed: l().needs_approver, names: pre()?.approvers })") && !page.includes("needs_admin"));
const picker = src("../src/components/prerera/LaunchPanel.jsx");
check("a new project is made with its type", picker.includes("property_type: n().property_type") && picker.includes("<TypeSelect"));
check("the list and the approvals ask with the same filter", list.includes("preReraOf(") && approvals.includes("preReraOf("));

console.log(failures ? `\n${failures} check(s) FAILED.` : "\nAll Create new campaign checks passed.");
process.exit(failures ? 1 : 0);
