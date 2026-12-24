// The decisions of the launch screens that Batch 2 item 2 (campaign launch fixes, 16 Dec 2026) added,
// kept as plain functions so scripts/verify-launch-fixes.mjs can import them. No Solid, no network.
//
// What the screens do with them:
//   Fix 1/6/7/8/9  the pre-launch list (blockers red, warnings amber) with a button per action
//   Fix 2          "Using <label>, <source_text>. Change?" under an auto-filled field
//   Fix 3          the lead-form preview and why "Create form in Meta" is greyed
//   Fix 4          the one approval card: reasons per line, one Approve
//   Fix 5          four video tiles by placement, the browser-side aspect check
//   Fix 10         one fixed banner when Meta writes are off
//   Fix 11         the "Per chat launch" tile on AI costs
// The contract is scratchpad/b2-contract.md; the server has the final say on every rule here.
//
// 24 Dec 2026: the RERA rule's own lines (preReraRules.js) come in the same lists. Nobody answers or
// overrides one of those here, so they are left out of every "Approve" and count as blocks until done.
import { isPreReraAction, noOverride } from "./preReraRules.js";

// ─── Fix 10: the banner ───────────────────────────────────────────────────────
export const PREVIEW_BANNER = "Preview: nothing is sent to Meta";
// Only when the server has answered and said writes are off. No answer yet (or an old server that
// does not send the flag) shows no banner, so nothing new appears by mistake.
export const showPreviewBanner = (options) => !!options && options.writes_enabled === false;

// ─── Fix 1: the pre-launch list ───────────────────────────────────────────────
// The order the server sends the keys in; used only to keep a stable order when two lists are merged.
export const PRELAUNCH_KEYS = [
  "pilot", "area", "balance", "wallet", "nomen_client", "nomen_project", "ad_account", "page", "lead_form",
  "creatives", "rera", "ideal_cpl",
];

// Nothing new is shown while the switch is off, the read failed, or there is nothing to say.
// The RERA rule's blockers are not part of that switch: the server sends them with `enabled: false` too.
export const prelaunchVisible = (data) => !!data
  && ((data.blockers || []).length > 0 || (data.enabled !== false && ((data.warnings || []).length > 0 || !!data.money?.line)));

// Who may press which button. `admin_only` on the action itself (sent by the server) always wins.
// add_nomen: a campaign manager's press makes a task for coordination (the server says so in `done`).
const ACTION_ROLES = {
  add_to_pilot: ["admin"],
  allow_area: ["admin"],
  add_nomen: ["admin", "coordination", "campaign_manager"],
  add_rera: ["admin", "coordination"],
  mark_rera: ["admin", "coordination", "campaign_manager"],
};
export const canPressAction = (action, role) => {
  if (!action || !action.kind) return false;
  if (action.admin_only) return role === "admin";
  const allowed = ACTION_ROLES[action.kind];
  return allowed ? allowed.includes(role) : true;
};
// What a person who may not press sees under the line instead of the button.
export const actionAskText = (action) => {
  if (!action) return "";
  if (action.admin_only || ACTION_ROLES[action.kind]?.length === 1) return "Only an admin can do this.";
  if (action.kind === "add_rera") return "An admin or coordination adds the RERA number.";
  return "";
};
// The actions the website answers itself (their own endpoints); the rest POST prelaunch/action/.
export const OWN_FLOW_ACTIONS = ["ask_ideal_cpl", "create_lead_form", "request_funds", "top_up"];
export const postsToPrelaunch = (kind) => !!kind && !OWN_FLOW_ACTIONS.includes(kind) && !isPreReraAction(kind);
export const ACTION_LABEL = {
  ask_ideal_cpl: "Ask for ideal CPL", create_lead_form: "Create lead form", add_to_pilot: "Add client to pilot",
  allow_area: "Allow area", add_nomen: "Add to sheet", add_rera: "Add RERA number", request_funds: "Request funds",
  top_up: "Top up",
};
export const actionLabel = (action) => (action && (action.label || ACTION_LABEL[action.kind])) || "";
// Top up is the existing online payment; on the preview server it is switched off.
export const topUpLabel = (action) => (action?.payload?.available === false ? "Top up (switched off)" : "Top up");
export const topUpOff = (action) => !!action && action.kind === "top_up" && action.payload?.available === false;
export const whyNew = (item) => (item && typeof item.why_new === "string" ? item.why_new : "");
export const LEVEL_TONE = { block: "crimson", warn: "gold" };

