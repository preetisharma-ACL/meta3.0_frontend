// Checks what the creative scorecard (Growth 2) says in its cells, and who can reach it.
// Run: node scripts/verify-scorecard.mjs
//
// The server does every sum and every rule. These checks hold the words: "Too early" is
// never ranked, a gated cost reads "Not available" (never ₹0), a rank names its metric,
// the CSV carries no lead's name, phone or email, and only staff see the page.
//
// Imports the real module; no copied logic.

import { readFileSync } from "node:fs";
import {
  chips, count, cpqlText, costPerVisitText, csvColumns, csvName, flaggedAds, flagsByCampaign, gateNote, gatedCost,
  percent, queryFor, rankText, rupees, scorecardCsv, tagLine, topLine, underTestedLine,
} from "../src/utils/scorecard.js";

let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : " " + extra}`);
  if (!cond) failures++;
};
const is = (name, got, want) => check(name, got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

console.log("\nNumbers in words");
is("rupees, Indian grouping, whole rupees", rupees(123456.4), "₹1,23,456");
is("no value is a dash, not ₹0", rupees(null), "—");
is("count", count(1234), "1,234");
is("percent", percent(37.94), "37.9%");
is("percent, no value", percent(undefined), "—");

console.log("\nThe coverage gate: never 0 when there is too little feedback");
is("not available reads Not available", gatedCost(null, "not_available"), "Not available");
is("not available stays so even if a 0 slips in", gatedCost(0, "not_available"), "Not available");
is("none yet reads None yet", gatedCost(null, "none_yet"), "None yet");
is("no value and no state is Not available", gatedCost(undefined, undefined), "Not available");
is("a real CPQL is money", cpqlText({ cpql: 1500, cpql_state: "ok" }), "₹1,500");
is("cost per visit is gated the same way", costPerVisitText({ cost_per_visit: null, cost_per_visit_state: "not_available" }), "Not available");
is("the tooltip says how much feedback there is",
  gateNote({ cpql_state: "not_available", crm_leads: 10, feedback_pct: 40 }, 60), "Only 40% of these leads have feedback; 60% is needed.");
is("no lead in the CRM says so", gateNote({ cpql_state: "not_available", crm_leads: 0 }), "No lead from this creative has reached the CRM yet.");

console.log("\nRanks: too early is never ranked, and a rank names its metric");
is("too early", rankText({ too_early: true, rank: 1, rank_of: 2, rank_by: "cpql" }), "Too early");
is("by CPQL", rankText({ too_early: false, rank: 1, rank_of: 3, rank_by: "cpql" }), "#1 of 3 by CPQL");
is("by CPL", rankText({ too_early: false, rank: 2, rank_of: 3, rank_by: "cpl" }), "#2 of 3 by CPL");
is("not ranked (untagged, or a property-type row)", rankText({ too_early: false, rank: null }), "—");

console.log("\nChips");
const words = (row) => chips(row).map((c) => c.text).join(" | ");
is("too early", words({ too_early: true }), "Too early");
is("wearing out, one ad", words({ wearing_out: 1 }), "Wearing out");
is("wearing out, two ads", words({ wearing_out: 2 }), "Wearing out (2 ads)");
is("a code not in the library", words({ in_library: false }), "Not in the library");
is("tags waiting for a person", words({ tags: { status: "suggested" } }), "Tags suggested");
is("a steady, ranked row has no chip", words({ too_early: false, wearing_out: 0, in_library: true, tags: { status: "confirmed" } }), "");
is("too early is gold, wearing out is crimson",
  chips({ too_early: true, wearing_out: 1 }).map((c) => c.tone).join(","), "gold,crimson");

console.log("\nTags in words");
const choices = { hook_types: [{ value: "price_offer", label: "Price offer" }], formats: [{ value: "drone", label: "Drone" }],
  languages: [{ value: "hindi", label: "Hindi" }] };
is("confirmed", tagLine({ status: "confirmed", hook_type: "price_offer", format: "drone", language: "hindi" }, choices),
  "Price offer · Drone · Hindi");
is("suggested says so", tagLine({ status: "suggested", hook_type: "price_offer", format: "", language: "" }, choices),
  "Price offer (suggested)");
is("none", tagLine({ status: "none" }, choices), "Not tagged");

console.log("\nThe query string");
is("format goes as creative_format (DRF keeps ?format=)", queryFor({ format: "drone" }), "?creative_format=drone");
is("empty filters are left out", queryFor({ from: "2026-12-01", client: "", project: null, hook_type: undefined }), "?from=2026-12-01");
is("nothing at all is no query", queryFor({}), "");
is("values are encoded", queryFor({ city: "Navi Mumbai" }), "?city=Navi%20Mumbai");

console.log("\n\"What to make next\"");
is("by CPQL, with the sample",
  topLine({ label: "Lifestyle", metric_cost: 800, qualified: 5, crm_leads: 10, leads: 12, creatives: 1 }, "cpql"),
  "Lifestyle — ₹800 per qualified lead (5 qualified of 10 leads, 1 creative)");
is("by CPL, with the sample",
  topLine({ label: "Drone", metric_cost: 250, leads: 40, creatives: 3 }, "cpl"), "Drone — ₹250 per lead (40 leads, 3 creatives)");
is("under-tested", underTestedLine([{ label: "Celebrity", creatives: 0 }, { label: "Question", creatives: 2 }]), "Celebrity (0), Question (2)");
is("nothing under-tested", underTestedLine([]), "Every tag has at least 3 creatives.");

console.log("\n\"Wearing out\" on other screens");
const flags = [{ campaign_id: 4, meta_ad_id: "111" }, { campaign_id: 4, meta_ad_id: "112" }, { campaign_id: 9, meta_ad_id: 113 }];
is("two flags on one campaign", flagsByCampaign(flags)[4], 2);
is("one on the other", flagsByCampaign(flags)[9], 1);
is("an ad id given as a number still matches", flaggedAds(flags).has("113"), true);
is("an ad with no flag", flaggedAds(flags).has("999"), false);

console.log("\nExport (admins only): sums only, no lead's name, phone or email");
const row = {
  code: "AB-SKY-V001", title: 'Sky Towers, "launch" price', kind: "video", client: "Alpha Builders", project: "Sky Towers",
  property_type_label: "Apartment", city_band_label: "Metro", tags: { status: "confirmed", hook_type: "price_offer" },
  spend: 6500, leads: 26, cpl: 250, crm_leads: 10, feedback_pct: 80, qualified: 3, cpql: null, cpql_state: "not_available",
  visits: 3, cost_per_visit: 2166.67, cost_per_visit_state: "ok", too_early: false, rank: 1, rank_of: 2, rank_by: "cpl",
  // Things a row must never carry into the file, even if the server sent them by mistake:
  name: "A Lead", phone: "9999999999", email: "lead@example.com",
};
for (const groupBy of ["creative", "hook_type"]) {
  const header = csvColumns(groupBy).join(",").toLowerCase();
  check(`${groupBy}: no name, phone, mobile or email column`, !/phone|mobile|e-?mail|lead name|\bname\b/.test(header), header);
}
const csv = scorecardCsv([row], "creative");
check("no value from a lead's details reaches the file", !/9999999999|lead@example\.com|A Lead/.test(csv));
check("a gated CPQL is written as words, not 0", csv.includes(",Not available,"));
check("a title with a comma and quotes is quoted", csv.includes('"Sky Towers, ""launch"" price"'));
is("one header line and one row, CRLF", csv.split("\r\n").length, 2);
is("file name", csvName({ from: "2026-11-15", to: "2026-12-14" }, "format"), "creative-scorecard-2026-11-15-to-2026-12-14-by-format.csv");

console.log("\nWho can reach it: staff only, never a client role");
const STAFF = ["admin", "campaign_manager", "coordination"];
const sidebar = read("src/components/Sidebar.jsx");
check("menu entry under Campaigns, roles ACC",
  /sub\("Creative scorecard", "\/campaigns\/creative-scorecard", ACC\)/.test(sidebar));
const acc = sidebar.match(/const ACC = \[([^\]]*)\]/)?.[1] ?? "";
check("ACC is admin, coordination and campaign manager only",
  STAFF.every((r) => acc.includes(`"${r}"`)) && !/client|sales|creative|accounts/.test(acc), acc);
const app = read("src/App.jsx");
const route = app.match(/path="\/campaigns\/creative-scorecard"[\s\S]*?<\/AdminRoute>/)?.[0] ?? "";
const roles = route.match(/roles=\{\[([^\]]*)\]\}/)?.[1] ?? "";
check("the route exists", !!route);
check("the route lets in admin, campaign manager and coordination", STAFF.every((r) => roles.includes(`"${r}"`)), roles);
check("the route lets in no client role", !/client|sales|creative|accounts/.test(roles), roles);
const page = read("src/pages/admin/campaigns/CreativeScorecard.jsx");
check("Export CSV is shown to admins only", /<Show when=\{isAdmin\(\)[^}]*\}>\s*<Button onClick=\{exportCsv\}/.test(page));
check("the page marks pilot clients", page.includes("<PilotBadge"));
check("the page reads no lead list", !/\/crm\/leads|leads\/\?/.test(page));
check("the AI brief button only shows while the server has it on", /switches\?\.ai_summary/.test(page));
const store = read("src/stores/wearingOut.js");
check("the wearing-out flags are read for staff only",
  /const ROLES = \["admin", "campaign_manager", "coordination"\]/.test(store));

console.log("\nThe other screens");
check("Campaign detail: chip in the heading", /<WearingOutChip campaignId=\{campaignId\}/.test(read("src/pages/CampaignDetails.jsx")));
check("All campaigns: chip beside the campaign name", /<WearingOutChip campaignId=\{c\.id\} \/>/.test(read("src/pages/admin/campaigns/AllCampaigns.jsx")));
const detail = read("src/pages/creatives/CreativeDetail.jsx");
check("Creative detail: chip on the ad rows", /<WearingOutChip metaAdId=\{r\.meta_ad_id\} \/>/.test(detail));
check("Creative detail: the Tags panel", /<CreativeTagsPanel code=\{c\(\)\.code\}/.test(detail));
const panel = read("src/components/growth/CreativeTagsPanel.jsx");
check("Tags: Claude is asked only while the server has AI tags on", /d\(\)\.ai_tags &&/.test(panel));
check("Tags: a suggestion is confirmed by a person's save", panel.includes("Confirm tags") && panel.includes("Dismiss suggestion"));
check("Tags: only the roles the server lets write can edit", /disabled=\{!canEdit\(\)/.test(panel));

console.log(failures ? `\n${failures} check(s) FAILED.` : "\nAll scorecard checks passed.");
process.exit(failures ? 1 : 0);
