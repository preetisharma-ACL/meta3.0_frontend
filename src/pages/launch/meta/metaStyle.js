// Create new campaign screens: Meta Ads Manager look, Batch 2 item 4 (17 Dec 2026).
// Only these screens use these tokens. The rest of the app is AAJneeti colours.
// Allow-listed from the orange rule in scripts/verify-colours.mjs.

// ── Colours, from Ads Manager in English, Dec 2026 ────────────────────────────
export const META = {
  blue: "#0866ff",        // primary buttons and links
  "blue-dark": "#0653c2", // hover/pressed
  "blue-pale": "#e7f0ff", // selected step background, focus ring tint
  page: "#f0f2f5",        // page background
  card: "#ffffff",        // card surface
  border: "#dcdfe3",      // thin card borders
  "border-strong": "#c9cfd6",
  ink: "#1c1e21",         // primary text
  mute: "#606770",        // secondary text
  grey: "#8a8d91",        // placeholders, meta line
  green: "#36a420",       // "on" toggle colour
  danger: "#d93025",      // review error
  "page-dark": "#18191a",
  "card-dark": "#242526",
  "border-dark": "#3e4042",
  "ink-dark": "#e4e6eb",
  "mute-dark": "#b0b3b8",
};

// Classes for the four screens. Colours written in arbitrary classes so no
// change to tailwind.config.js is needed and nothing leaks into the rest of the app.
export const SURFACE = "bg-[#f0f2f5] dark:bg-[#18191a]";
export const CARD = "bg-white dark:bg-[#242526] border border-[#dcdfe3] dark:border-[#3e4042] rounded-lg";
export const CARD_PAD = CARD + " p-5";
export const INK = "text-[#1c1e21] dark:text-[#e4e6eb]";
export const MUTE = "text-[#606770] dark:text-[#b0b3b8]";
export const GREY = "text-[#8a8d91]";
export const LINK = "text-[#0866ff] hover:underline font-medium";
export const SECTION_H = "text-[15px] font-semibold text-[#1c1e21] dark:text-[#e4e6eb] leading-6";
export const LABEL = "text-[14px] font-semibold text-[#1c1e21] dark:text-[#e4e6eb] mb-1.5";
export const HELP = "text-[13px] text-[#606770] dark:text-[#b0b3b8] mt-1";

export const INPUT = "block w-full px-3 py-2 min-h-[40px] text-[14px] rounded-md " +
  "bg-white dark:bg-[#242526] text-[#1c1e21] dark:text-[#e4e6eb] " +
  "border border-[#c9cfd6] dark:border-[#3e4042] " +
  "placeholder:text-[#8a8d91] " +
  "focus:border-[#0866ff] focus:ring-2 focus:ring-[#0866ff]/30 focus:outline-none " +
  "disabled:bg-[#f0f2f5] dark:disabled:bg-[#2a2b2c] disabled:text-[#8a8d91]";

// Buttons — a Meta-blue primary just for these screens, and a neutral secondary.
// BTN.primary in crm/ui.jsx stays AAJneeti crimson (checked by verify-colours).
export const BTN_PRIMARY =
  "inline-flex items-center justify-center min-h-[36px] px-4 rounded-md " +
  "text-[14px] font-semibold text-white bg-[#0866ff] hover:bg-[#0653c2] " +
  "focus:ring-2 focus:ring-[#0866ff]/40 focus:outline-none " +
  "disabled:bg-[#9cc2ff] disabled:cursor-not-allowed transition-colors";
export const BTN_SECONDARY =
  "inline-flex items-center justify-center min-h-[36px] px-4 rounded-md " +
  "text-[14px] font-semibold text-[#0866ff] bg-white dark:bg-[#242526] " +
  "border border-[#c9cfd6] dark:border-[#3e4042] hover:bg-[#f0f2f5] dark:hover:bg-[#3e4042] " +
  "disabled:opacity-60 transition-colors";
export const BTN_GHOST =
  "inline-flex items-center justify-center min-h-[36px] px-3 rounded-md " +
  "text-[14px] font-medium text-[#606770] dark:text-[#b0b3b8] hover:bg-[#f0f2f5] dark:hover:bg-[#3e4042] transition-colors";

// Pill for AAJneeti-only fields (Client, Project, ad account, ideal CPL, ...): a
// small marker that says the field belongs to us, not to Ads Manager.
export const AAJ_BOX =
  "rounded-md border border-dashed border-[#c9cfd6] dark:border-[#3e4042] " +
  "bg-[#fafbfc] dark:bg-[#1e1f20] p-4";
export const AAJ_TAG =
  "inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider " +
  "text-[#990010] dark:text-[#E4566A]";

// ── Meta field names for sections and labels ──────────────────────────────────
// Where a section has no Meta name (project, growth options), the AAJneeti name
// stays. META_SECTION keys match CreatePage.jsx and LaunchEditor.jsx.
export const META_SECTION = {
  project: "Project and account",
  budget: "Budget and schedule",
  page: "Identity and instant form",
  audience: "Audience",
  ads: "Media",
  text: "Ad text",
};
export const META_LABEL = {
  client: "AAJneeti client",
  project_nomen: "Project (AAJneeti)",
  name_owner: "Campaign name — your part",
  ad_account_id: "Ad account",
  daily_budget: "Daily budget",
  ideal_cpl: "Ideal CPL (AAJneeti)",
  start_date: "Start date",
  end_date: "End date (optional)",
  page_id: "Facebook Page",
  lead_form_id: "Instant form",
  primary_text: "Primary text",
  headline: "Headline",
  description: "Description",
  cta_type: "Call to action",
  ad_category: "Special ad categories",
};

// The three groups of the left rail.
export const RAIL_GROUPS = [
  {
    key: "campaign",
    name: "Campaign",
    hint: "What you want, how much it costs",
    sections: ["project", "budget"],
  },
  {
    key: "adset",
    name: "Ad set",
    hint: "Who sees it and where",
    sections: ["audience"],
  },
  {
    key: "ad",
    name: "Ad",
    hint: "Identity, media and the words",
    sections: ["page", "ads", "text"],
  },
];