// The money line (Fix 8), as the server wrote it; built from the parts only when `line` is missing.
const inr = (v) => "₹" + Number(v).toLocaleString("en-IN", { maximumFractionDigits: 0 });
export const moneyLine = (money) => {
  if (!money) return "";
  if (money.line) return money.line;
  const parts = [];
  if (money.balance_inr != null) parts.push(`Balance ${inr(money.balance_inr)}`);
  if (money.wallet_inr != null) parts.push(`Ad account ${inr(money.wallet_inr)}`);
  if (money.days_at_budget != null) parts.push(`enough for ${money.days_at_budget} days at this budget`);
  return parts.join(" · ");
};

// ─── Fix 2: auto-fill ─────────────────────────────────────────────────────────
// The draft field each auto-fill key writes to, and the fields that must be empty for it to be filled.
export const AUTOFILL_TARGET = {
  ad_account: ["ad_account_id"], page: ["page_id"], lead_form: ["lead_form_id"], instagram: ["instagram_user_id"],
  geo: ["targeting"], age: ["targeting"],
};
const empty = (v) => v == null || v === "" || (Array.isArray(v) && v.length === 0);
// Does this key get filled? Only when the server sent a value and the form has nothing there yet.
export const canFill = (key, field, form) => {
  if (!field || field.value == null || field.value === "") return false;
  if (key === "geo") return empty(form?.targeting?.cities) && empty(form?.targeting?.pins);
  if (key === "age") return form?.targeting?.age_min == null && form?.targeting?.age_max == null;
  if (key === "ideal_cpl") return false;          // never filled; shown as a line (and a suggestion) only
  const target = AUTOFILL_TARGET[key]?.[0];
  return !!target && empty(form?.[target]);
};
// The line under a filled field: "Using Deeksha, last account for this client." (+ "Change?" as a button).
export const autofillText = (key, field) => {
  if (!field) return "";
  const label = field.label || describeValue(key, field.value);
  const src = field.source_text || "";
  if (label && src) return `Using ${label}, ${src}.`;
  if (label) return `Using ${label}.`;
  return src ? `Using ${src}.` : "";
};
export const AUTOFILL_CHANGE = "Change?";
// A label for a value that has none (geo and age are shapes, not names).
export const describeValue = (key, v) => {
  if (v == null) return "";
  if (key === "geo") {
    const cities = (v.cities || []).map((c) => c.name || c.key).filter(Boolean);
    const pins = (v.pins || []).length;
    const parts = [...cities];
    if (pins) parts.push(`${pins} map pin${pins > 1 ? "s" : ""}`);
    return parts.join(", ");
  }
  if (key === "age") return v.age_min != null && v.age_max != null ? `ages ${v.age_min} to ${v.age_max}` : "";
  if (key === "ideal_cpl") return inr(v);
  return String(v);
};
// The suggestion under the ideal CPL box when nothing fills it. Never written into the box.
export const suggestedCplText = (s) => (s && s.value != null ? `Suggested ${inr(s.value)} (${s.source_text || "Quick launch suggestion, not filled"}).` : "");

// ─── Fix 3: lead form ─────────────────────────────────────────────────────────
export const LEAD_FORM_NEEDS = {
  pages_manage_ads: "Needs Meta permission (pages_manage_ads)",
  privacy_url: "Add the client's privacy policy link first: Launch campaign ▸ Approved Meta assets ▸ the client's phones and websites.",
  writes_off: "Switched off on this server",
};
export const leadFormNeedsText = (needs) => (needs ? LEAD_FORM_NEEDS[needs] || `Can't create it yet (${needs}).` : "");
export const LEAD_FORM_NOTE = "Meta forms can't be edited after creation. A change means a new form; the old one can be archived.";
export const canCreateLeadForm = (preview) => !!preview && preview.can_create === true;

