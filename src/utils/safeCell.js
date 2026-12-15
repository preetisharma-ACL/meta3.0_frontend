// Makes a spreadsheet cell safe to open (security review SEC-24, Dec 2026).
//
// Excel, LibreOffice and Google Sheets read a cell whose text begins with =, +, -,
// @, a tab or a carriage return as a formula, and a formula can call out to the
// network or, after one warning people learn to click away, run a command. Client,
// project and account names in our exports are typed by people, so somebody else
// chooses that text.
//
// The fix: an apostrophe in front of such text. The spreadsheet then shows the text
// and does not run it. This is the backend's rule, apps/common/exports.py
// (safe_cell / safe_row): keep the two the same.
//
// Only text changes. Numbers, null, undefined and booleans go through untouched, so
// number columns still add up (a negative NUMBER is not a formula).
//
// Use on every cell of a CSV or XLSX file the browser builds, before the CSV quoting.
// A CSV cell must also be quoted when it holds a carriage return or a line feed:
// otherwise the text after it starts a new row and a formula there runs.
// scripts/verify-safe-cell.mjs (npm run verify) checks this file and every export.

export const DANGEROUS_PREFIXES = ["=", "+", "-", "@", "\t", "\r"];

// The value unchanged unless a spreadsheet would read it as a formula.
export const safeCell = (value) =>
  typeof value === "string" && DANGEROUS_PREFIXES.includes(value.slice(0, 1)) ? "'" + value : value;

// safeCell on every value of one row.
export const safeRow = (values) => values.map((v) => safeCell(v));
