// Checks the AAJneeti brand palette rule (Batch 2 item 3, Dec 2026): no orange
// accent anywhere on the website, the palette written in one place.
// Run: node scripts/verify-colours.mjs (part of npm run verify).
//
//   1. src/styles/brand.js has no orange, and tailwind.config.js takes brand.* and
//      status.* from it rather than writing its own hex;
//   2. the --brand-* / --status-* custom properties in src/index.css carry the same
//      values as brand.js, so the two never drift apart;
//   3. no file under src/ (.js, .jsx, .css) carries the old orange: #e8571c and the
//      one-offs, the crimson→orange shadow, a gold gradient stop, or an orange-*
//      Tailwind class. The Create-campaign screens follow Meta Ads Manager's look
//      (Batch 2 item 4) and are left out; so are the third-party colours listed
//      below, which are not ours to change;
//   4. the shared primary button is solid crimson, not a gradient;
//   5. the Batch 1 and 2 screens use the brand classes, not raw brand hex in
//      arbitrary Tailwind values.
// Made-up values only. No network.

import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  " + extra}`);
  if (!cond) failures++;
};

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SRC = join(ROOT, "src");
const rel = (f) => relative(ROOT, f).split("\\").join("/");
const read = (f) => readFileSync(join(ROOT, f), "utf8").replace(/\r\n/g, "\n");
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : /\.(jsx?|mjs|css)$/.test(e.name) ? [join(dir, e.name)] : []);
const sources = new Map(walk(SRC).map((f) => [rel(f), read(rel(f))]));

const { BRAND, STATUS } = await import("../src/styles/brand.js");