// ─── Fix 4: one approval card ─────────────────────────────────────────────────
export const openLines = (card) => (card?.lines || []).filter((l) => !l.answered);
// The lines this person answers with Approve: an admin takes every open line, anyone else the ones
// that do not need an admin. On a pre-RERA launch the server says who takes them all (mayAllow). A line of
// the RERA rule is nobody's to answer.
export const mayAllow = (card, admin) => (card?.approver_only ? card.may_allow === true : !!admin);
export const myLines = (card, admin) => openLines(card).filter((l) => !noOverride(l) && (admin || !l.needs_admin));
// The lines nobody can answer: the launch can't be approved while one of them stands.
export const standingLines = (card) => openLines(card).filter((l) => noOverride(l) && l.level === "block");
// The body of POST approval-card/approve/: the card's version and one reason per open line (what was
// typed, else the draft the server wrote).
export const approveBody = (card, reasons = {}, admin = false) => ({
  version: card?.version ?? "",
  reasons: Object.fromEntries(myLines(card, admin).map((l) => [l.key, (reasons[l.key] ?? l.reason_draft ?? "").trim()])),
});
// Lines that still need a reason before Approve can be pressed.
export const missingReasons = (card, reasons = {}, admin = false) =>
  myLines(card, admin).filter((l) => l.needs_note && !(reasons[l.key] ?? l.reason_draft ?? "").trim()).map((l) => l.key);
export const isStaleError = (e) => !!e && e.status === 409 && e.code === "stale";
export const NEEDS_ADMIN = "Needs admin";
export const NEEDS_APPROVER = "Needs approver";
export const WAITS_FOR_ADMIN = "Lines marked “Needs admin” wait for an admin. Your reasons are kept with the launch.";
export const WAITS_FOR_APPROVER = "Lines marked “Needs approver” wait for the person who approves it. Your reasons are kept with the launch.";
export const cardBadge = (card) => {
  if (!card) return null;
  const open = openLines(card);
  if (!open.length) return { tone: "green", text: "Nothing left to answer" };
  const stands = standingLines(card).length;
  if (stands) return { tone: "crimson", text: `${stands} ${stands === 1 ? "thing stands" : "things stand"} in the way` };
  const blocks = open.filter((l) => l.level === "block").length;
  if (blocks) return { tone: "crimson", text: `${blocks} must be answered` };
  return { tone: "gold", text: `${open.length} to confirm` };
};

// ─── Fix 5: four video tiles ──────────────────────────────────────────────────
export const DEFAULT_SLOTS = [
  { slot: "founder", placement: "feed", label: "Founder video · Feed", ratio: "4:5 or 1:1", hint: "The builder or founder speaking to camera, for the feed." },
  { slot: "founder", placement: "story", label: "Founder video · Stories/Reels", ratio: "9:16", hint: "The same founder video, upright, for Stories and Reels." },
  { slot: "project", placement: "feed", label: "Project video · Feed", ratio: "4:5 or 1:1", hint: "Walkthrough, drone or project film, for the feed." },
  { slot: "project", placement: "story", label: "Project video · Stories/Reels", ratio: "9:16", hint: "The same project film, upright, for Stories and Reels." },
];
const HINT = Object.fromEntries(DEFAULT_SLOTS.map((s) => [`${s.slot}:${s.placement}`, s.hint]));
// The server's `options.slots` when it has them (4 rows of slot/placement/label/ratio), else the default.
export const slotsFrom = (options) => {
  const rows = Array.isArray(options?.slots) ? options.slots.filter((s) => s && s.slot && s.placement) : [];
  if (!rows.length) return DEFAULT_SLOTS;
  return rows.map((s) => ({ ...s, kind: "video", label: s.label || `${s.slot} · ${s.placement}`, hint: s.hint || HINT[`${s.slot}:${s.placement}`] || "" }));
};
// Two videos (founder and project, each in both sizes) are required unless the server says otherwise.
// `two_videos_required` is the new name; `three_formats_required` is read for an older server.
export const twoVideosRequired = (options) => {
  if (!options) return true;
  if (options.two_videos_required != null) return options.two_videos_required !== false;
  return options.three_formats_required !== false;
};
// The creative on this tile: by slot and placement; a creative without a placement is a feed one.
export const creativeFor = (creatives, tile) =>
  (creatives || []).find((c) => c.slot === tile.slot && (c.placement || "feed") === tile.placement) || null;

