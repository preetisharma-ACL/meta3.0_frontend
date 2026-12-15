// Checks what the weekly report, Low balance and Client health (Growth 4) say, and who can reach them.
// Run: node scripts/verify-growth4.mjs
//
// The server does every count and every rule. These checks hold the words and the doors: weeks
// are Monday to Sunday in India time whatever the browser's zone, stage counts read "Not
// available" under 60% feedback (never 0), what a client reads has no money in it, the health
// bands are 70 and 40, and only the roles the spec names see each menu row and page.
//
// Imports the real module; no copied logic.

import { readFileSync } from "node:fs";
import {
  NOT_AVAILABLE, addDays, amountProblem, bandFor, bandLabel, bandTone, changeText, clientSafeProblems, coverageText,
  inWeek, istDay, lastWeek, latestOfEpisode, leadsLeftText, linesProblem, linkText, lowReason, mondayOf,
  notAvailableNote, reminderStep, scoreChange, signalsLine, sparkPath, speedText, splitLines, stageText, stagesShown,
  weekChoices, weekLabel, weekStartMs, worstFirst,
} from "../src/utils/growth4.js";

let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : " " + extra}`);
  if (!cond) failures++;
};
const is = (name, got, want) => check(name, got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
// The code without its comments, for checks about what a screen shows.
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");

console.log("\nWeeks: Monday to Sunday, India time");
is("23:59 India time on Sunday is still Sunday", istDay(Date.parse("2026-12-13T18:29:59Z")), "2026-12-13");
is("00:00 India time on Monday is Monday (UTC still says Sunday)", istDay(Date.parse("2026-12-13T18:30:00Z")), "2026-12-14");
is("a Sunday belongs to the week before it", mondayOf("2026-12-13"), "2026-12-07");
is("a Monday starts its own week", mondayOf("2026-12-14"), "2026-12-14");
is("Monday 10:00 India time: last week is 7 to 13 Dec", lastWeek(Date.parse("2026-12-14T04:30:00Z")), "2026-12-07");
is("Monday 00:30 India time (still Sunday in UTC): last week is already 7 to 13 Dec",
  lastWeek(Date.parse("2026-12-13T19:00:00Z")), "2026-12-07");
is("Sunday 23:00 India time: last week is still 30 Nov to 6 Dec", lastWeek(Date.parse("2026-12-13T17:30:00Z")), "2026-11-30");
is("the week starts at Monday 00:00 India time", weekStartMs("2026-12-07"), Date.parse("2026-12-06T18:30:00Z"));
check("a lead at Sunday 23:59 India time is in the week", inWeek("2026-12-07", "2026-12-13T18:29:00Z"));
check("a lead at Monday 00:00 India time is in the next week", !inWeek("2026-12-07", "2026-12-13T18:30:00Z"));
check("a lead at Sunday 23:59 India time the week before is not", !inWeek("2026-12-07", "2026-12-06T18:29:00Z"));
is("week label", weekLabel("2026-12-07"), "7 to 13 Dec 2026");
is("week label across a month", weekLabel("2026-11-30"), "30 Nov to 6 Dec 2026");
is("week label across a year", weekLabel("2026-12-28"), "28 Dec 2026 to 3 Jan 2027");
is("adding days", addDays("2026-12-28", 7), "2027-01-04");
const choices = weekChoices(Date.parse("2026-12-15T06:00:00Z"), 3);
is("week choices, newest first", choices.map((c) => c.value).join(), "2026-12-07,2026-11-30,2026-11-23");
check("the first choice says last week", choices[0].label.startsWith("Last week"));

console.log("\n\"Not available\" under 60% feedback, never 0");
check("59% does not show the stages", !stagesShown(59, 60));
check("60% shows them", stagesShown(60, 60));
check("no coverage at all does not", !stagesShown(null, 60));
is("not shown: Not available", stageText({ available: false, qualified: { this: null, text: "Not available" } }, "qualified"), NOT_AVAILABLE);
is("even if a 0 slips in", stageText({ available: false, bookings: { this: 0 } }, "bookings"), NOT_AVAILABLE);
is("shown: a real 0 is 0", stageText({ available: true, visits_done: { this: 0 } }, "visits_done"), "0");
is("shown: Indian grouping", stageText({ available: true, qualified: { this: 1234 } }, "qualified"), "1,234");
is("the week before keeps the server's words", stageText({ available: true, qualified: { this: 5, prev_text: "Not available" } }, "qualified", "prev"), NOT_AVAILABLE);
is("no week before is a dash", stageText({ available: true, qualified: { this: 5, prev_text: "-" } }, "qualified", "prev"), "—");
is("no block at all", stageText(undefined, "bookings"), NOT_AVAILABLE);
const note = notAvailableNote({ available: false, gate_pct: 45, min_pct: 60, gate_basis: "week" });
check("the note says how much and from when", note.includes("45%") && note.includes("60%"), note);
is("no note when the stages show", notAvailableNote({ available: true }), "");
is("coverage, no leads", coverageText({ this: null }), "No leads this week, so there was nothing to update.");
is("coverage", coverageText({ this: 82.6 }), "Your team updated 83% of this week's leads.");
is("change up", changeText({ this: 10, prev: 8 }), "up 2 on the week before");
is("change none", changeText({ this: 5, prev: 5 }), "same as the week before");
is("no week before, no change", changeText({ this: 5, prev: null }), "");
is("speed not available", speedText({ shown: true, available: false }), NOT_AVAILABLE);
is("no speed line without leads", speedText({ shown: false }), "");
is("speed words", speedText({ shown: true, available: true, median_minutes: 7.4, within_15_pct: 82 }),
  "half of your leads were called within 7 minutes, 82% within 15 minutes");
is("leads left", leadsLeftText({ leads_left: 9, days_left: 1.8 }), "About 9 leads left (about 2 days)");

console.log("\nWhat a client reads has no money in it");
is("plain words pass", clientSafeProblems("Paused the weakest ad set").join(), "");
is("CPL is caught", clientSafeProblems("Brought the CPL down to 400").join(), "cpl");
check("spend is caught", clientSafeProblems("Spend went up").includes("spend"));
check("a rupee figure is caught", clientSafeProblems("Rs 5,000 extra was used").includes("a rupee figure"));
check("the rupee sign is caught", clientSafeProblems("₹5,000").includes("a rupee figure"));
check("cost per lead is caught", clientSafeProblems("Cost per lead fell").length > 0);
check("mark-up is caught", clientSafeProblems("a mark-up of 10").length > 0);
check("margin is caught", clientSafeProblems("Our margin").length > 0);
is("lines are cleaned", splitLines("- one\n\n  two  \n• three").join("|"), "one|two|three");
is("at most five lines", linesProblem(splitLines("1\n2\n3\n4\n5\n6")), "At most 5 lines, please.");
check("money in a line is refused before saving", linesProblem(["CPL 400"]).includes("cpl"));
is("good lines pass", linesProblem(["Added a video of the site tour"]), "");

console.log("\nClient health");
is("70 is green", bandFor(70), "green");
is("69 is amber", bandFor(69), "amber");
is("40 is amber", bandFor(40), "amber");
is("39 is red", bandFor(39), "red");
is("no score", bandFor(null), "unknown");
is("no score in words", bandLabel("unknown"), "Not enough data");
is("red is crimson", bandTone("red"), "crimson");
is("signals line", signalsLine(5, 8), "based on 5 of 8 signals");
is("better", scoreChange(5), "+5");
is("worse", scoreChange(-3), "−3");
is("nothing to compare", scoreChange(null), "—");
const sorted = worstFirst([
  { client_id: 1, client_name: "A", band: "green", score: 80 },
  { client_id: 2, client_name: "B", band: "red", score: 30 },
  { client_id: 3, client_name: "C", band: "unknown", score: null },
  { client_id: 4, client_name: "D", band: "amber", score: 50 },
  { client_id: 5, client_name: "E", band: "red", score: 10 },
]);
is("worst first", sorted.map((r) => r.client_id).join(), "5,2,4,1,3");
is("a week with no score leaves a gap", sparkPath([{ score: 100 }, { score: null }, { score: 0 }], 100, 10), "M0 0 M100 10");
is("a flat line", sparkPath([{ score: 50 }, { score: 50 }], 100, 10), "M0 5 L100 5");

console.log("\nLow balance");
is("reminder step", reminderStep({ number: 2 }, 3), "Reminder 2 of 3");
is("CPL reason", lowReason({ reason: "days", client_type: "cpl", leads_left: 9, days_left: 1.8 }), "About 9 leads left (about 2 days)");
is("hybrid reason", lowReason({ reason: "pct", client_type: "hybrid", pct_left: 15 }), "15% of the last top-up left");
is("run out", lowReason({ reason: "empty", client_type: "cpl" }), "Balance has run out");
is("report-only link words", linkText("would_create"), "Would make a link");
const latest = latestOfEpisode([
  { id: 5, client_id: 1, episode: 2, open: true }, { id: 4, client_id: 1, episode: 2, open: true },
  { id: 3, client_id: 1, episode: 1, open: false }, { id: 9, client_id: 2, episode: 1, open: true },
]);
is("only the latest reminder of an open episode takes a new amount", [...latest].sort().join(), "5,9");
check("an empty amount is refused", amountProblem("") !== "");
check("zero is refused", amountProblem("0") !== "");
check("words are refused", amountProblem("lots") !== "");
check("over 10 crore is refused", amountProblem("200000000") !== "");
is("1,00,000 is fine", amountProblem("1,00,000"), "");

console.log("\nWho can reach them");
const sidebar = read("src/components/Sidebar.jsx");
const section = (name, next) => sidebar.match(new RegExp(`section\\("${name}"[\\s\\S]*?section\\("${next}"`))?.[0] ?? "";
check("Performance > Weekly report: staff and the client admin, never client staff",
  /sub\("Weekly report", "\/reports\/weekly", \[\.\.\.ACC, "client"\]\)/.test(section("Performance", "Leads")));
check("Clients > Health: admin and campaign managers only",
  /sub\("Health", "\/clients\/health", AC\)/.test(section("Clients", "Money")));
check("Money > Low balance: staff only",
  /sub\("Low balance", "\/money\/low-balance", \["admin", "accounts", "coordination", "campaign_manager"\]\)/.test(section("Money", "Team")));
const app = read("src/App.jsx");
const rolesOf = (path) => {
  const block = app.match(new RegExp(`path="${path.replace(/\//g, "\\/")}"[\\s\\S]*?<\\/AdminRoute>`))?.[0] ?? "";
  return (block.match(/roles=\{\[([^\]]*)\]\}/)?.[1] ?? "").replace(/[\s"]/g, "").split(",").filter(Boolean).sort().join(",");
};
is("Weekly report route roles", rolesOf("/reports/weekly"), "admin,campaign_manager,client,coordination");
is("Health route roles", rolesOf("/clients/health"), "admin,campaign_manager");
is("Low balance route roles", rolesOf("/money/low-balance"), "accounts,admin,campaign_manager,coordination");
check("a client never reaches health or low balance",
  !/client/.test(rolesOf("/clients/health").replace("campaign_manager", "")) &&
  !/client/.test(rolesOf("/money/low-balance").replace("campaign_manager", "")));

console.log("\nThe screens");
const weeklyPage = read("src/pages/growth/WeeklyReportPage.jsx");
const view = read("src/components/growth/WeeklyReportView.jsx");
const healthPage = read("src/pages/clients/ClientHealthPage.jsx");
const lowPage = read("src/pages/billing/LowBalancePage.jsx");
const services = read("src/services/growth.js");
const clientPart = weeklyPage.slice(weeklyPage.indexOf("function ClientWeekly"), weeklyPage.indexOf("function StaffWeekly"));
check("the client's report is drawn from the counts, not the email's html",
  clientPart.includes("<WeeklyReportView") && !/srcdoc|innerHTML|\.html\b/.test(code(clientPart)));
check("what a client reads has no money words or rupee figures",
  !/spend|\bcpl\b|margin|mark-?up|cost per|₹|fmtRs|\bRs\b/i.test(code(view)));
check("the staff preview shows the email in a sandbox", /<iframe[^>]*sandbox=""[^>]*srcdoc=/.test(weeklyPage));
check("Weekly report marks pilot clients", weeklyPage.includes("<PilotBadge"));
check("Health marks pilot clients", healthPage.includes("<PilotBadge"));
check("Low balance marks pilot clients", lowPage.includes("<PilotBadge"));
check("no screen shows a phone number",
  ![weeklyPage, view, healthPage, lowPage].some((t) => /\.phone\b|tel:/.test(code(t))));
check("the endpoints live under /api/growth/",
  ["/growth/weekly-reports/", "/growth/balance-reminders/", "/growth/health/"].every((p) => services.includes(p)));
check("the health table says when a signal is left out", /No data, left out/.test(healthPage));
check("Messages shows the Growth 4 switches",
  ["weekly_report_enabled", "low_balance_enabled", "health_alerts_enabled"].every((k) => read("src/pages/automation/MessagesPage.jsx").includes(k)));
const card = read("src/components/clientEdit/GrowthFeaturesCard.jsx");
check("the client's Growth features explain both new ticks", /weekly_report:/.test(card) && /low_balance:/.test(card));

console.log(failures ? `\n${failures} check(s) FAILED.` : "\nAll Growth 4 checks passed.");
process.exit(failures ? 1 : 0);
