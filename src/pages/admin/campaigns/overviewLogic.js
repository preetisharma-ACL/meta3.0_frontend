// The decisions of the Campaigns dashboard and its drill-down that can be checked without a
// browser: what a click on a summary box does in each view, which boxes show as "on", and the
// lines the drill-down's table prints. scripts/verify-campaigns-list.mjs runs against this
// file, so it imports nothing.

const LIST_VIEWS = ["client", "project"];
const flip = (on, value) => (on ? undefined : value);

// The eight summary boxes, left to right.
export const BOXES = ["running", "clients", "projects", "spend", "leads", "cpl", "attention", "no_ideal"];

// "Click any box to filter the list below." The URL change a click on a box makes, for the view
// it is clicked in (client | project | manager | all), or null when the click would change
// nothing — that box is then not shown as clickable.
//
//   Running        only running campaigns (a second click shows paused ones again)
//   Clients        opens By client;  Projects opens By project
//   Spend, Leads, Average CPL   there is nothing to filter by, so they sort the list by it
//   Need attention only the rows that need a look (a second click shows all)
//   No ideal CPL   only the rows with no ideal CPL set (a second click shows all)
//
// The By campaign manager view has no list of its own to filter, so a box there opens By client
// with the filter on. The All campaigns tab keeps its own URL names (lstatus, lsort, lpage).
export function boxPatch(box, view, sp = {}) {
  const list = LIST_VIEWS.includes(view);
  const all = view === "all";
  const sortBy = (key) => {
    if (all) {
      return (sp.lsort || "spend") === key ? null
        : { lsort: key === "spend" ? undefined : key, lpage: undefined };
    }
    if (list) return sp.sort === key ? null : { sort: key };
    return { view: undefined, sort: key };
  };
  switch (box) {
    case "running":
      if (all) return { lstatus: flip(sp.lstatus === "active", "active"), lpage: undefined };
      if (list) return { status: flip(sp.status === "running", "running") };
      return { view: undefined, status: "running" };
    case "clients":
      return view === "client" ? null : { view: undefined };
    case "projects":
      return view === "project" ? null : { view: "project" };
    case "spend":
    case "leads":
    case "cpl":
      return sortBy(box);
    case "attention":
      if (all) return { attention: flip(sp.attention === "1", "1"), lpage: undefined };
      if (list) return { attention: flip(sp.attention === "1", "1") };
      return { view: undefined, attention: "1" };
    case "no_ideal":
      // The box counts client-projects, and By project has one row for each of them.
      if (list) return { no_ideal: flip(sp.no_ideal === "1", "1") };
      return { view: "project", no_ideal: "1" };
    default:
      return null;
  }
}

// Whether a box is a filter that is on now. Only the three filters light up; a sort shows in the
// sort chips or the column's arrow instead.
export function boxOn(box, view, sp = {}) {
  const list = LIST_VIEWS.includes(view);
  if (box === "running") return view === "all" ? sp.lstatus === "active" : list && sp.status === "running";
  if (box === "attention") return (list || view === "all") && sp.attention === "1";
  if (box === "no_ideal") return list && sp.no_ideal === "1";
  return false;
}

const n = (x) => Number(x ?? 0).toLocaleString("en-IN");

// "74 clients", "1 project".
export const plural = (count, word) => `${n(count)} ${word}${Number(count) === 1 ? "" : "s"}`;

// The drill-down table's title, after the project's name: "11 campaigns" and
// "(9 running, 2 paused)". `counts` is the endpoint's meta.counts and covers the whole project,
// not the rows loaded so far.
export function tableTitle(counts) {
  if (!counts) return { total: "", split: "" };
  return {
    total: plural(counts.campaigns, "campaign"),
    split: `(${n(counts.running)} running, ${n(counts.paused)} paused)`,
  };
}

// The title's counts with the pauses and resumes just made on this screen applied, so the title
// never disagrees with the rows under it while the server's figures are being read again.
// `patches` is { campaignId: { status } }; a campaign that has moved to another client is in the
// list as a record and is not counted.
export function countsAfter(counts, rows = [], patches = {}) {
  if (!counts) return null;
  let running = counts.running;
  rows.forEach((r) => {
    const now = patches[r.id]?.status;
    if (!now || r.moved_away || now === r.status) return;
    running += (now === "active" ? 1 : 0) - (r.status === "active" ? 1 : 0);
  });
  return { campaigns: counts.campaigns, running, paused: counts.campaigns - running };
}

// The line under a campaign's name in the drill-down: "ID 18679 · started 2 Dec", or
// "ID 18402 · paused 3 Dec by Automation". `day` turns a date into "2 Dec". Who paused it is
// named only when the server knows (a pause made here, by a person or by Automation); a
// campaign paused in Ads Manager says "paused 3 Dec" and no more.
export function campaignLine(row, day) {
  const parts = [`ID ${row.id}`];
  if (row.moved_away) {
    parts.push(`moved to ${row.moved_to ?? "another client"} — these are the days it ran here`);
  } else if (row.status !== "active" && row.paused_at) {
    parts.push(`paused ${day(row.paused_at)}${row.paused_by ? ` by ${row.paused_by}` : ""}`);
  } else if (row.start_date) {
    parts.push(`started ${day(row.start_date)}`);
  }
  return parts.join(" · ");
}
