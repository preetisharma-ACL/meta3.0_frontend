// Checks who wears the "Pilot" badge and what the Setup line says (Step 5, pilot clients).
// Run: node scripts/verify-pilot.mjs
//
// The server sends the list only to AAJneeti staff (GET /auth/me, `pilot`). With no list set,
// nothing is marked and no line shows, so the screens look exactly as before.
//
// Imports the real module; no copied logic.

import { readFileSync } from "node:fs";
import { pilotLine, pilotMatches, pilotOddEntries } from "../src/utils/pilot.js";

let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : " " + extra}`);
  if (!cond) failures++;
};
const is = (name, got, want) => check(name, got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// Two clients on the list: Client 12 (nomenclature 7, "Alpha Builders") and Client 57 (nomenclature 9, "Beta Homes").
const LIST = { restricted: true, ids: [12, 57], nomen_ids: [7, 9], names: ["Alpha Builders", "Beta Homes"], unknown: [], unreadable: [] };
const NO_LIST = { restricted: false, ids: [], nomen_ids: [], names: [], unknown: [], unreadable: [] };

console.log("\nNo list set: nothing is marked");
is("a client login (no pilot block) marks nobody", pilotMatches(null, { clientId: 12, name: "Alpha Builders" }), false);
is("an old session (undefined) marks nobody", pilotMatches(undefined, { clientId: 12 }), false);
is("no list on the server marks nobody", pilotMatches(NO_LIST, { clientId: 12, nomenId: 7, name: "Alpha Builders" }), false);
is("a block that only looks set is not set", pilotMatches({ ...LIST, restricted: "true" }, { clientId: 12 }), false);
is("no Setup line for a client login", pilotLine(null), null);
is("no Setup line while no list is set", pilotLine(NO_LIST), null);
is("no odd entries while no list is set", pilotOddEntries({ ...NO_LIST, unknown: [5] }).length, 0);

console.log("\nList set: the clients on it are marked, by any one of id, nomenclature id or name");
is("by client id", pilotMatches(LIST, { clientId: 12 }), true);
is("by client id given as text (from a URL or a select)", pilotMatches(LIST, { clientId: "57" }), true);
is("by nomenclature id", pilotMatches(LIST, { nomenId: 7 }), true);
is("by nomenclature id as text", pilotMatches(LIST, { nomenId: "9" }), true);
is("by name", pilotMatches(LIST, { name: "Beta Homes" }), true);
is("by name, other case and spaces", pilotMatches(LIST, { name: "  alpha builders " }), true);
is("a client not on the list is not marked", pilotMatches(LIST, { clientId: 13, nomenId: 8, name: "Gamma Realty" }), false);
is("a nomenclature id is not taken for a client id", pilotMatches(LIST, { clientId: 7 }), false);
is("a client id is not taken for a nomenclature id", pilotMatches(LIST, { nomenId: 12 }), false);
is("a row with nothing is not marked", pilotMatches(LIST, {}), false);
is("no row at all is not marked", pilotMatches(LIST), false);
is("an empty id is not marked", pilotMatches(LIST, { clientId: "", nomenId: null }), false);
is("a dash for a missing name is not marked", pilotMatches(LIST, { name: "—" }), false);
is("part of a name is not enough", pilotMatches(LIST, { name: "Alpha" }), false);
is("a wrong id with the right name is still marked (the name is the client)", pilotMatches(LIST, { clientId: 99, name: "Alpha Builders" }), true);

console.log("\nThe Setup line");
is("names the clients, in the words of the spec",
  pilotLine({ ...LIST, names: ["A", "B", "C"] }), "Pilot clients: A, B, C (set in server settings)");
is("two clients", pilotLine(LIST), "Pilot clients: Alpha Builders, Beta Homes (set in server settings)");
is("a list where no entry matches a client says none",
  pilotLine({ restricted: true, ids: [], nomen_ids: [], names: [], unknown: [404], unreadable: [] }),
  "Pilot clients: none (set in server settings)");
is("unknown ids and typing slips are named",
  pilotOddEntries({ ...LIST, unknown: [404], unreadable: ["12;57"] }).join(", "), "404, 12;57");
is("a clean list has no odd entries", pilotOddEntries(LIST).length, 0);

console.log("\nThe Setup pages carry the line, and nothing on it edits the list");
const hubs = readFileSync(new URL("../src/pages/hub/Hubs.jsx", import.meta.url), "utf8");
is("Setup > Rates and Setup > Names both show it", (hubs.match(/note=\{<PilotListLine \/>\}/g) || []).length, 2);
const line = readFileSync(new URL("../src/components/common/PilotListLine.jsx", import.meta.url), "utf8");
check("the line has no input, button or save", !/<input|<button|<select|onClick|api\(/.test(line));

console.log(failures ? `\n${failures} check(s) FAILED.` : "\nAll pilot checks passed.");
process.exit(failures ? 1 : 0);
