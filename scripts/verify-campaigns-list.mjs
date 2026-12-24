// Checks the decisions of the Campaigns page that need no browser.
// Run: node scripts/verify-campaigns-list.mjs
//
// Why this exists: the first All campaigns tab lost three of the old list's filters (start
// date, ad account, client) and left the two Premium columns unsortable, and nothing noticed
// because the page still built. These checks pin down what the URL asks the server for, what
// "Clear filters" clears, when a Premium header may be clicked, what each summary box does in
// each view, and the lines the drill-down's table prints.
// The pre-RERA label, filter and lead note that the lists share are here too, with the words on
// Lead downloads: who is shown a label (never a client login), what the filter sends and keeps,
// and that an old download is never given a client nobody wrote down.
//
// Imports the real modules; no copied logic.

import {
  CLEARED, COLUMNS, NAME_COL, STARTED, accountOptions, activeFilters, canSort, clientOptions,
  dragWidth, isPremiumSort, listParams, nameWidth, nextSort, optionParams, premiumHeader,
  premiumNote, showingLine, sizeOf, sortArrow, sortOf, startedOf, toggleWidth,
} from "../src/pages/admin/campaigns/allCampaignsLogic.js";
import {
  BOXES, boxOn, boxPatch, campaignLine, countsAfter, plural, tableTitle,
} from "../src/pages/admin/campaigns/overviewLogic.js";
import {
  FILTER_KEYS, TYPE_COLUMN, hasTypeColumn, isStaffRole, keepsRow, labelOf, launchedLine, mayChangeType, maySetType, noteText, preReraOf, typeCell,
} from "../src/components/prerera/preReraLogic.js";
import { BY, byOf, clientsOf, filterWords } from "../src/pages/crm/leadDownloadsLogic.js";