export const FEED_RATIOS = [{ name: "4:5", value: 4 / 5 }, { name: "1:1", value: 1 }];
export const STORY_RATIOS = [{ name: "9:16", value: 9 / 16 }];
const NAMED = [
  { name: "16:9", value: 16 / 9 }, { name: "9:16", value: 9 / 16 }, { name: "4:5", value: 4 / 5 }, { name: "1:1", value: 1 },
  { name: "4:3", value: 4 / 3 }, { name: "3:4", value: 3 / 4 }, { name: "3:2", value: 3 / 2 }, { name: "2:3", value: 2 / 3 },
  { name: "1.91:1", value: 1.91 }, { name: "5:4", value: 5 / 4 }, { name: "2:1", value: 2 }, { name: "1:2", value: 0.5 },
];
export const RATIO_TOLERANCE = 0.02;
const within = (a, b) => Math.abs(a - b) / b <= RATIO_TOLERANCE;
// "16:9" for 1920×1080; "1234×777" when it is not near any common ratio.
export const ratioName = (width, height) => {
  const w = Number(width), h = Number(height);
  if (!(w > 0) || !(h > 0)) return "";
  const r = w / h;
  const hit = NAMED.find((n) => within(r, n.value));
  return hit ? hit.name : `${Math.round(w)}×${Math.round(h)}`;
};
export const ASPECT_SENTENCE = (name) => `This video is ${name}. Feed needs 4:5 or 1:1; Stories/Reels needs 9:16.`;
export const IMAGES_NOT_ALLOWED = "A launch starts with video ads only. Images can be added later through Edit launched campaign.";
// The browser-side check before upload: { ok: true } or { ok: false, message }. Unknown sizes (the
// browser could not read the file) pass: the server measures with ffprobe and refuses if it must.
export const ratioCheck = (width, height, placement) => {
  const w = Number(width), h = Number(height);
  if (!(w > 0) || !(h > 0)) return { ok: true, unknown: true };
  const wanted = placement === "story" ? STORY_RATIOS : FEED_RATIOS;
  if (wanted.some((n) => within(w / h, n.value))) return { ok: true };
  return { ok: false, message: ASPECT_SENTENCE(ratioName(w, h)) };
};
export const isImageFile = (file) => !!file && (String(file.type || "").startsWith("image/") || /\.(jpe?g|png|gif|webp)$/i.test(file.name || ""));
export const adsTitle = (twoVideos) => (twoVideos ? "The four videos" : "The videos");
export const adsNote = (twoVideos) => (twoVideos
  ? "Founder and project videos, each for Feed (4:5 or 1:1) and Stories/Reels (9:16), go live together."
  : "Add at least one video. Tiles left empty are skipped.");

// ─── Fix 11: the AI costs tile ────────────────────────────────────────────────
// `summary.launch` = { chats, cost_per_launch_inr, cache_hit_pct }; null → no tile.
export const launchTile = (summary) => {
  const l = summary?.launch;
  if (!l || typeof l !== "object") return null;
  const cost = l.cost_per_launch_inr;
  const value = cost == null || cost === "" ? "—"
    : "₹" + Number(cost).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const cache = l.cache_hit_pct == null ? "—" : `${l.cache_hit_pct}%`;
  const chats = l.chats == null ? "—" : Number(l.chats).toLocaleString("en-IN");
  return { label: "Per chat launch", value, sub: `${cache} read from cache · ${chats} chat${Number(l.chats) === 1 ? "" : "s"}` };
};
