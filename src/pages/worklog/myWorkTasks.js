// Pure logic for MyWorkTasks.jsx — no JSX, no imports.
// All functions are pure (deterministic, no side effects).

// ── Due label ────────────────────────────────────────────────────────────────
// due_at: ISO string | null; now: Date (default: new Date())
// Returns: "1 h late" | "2 h late" | "12:30 PM" | "Tomorrow" | "Wed 17 Dec"
export function formatDueLabel(due_at, now = new Date()) {
  if (!due_at) return "";
  const d = new Date(due_at);
  const diff = now - d; // ms; positive = overdue
  if (diff > 0) {
    const h = Math.round(diff / 3600000);
    return h < 1 ? "< 1 h late" : `${h} h late`;
  }
  // future
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setDate(tomorrowStart.getDate() + 1);
  const dayAfterStart = new Date(tomorrowStart);
  dayAfterStart.setDate(dayAfterStart.getDate() + 1);
  if (d < tomorrowStart) {
    return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  }
  if (d < dayAfterStart) return "Tomorrow";
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

// ── Limit label ──────────────────────────────────────────────────────────────
// overdue_min: number (minutes). Returns "Limit 4 h" | "Limit 2 h" | "" etc.
export function formatLimitLabel(overdue_min) {
  if (!overdue_min) return "";
  if (overdue_min < 60) return `Limit ${overdue_min} min`;
  const h = overdue_min / 60;
  return `Limit ${Number.isInteger(h) ? h : h.toFixed(1)} h`;
}

// ── Dot colour ───────────────────────────────────────────────────────────────
// row.overdue, row.dot (from server), row.owner?.role
// Returns "red" | "amber" | "grey" | "blue" | "violet"
export function getDotColor(row) {
  if (!row) return "grey";
  // Server may already send dot value
  if (row.dot && ["red", "amber", "grey", "blue", "violet"].includes(row.dot)) return row.dot;
  if (row.overdue) return "red";
  if (row.owner?.role === "AI") return "violet";
  if (row.with_admin) return "blue";
  // due today (amber) — if due_at is today
  if (row.due_at) {
    const d = new Date(row.due_at);
    const now = new Date();
    const todayEnd = new Date(now);
    todayEnd.setHours(23, 59, 59, 999);
    if (d <= todayEnd) return "amber";
  }
  return "grey";
}

// ── Group label ───────────────────────────────────────────────────────────────
const GROUP_LABELS = {
  overdue: "Overdue",
  today: "Due today",
  later: "Later",
  with_admin: "With admin, on your clients",
  ai_fixed: "Fixed by AI · undo within 24 hours",
  resolved: "Resolved",
  not_required: "Not required",
};
export function getGroupLabel(key) {
  return GROUP_LABELS[key] ?? key;
}

// ── Headline sentence ─────────────────────────────────────────────────────────
// headline: { open, overdue, fixed_by_ai_today, ... }, scope: { label, is_admin, cm_name }
export function getHeadlineSentence(headline, scope) {
  if (!headline) return "";
  const open = headline.open ?? 0;
  const overdue = headline.overdue ?? 0;
  if (open === 0) return "Nothing open. Nice.";
  const taskWord = open === 1 ? "task" : "tasks";
  if (scope?.is_admin) {
    const overdueStr = overdue > 0 ? ` ${overdue} ${overdue === 1 ? "is" : "are"} overdue.` : "";
    return `${open} open ${taskWord}.${overdueStr}`;
  }
  const name = scope?.cm_name ? `Good morning, ${scope.cm_name}. ` : "";
  return `${name}${open} ${taskWord}${overdue > 0 ? `, ${overdue} overdue` : ""}.`;
}

// ── Not-required validation ───────────────────────────────────────────────────
// Returns "" if valid, or an error message string.
export function validateNotRequired(reason, note) {
  if (!reason) return "Please choose a reason.";
  if (reason === "other" && !note?.trim()) return 'A note is required when reason is "Other".';
  return "";
}

// ── Status options ────────────────────────────────────────────────────────────
export function statusOptions() {
  return [
    { value: "open", label: "To do" },
    { value: "in_progress", label: "Working on it" },
    { value: "done", label: "Resolved" },
    { value: "not_required", label: "Not required…" },
  ];
}
