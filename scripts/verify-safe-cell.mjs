// Checks the spreadsheet-cell rule (security review SEC-24, Dec 2026).
// Run: node scripts/verify-safe-cell.mjs (part of npm run verify).
//
// Excel, LibreOffice and Google Sheets read a cell whose text starts with =, +, -, @,
// a tab or a carriage return as a formula. src/utils/safeCell.js puts an apostrophe
// in front of such text: the backend's rule from apps/common/exports.py. This checks
//   1. the helper itself, value by value;
//   2. the two export builders that are plain modules, by running them on made-up
//      rows (creative scorecard CSV, online payments CSV);
//   3. every export the browser builds, by reading src/: each file imports the
//      helper and puts its rows through it, every aoa_to_sheet() gets its rows
//      through safeRow, every CSV quoting rule also quotes a carriage return, and
//      a new CSV or XLSX export anywhere in src/ fails here until it does the same.
// The pages are .jsx, which plain Node cannot import, so they are read, not run.
// Made-up values only. No network.

import "./vite-env-shim.mjs";
import { registerHooks } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// Vite resolves extensionless relative imports ("../api/api"); Node does not. The
// same resolve hook scripts/verify-online-pay.mjs uses.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) {
        return nextResolve(specifier + ".js", context);
      }
      throw err;
    }
  },
});
// hdfcPay.js imports api.js, which reads these at load time. Nothing is called.
const noopStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };
globalThis.localStorage ??= noopStorage;
globalThis.sessionStorage ??= noopStorage;
globalThis.window ??= {
  location: { origin: "https://site.invalid", search: "" },
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => {},
};
globalThis.atob ??= (b) => Buffer.from(b, "base64").toString("binary");

const { DANGEROUS_PREFIXES, safeCell, safeRow } = await import("../src/utils/safeCell.js");
const { scorecardCsv } = await import("../src/utils/scorecard.js");
const { reportRowToCsv, buildReportCsv, REPORT_CSV_COLUMNS } = await import("../src/services/hdfcPay.js");

let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  " + extra}`);
  if (!cond) failures++;
};
const is = (name, got, want) =>
  check(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// ── 1. The helper ────────────────────────────────────────────────────────────
console.log("\nsafeCell: the same rule as the backend's safe_cell");
check("the six prefixes are the backend's: = + - @ tab carriage-return",
  JSON.stringify(DANGEROUS_PREFIXES) === JSON.stringify(["=", "+", "-", "@", "\t", "\r"]),
  JSON.stringify(DANGEROUS_PREFIXES));
is("= gets an apostrophe", safeCell('=HYPERLINK("https://example.invalid","open")'), `'=HYPERLINK("https://example.invalid","open")`);
is("+ gets an apostrophe", safeCell("+1+2"), "'+1+2");
is("- gets an apostrophe", safeCell("-2+3+cmd|' /C calc'!A0"), "'-2+3+cmd|' /C calc'!A0");
is("@ gets an apostrophe", safeCell("@SUM(1,2)"), "'@SUM(1,2)");
is("a leading tab gets an apostrophe", safeCell("\t=1+1"), "'\t=1+1");
is("a leading carriage return gets an apostrophe", safeCell("\r=1+1"), "'\r=1+1");
is("a plain name is unchanged", safeCell("Sunrise Heights"), "Sunrise Heights");
is("= later in the text is unchanged", safeCell("Plot A=12"), "Plot A=12");
is("a leading space is unchanged (the backend's rule)", safeCell(" =1"), " =1");
is("an empty string is unchanged", safeCell(""), "");
is("a number is unchanged", safeCell(1250), 1250);
is("a NEGATIVE number stays a number", safeCell(-500), -500);
is("zero stays zero", safeCell(0), 0);
is("null stays null", safeCell(null), null);
is("undefined stays undefined", safeCell(undefined), undefined);
is("a boolean is unchanged", safeCell(true), true);
{
  const row = ["=1+1", 42, null, "Green Acres", "-7"];
  const out = safeRow(row);
  check("safeRow: each cell by the same rule",
    JSON.stringify(out) === JSON.stringify(["'=1+1", 42, null, "Green Acres", "'-7"]), JSON.stringify(out));
  check("safeRow: the row passed in is left as it was", row[0] === "=1+1");
  check("safeRow works as .map(safeRow) over a whole sheet",
    JSON.stringify([["=a"], [], ["b", -1]].map(safeRow)) === JSON.stringify([["'=a"], [], ["b", -1]]));
}

// ── 2. The export builders that are plain modules ───────────────────────────
console.log("\nCreative scorecard CSV (src/utils/scorecard.js)");
{
  const csv = scorecardCsv([{
    code: "C-101", title: '=HYPERLINK("https://example.invalid","x")', kind: "video",
    client: "@Demo Builders", project: "-Lakeview", spend: 1200, clicks: -3, leads: 0,
  }], "creative");
  const row = csv.split("\r\n")[1] ?? "";
  check("a title that is a formula is written as text, quoted",
    row.includes(`"'=HYPERLINK(""https://example.invalid"",""x"")"`), row);
  check("@ and - names get the apostrophe", row.includes(",'@Demo Builders,") && row.includes(",'-Lakeview,"), row);
  check("numbers are written as numbers", row.includes(",1200,") && row.includes(",-3,"), row);
  check("a plain code is unchanged", row.startsWith("C-101,"), row);
}

console.log("\nOnline payments CSV (src/services/hdfcPay.js)");
{
  const col = (name) => REPORT_CSV_COLUMNS.indexOf(name);
  const cells = reportRowToCsv({
    order_id: "-ORD-9", client: "=1+2", bank_ref: "@REF", method: "+UPI",
    paid_on: "2026-11-18T10:05:00Z", amount_paid: "5900.00", tds_amount: "0.00", credited: "5900.00",
    status_label: "Charged",
  });
  is("client: a formula is text", cells[col("Client")], "'=1+2");
  is("order id", cells[col("Order ID")], "'-ORD-9");
  is("bank ref", cells[col("Bank ref")], "'@REF");
  is("method", cells[col("Method")], "'+UPI");
  is("status is unchanged", cells[col("Status")], "Charged");
  is("an amount stays a plain number", cells[col("Amount received")], "5900");
  is("a zero amount stays 0", cells[col("TDS")], "0");
  const line = buildReportCsv([{ order_id: "A", client: "Acme\r=1+2" }]).split("\r\n").slice(1).join("\r\n");
  check("a carriage return inside a name is quoted, so no new row starts at =", line.includes('"Acme\r=1+2"'), JSON.stringify(line));
}

// ── 3. Every export the browser builds ──────────────────────────────────────
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SRC = join(ROOT, "src");
const rel = (f) => relative(ROOT, f).split("\\").join("/");
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : /\.(jsx?|mjs)$/.test(e.name) ? [join(dir, e.name)] : []);
const sources = new Map(walk(SRC).map((f) => [rel(f), readFileSync(f, "utf8").replace(/\r\n/g, "\n")]));

