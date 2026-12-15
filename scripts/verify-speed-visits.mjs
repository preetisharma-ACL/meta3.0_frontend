// Checks what Speed to lead and Site visits (Growth 3) say, and who can reach them.
// Run: node scripts/verify-speed-visits.mjs
//
// The server does every sum and every rule. These checks hold the words: "Not available" is
// never 0, "Too early" below the minimum, working hours are India time (a night lead counts from
// the next morning, closed hours do not count), a visit's time is India time whatever the
// browser's zone, and only the roles the spec names see each menu row and page.
//
// Imports the real module; no copied logic.

import { readFileSync } from "node:fs";
import {
  NOT_AVAILABLE, WHEN_TABS, compareText, countText, dayText, daysText, helpLine, hoursLine, istToday, minutesText,
  neverSub, parseDays, parseHHMM, pctText, safeLink, scheduledForValue, showUpText, tileText, tooEarlyNote,
  visitActions, visitStatusLabel, visitTone, visitWhen, withinSub, workingMinutes,
} from "../src/utils/speedVisits.js";

let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : " " + extra}`);
  if (!cond) failures++;
};
const is = (name, got, want) => check(name, got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

console.log("\nNumbers in words");
is("minutes", minutesText(7.4), "7 min");
is("hours and minutes", minutesText(95), "1 h 35 min");
is("whole hours", minutesText(120), "2 h");
is("days", minutesText(2 * 1440), "2 days");
is("no value is a dash", minutesText(null), "—");
is("percent is whole", pctText(37.6), "38%");
is("percent, no value", pctText(undefined), "—");
is("count, Indian grouping", countText(123456), "1,23,456");
is("a day", dayText("2026-12-16"), "16 Dec");

console.log("\n\"Not available\" is never 0");
const off = { available: false, reason: "x", within_15_pct: 0, median_minutes: 0, leads: 4 };
is("a percentage tile", tileText(off, "within_15_pct"), NOT_AVAILABLE);
is("the minutes tile", tileText(off, "median_minutes", "minutes"), NOT_AVAILABLE);
is("even if a 0 slips in", tileText({ available: false, never_contacted_24h_pct: 0 }, "never_contacted_24h_pct"), "Not available");
is("no sub line under a not-available tile", withinSub(off, 15), "");
is("no sub line under never-called either", neverSub(off), "");
const on = { available: true, within_15_pct: 62.5, within_15: 5, within_15_of: 8, median_minutes: 12,
  never_contacted_24h: 1, leads_24h_old: 4, never_contacted_24h_pct: 25 };
is("a real percentage", tileText(on, "within_15_pct"), "63%");
is("a real time", tileText(on, "median_minutes", "minutes"), "12 min");
is("an empty figure is a dash, not 0", tileText({ available: true, within_15_pct: null }, "within_15_pct"), "—");
is("sub line: out of how many", withinSub(on, 15), "5 of 8 leads");
is("sub line: no lead old enough", withinSub({ available: true, within_15_of: 0 }, 15), "No lead old enough yet");
is("never called: out of how many", neverSub(on), "1 of 4 leads");
check("help line for not available asks for call times", helpLine(off).includes("first_contacted_at"));
check("help line never blames", !/fail|bad|poor|slow team|blame/i.test(
  [helpLine(on), helpLine(off), helpLine({ available: true, never_contacted_24h_pct: 40 }), helpLine({ available: true })].join(" ")));

console.log("\n\"Too early\" below the minimum");
const early = { too_early: true, min_leads: 30, within_15: { leads: 12 }, later: { leads: 40 } };
is("each cell says Too early", compareText(early, "within_15", "qualified_pct"), "Too early");
is("the note gives the numbers", tooEarlyNote(early),
  "Too early to compare: 30 leads are needed on each side, and there are 12 called within 15 minutes and 40 called later.");
const ready = { too_early: false, min_leads: 30, within_15: { leads: 31, qualified_pct: 41.9 }, later: { leads: 33, site_visit_pct: 6.1 } };
is("a real comparison", compareText(ready, "within_15", "qualified_pct"), "42%");
is("no note when it is not too early", tooEarlyNote(ready), "");

console.log("\nWorking hours, India time");
is("09:30", parseHHMM("09:30"), 570);
is("not a time", parseHHMM("25:00"), null);
is("Mon-Sat", daysText(parseDays("Mon-Sat")), "Mon-Sat");
is("Mon, Wed, Fri", daysText(parseDays("Mon, Wed, Fri")), "Mon, Wed, Fri");
is("every day", daysText(parseDays("Mon-Sun")), "Mon-Sun");
is("a wrapping range", daysText(parseDays("Sat-Mon")), "Mon, Sat, Sun");
is("not days", parseDays("someday"), null);
const H = { start: "09:30", end: "20:00", days: "Mon-Sun" };
// 2026-12-15 is a Tuesday. 19:55 IST = 14:25Z; 09:40 IST the next day = 04:10Z.
is("in hours: plain minutes", workingMinutes("2026-12-15T05:00:00Z", "2026-12-15T05:12:00Z", H), 12);
is("a lead at 19:55 called at 09:40 next day waited 15 working minutes",
  workingMinutes("2026-12-15T14:25:00Z", "2026-12-16T04:10:00Z", H), 15);
is("a night lead (23:00) called at 09:45 waited 15", workingMinutes("2026-12-15T17:30:00Z", "2026-12-16T04:15:00Z", H), 15);
is("closed days do not count (Sat lead, Mon-Fri hours, called Mon 09:35)",
  workingMinutes("2026-12-19T06:30:00Z", "2026-12-21T04:05:00Z", { start: "09:30", end: "20:00", days: "Mon-Fri" }), 5);
is("the browser's own zone does not matter (Z and +05:30 are the same moment)",
  workingMinutes("2026-12-15T10:30:00+05:30", "2026-12-15T05:20:00Z", H), 20);
check("the hours line says India time", hoursLine(H).includes("India time"));

console.log("\nSite visits");
is("when, India time", visitWhen({ scheduled_for: "2026-12-16T05:30:00Z", time_given: true }), "Wed 16 Dec, 11:00");
is("a date alone", visitWhen({ scheduled_for: "2026-12-16T05:30:00Z", time_given: false }), "Wed 16 Dec (time not given)");
is("date missing", visitWhen({ scheduled_for: null, date_missing: true }), "Date missing");
is("late evening UTC is the next India day", visitWhen({ scheduled_for: "2026-12-16T20:00:00Z", time_given: true }), "Thu 17 Dec, 01:30");
is("status words", visitStatusLabel("no_show"), "No-show");
is("done is green", visitTone("done"), "green");
is("show-up rate: done out of done and no-show", showUpText(3, 1), "75%");
is("show-up rate before any outcome", showUpText(0, 0), "—");
is("dialog sends date and time as India time, no zone", scheduledForValue("2026-12-20", "11:30"), "2026-12-20T11:30");
is("dialog: a date alone", scheduledForValue("2026-12-20", ""), "2026-12-20");
is("dialog: no date sends nothing", scheduledForValue("", "11:30"), "");
is("today in India at 20:00Z is the next day", istToday(Date.parse("2026-12-15T20:00:00Z")), "2026-12-16");
is("a map link must be a web address", safeLink("javascript:alert(1)"), "");
is("an https map link", safeLink(" https://maps.example.com/x "), "https://maps.example.com/x");
check("the list has today, tomorrow, this week, past, date missing and all",
  ["today", "tomorrow", "week", "past", "missing", "all"].every((k) => WHEN_TABS.some((t) => t.key === k)));

console.log("\nVisit buttons");
const now = Date.parse("2026-12-15T06:00:00Z");
const v = (o) => ({ can_edit: true, status: "scheduled", scheduled_for: "2026-12-15T05:30:00Z", ...o });
is("nothing for someone who may not change it", visitActions(v({ can_edit: false }), now).join(), "");
is("a due visit: done, no-show, reschedule, cancel", visitActions(v({}), now).join(), "done,no_show,rescheduled,cancelled");
is("a visit next week cannot be done yet", visitActions(v({ scheduled_for: "2026-12-22T05:30:00Z" }), now).join(), "rescheduled,cancelled");
is("date missing: add date", visitActions(v({ scheduled_for: null, date_missing: true }), now).join(), "add_date,done,cancelled");
is("a no-show can be booked again", visitActions(v({ status: "no_show" }), now).join(), "rescheduled");
is("a no-show already rebooked cannot", visitActions(v({ status: "no_show", rescheduled_to_id: 9 }), now).join(), "");
is("done is done", visitActions(v({ status: "done" }), now).join(), "");

console.log("\nWho can reach them");
const sidebar = read("src/components/Sidebar.jsx");
check("Leads > Speed to lead: staff and the client admin",
  /sub\("Speed to lead", "\/leads\/speed-to-lead", \[\.\.\.ACC, "client"\]\)/.test(sidebar));
check("Leads > Site visits: staff, client admin and client staff",
  /sub\("Site visits", "\/leads\/site-visits", \[\.\.\.ACC, \.\.\.CLIENT_SIDE\]\)/.test(sidebar));
check("Automation > Messages: admin only", /sub\("Messages", "\/automation\/messages", \["admin"\]\)/.test(sidebar));
check("the old Speed to call row is gone", !/sub\("Speed to call"/.test(sidebar));
const leads = sidebar.match(/section\("Leads"[\s\S]*?section\("Campaigns"/)?.[0] ?? "";
check("both rows sit in the Leads section", leads.includes('"Speed to lead"') && leads.includes('"Site visits"'));
const app = read("src/App.jsx");
const rolesOf = (path) => {
  const block = app.match(new RegExp(`path="${path.replace(/\//g, "\\/")}"[\\s\\S]*?<\\/AdminRoute>`))?.[0] ?? "";
  return (block.match(/roles=\{\[([^\]]*)\]\}/)?.[1] ?? "").replace(/[\s"]/g, "").split(",").filter(Boolean).sort().join(",");
};
is("Speed to lead route roles", rolesOf("/leads/speed-to-lead"), "admin,campaign_manager,client,coordination");
is("the old address opens the same page for the same roles", rolesOf("/leads/speed-to-call"), "admin,campaign_manager,client,coordination");
check("the old address shows the new page",
  /path="\/leads\/speed-to-call"[\s\S]*?<SpeedToLeadPage \/>/.test(app));
is("Site visits route roles", rolesOf("/leads/site-visits"), "admin,campaign_manager,client,client_staff,coordination");
is("Messages route roles", rolesOf("/automation/messages"), "admin");

console.log("\nThe screens");
const speedPage = read("src/pages/crm/SpeedToLeadPage.jsx");
const visitsPage = read("src/pages/crm/SiteVisitsPage.jsx");
const messagesPage = read("src/pages/automation/MessagesPage.jsx");
const dialogs = read("src/components/crm/SiteVisitDialogs.jsx");
const drawer = read("src/pages/crm/LeadDrawer.jsx");
const services = read("src/services/crm.js");
check("Speed to lead marks pilot clients", speedPage.includes("<PilotBadge"));
check("Site visits marks pilot clients", visitsPage.includes("<PilotBadge"));
check("Speed to lead says it is help, not blame, to a client", /help your team, not to judge it/.test(speedPage));
check("client endpoints live under /api/crm/ (the client guard lets a salesperson use only that)",
  ["/crm/speed/", "/crm/site-visits/", "/crm/leads/${leadId}/site-visits/"].every((p) => services.includes(p)));
check("no screen shows a phone number or an email address",
  ![speedPage, visitsPage, dialogs].some((t) => /\.phone\b|\.email\b|tel:/.test(t)));
check("staff get no visit buttons on the list", /isStaff \? \[\] : \[\{ key: "actions"/.test(visitsPage));
check("a reminder's link opens the visit (?visit=)", /sp\.visit/.test(visitsPage));
check("the lead screen: choosing Site Visit Scheduled opens the dialog",
  /next === "site_visit_scheduled"[\s\S]{0,200}setScheduling\("status"\)/.test(drawer));
check("the lead screen: the visit card", drawer.includes("<VisitLine") && drawer.includes("Schedule site visit"));
check("the lead screen opens from ?lead=", /sp\.lead/.test(read("src/pages/crm/LeadsPage.jsx")));
check("a map link is shown only when it is a web address", !/href=\{v\(\)\.location_link\}/.test(dialogs + visitsPage));
check("Messages shows the switches", /messaging_enabled/.test(messagesPage) && /whatsapp_provider/.test(messagesPage));

console.log(failures ? `\n${failures} check(s) FAILED.` : "\nAll speed to lead and site visit checks passed.");
process.exit(failures ? 1 : 0);
