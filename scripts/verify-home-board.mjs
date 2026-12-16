// Checks the Home Section board (Batch 3 item 1, Dec 2026): one tile per
// section, the colour rule, the banner, the headline and the strings.
// Run: node scripts/verify-home-board.mjs (part of npm run verify).
//
// Imports the real module (src/pages/home/homeBoard.js) through the Vite env
// shim; the fixtures below stand in for GET /api/home/brief/. Made-up numbers.
// No network.

import "./vite-env-shim.mjs";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

// Vite resolves extensionless relative imports ("../api/api", reached through
// services/home.js); Node does not. Same hook as verify-ledger-readers.mjs.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".js", context);
      throw err;
    }
  },
});
const noopStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };
globalThis.localStorage ??= noopStorage;
globalThis.sessionStorage ??= noopStorage;
globalThis.window ??= { dispatchEvent: () => {}, addEventListener: () => {} };

const {
  ALL_CLEAR, BANNER_MAX, NOT_AVAILABLE, SECTIONS,
  allItems, bannerLines, clientsAmber, eyebrow, headline, itemWords, needsYou, notifiedSentence, setupModel,
  stripCells, tileModel,
} = await import("../src/pages/home/homeBoard.js");

let failures = 0;
let passes = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  " + extra}`);
  if (cond) passes++;
  else failures++;
};
const is = (name, got, want) => check(name, got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// ── fixtures ────────────────────────────────────────────────────────────────
const item = (key, level, section, big, big_label, extra = {}) => ({
  key, level, section, big, big_label, source: key.toUpperCase(), title: `Title ${key}`, why: `why ${key}`,
  button_label: "Open ›", link: `/x/${key}`, notified: [], ids: [], banner: false, ...extra,
});
const AT = "2026-12-15T04:42:00Z"; // 10:12 IST

const TILES_FULL = {
  inbox: { open_tasks: 4, unread_alerts: 3, alerts_link: "/inbox/alerts", tasks_link: "/my-work" },
  leads: { leads_today: 1246, qualified_pct: 31, brokers_today: 2 },
  campaigns: { top_performers: 18, best: { client_name: "Dev Investo Xpert", cpl: 212 }, attention: 4, launched_today: 3, top_link: "/campaigns?view=all&top=1" },
  money: { balance_held: 3860000, balance_label: "held for all clients", accounts_under_6h: 4 },
  clients: { active: 138, health: { red: 2, amber: 9, good: 127 }, dropped_band_week: 2, new_this_week: 1 },
  automation: { saved_overnight: 6400, paused_24h: 3, raised_24h: 2, ideal_cpl: { done: 3, total: 485 }, ideal_cpl_link: "/automation/ideal-cpl" },
  team: { first_call_minutes: 11, first_call_basis: "median", slowest: { name: "Rahul", minutes: 34 }, site_visits_week: 142, site_visits_today: 9, cms_online: null },
};

const ADMIN = {
  layout: "board", needs_you: 7, greeting_name: "Alok", scope: { label: "all clients", client_count: 138 },
  today: { spend: 482000, spend_change_pct: 6, leads: 1246, qualified_pct: 31, avg_cpl: 387, within_ideal_pct: 71, live_campaigns: 612, clients: 138 },
  fix_now: [
    item("lead_gap", "red", "leads", 48, "leads missing today", { banner: true, link: "/leads/lead-check", why: "Himanshu Gupta is missing 31 leads since 07:00; 3 clients affected · no new lead for 47 min", notified: [{ name: "Sonu", at: AT }, { name: "Rahul", at: AT }], ids: [1, 2, 3] }),
    item("delivery", "red", "leads", 12, "failed deliveries", { banner: true, link: "/leads/intake?section=deliveries&failing=1" }),
    item("budget_guard", "red", "inbox", 2, "to decide", { link: "/inbox/approvals?section=guard" }),
    item("accounts_empty", "red", "inbox", 15200, "₹ to pay now", { ids: [11, 12], link: "/inbox/approvals?section=funds&account=11" }),
  ],
  do_today: [
    item("bank_transfers", "amber", "inbox", 245000, "₹ total", { link: "/billing/bank-transfers?status=pending" }),
    item("running_out", "amber", "money", 3, "clients", { link: "/money/low-balance?days=3", why: "Himanshu Gupta (1.2 d), Mehta (2.4 d)" }),
    item("hot_waiting", "amber", "leads", 9, "leads waiting", { link: "/leads?filter=hot_waiting" }),
  ],
  tiles: TILES_FULL,
  setup: { meta_sync_at: new Date(Date.now() - 4 * 60000).toISOString(), tokens_ok: true, pages_connected: 0, pages_total: 186, link: "/setup" },
};

const CALM = {
  layout: "board", needs_you: 0, greeting_name: "Alok", scope: { label: "all clients", client_count: 138 },
  today: ADMIN.today, fix_now: [], do_today: [],
  tiles: { ...TILES_FULL, clients: { ...TILES_FULL.clients, health: { red: 0, amber: 9, good: 129 }, dropped_band_week: 0 } },
  setup: { meta_sync_at: new Date(Date.now() - 3 * 3600000).toISOString(), tokens_ok: false, pages_connected: 186, pages_total: 186, link: "/setup" },
};

const CM = {
  layout: "board", needs_you: 4, greeting_name: "Sonu", scope: { label: "your 12 clients", client_count: 12 },
  today: { spend: 61400, spend_change_pct: -3, leads: 162, qualified_pct: 28, avg_cpl: 379, within_ideal_pct: 67, live_campaigns: 74, clients: 12 },
  fix_now: [
    item("lead_gap", "red", "leads", 6, "leads missing today", { banner: true, link: "/leads/lead-check", notified: [{ name: "Sonu Kumar", at: AT }] }),
    item("budget_guard", "red", "inbox", 2, "to decide", { button_label: "Add note ›" }),
  ],
  do_today: [
    item("no_ideal_cpl", "amber", "automation", 38, "projects", { link: "/automation/ideal-cpl?filter=missing&project_id=5" }),
    item("losing_money", "amber", "inbox", 2100, "₹ spent today", { ids: [7] }),
  ],
  tiles: {
    ...TILES_FULL,
    inbox: { open_tasks: 4, unread_alerts: 2, alerts_link: "/inbox/alerts", tasks_link: "/my-work" },
    money: { balance_held: 410000, balance_label: "held for your clients", accounts_under_6h: 1 },
    clients: { active: 12, health: { red: 0, amber: 2, good: 10 }, dropped_band_week: 1, new_this_week: 0 },
    automation: { saved_overnight: null, paused_24h: 1, raised_24h: 0, ideal_cpl: { done: 0, total: 38 }, ideal_cpl_link: "/automation/ideal-cpl" },
    team: { first_call_minutes: 14, first_call_basis: "median", slowest: { name: "Mohit Mittal team", minutes: 31 }, site_visits_week: 17, site_visits_today: 3, cms_online: null },
  },
};

const NULLS = {
  layout: "board", needs_you: 0, greeting_name: "Alok", scope: { label: "all clients", client_count: 3 }, today: {}, fix_now: [], do_today: [],
  tiles: {
    inbox: { open_tasks: null, unread_alerts: null, alerts_link: "/inbox/alerts", tasks_link: "/my-work" },
    leads: { leads_today: 0, qualified_pct: null, brokers_today: null },
    campaigns: { top_performers: null, best: null, attention: null, launched_today: null, top_link: "/campaigns?view=all&top=1" },
    money: { balance_held: null, balance_label: "held for all clients", accounts_under_6h: 0 },
    clients: { active: 3, health: null, dropped_band_week: null, new_this_week: 0 },
    automation: { saved_overnight: null, paused_24h: 0, raised_24h: 0, ideal_cpl: { done: 0, total: 0 }, ideal_cpl_link: "/automation/ideal-cpl" },
    team: { first_call_minutes: null, first_call_basis: "median", slowest: null, site_visits_week: null, site_visits_today: null, cms_online: null },
  },
};

const byKey = (tiles, k) => tiles.find((t) => t.key === k);

// ── every tile calm with "All clear ✓" ──────────────────────────────────────
console.log("\nCalm board: every section is checked");
const calm = tileModel(CALM, "admin");
is("seven tiles, in order", calm.map((t) => t.key).join(","), "inbox,leads,campaigns,money,clients,automation,team");
is("same order as SECTIONS", SECTIONS.map((s) => s.key).join(","), calm.map((t) => t.key).join(","));
for (const t of calm) {
  check(`${t.key}: calm, green dot, no tint`, t.calm && t.dot === "green" && !t.tint, JSON.stringify({ calm: t.calm, dot: t.dot, tint: t.tint }));
}
is("the calm line is \"All clear ✓\"", ALL_CLEAR, "All clear ✓");
is("Inbox calm headline", byKey(calm, "inbox").big.value, "Inbox is empty");
is("Leads calm headline is today's leads", byKey(calm, "leads").big.value, "1,246");
is("Leads calm sub is the qualified %", byKey(calm, "leads").sub, "31% qualified");
is("Campaigns calm headline is top performers", byKey(calm, "campaigns").big.value + " " + byKey(calm, "campaigns").big.label, "18 top performers");
is("Campaigns calm headline opens the top performers", byKey(calm, "campaigns").big.link, "/campaigns?view=all&top=1");
is("Campaigns best line", byKey(calm, "campaigns").sub, "Best: Dev Investo Xpert, ₹212 CPL");
is("Money calm headline is the balance held", byKey(calm, "money").big.value + " " + byKey(calm, "money").big.label, "₹38.6L held for all clients");
is("Money: ad accounts under 6 h line", byKey(calm, "money").lines[0]?.count + " " + byKey(calm, "money").lines[0]?.text, "4 ad accounts under 6 h");
is("Clients calm headline is active clients", byKey(calm, "clients").big.value + " " + byKey(calm, "clients").big.label, "138 active");
is("Clients health split", JSON.stringify(byKey(calm, "clients").sub.health), JSON.stringify({ red: 0, amber: 9, good: 129 }));
is("Automation calm headline is saved overnight, green", byKey(calm, "automation").big.value + "|" + byKey(calm, "automation").big.tone, "₹6,400|green");
is("Automation paused / raised line", byKey(calm, "automation").sub, "Paused 3 · raised 2 budgets");
const bar = byKey(calm, "automation").lines.find((l) => l.bar);
is("Automation ideal-CPL bar line", bar?.count + " " + bar?.text, "3 of 485 projects have an ideal CPL");
is("the bar opens Set ideal CPLs", bar?.link, "/automation/ideal-cpl");
is("Team calm headline is the first call time", byKey(calm, "team").big.value + " " + byKey(calm, "team").big.label, "11 min avg first call");
is("Team slowest line", byKey(calm, "team").sub, "Slowest today: Rahul, 34 min");
is("Team header opens Team managers (admin)", byKey(calm, "team").link, "/hub/team-managers");
is("Team label (admin)", byKey(calm, "team").label, "Team");
is("Inbox header opens Approvals", byKey(calm, "inbox").link, "/inbox/approvals");
is("Leads header opens All leads", byKey(calm, "leads").link, "/leads/all");
is("Money header opens Client payments", byKey(calm, "money").link, "/client-payments");
is("Clients header opens the Clients hub", byKey(calm, "clients").link, "/hub/clients");
is("Automation header opens Automation", byKey(calm, "automation").link, "/automation");
is("Inbox 'new alerts' line opens alerts_link", byKey(calm, "inbox").lines.find((l) => /new alerts/.test(l.text))?.link, "/inbox/alerts");
is("Inbox 'tasks in My work' line opens tasks_link", byKey(calm, "inbox").lines.find((l) => /My work/.test(l.text))?.link, "/my-work");
is("Inbox is the tall tile", byKey(calm, "inbox").tall, true);
is("nothing needs you", needsYou(CALM), 0);

// ── the colour rule ──────────────────────────────────────────────────────────
console.log("\nColour: red tile, amber dot, green dot");
const adm = tileModel(ADMIN, "admin");
const inbox = byKey(adm, "inbox");
const leads = byKey(adm, "leads");
const money = byKey(adm, "money");
const camp = byKey(adm, "campaigns");
check("Inbox with a red item is a red tile", inbox.tint && inbox.dot === "red", JSON.stringify({ tint: inbox.tint, dot: inbox.dot }));
check("Leads with red items is a red tile", leads.tint && leads.dot === "red");
check("Money with only amber: amber dot, white card", !money.tint && money.dot === "amber", JSON.stringify({ tint: money.tint, dot: money.dot }));
check("Campaigns with nothing: green dot, calm", camp.calm && camp.dot === "green" && !camp.tint);
is("Inbox big number counts its items (kinds)", inbox.big.value + " " + inbox.big.label, "3 to act on");
is("Leads big is the most severe item, red", leads.big.value + " " + leads.big.label + "|" + leads.big.tone, "48 not in CRM|red");
is("Leads sub names the biggest case", leads.sub, "Himanshu Gupta is missing 31 leads since 07:00; 3 clients affected · no new lead for 47 min");
is("Money big is the amber item, amber", money.big.value + " " + money.big.label + "|" + money.big.tone, "3 clients under 3 days|amber");
is("the calm headline drops to a line when the tile has items", money.lines.find((l) => /held for all clients/.test(l.text))?.count, "₹38.6L");
check("a tile with items is not calm", !inbox.calm && !leads.calm && !money.calm);
const clientsAmberTiles = tileModel({ ...CALM, tiles: TILES_FULL }, "admin");
check("Clients: a red client makes the tile amber (Growth 4 health exists)", byKey(clientsAmberTiles, "clients").dot === "amber" && !byKey(clientsAmberTiles, "clients").calm);
is("…and counts once in needs_you", needsYou({ ...CALM, tiles: TILES_FULL }), 1);
is("clientsAmber is false without health", clientsAmber(NULLS), false);

// ── words round the numbers ─────────────────────────────────────────────────
console.log("\nLines: number + words");
const lineText = (t, key) => {
  const l = t.lines.find((x) => x.key === key);
  return l ? `${l.count} ${l.text}` : null;
};
is("stopped by Budget Guard", lineText(inbox, "budget_guard"), "2 stopped by Budget Guard");
is("top-ups · accounts at ₹0 (money + account count)", lineText(inbox, "accounts_empty"), "₹15,200 top-ups · 2 accounts at ₹0");
is("bank transfers to verify (money)", lineText(inbox, "bank_transfers"), "₹2.45L bank transfers to verify");
is("delivery line in Leads", lineText(leads, "delivery"), "12 not delivered to client CRMs");
is("hot leads line in Leads", lineText(leads, "hot_waiting"), "9 hot leads not called");
is("each line opens the item's exact screen", leads.lines.find((l) => l.key === "delivery")?.link, "/leads/intake?section=deliveries&failing=1");
is("singular", itemWords(item("wrong_names", "amber", "inbox", 1, "campaigns")).words, "wrong campaign name");
is("plural", itemWords(item("wrong_names", "amber", "inbox", 22, "campaigns")).words, "wrong campaign names");
is("ending soon takes the first number of \"3 + 2\"", itemWords(item("ending_soon", "amber", "campaigns", "3 + 2", "campaigns + clients")).count, "3");
is("losing money counts campaigns, not rupees", itemWords(item("losing_money", "red", "inbox", 8400, "₹ spent today", { ids: [1, 2] })).count + "|" + itemWords(item("losing_money", "red", "inbox", 8400, "₹ spent today", { ids: [1, 2] })).words, "2|campaigns losing money");
is("an unknown key falls back to the server's title", itemWords(item("something_new", "amber", "inbox", 5, "things", { title: "Something new" })).words, "something new");
is("CM: Budget Guard says admin decides", itemWords(item("budget_guard", "red", "inbox", 2, "to decide"), "campaign_manager").words, "stopped by guard, admin decides");

// ── hide zero ────────────────────────────────────────────────────────────────
console.log("\nLines with 0 are hidden");
const zeroes = tileModel({ ...CALM, fix_now: [item("budget_guard", "red", "inbox", 0, "to decide")], do_today: [item("hot_waiting", "amber", "leads", 0, "leads")],
  tiles: { ...CALM.tiles, inbox: { open_tasks: 0, unread_alerts: 0, alerts_link: "/inbox/alerts", tasks_link: "/my-work" }, money: { ...TILES_FULL.money, accounts_under_6h: 0 },
    clients: { ...CALM.tiles.clients, new_this_week: 0, dropped_band_week: 0 }, team: { ...TILES_FULL.team, site_visits_week: 0 } } }, "admin");
is("a 0 item is dropped (Inbox stays calm)", byKey(zeroes, "inbox").calm, true);
is("a 0 item is dropped (Leads stays calm)", byKey(zeroes, "leads").calm, true);
is("0 new alerts / 0 tasks: no lines", byKey(zeroes, "inbox").lines.length, 0);
is("0 accounts under 6 h: hidden", byKey(zeroes, "money").lines.length, 0);
is("0 new clients / 0 dropped: hidden", byKey(zeroes, "clients").lines.length, 0);
is("0 site visits: hidden", byKey(zeroes, "team").lines.filter((l) => /site visits/.test(l.text)).length, 0);
is("allItems drops count-0 rows", allItems({ fix_now: [item("a", "red", "inbox", 0, "x")], do_today: [item("b", "amber", "inbox", "₹0", "x")] }).length, 0);
is("allItems counts each kind once", allItems({ fix_now: [item("a", "red", "inbox", 1, "x"), item("a", "red", "inbox", 1, "x")], do_today: [] }).length, 1);

// ── "+ N more" ───────────────────────────────────────────────────────────────
console.log("\n\"+ N more\" beyond 4 lines");
const many = tileModel({ ...CALM, do_today: [
  item("cpl_over", "amber", "campaigns", 8, "campaigns"), item("no_lead_6h", "amber", "campaigns", 9, "campaigns"),
  item("behind_target", "amber", "campaigns", 15, "client-projects"), item("fatigue", "amber", "campaigns", 17, "creatives"),
  item("rejected", "amber", "campaigns", 18, "ads"), item("ending_soon", "amber", "campaigns", "20 + 4", "campaigns + clients"),
] }, "admin");
const mc = byKey(many, "campaigns");
is("the big is the first item", mc.big.value + " " + mc.big.label, "8 campaigns over 1.5× ideal CPL");
is("at most 4 lines", mc.lines.length, 4);
// 5 remaining items + top performers + need attention + launched today = 8 lines, 4 shown
is("+ N more counts the rest", mc.more, 4);
is("+ N more opens the section", mc.moreLink, "/campaigns");
const inboxMany = tileModel({ ...CALM, do_today: [
  item("ai_actions", "amber", "inbox", 14, "actions"), item("wrong_names", "amber", "inbox", 22, "campaigns"),
  item("budget_requests_waiting", "amber", "inbox", 2, "requests"), item("bank_transfers", "amber", "inbox", 245000, "₹ total"),
  item("losing_money", "amber", "inbox", 7, "₹ spent today", { ids: [1, 2, 3, 4, 5, 6, 7] }), item("budget_guard", "amber", "inbox", 6, "to decide"),
  item("accounts_empty", "amber", "inbox", 3000, "₹ to pay now", { ids: [1, 2, 3] }),
] }, "admin");
is("the tall Inbox shows up to 8 lines", byKey(inboxMany, "inbox").lines.length, 8);
is("…then + N more", byKey(inboxMany, "inbox").more, 1);

// ── banner ───────────────────────────────────────────────────────────────────
console.log("\nThe red banner");
const b = bannerLines(ADMIN, "Alok");
is("one line per banner item", b.lines.length, 2);
is("lead gap text", b.lines[0].title, "48 Meta leads haven't reached the CRM today.");
is("lead gap why keeps the intake-silent sentence and who was told", b.lines[0].why, "Himanshu Gupta is missing 31 leads since 07:00; 3 clients affected · no new lead for 47 min. Sonu and Rahul told at 10:12.");
is("lead gap button", b.lines[0].button, "Open lead check ›");
is("lead gap opens Lead check", b.lines[0].link, "/leads/lead-check");
is("delivery text", b.lines[1].title, "12 leads not delivered to client CRMs.");
is("delivery button", b.lines[1].button, "Fix delivery ›");
is("no + N more at 2", b.more, 0);
const leadLines = leads.lines.map((l) => `${l.key}:${l.tone}`).join(",");
check("a banner item is plain in its tile (not red twice)", leads.lines.find((l) => l.key === "delivery")?.tone === "plain", leadLines);
check("a non-banner item keeps its colour", leads.lines.find((l) => l.key === "hot_waiting")?.tone === "amber", leadLines);
is("the tile still counts the banner item (red tile)", leads.tint, true);
const five = { ...ADMIN, fix_now: [
  ...ADMIN.fix_now,
  item("intake_silent", "red", "leads", 47, "min", { banner: true, title: "No new lead for 47 min.", link: "/leads/intake?section=deliveries", why: "6 campaigns are spending today" }),
  item("accounts_disabled", "red", "setup", 1, "accounts", { banner: true, link: "/setup?account=9" }),
  item("pages_disconnected", "red", "setup", 2, "Pages", { banner: true, link: "/setup?page=4" }),
] };
const b5 = bannerLines(five);
is("the banner caps at 3", b5.lines.length, BANNER_MAX);
is("…with + N more", b5.more, 2);
const b3 = bannerLines({ ...five, fix_now: five.fix_now.slice(2) });
is("intake silent uses its title", b3.lines[0].title, "No new lead for 47 min.");
is("intake silent button", b3.lines[0].button, "Check intake ›");
is("ad account disabled text", b3.lines[1].title, "1 ad account disabled by Meta.");
is("Pages disconnected text", b3.lines[2].title, "2 Pages not connected to the lead gate.");
is("Pages button", b3.lines[2].button, "Fix ›");
is("a setup item sits in no tile (banner only)", tileModel(five, "admin").every((t) => !t.lines.some((l) => l.key === "pages_disconnected")), true);
is("needs_you is the server's, plus the Clients tile's derived amber", needsYou(five), 8);
is("needs_you is the server's when Clients is calm", needsYou({ ...five, tiles: CALM.tiles }), 7);
is("needs_you without the server's count: red + amber kinds once", needsYou({ ...five, needs_you: undefined, tiles: CALM.tiles }), 10);
is("told sentence, one person", notifiedSentence([{ name: "Sonu", at: AT }]), "Sonu told at 10:12.");
is("told sentence, three people", notifiedSentence([{ name: "A", at: AT }, { name: "B", at: AT }, { name: "C", at: AT }]), "A, B and C told at 10:12.");
is("told sentence, the viewer", notifiedSentence([{ name: "Sonu Kumar", at: AT }], "Sonu"), "You were told at 10:12.");
is("told sentence, nobody", notifiedSentence([]), "");

// ── the CM view ──────────────────────────────────────────────────────────────
console.log("\nThe campaign manager's board");
const cmTiles = tileModel(CM, "campaign_manager");
is("still seven tiles", cmTiles.length, 7);
is("the last tile is \"My clients' sales teams\"", byKey(cmTiles, "team").label, "My clients' sales teams");
is("…opening Speed to lead", byKey(cmTiles, "team").link, "/leads/speed-to-lead");
is("…with site visits today, not CMs online", byKey(cmTiles, "team").lines.map((l) => l.text).join("|"), "site visits this week|site visits today");
is("no Setup strip for a CM (server sends none)", setupModel(CM), null);
is("no team tile named Team", cmTiles.some((t) => t.label === "Team"), false);
is("Budget Guard line: admin decides", lineText(byKey(cmTiles, "inbox"), "budget_guard"), "2 stopped by guard, admin decides");
is("Money label: your clients", byKey(cmTiles, "money").big.label, "held for your clients");
is("Clients label: your clients", byKey(cmTiles, "clients").big.label, "your clients");
is("no_ideal_cpl is an amber item in Automation", byKey(cmTiles, "automation").big.value + " " + byKey(cmTiles, "automation").big.label + "|" + byKey(cmTiles, "automation").dot, "38 projects with no ideal CPL|amber");
is("…and the bar still shows", byKey(cmTiles, "automation").lines.find((l) => l.bar)?.count, "0 of 38");
is("CM banner: own clients' lead gap", bannerLines(CM, "Sonu").lines[0].why, "why lead_gap. You were told at 10:12.");
is("CM eyebrow", eyebrow(CM, "campaign_manager", new Date(2026, 11, 14, 10, 30)), "MONDAY 14 DEC · 10:30 AM · YOUR 12 CLIENTS");

// ── "Not available yet" ──────────────────────────────────────────────────────
console.log("\nNot available yet");
const na = tileModel(NULLS, "admin");
is("Campaigns big", byKey(na, "campaigns").big.value, NOT_AVAILABLE);
is("Money big", byKey(na, "money").big.value, NOT_AVAILABLE);
is("Team big", byKey(na, "team").big.value, NOT_AVAILABLE);
is("Automation: saved overnight is named as missing", byKey(na, "automation").notAvailable.includes("Saved overnight"), true);
is("Automation falls back to paused count", byKey(na, "automation").big.label, "paused in 24 h");
is("Clients: health is missing", byKey(na, "clients").sub, `Health · ${NOT_AVAILABLE}`);
is("Inbox: alerts and tasks missing", byKey(na, "inbox").lines.map((l) => l.tone).join(","), "na,na");
is("Inbox: alerts line says so", byKey(na, "inbox").lines[0].text, `New alerts · ${NOT_AVAILABLE}`);
is("Team: site visits and CMs online missing", byKey(na, "team").lines.filter((l) => l.tone === "na").length, 2);
is("Campaigns: launched today missing", byKey(na, "campaigns").lines.some((l) => l.text === `Launched today · ${NOT_AVAILABLE}`), true);
check("every tile is still shown, calm", na.length === 7 && na.every((t) => t.calm));
const noTiles = tileModel({ ...NULLS, tiles: undefined }, "admin");
check("an old server without `tiles`: tiles still render", noTiles.length === 7 && byKey(noTiles, "campaigns").big.value === NOT_AVAILABLE);
is("Leads without tiles reads today.leads", byKey(tileModel({ ...NULLS, tiles: undefined, today: { leads: 5 } }, "admin"), "leads").big.value, "5");

// ── headline, eyebrow, strip, setup ──────────────────────────────────────────
console.log("\nHeadline and strip");
is("7 things", headline("Alok", 7).text, "Good morning, Alok. 7 things need you today.");
is("the strong part", headline("Alok", 7).strong, "7 things");
is("1 thing", headline("Alok", 1).text, "Good morning, Alok. 1 thing needs you today.");
is("nothing", headline("Alok", 0).text, "Good morning, Alok. Nothing needs you today.");
is("no strong part at 0", headline("Alok", 0).strong, "");
is("no name", headline("", 2).text, "Good morning. 2 things need you today.");
is("afternoon", headline("Sonu", 4, "Good afternoon").text, "Good afternoon, Sonu. 4 things need you today.");
is("admin eyebrow", eyebrow(ADMIN, "admin", new Date(2026, 11, 14, 10, 30)), "MONDAY 14 DEC · 10:30 AM · ALL CLIENTS");
is("eyebrow without scope", eyebrow({}, "campaign_manager", new Date(2026, 11, 14, 10, 30)), "MONDAY 14 DEC · 10:30 AM · YOUR CLIENTS");
const cells = stripCells(ADMIN.today, new Date(2026, 11, 15));
is("four cells", cells.length, 4);
is("labels as in the mock", cells.map((c) => c.label).join("|"), "Spend today|Leads today|Average CPL|Live campaigns");
is("spend", cells[0].value + " " + cells[0].sub, "₹4.82L ▲ 6% vs last Tue");
is("leads", cells[1].value + " " + cells[1].sub, "1,246 31% qualified");
is("CPL", cells[2].value + " " + cells[2].sub, "₹387 71% within ideal");
is("live", cells[3].value + " " + cells[3].sub, "612 138 clients");
is("spend down is red", stripCells(CM.today).find((c) => c.key === "spend").tone, "red");
is("missing spend is a dash", stripCells({}).find((c) => c.key === "spend").value, "—");
is("1 client, singular", stripCells({ clients: 1 })[3].sub, "1 client");
const su = setupModel(ADMIN);
is("Meta sync ✓ and minutes ago", su.sync.ok + " " + su.sync.text, "true Meta sync 4 min ago");
is("tokens ✓", su.tokens.ok + " " + su.tokens.text, "true Ad account tokens OK");
is("pages: amber when not all", su.pages.tone + " " + su.pages.text, "amber Direct lead gate: 0 of 186 Pages connected");
is("Setup ›", su.link, "/setup");
const su2 = setupModel(CALM);
is("stale sync is ✗", su2.sync.ok, false);
is("expired tokens are ✗", su2.tokens.ok + " " + su2.tokens.text, "false Ad account tokens expired");
is("all pages: green", su2.pages.tone, "green");

// ── the screen and the switch (source greps) ─────────────────────────────────
console.log("\nThe screen (source)");
const jsx = read("src/pages/home/HomeBoard.jsx");
const app = read("src/App.jsx");
const pkg = read("package.json");
const colours = read("scripts/verify-colours.mjs");
check("4 columns at ≥ 1280 px", /xl:grid-cols-4/.test(jsx));
check("2 columns below", /md:grid-cols-2/.test(jsx));
check("1 column on a phone", /grid-cols-1/.test(jsx));
check("the Inbox tile spans 2 rows", /md:row-span-2/.test(jsx));
check("the big number is 34 px, weight 800", /text-\[34px\][^"]*font-extrabold/.test(jsx));
check("a red tile uses the brand tint and hairline", /bg-brand-crimson-tint border-brand-crimson-pale/.test(jsx));
check("…with a dark variant", /dark:bg-\[#1c1420\]/.test(jsx));
check("the headline count is crimson", /text-brand-crimson dark:text-brand-crimson-light/.test(jsx));
check("tile header row is one link", /<A href=\{t\(\)\.link\}/.test(jsx));
check("\"All clear\" is drawn for calm tiles", /t\(\)\.calm/.test(jsx) && /ALL_CLEAR/.test(jsx));
check("the period chip says it is display-only", /title="The numbers strip shows today\./.test(jsx));
check("the All CMs select is admin only", /isAdmin && cms\(\)\.length/.test(jsx));
check("60 s refresh while visible", /REFRESH_MS = 60_000/.test(jsx) && /visibilitychange/.test(jsx));
check("Project ledger › at the bottom", /Project ledger ›/.test(jsx) && /LEDGER_LINK/.test(jsx));
check("ideal-CPL bar falls back to /cpl-rules without CPL setup", /canUseCplSetup\(\) \? l\(\)\.link : "\/cpl-rules"/.test(jsx));
check("no raw brand hex in arbitrary classes", !/-\[#(990010|7e1522|e4566a|f3cbd1|fbe9ea|141826|5d6478|8f96ad|e3e5ee|15966a|b07a14|e9ae5c)\]/i.test(jsx));
check("no orange", !/orange|#e8571c|#f97316/i.test(jsx) && !/orange/i.test(read("src/pages/home/homeBoard.js")));
check("no Solid import in the pure module", !/solid-js/.test(read("src/pages/home/homeBoard.js")));
check("text is 14 px or larger (except the 11.5 px eyebrow)", !/text-\[1[0-3](\.\d)?px\]|text-xs\b/.test(jsx.replace(/text-\[11\.5px\]/g, "")));
check("App.jsx switches on layout === \"board\"", /layout === "board"/.test(app) && /<HomeBoard/.test(app) && /<HomeBrief/.test(app));
check("App.jsx keeps withFallback with the ledger behind", /withFallback\(HomeLayout, ProjectLedger, \(\) => fetchHomeBrief\(\), "home-brief"\)/.test(app));
check("HomeBrief.jsx is untouched by the board", !/HomeBoard|homeBoard/.test(read("src/pages/home/HomeBrief.jsx")));
check("verify chain runs this script", /verify:home-board/.test(pkg) && /&& npm run verify:home-board/.test(pkg));
check("verify-colours checks both board files", /src\/pages\/home\/HomeBoard\.jsx/.test(colours) && /src\/pages\/home\/homeBoard\.js/.test(colours));

console.log(`\n${passes} passed, ${failures} failed.`);
console.log(failures ? `${failures} check(s) FAILED.` : "All Home board checks passed.");
process.exit(failures ? 1 : 0);