let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : " " + extra}`);
  if (!cond) failures++;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const is = (name, got, want) =>
  check(name, same(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const col = (key) => COLUMNS.find((c) => c.key === key);

console.log("\nWhat the URL asks the server for");
is("a bare URL is page one, 50 rows, 30 days, biggest spend first", listParams({}),
  { range: "30d", page: 1, page_size: 50, sort: "spend" });
is("the three filters go to the server under its names",
  listParams({ lstart: "last7days", ad_account: "12", client_nomen_id: "7" }),
  { range: "30d", page: 1, page_size: 50, started: "last7days", ad_account: "12", client_nomen_id: "7", sort: "spend" });
is("search, status, sort, page and size too",
  listParams({ lq: "  sky  ", lstatus: "paused", lsort: "-premium_cpl", lpage: "3", lsize: "100", range: "90d" }),
  { range: "90d", page: 3, page_size: 100, q: "sky", status: "paused", sort: "-premium_cpl" });
is("a custom range replaces the preset", listParams({ from: "2026-11-01", to: "2026-11-30", range: "7d" }).from, "2026-11-01");
is("a custom range sends no preset", "range" in listParams({ from: "2026-11-01", to: "2026-11-30" }), false);
is("top performers and needs attention ride along", [listParams({ top: "1" }).top, listParams({ attention: "1" }).attention], [1, 1]);
is("every Start date choice the server knows is sent as it is",
  STARTED.map((c) => listParams({ lstart: c.key }).started), STARTED.map((c) => c.key));
is("a Start date the server does not know is dropped, not sent (it would be refused)",
  listParams({ lstart: "lastYear" }).started, undefined);
is("an ad account that is not a number is dropped", listParams({ ad_account: "act_1" }).ad_account, undefined);
is("a client that is not a number is dropped", listParams({ client_nomen_id: "7 or 1=1" }).client_nomen_id, undefined);
is("an unknown status is dropped", listParams({ lstatus: "deleted" }).status, undefined);
is("page 0 and rubbish open page one", [listParams({ lpage: "0" }).page, listParams({ lpage: "x" }).page], [1, 1]);
is("an odd page size falls back to 50", sizeOf({ lsize: "5000" }), 50);
is("the sort defaults to spend", sortOf({}), "spend");
is("startedOf keeps a known choice", startedOf({ lstart: "thisMonth" }), "thisMonth");

console.log("\nWhat the two drop-downs ask for");
is("the range and what is picked now", optionParams({ range: "7d", ad_account: "12", client_nomen_id: "7", lq: "x" }),
  { range: "7d", ad_account: "12", client_nomen_id: "7" });
is("nothing picked → the range alone", optionParams({}), { range: "30d" });
is("client choices carry their campaign counts",
  clientOptions([{ id: 7, name: "Alpha", campaigns: 3 }]), [{ id: "7", name: "Alpha", count: 3 }]);
is("a client with no name still has a label", clientOptions([{ id: 9, name: "", campaigns: 1 }])[0].name, "Client 9");
is("two ad accounts with one name are told apart by their Meta id",
  accountOptions([
    { id: 1, name: "Main", meta_account_id: "act_1234567890", campaigns: 4 },
    { id: 2, name: "main ", meta_account_id: "act_9876543210", campaigns: 2 },
    { id: 3, name: "Other", meta_account_id: "act_555", campaigns: 1 },
  ]).map((o) => o.name), ["Main · …67890", "main  · …43210", "Other"]);
is("an ad account alone under its name keeps the plain name",
  accountOptions([{ id: 1, name: "Main", meta_account_id: "act_1", campaigns: 4 }])[0], { id: "1", name: "Main", count: 4 });

console.log("\nClear filters");
is("nothing on → nothing to clear", activeFilters({ range: "90d", lsort: "leads", lsize: "100", lpage: "2" }), []);
is("each filter that is on is counted",
  activeFilters({ lq: "sky", lstatus: "active", lstart: "today", ad_account: "1", client_nomen_id: "2", top: "1", attention: "1" }),
  ["lq", "lstatus", "lstart", "ad_account", "client_nomen_id", "top", "attention"]);
is("a dropped value is not counted as a filter", activeFilters({ lstart: "lastYear", ad_account: "x" }), []);
{
  const before = { range: "90d", lsort: "leads", lsize: "100", lpage: "4", lq: "sky", lstatus: "active",
    lstart: "today", ad_account: "1", client_nomen_id: "2", top: "1", attention: "1" };
  const after = { ...before, ...CLEARED };
  is("clearing leaves no filter on", activeFilters(after), []);
  is("clearing goes back to page one", listParams(after).page, 1);
  is("clearing keeps the range, the sort and the page size",
    [after.range, after.lsort, after.lsize], ["90d", "leads", "100"]);
}

console.log("\nColumn headers");
is("Client, Project and Ad account can be sorted",
  ["client", "project", "account"].map((k) => col(k).sort), ["client", "project", "account"]);
is("the two Premium columns ask the server for their own sort",
  [col("pcpl").sort, col("pspend").sort], ["premium_cpl", "premium_spend"]);
is("Rule cannot be sorted", canSort(col("rule"), { available: true }), false);
is("a first click sorts the column its usual way", nextSort("spend", col("leads")), "leads");
is("a second click turns it round", nextSort("leads", col("leads")), "-leads");
is("a third click turns it back", nextSort("-leads", col("leads")), "leads");
is("a click on Rule changes nothing", nextSort("spend", col("rule")), "spend");
is("the arrow shows on the sorted column only",
  [sortArrow("client", col("client")), sortArrow("-client", col("client")), sortArrow("client", col("project"))],
  [" ▾", " ▴", ""]);
is("premium sorts are recognised either way round",
  ["premium_spend", "-premium_cpl", "spend", "", undefined].map(isPremiumSort), [true, true, false, false, false]);

console.log("\nPremium headers: clickable only when the server offers it");
const OFFERED = { available: true, applied: false, reason: null, limit: 100000, campaign_days: 12000 };
const TOO_MANY = { available: false, applied: false, reason: "too_many", limit: 100000, campaign_days: 560000 };
const ROLE = { available: false, applied: false, reason: "role", limit: 100000, campaign_days: 0 };
is("offered → sortable", [canSort(col("pspend"), OFFERED), canSort(col("pcpl"), OFFERED)], [true, true]);
is("too long a list → not sortable", canSort(col("pspend"), TOO_MANY), false);
check("too long a list → the tooltip says why and what to do",
  /Too many campaigns/.test(premiumHeader(TOO_MANY).why) && /shorter range/.test(premiumHeader(TOO_MANY).why));
is("a role that is shown no Premium figures → not sortable", canSort(col("pcpl"), ROLE), false);
check("that role's tooltip says who sees them", /admin and campaign managers/.test(premiumHeader(ROLE).why));
is("before the list has loaded → not sortable, no tooltip", premiumHeader(undefined), { sortable: false, why: "" });
is("the other columns do not wait for the server's offer", canSort(col("spend"), undefined), true);
is("a Premium sort the server did → no note", premiumNote("premium_spend", { ...OFFERED, applied: true }), "");
check("a link asks for a Premium sort on too long a list → the page says it is sorted by spend",
  /sorted by spend/.test(premiumNote("-premium_cpl", TOO_MANY)));
check("the same for a role without Premium figures", /not shown to your login/.test(premiumNote("premium_spend", ROLE)));
is("no Premium sort asked → no note", premiumNote("spend", TOO_MANY), "");
is("no answer yet → no note", premiumNote("premium_spend", undefined), "");

console.log("\nThe line under the table");
is("a middle page", showingLine({ page: 2, page_size: 50, total: 412 }, 50), "Showing 51–100 of 412 campaigns");
is("the last, short page", showingLine({ page: 9, page_size: 50, total: 412 }, 12), "Showing 401–412 of 412 campaigns");
is("one campaign", showingLine({ page: 1, page_size: 50, total: 1 }, 1), "Showing 1–1 of 1 campaign");
is("thousands are grouped the Indian way", showingLine({ page: 1, page_size: 200, total: 186790 }, 200), "Showing 1–200 of 1,86,790 campaigns");
is("nothing", showingLine({ page: 1, page_size: 50, total: 0 }, 0), "No campaigns");

console.log("\nThe Campaign column's width");
is("nothing kept yet → the usual width", nameWidth(null), NAME_COL.usual);
is("a kept width is used", nameWidth("420"), 420);
is("the old list's key is the one read", NAME_COL.key, "campaigns.nameColWidth");
is("a kept width that is rubbish or out of bounds is not used",
  [nameWidth("abc"), nameWidth("20"), nameWidth("5000")], [NAME_COL.usual, NAME_COL.usual, NAME_COL.usual]);
is("dragging right widens it by as much", dragWidth(300, 80), 380);
is("dragging left narrows it, but not under the smallest", dragWidth(300, -500), NAME_COL.min);
is("it cannot be dragged past the widest", dragWidth(300, 5000), NAME_COL.max);
is("a double-click switches to wide and back", [toggleWidth(NAME_COL.usual), toggleWidth(NAME_COL.wide), toggleWidth(700)],
  [NAME_COL.wide, NAME_COL.usual, NAME_COL.usual]);

console.log("\nSummary boxes: \"click any box to filter the list below\"");
is("there are eight boxes", BOXES.length, 8);
is("Running on By client shows running only", boxPatch("running", "client", {}), { status: "running" });
is("a second click shows paused again", boxPatch("running", "client", { status: "running" }), { status: undefined });
is("Running on All campaigns uses that tab's own filter and goes to page one",
  boxPatch("running", "all", { lpage: "3" }), { lstatus: "active", lpage: undefined });
is("Running on By campaign manager opens By client, running only",
  boxPatch("running", "manager", {}), { view: undefined, status: "running" });
is("Clients opens By client", boxPatch("clients", "project", {}), { view: undefined });
is("Clients on By client has nothing to do", boxPatch("clients", "client", {}), null);
is("Projects opens By project", boxPatch("projects", "client", {}), { view: "project" });
is("Projects on By project has nothing to do", boxPatch("projects", "project", {}), null);
is("Spend sorts the list by spend", boxPatch("spend", "client", {}), { sort: "spend" });
is("Leads sorts by leads", boxPatch("leads", "project", { sort: "spend" }), { sort: "leads" });
is("Average CPL sorts by best CPL", boxPatch("cpl", "client", {}), { sort: "cpl" });
is("a sort that is already on has nothing to do", boxPatch("spend", "client", { sort: "spend" }), null);
is("on All campaigns, spend is already the order", boxPatch("spend", "all", {}), null);
is("on All campaigns, Leads sorts the table and goes to page one",
  boxPatch("leads", "all", { lpage: "2" }), { lsort: "leads", lpage: undefined });
is("on All campaigns, Spend puts the usual order back", boxPatch("spend", "all", { lsort: "leads" }), { lsort: undefined, lpage: undefined });
is("Need attention shows only those rows", boxPatch("attention", "client", {}), { attention: "1" });
is("a second click shows everything again", boxPatch("attention", "project", { attention: "1" }), { attention: undefined });
is("Need attention works on All campaigns too", boxPatch("attention", "all", {}), { attention: "1", lpage: undefined });
is("No ideal CPL filters the list", boxPatch("no_ideal", "project", {}), { no_ideal: "1" });
is("No ideal CPL from All campaigns opens By project (one row for each client-project)",
  boxPatch("no_ideal", "all", {}), { view: "project", no_ideal: "1" });
is("an unknown box does nothing", boxPatch("nope", "client", {}), null);
check("every box does something in at least one view",
  BOXES.every((b) => ["client", "project", "manager", "all"].some((v) => boxPatch(b, v, {}))));
is("only a filter that is on lights its box",
  BOXES.filter((b) => boxOn(b, "client", { status: "running", attention: "1", no_ideal: "1", sort: "spend" })),
  ["running", "attention", "no_ideal"]);
is("All campaigns lights Running from its own filter",
  [boxOn("running", "all", { lstatus: "active" }), boxOn("running", "all", { status: "running" })], [true, false]);
is("nothing lights on By campaign manager", BOXES.filter((b) => boxOn(b, "manager", { status: "running", attention: "1" })), []);

console.log("\nThe drill-down's table");
const day = (iso) => `<${String(iso).slice(0, 10)}>`;
is("the title's counts", tableTitle({ campaigns: 11, running: 9, paused: 2 }),
  { total: "11 campaigns", split: "(9 running, 2 paused)" });
is("one campaign is not \"campaigns\"", tableTitle({ campaigns: 1, running: 1, paused: 0 }).total, "1 campaign");
is("no counts from the server → no title text", tableTitle(undefined), { total: "", split: "" });
is("plural groups thousands", plural(1234, "client"), "1,234 clients");
is("a running campaign shows its ID and when it started",
  campaignLine({ id: 18679, status: "active", start_date: "2026-12-02" }, day), "ID 18679 · started <2026-12-02>");
is("a campaign paused here names who paused it",
  campaignLine({ id: 18402, status: "paused", paused_at: "2026-12-03T10:00:00Z", paused_by: "Automation", start_date: "2026-11-20" }, day),
  "ID 18402 · paused <2026-12-03> by Automation");
is("a campaign paused in Ads Manager names nobody",
  campaignLine({ id: 5, status: "paused", paused_at: "2026-12-03T10:00:00Z", paused_by: null }, day), "ID 5 · paused <2026-12-03>");
is("a campaign resumed on this screen stops saying paused at once",
  campaignLine({ id: 5, status: "active", paused_at: "2026-12-03T10:00:00Z", paused_by: "Automation", start_date: "2026-11-20" }, day),
  "ID 5 · started <2026-11-20>");
is("a campaign with no dates shows its ID alone", campaignLine({ id: 5, status: "active" }, day), "ID 5");
is("a campaign that moved away says where it went",
  campaignLine({ id: 5, status: "active", moved_away: true, moved_to: "BetaHomes", start_date: "2026-11-20" }, day),
  "ID 5 · moved to BetaHomes — these are the days it ran here");
{
  const counts = { campaigns: 4, running: 3, paused: 1 };
  const rows = [
    { id: 1, status: "active" }, { id: 2, status: "active" }, { id: 3, status: "paused" },
    { id: 9, status: "active", moved_away: true },
  ];
  is("no change made here → the server's counts", countsAfter(counts, rows, {}), counts);
  is("a pause made here shows in the title at once",
    countsAfter(counts, rows, { 1: { status: "paused" } }), { campaigns: 4, running: 2, paused: 2 });
  is("a resume made here too",
    countsAfter(counts, rows, { 3: { status: "active" } }), { campaigns: 4, running: 4, paused: 0 });
  is("a change that changes nothing is not counted twice",
    countsAfter(counts, rows, { 1: { status: "active" } }), counts);
  is("a campaign that moved away is not in the counts",
    countsAfter(counts, rows, { 9: { status: "paused" } }), counts);
  is("no counts → none", countsAfter(undefined, rows, {}), null);
}

console.log("\nThe pre-RERA filter and label, the same on every list");
{
  is("off and \"all\" send nothing", [preReraOf({}), preReraOf({ pre_rera: "all" })], [undefined, undefined]);
  is("each of the other five choices is sent by its key",
    FILTER_KEYS.map((k) => listParams({ pre_rera: k }).pre_rera),
    ["pre_rera_eoi", "developer_prelaunch", "any", "unset", "hide"]);
  is("a type's display name or a mistyped value is dropped, not sent (the server would refuse it)",
    [preReraOf({ pre_rera: "Pre-RERA EOI" }), preReraOf({ pre_rera: "legacy" })], [undefined, undefined]);
  is("it counts as a filter that is on", activeFilters({ pre_rera: "hide" }), ["pre_rera"]);
  is("\"Clear filters\" clears it", "pre_rera" in CLEARED && CLEARED.pre_rera === undefined, true);

  const eoi = { key: "pre_rera_eoi", label: "Name from the server" };
  const pre = { key: "developer_prelaunch", label: "Another name" };
  const unset = { key: "unset", label: "Not set" };
  const several = { key: "any", label: "One, two" };                // a project with campaigns of both kinds
  const past = { key: null, label: null, launched_as: "Name from the server", launched_on: "2026-12-24" };
  const rows = { eoi, pre, unset, several, past, none: null };
  const kept = (f) => Object.keys(rows).filter((k) => keepsRow(rows[k], f));
  is("filter off keeps every row", kept(undefined).length, 6);
  is("one type keeps that type", [kept("pre_rera_eoi"), kept("developer_prelaunch")], [["eoi"], ["pre"]]);
  is("\"All pre-RERA\" and \"Hide pre-RERA\" split the list in two, with nothing in both or in neither",
    [kept("any"), kept("hide")], [["eoi", "pre", "unset", "several"], ["past", "none"]]);
  is("\"type not set\" keeps those alone", kept("unset"), ["unset"]);

  is("staff see the label", ["admin", "campaign_manager", "coordination"].map((r) => labelOf(eoi, r)?.label), Array(3).fill("Name from the server"));
  is("a client login never does, whatever it was sent", ["client", "client_staff"].map((r) => labelOf(eoi, r)), [null, null]);
  is("nor the filter", ["client", "client_staff", "", undefined].map(isStaffRole), [false, false, false, false]);
  is("no label on a campaign that left pre-RERA", labelOf(past, "admin"), null);
  is("but it keeps what it was launched as", launchedLine(past), "Launched as Name from the server on 24 Dec 2026");
  is("nothing is said of a campaign that was not launched as one", [launchedLine(eoi), launchedLine(null)], ["", ""]);

  const asked = (fn, v) => ["admin", "campaign_manager", "coordination", "accounts", "client"].filter((r) => fn(v, r));
  is("Set type: admin and campaign managers, only while it is not set",
    [asked(maySetType, unset), asked(maySetType, eoi), asked(maySetType, null)], [["admin", "campaign_manager"], [], []]);
  is("Change type: the same two, never on a campaign that was launched as its type",
    [asked(mayChangeType, eoi), asked(mayChangeType, { ...eoi, launched_as: "x" }), asked(mayChangeType, unset)],
    [["admin", "campaign_manager"], [], []]);

  is("the report files have a \"Pre-RERA type\" column for staff", [TYPE_COLUMN, ["admin", "campaign_manager", "coordination"].map((r) => hasTypeColumn(r))],
    ["Pre-RERA type", [true, true, true]]);
  is("a client login's file never has it", ["client", "client_staff", "", undefined].map((r) => hasTypeColumn(r)), [false, false, false, false]);
  is("nor a report staff make for a client", ["admin", "campaign_manager"].map((r) => hasTypeColumn(r, { forClient: true })), [false, false]);
  is("the cell is the type's name, and empty when there is none",
    [eoi, several, unset, past, null, undefined].map(typeCell), ["Name from the server", "One, two", "Not set", "", "", ""]);

  is("the note on a lead is the server's sentence", noteText({ text: "Awaited. Developer: ABC Infra.", developer: "ABC Infra" }),
    "Awaited. Developer: ABC Infra.");
  is("the developer is added when the sentence leaves it out, and never twice",
    noteText({ text: "Awaited.", developer: "ABC Infra" }), "Awaited. Developer: ABC Infra.");
  is("AAJneeti staff only: no client login counts as staff", ["admin", "campaign_manager", "coordination", "accounts", "sales", "creative", "client", "client_staff", "", undefined].map(isStaffRole),
    [true, true, true, true, true, true, false, false, false, false]);
  is("no note, no words", [noteText(null), noteText({ text: " ", developer: "ABC" })], ["", ""]);
}

console.log("\nLead downloads");
{
  is("the three choices", BY.map((b) => b.label), ["All", "AAJneeti staff", "Client's team"]);
  is("anything else in the address means all", [byOf({ by: "staff" }), byOf({ by: "me" }), byOf({})], ["staff", "all", "all"]);
  is("no filter: nothing to say", [filterWords({}), filterWords(null), filterWords({ tab: "all", pre_rera: "all", page: 2 })], [[], [], []]);
  const names = {
    statuses: [{ value: "site_visit", label: "Site visit scheduled" }],
    preRera: [{ key: "hide", label: "Hide pre-RERA" }], clients: [{ id: 7, name: "Alpha Homes" }],
  };
  is("the filters are said in words, with the names of today",
    filterWords({ tab: "not_called", q: "ravi", status: "site_visit", pre_rera: "hide", client_id: 7, start: "2026-12-01", end: "2026-12-24" }, names),
    ["Tab: Not called", "Search: \"ravi\"", "Status: Site visit scheduled", "Pre-RERA: Hide pre-RERA", "Client: Alpha Homes", "Received 1 Dec 2026 to 24 Dec 2026"]);
  is("without the names it still says which filter was on",
    filterWords({ status: "site_visit", pre_rera: "hide", client_id: 7 }), ["Status: Site visit", "Pre-RERA: filter on", "Client: number 7"]);
  is("a filter this page does not know is shown, not dropped", filterWords({ city_name: "Patna" }), ["City name: Patna"]);
  is("a file with its clients recorded names them", clientsOf({ clients: [{ id: 7, name: "Alpha Homes" }] }).names.length, 1);
  is("an old row says \"Client not recorded\" and guesses nothing", clientsOf({ clients: [], clients_recorded: false }).text, "Client not recorded");
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed.");
process.exit(failures ? 1 : 0);
