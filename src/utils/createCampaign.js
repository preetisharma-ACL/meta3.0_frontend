// Small pure helpers for the Create new campaign page (B14) and the launch list's 7-day columns.
// Kept apart from the components so scripts/verify-create-page.mjs can run them as they are. (Not next to
// launch/CreatePage.jsx: on Windows "./CreatePage" would find a createPage.js there first.)

export const MODE_LABEL = { type: "Type", describe: "Describe", ai: "Let AI decide" };
export const MODES = ["type", "describe", "ai"];

// What a person always decides. The server refuses "Let AI decide" for these too.
export const NEVER_AI = {
  project: "A person always chooses the client and the project.",
  budget: "A person always sets the daily budget.",
  ads: "A person always chooses the ads (videos and images).",
};
export const AI_LINE = "Claude will choose, based on past campaigns and the brief";

export const DESCRIBE_HINT = {
  project: "e.g. Sky Towers, the new 3BHK tower",
  budget: "e.g. ₹1,500 a day from Monday, ideal CPL around ₹600",
  page: "e.g. the Sky Towers Page and its site-visit form",
  audience: "e.g. NCR, specifically Greater Noida and Noida, 28–55, people looking for 3BHK",
  text: "e.g. talk about the metro 2 minutes away and prices from ₹85 L",
};

const rupees = (v) => "₹" + Math.round(Number(v)).toLocaleString("en-IN");
const isAmount = (v) => v !== "" && v != null && Number(v) > 0;

// The words under "Optimise for this CPL in Meta" and under the ideal CPL, as the CPL is typed.
export const costCapText = (cpl) =>
  `Meta will try to keep each lead near ${isAmount(cpl) ? rupees(cpl) : "₹X"}, but may spend less or get fewer leads if that's too low.`;
export const pauseText = (cpl) =>
  `Automation will pause this campaign if CPL goes above ${isAmount(cpl) ? rupees(2 * Number(cpl)) : "₹2X"} after 4+ leads.`;

export const CPL_FROM = {
  project: "from the project's ideal CPL", history: "suggested from past campaigns", ai: "an AI estimate",
  both: "from past campaigns and AI", manual: "typed by you",
};

// "CPL vs ideal" on a live row: the dashboard's colours.
export const TONE_CLASS = {
  green: "text-[#15966A]", amber: "text-[#B07A14]", red: "text-[#990010]", grey: "text-[#8f96ad]",
};

// Where a row of the launch list goes when it is clicked.
export const rowOpens = (r, chatOn) => {
  if (r.status === "live" && r.campaign_id) return { campaign: r.campaign_id };
  if (r.create_page && chatOn && ["draft", "failed", "rejected"].includes(r.status)) return { create: r.id };
  return { launch: r.id };
};

// The 7-day columns show on the Live tab and on Open (which has live rows too).
export const showResults = (filter) => filter === "" || filter === "live";

// "My campaigns" starts on for a campaign manager and off for everyone else.
export const mineByDefault = (role) => role === "campaign_manager";

// B14.5: a draft without a project or a budget has no campaign name yet.
export const rowName = (r) => r.display_name || r.campaign_name || "";