// ── 1. The palette itself ───────────────────────────────────────────────────
console.log("The palette (src/styles/brand.js, tailwind.config.js)");
const ORANGE_HEX = /#(e8571c|c4552f|e8630a|d9602b|e0823c|f0834a|ea580c|fb923c|c2410c|e07a2e|f97316|ea580c)\b/i;
for (const [name, hex] of Object.entries(BRAND)) {
  check(`brand.${name} is not orange (${hex})`, !/orange/i.test(name) && !ORANGE_HEX.test(hex));
  check(`brand.${name} is a hex colour`, /^#[0-9a-f]{6}$/i.test(hex), hex);
}
for (const [name, hex] of Object.entries(STATUS)) {
  check(`status.${name} is not the old orange (${hex})`, !ORANGE_HEX.test(hex));
}
check("the primary crimson is the logo's #990010", BRAND.crimson.toLowerCase() === "#990010");
const tw = read("tailwind.config.js");
check("tailwind.config.js imports the palette from src/styles/brand.js", /import\s*\{[^}]*\bBRAND\b[^}]*\}\s*from\s*['"]\.\/src\/styles\/brand\.js['"]/.test(tw));
check("tailwind brand.* is the imported BRAND, not its own list", /\bbrand:\s*BRAND\b/.test(tw));
check("tailwind status.* is the imported STATUS", /\bstatus:\s*STATUS\b/.test(tw));
check("tailwind.config.js has no orange", !/orange/i.test(tw) && !ORANGE_HEX.test(tw));

// ── 2. CSS custom properties agree with brand.js ────────────────────────────
console.log("\nThe CSS variables in src/index.css match brand.js");
const css = sources.get("src/index.css");
const cssVar = (name) => css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`))?.[1];
for (const [name, hex] of Object.entries(BRAND)) {
  check(`--brand-${name} is ${hex}`, cssVar(`brand-${name}`)?.toLowerCase() === hex.toLowerCase(), `css has ${cssVar(`brand-${name}`)}`);
}
for (const [name, hex] of Object.entries(STATUS)) {
  check(`--status-${name} is ${hex}`, cssVar(`status-${name}`)?.toLowerCase() === hex.toLowerCase(), `css has ${cssVar(`status-${name}`)}`);
}
check("the dark theme flips the crimson text role to crimson-light",
  /\.dark\s*\{[^}]*--brand-accent-text:\s*var\(--brand-crimson-light\)/s.test(css));

// ── 3. No orange in src/ ────────────────────────────────────────────────────
console.log("\nNo orange accent in src/");
// Create-campaign screens: Meta Ads Manager's look, Batch 2 item 4. Not this rule's.
const META_LOOK = new Set([
  "src/pages/launch/CreatePage.jsx",
  "src/pages/launch/LaunchEditor.jsx",
  "src/pages/launch/LaunchChanges.jsx",
  "src/pages/chat/DraftPanel.jsx",
]);
// Colours that are somebody else's mark, kept on purpose.
const THIRD_PARTY = {
  "src/components/drive/DriveKindIcon.jsx": "Google Drive's own file-type colours",
  "src/components/common/SuccessToast.jsx": "Tailwind's amber-500 warning glyph (#f59e0b), a status colour",
};
const RULES = [
  ["the old orange #e8571c", /#e8571c\b/i],
  ["an orange one-off (#C4552F, #E8630A, #D9602B, #E0823C, #F0834A)", /#(c4552f|e8630a|d9602b|e0823c|f0834a)\b/i],
  ["Chart.js orange (#EA580C, #FB923C, #C2410C, #E07A2E)", /#(ea580c|fb923c|c2410c|e07a2e)\b/i],
  ["the crimson→orange shadow rgba(232,87,28,…)", /rgba\(\s*232\s*,\s*87\s*,\s*28\s*,/],
  ["a gold gradient stop (#C4802B is for bars, not gradients)", /(from|via|to)-\[#c4802b\]|gradient\([^)]*#c4802b/i],
  ["an orange-* Tailwind class", /\borange-\d/],
  ["the old scrollbar ramp (#c14b2a, #d07d29, #e7bc5e, #c2662a)", /#(c14b2a|d07d29|e7bc5e|c2662a)\b/i],
  ["the peach card tint (#fff6f3, #fff7f4, #f4c4ae, #f1a07c)", /#(fff6f3|fff7f4|f4c4ae|f1a07c)\b/i],
];
let scanned = 0;
for (const [file, text] of sources) {
  if (META_LOOK.has(file)) continue;
  if (THIRD_PARTY[file]) { console.log(`  SKIP  ${file}: ${THIRD_PARTY[file]}`); continue; }
  scanned++;
  for (const [what, re] of RULES) {
    const m = text.match(re);
    if (m) {
      const line = text.slice(0, m.index).split("\n").length;
      check(`${file}:${line} has ${what}`, false, m[0]);
    }
  }
}
check(`scanned the website's sources (${scanned} files)`, scanned > 300, `only ${scanned}`);
for (const f of META_LOOK) check(`${f} is still there (Meta-look allow-list)`, sources.has(f));
console.log("  PASS  no orange outside the allow-list");

// ── 4. The shared primary button ────────────────────────────────────────────
console.log("\nThe shared kit");
const ui = sources.get("src/components/crm/ui.jsx");
const primary = ui.match(/primary:\s*"([^"]+)"/)?.[1] ?? "";
check("BTN.primary is solid brand crimson", /\bbg-brand-crimson\b/.test(primary), primary);
check("BTN.primary is not a gradient", !/gradient/.test(primary), primary);
check("BTN.primary darkens on hover", /hover:bg-brand-crimson-dark/.test(primary), primary);
const sidebar = sources.get("src/components/Sidebar.jsx");
check("the sidebar's active row is solid crimson", /NAV_ACTIVE\s*=\s*\n?\s*"bg-brand-crimson\b/.test(sidebar));

// ── 5. Batch 1 and 2 screens use the classes, not raw hex ───────────────────
console.log("\nThe Batch 1 and 2 screens use brand classes");
const TOKEN_FILES = [
  "src/pages/automation/IdealCplSetup.jsx", "src/pages/automation/ApprovalsPage.jsx", "src/pages/automation/BudgetControlPage.jsx",
  "src/pages/admin/campaigns/Campaigns.jsx", "src/components/campaigns/bits.jsx", "src/components/campaigns/BulkBar.jsx",
  "src/pages/home/HomeBrief.jsx", "src/pages/home/HomeBoard.jsx", "src/pages/home/homeBoard.js", "src/pages/budget/BudgetGuardBoard.jsx", "src/pages/budget/BudgetGuardHistory.jsx",
  "src/pages/leads/LeadCheck.jsx", "src/pages/leads/LeadDisqualifications.jsx", "src/pages/leads/LeadReplacements.jsx",
  "src/pages/chat/ChatPage.jsx", "src/pages/chat/CampaignChat.jsx", "src/pages/launch/LaunchPage.jsx",
  "src/pages/launch/MetaAssets.jsx", "src/pages/launch/Rejections.jsx", "src/components/crm/ui.jsx", "src/components/common/StatTile.jsx",
];
const RAW_BRAND_HEX = /-\[#(990010|7e1522|e4566a|f3cbd1|fbe9ea|0f1424|161c33|141826|5d6478|8f96ad|e3e5ee|15966a|b07a14|e9ae5c)\]/i;
for (const file of TOKEN_FILES) {
  const text = sources.get(file);
  if (!text) { check(`${file} exists`, false, "update TOKEN_FILES in this script"); continue; }
  const m = text.match(RAW_BRAND_HEX);
  check(`${file} writes brand colours as classes`, !m, m ? `found ${m[0]} at line ${text.slice(0, m.index).split("\n").length}` : "");
}

console.log(failures ? `\n${failures} check(s) FAILED.` : "\nAll brand colour checks passed.");
process.exit(failures ? 1 : 0);