// The text inside the call's parentheses; `open` is the index of "(".
const callArgs = (text, open) => {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      for (i++; i < text.length && text[i] !== ch; i++) if (text[i] === "\\") i++;
    } else if (ch === "(") depth++;
    else if (ch === ")" && --depth === 0) return text.slice(open + 1, i);
  }
  return "";
};
const IMPORTS_HELPER = /import\s*\{[^}]*\bsafe(Cell|Row)\b[^}]*\}\s*from\s*["'][./]+(utils\/)?safeCell(\.js)?["']/;

// Each export, what it is, and the code that must be there.
const EXPORTS = [
  ["src/pages/budget/AllowedBudget.jsx", "Allowed Budget CSV and Excel", ["safeRow(rowValues(r))", ".map(safeRow)"]],
  ["src/pages/CMDailyReport.jsx", "CM daily report CSV and Excel", ["safeRow(exportRow(r))", "safeRow(exportTotalsRow())", ".map(safeRow)"]],
  ["src/pages/DailyReports.jsx", "daily report CSV and Excel", ["safeRow(exportRow(r))", "safeRow(exportTotalsRow())", ".map(safeRow)"]],
  ["src/pages/control/ControlChangeList.jsx", "data console CSV of the selected rows", ["safeCell(t)"]],
  ["src/pages/funding/AccountFunding.jsx", "account funding Excel", [".map(safeRow)"]],
  ["src/services/hdfcPay.js", "online payments CSV", ["safeCell(row?.client"]],
  ["src/utils/scorecard.js", "creative scorecard CSV", ["safeCell(value)"]],
];
// A CSV the browser builds with no text from people in it.
const NO_PEOPLES_TEXT = {
  "src/services/leadGate.js": "the blank feedback template: fixed column names and one made-up example row",
};

console.log("\nEvery export file imports the helper and uses it");
for (const [file, what, needs] of EXPORTS) {
  const text = sources.get(file);
  if (!text) {
    check(`${file} exists (${what})`, false, "file not found: update EXPORTS in this script");
    continue;
  }
  check(`${file} imports safeCell/safeRow (${what})`, IMPORTS_HELPER.test(text));
  for (const n of needs) check(`${file} has ${n}`, text.includes(n));
}

console.log("\nNo export anywhere in src/ skips it");
let sheets = 0;
let csvFiles = 0;
for (const [file, text] of sources) {
  // Every SheetJS sheet built from rows gets them through safeRow.
  for (const m of text.matchAll(/\b(aoa_to_sheet|json_to_sheet|sheet_add_aoa|sheet_add_json|table_to_sheet)\s*\(/g)) {
    sheets++;
    const args = callArgs(text, m.index + m[0].length - 1);
    check(`${file}: ${m[1]}() gets its rows through safeRow`, /\bsafeRow\b/.test(args), args.replace(/\s+/g, " ").slice(0, 120));
  }
  // A file that writes a CSV file imports the helper.
  if (/text\/csv/.test(text) && file !== "src/services/hdfcPay.js") {
    csvFiles++;
    if (NO_PEOPLES_TEXT[file]) console.log(`  SKIP  ${file}: ${NO_PEOPLES_TEXT[file]}`);
    else check(`${file} writes a CSV and imports safeCell/safeRow`, IMPORTS_HELPER.test(text));
  }
  // downloadCsv() is handed only a CSV made by a builder checked above.
  for (const m of text.matchAll(/\bdownloadCsv\s*\(/g)) {
    const args = callArgs(text, m.index + m[0].length - 1);
    check(`${file}: downloadCsv() gets a checked CSV (scorecardCsv or buildReportCsv)`,
      /\b(scorecardCsv|buildReportCsv)\s*\(/.test(args), args.replace(/\s+/g, " ").slice(0, 120));
  }
}
check("found the Excel exports (4 files build sheets)", sheets >= 4, `found ${sheets}`);
check("found the CSV exports", csvFiles >= 4, `found ${csvFiles}`);

console.log("\nEvery CSV quoting rule also quotes a carriage return");
for (const [file] of EXPORTS) {
  const text = sources.get(file) ?? "";
  for (const m of text.matchAll(/\/\[",\\n[^\]]*\]\//g)) {
    check(`${file}: ${m[0]} quotes \\r`, m[0].includes("\\r"));
  }
}

console.log(
  failures === 0
    ? "\nAll safe-cell checks passed."
    : `\n${failures} safe-cell check(s) FAILED.`,
);
process.exit(failures === 0 ? 0 : 1);
