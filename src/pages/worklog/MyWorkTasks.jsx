import { createSignal, createResource, createEffect, For, Show } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import {
  fetchMyWorkTasks, fetchTaskDetail, setTaskStatus,
  approveTask, undoTask, addNote, reassignTask, fetchAssignableUsers,
} from "../../services/worklog";
import { isAdmin } from "../../stores/currentUser";
import {
  Card, Button, Drawer, Modal, Field, Loading, ErrorNote, Empty,
  inputCls, useToast,
} from "../../components/crm/ui";
import {
  formatDueLabel, formatLimitLabel, getDotColor,
  getGroupLabel, getHeadlineSentence, validateNotRequired, statusOptions,
} from "./myWorkTasks";
import LogComplaintModal from "../../components/worklog/LogComplaintModal";
import AssignTaskModal from "../../components/worklog/AssignTaskModal";
import OldMyWork from "./MyWork.jsx";
import AboutChip from "../../components/kb/AboutChip";

// ── Dot styles ────────────────────────────────────────────────────────────────
// AI colour: violet-600 / violet-700 (dark violet-300) — no brand palette violet.
const DOT_CLS = {
  red: "bg-red-500",
  amber: "bg-amber-400",
  grey: "bg-gray-300 dark:bg-gray-600",
  blue: "bg-blue-500",
  violet: "bg-violet-600 dark:bg-violet-300",
};

// ── Status badge (read-only display) ─────────────────────────────────────────
function StatusBadge({ status, resolved_how }) {
  if (resolved_how === "ai") {
    return (
      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[13px] font-semibold bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300">
        AI fixed
      </span>
    );
  }
  const map = {
    open: ["bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300", "To do"],
    in_progress: ["bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300", "Working on it"],
    done: ["bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300", "Resolved"],
    not_required: ["bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400", "Not required"],
    cancelled: ["bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-500", "Cancelled"],
  };
  const [cls, label] = map[status] ?? ["bg-gray-100 text-gray-500", status ?? "—"];
  return (
    <span class={`inline-flex items-center px-2 py-0.5 rounded-full text-[13px] font-semibold whitespace-nowrap ${cls}`}>
      {label}
    </span>
  );
}

// ── Not-required dialog ───────────────────────────────────────────────────────
const NOT_REQUIRED_REASONS = [
  { value: "client_asked", label: "Client asked to keep it running" },
  { value: "wrong_alert", label: "Alert is wrong (data or rule problem)" },
  { value: "handled_outside", label: "Already handled outside META 3.0" },
  { value: "other", label: "Other" },
];

function NotRequiredDialog(props) {
  const [reason, setReason] = createSignal("");
  const [note, setNote] = createSignal("");
  const [err, setErr] = createSignal("");

  const handleSave = () => {
    const e = validateNotRequired(reason(), note());
    if (e) { setErr(e); return; }
    props.onSave(reason(), note());
    setReason(""); setNote(""); setErr("");
  };
  const handleClose = () => { setReason(""); setNote(""); setErr(""); props.onClose(); };

  return (
    <Modal open={props.open} onClose={handleClose} title="Mark as not required">
      <div class="space-y-3 mt-1">
        <p class="text-sm text-brand-mute dark:text-gray-400">Why is this not required?</p>
        <For each={NOT_REQUIRED_REASONS}>
          {(r) => (
            <label class="flex items-center gap-2 cursor-pointer select-none">
              <input type="radio" name="nr-reason" value={r.value}
                checked={reason() === r.value}
                onChange={() => { setReason(r.value); setErr(""); }}
                class="accent-brand-crimson" />
              <span class="text-sm text-brand-ink dark:text-gray-100">{r.label}</span>
            </label>
          )}
        </For>
        <Field label={`Note${reason() === "other" ? " (required)" : " (optional)"}`}>
          <textarea
            value={note()}
            onInput={(e) => setNote(e.currentTarget.value)}
            rows={2}
            class={inputCls + " resize-none"}
            placeholder="Short note…"
          />
        </Field>
        <Show when={err()}>
          <p class="text-[13px] text-brand-crimson">{err()}</p>
        </Show>
        <div class="flex justify-end gap-2 pt-1">
          <Button kind="ghost" onClick={handleClose}>Cancel</Button>
          <Button kind="primary" disabled={!reason()} onClick={handleSave}>Save</Button>
        </div>
      </div>
    </Modal>
  );
}

// ── Task drawer ───────────────────────────────────────────────────────────────
function TaskDrawer(props) {
  const [detail] = createResource(() => props.taskId, fetchTaskDetail);
  const [noteText, setNoteText] = createSignal("");
  const [addingNote, setAddingNote] = createSignal(false);
  const [approvingErr, setApprovingErr] = createSignal("");
  const { show, View: ToastView } = useToast();
  const [users] = createResource(fetchAssignableUsers);
  const [reassignUserId, setReassignUserId] = createSignal("");

  const handleApprove = async () => {
    setApprovingErr("");
    try {
      await approveTask(props.taskId);
      show("Approved");
      props.onRefresh();
    } catch (e) {
      const msg = e?.message ?? String(e);
      if (msg.includes("Meta changes are off") || msg.includes("preview")) {
        setApprovingErr("Meta changes are off on the preview. Approve will work once META_WRITES_ENABLED is on.");
      } else {
        setApprovingErr(msg);
      }
    }
  };

  const handleUndo = async () => {
    try { await undoTask(props.taskId); show("Undone"); props.onRefresh(); }
    catch (e) { show(e?.message ?? "Failed", "crimson"); }
  };

  const handleAddNote = async () => {
    if (!noteText().trim()) return;
    setAddingNote(true);
    try {
      await addNote(props.taskId, noteText());
      setNoteText(""); show("Note added"); props.onRefresh();
    } catch (e) { show(e?.message ?? "Failed", "crimson"); }
    finally { setAddingNote(false); }
  };

  const handleReassign = async () => {
    if (!reassignUserId()) return;
    try {
      await reassignTask(props.taskId, Number(reassignUserId()));
      show("Reassigned"); props.onRefresh();
    } catch (e) { show(e?.message ?? "Failed", "crimson"); }
  };

  const EVENT_ICON = {
    opened: "○", updated: "↻", raised: "▲", suggested: "✦",
    approved: "✓", ai_fixed: "⚡", undone: "↩", status: "→",
    note: "✎", overdue: "!", reassigned: "↗", closed: "×", reopened: "↺",
  };

  return (
    <Drawer open={!!props.taskId} onClose={props.onClose}>
      <div class="p-5 pb-16">
        <div class="flex items-start justify-between gap-3 mb-4">
          <h2 class="text-base font-bold text-brand-ink dark:text-gray-50">Task detail</h2>
          <button class="text-brand-grey hover:text-brand-ink text-xl leading-none" onClick={props.onClose}>&times;</button>
        </div>

        <Show when={detail.loading}><Loading /></Show>
        <Show when={detail.error}><ErrorNote error={detail.error} /></Show>
        <Show when={detail()} keyed>
          {(d) => (
            <div class="space-y-4">
              {/* Title */}
              <div>
                <p class="text-[13px] uppercase tracking-wide text-brand-mute dark:text-gray-500 font-semibold mb-1">
                  {d.code && `${d.code} · `}{d.client_nomen_name ?? ""}{d.project_name ? ` · ${d.project_name}` : ""}
                </p>
                <h3 class="text-sm font-bold text-brand-ink dark:text-gray-50">{d.title}</h3>
                <Show when={d.why}>
                  <p class="text-[13px] text-brand-mute dark:text-gray-400 mt-1">{d.why}</p>
                </Show>
              </div>

              {/* Owner + reassign */}
              <div class="flex flex-wrap items-center gap-3">
                <Show when={d.owner}>
                  <div class="flex items-center gap-2">
                    <div class={`w-7 h-7 rounded-full flex items-center justify-center text-white text-[13px] font-bold ${d.owner.role === "AI" ? "bg-violet-600 dark:bg-violet-700" : "bg-brand-crimson"}`}>
                      {(d.owner.initials ?? d.owner.name?.[0] ?? "?").toUpperCase().slice(0, 2)}
                    </div>
                    <div>
                      <p class="text-[13px] font-semibold text-brand-ink dark:text-gray-100">{d.owner.name ?? "—"}</p>
                      <p class="text-[13px] text-brand-mute dark:text-gray-500">{d.owner.role ?? ""}</p>
                    </div>
                  </div>
                </Show>
                <Show when={isAdmin()}>
                  <select
                    class={inputCls + " !w-auto !text-[13px]"}
                    value={reassignUserId()}
                    onInput={(e) => setReassignUserId(e.currentTarget.value)}
                  >
                    <option value="">Reassign to…</option>
                    <For each={users() ?? []}>
                      {(u) => <option value={u.userId}>{u.name}</option>}
                    </For>
                  </select>
                  <Button
                    kind="ghost"
                    class="!min-h-[32px] !px-2 !text-[13px]"
                    disabled={!reassignUserId()}
                    onClick={handleReassign}
                  >
                    Reassign
                  </Button>
                </Show>
              </div>

              {/* Suggestion */}
              <Show when={d.suggestion}>
                <div class="rounded-xl bg-violet-50 dark:bg-violet-900/20 border border-violet-200 dark:border-violet-700/40 p-3">
                  <p class="text-[13px] uppercase tracking-wide font-semibold text-violet-700 dark:text-violet-300 mb-1">AI suggests</p>
                  <p class="text-[13px] text-brand-ink dark:text-gray-100">{d.suggestion.text}</p>
                  <Show when={approvingErr()}>
                    <p class="text-[13px] text-brand-crimson mt-1">{approvingErr()}</p>
                  </Show>
                  <div class="flex gap-2 mt-2">
                    <Button kind="primary" class="!min-h-[32px] !px-3 !text-[13px]" onClick={handleApprove}>Approve</Button>
                    <Button kind="ghost" class="!min-h-[32px] !px-2 !text-[13px]">Edit</Button>
                  </div>
                </div>
              </Show>

              {/* AI fix undo */}
              <Show when={d.ai_fix?.can_undo}>
                <div class="flex items-center justify-between rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/40 px-3 py-2">
                  <p class="text-[13px] text-green-700 dark:text-green-300 font-semibold">AI fixed this · undo available</p>
                  <Button kind="ghost" class="!min-h-[28px] !px-2 !text-[13px]" onClick={handleUndo}>Undo</Button>
                </div>
              </Show>

              {/* What fixed it before */}
              <Show when={d.history?.last_closed}>
                <div class="rounded-lg border border-brand-line dark:border-gray-700 p-3">
                  <p class="text-[13px] uppercase tracking-wide font-semibold text-brand-mute dark:text-gray-500 mb-1">What fixed it before</p>
                  <p class="text-[13px] text-brand-ink dark:text-gray-200">{d.history.last_closed.title ?? "—"}</p>
                  <p class="text-[13px] text-brand-mute dark:text-gray-500">
                    Fixed {d.history.last_closed.resolved_how ?? ""}
                    {d.history.last_closed.cpl_3d != null ? ` · CPL ₹${d.history.last_closed.cpl_3d} (3 days after)` : ""}
                  </p>
                </div>
              </Show>

              {/* Timeline */}
              <Show when={d.events?.length > 0}>
                <div>
                  <p class="text-[13px] uppercase tracking-wide font-semibold text-brand-mute dark:text-gray-500 mb-2">Timeline</p>
                  <div class="space-y-2">
                    <For each={d.events}>
                      {(ev) => (
                        <div class="flex items-start gap-2">
                          <span class="text-brand-mute dark:text-gray-500 text-[13px] w-5 flex-shrink-0 text-center mt-0.5">
                            {EVENT_ICON[ev.kind] ?? "·"}
                          </span>
                          <div class="flex-1 min-w-0">
                            <p class="text-[13px] text-brand-ink dark:text-gray-200">{ev.text}</p>
                            <p class="text-[13px] text-brand-mute dark:text-gray-500">
                              {ev.who_name ?? ev.who_kind ?? "system"} ·{" "}
                              {new Date(ev.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                            </p>
                          </div>
                        </div>
                      )}
                    </For>
                  </div>
                </div>
              </Show>

              {/* Add note */}
              <Show when={d.can_note !== false}>
                <div>
                  <p class="text-[13px] uppercase tracking-wide font-semibold text-brand-mute dark:text-gray-500 mb-1">Add note</p>
                  <textarea
                    value={noteText()}
                    onInput={(e) => setNoteText(e.currentTarget.value)}
                    rows={2}
                    class={inputCls + " resize-none !text-[13px]"}
                    placeholder="Write a note…"
                  />
                  <Button
                    kind="ghost"
                    class="mt-2 !min-h-[32px] !px-3 !text-[13px]"
                    disabled={!noteText().trim() || addingNote()}
                    onClick={handleAddNote}
                  >
                    {addingNote() ? "Saving…" : "Add note"}
                  </Button>
                </div>
              </Show>
            </div>
          )}
        </Show>
      </div>
      <ToastView />
    </Drawer>
  );
}

// ── Task row ──────────────────────────────────────────────────────────────────
function TaskRow(props) {
  const dot = getDotColor(props.row);
  const dueLabel = formatDueLabel(props.row.due_at);
  const limitLabel = formatLimitLabel(props.row.overdue_min);
  const [statusChanging, setStatusChanging] = createSignal(false);
  const aiOwned = props.row.owner?.role === "AI";

  const handleStatusChange = async (e) => {
    const val = e.currentTarget.value;
    if (val === "not_required") {
      e.currentTarget.value = props.row.status;
      props.onStatusChange(props.row, "not_required");
      return;
    }
    setStatusChanging(true);
    try {
      await setTaskStatus(props.row.id, val);
      props.onStatusChange(props.row, val);
    } catch {
      e.currentTarget.value = props.row.status;
    } finally {
      setStatusChanging(false);
    }
  };

  const isReadOnly = props.row.resolved_how === "ai" || props.row.status === "done"
    || props.row.status === "not_required" || props.row.status === "cancelled";

  return (
    <tr
      class="border-b border-[#F0F3F8] dark:border-gray-800 hover:bg-[#F8FAFC] dark:hover:bg-gray-800/40 cursor-pointer"
      onClick={() => props.onRowClick(props.row)}
    >
      {/* Dot col — 20px */}
      <td class="py-3" style="width:20px;padding-left:28px;padding-right:0;">
        <span class={`inline-block w-2 h-2 rounded-full ${DOT_CLS[dot] ?? DOT_CLS.grey}`} />
      </td>

      {/* Task col — flex */}
      <td class="py-3 px-6 min-w-0" onClick={(e) => e.stopPropagation()}>
        <p class="text-[13px] uppercase tracking-wide font-semibold text-brand-mute dark:text-gray-500">
          {props.row.code && `${props.row.code} · `}
          {props.row.client_nomen_name ?? ""}
          {props.row.project_name ? `, ${props.row.project_name}` : ""}
        </p>
        <p
          class="text-sm font-semibold text-brand-ink dark:text-gray-100 mt-0.5 hover:underline"
          onClick={() => props.onRowClick(props.row)}
        >
          {props.row.title}
        </p>
        <Show when={props.row.why}>
          <p class="text-[13px] text-brand-mute dark:text-gray-500 mt-0.5">{props.row.why}</p>
        </Show>
        <Show when={props.row.suggestion}>
          <p class={`text-[13px] font-semibold mt-1 ${aiOwned ? "text-violet-700 dark:text-violet-300" : "text-violet-600 dark:text-violet-400"}`}>
            AI suggests: {props.row.suggestion.text?.slice(0, 80)}
            {(props.row.suggestion.text?.length ?? 0) > 80 ? "…" : ""}
          </p>
        </Show>
      </td>

      {/* Owner col — 170px */}
      <td class="py-3 px-6" style="width:170px;" onClick={(e) => e.stopPropagation()}>
        <Show when={props.row.owner}>
          <div class="flex items-center gap-2">
            <div class={`w-7 h-7 rounded-full flex items-center justify-center text-white text-[13px] font-bold flex-shrink-0 ${props.row.owner.role === "AI" ? "bg-violet-600 dark:bg-violet-700" : "bg-brand-crimson"}`}>
              {(props.row.owner.initials ?? props.row.owner.name?.[0] ?? "?").toUpperCase().slice(0, 2)}
            </div>
            <div class="min-w-0">
              <p class="text-[13px] font-semibold text-brand-ink dark:text-gray-100 truncate">{props.row.owner.name}</p>
              <p class="text-[13px] text-brand-mute dark:text-gray-500">{props.row.owner.role ?? ""}</p>
            </div>
          </div>
        </Show>
      </td>

      {/* Due col — 120px */}
      <td class="py-3 pl-6 pr-3" style="width:120px;" onClick={(e) => e.stopPropagation()}>
        <p class={`text-[13px] font-semibold ${props.row.overdue ? "text-red-500" : "text-brand-ink dark:text-gray-100"}`}>
          {dueLabel || "—"}
        </p>
        <Show when={limitLabel}>
          <p class="text-[13px] text-brand-mute dark:text-gray-500">{limitLabel}</p>
        </Show>
      </td>

      {/* Status col — 170px */}
      <td class="py-3 px-6" style="width:170px;" onClick={(e) => e.stopPropagation()}>
        <Show
          when={!isReadOnly}
          fallback={<StatusBadge status={props.row.status} resolved_how={props.row.resolved_how} />}
        >
          <select
            class={inputCls + " !px-2 !py-1 !text-[13px]"}
            value={props.row.status}
            disabled={statusChanging()}
            onChange={handleStatusChange}
            onClick={(e) => e.stopPropagation()}
          >
            <For each={statusOptions()}>
              {(opt) => <option value={opt.value}>{opt.label}</option>}
            </For>
          </select>
        </Show>
      </td>

      {/* Action col — 150px */}
      <td class="py-3 px-6" style="width:150px;padding-right:28px;" onClick={(e) => e.stopPropagation()}>
        <Show when={props.row.action}>
          <Show
            when={props.row.action.key === "approve"}
            fallback={
              <Show when={props.row.action.link}>
                <a
                  href={props.row.action.link}
                  target="_blank"
                  rel="noreferrer"
                  class="text-[13px] font-semibold text-brand-crimson hover:underline"
                >
                  {props.row.action.label}
                </a>
              </Show>
            }
          >
            <Button kind="primary" class="!min-h-[32px] !px-3 !text-[13px]" onClick={() => props.onRowClick(props.row)}>
              {props.row.action.label ?? "Approve"}
            </Button>
          </Show>
        </Show>
        <Show when={props.row.ai_fix?.can_undo && !props.row.action}>
          <Button kind="ghost" class="!min-h-[32px] !px-2 !text-[13px]" onClick={() => props.onRowClick(props.row)}>
            Undo
          </Button>
        </Show>
      </td>
    </tr>
  );
}

// ── Group block ───────────────────────────────────────────────────────────────
function GroupBlock(props) {
  const rows = () => props.group.rows ?? [];
  const more = () => props.group.more ?? 0;

  return (
    <tbody>
      <tr class="bg-[#F8FAFC] dark:bg-gray-800/60">
        <td colspan="6" class="py-2 px-7">
          <span class="text-[13px] font-bold uppercase tracking-wide text-brand-mute dark:text-gray-400">
            {getGroupLabel(props.group.key)}
          </span>
          <span class="ml-2 text-[13px] text-brand-grey dark:text-gray-500">
            {props.group.count ?? rows().length}
          </span>
        </td>
      </tr>
      <For each={rows()}>
        {(row) => (
          <TaskRow
            row={row}
            onRowClick={props.onRowClick}
            onStatusChange={props.onStatusChange}
          />
        )}
      </For>
      <Show when={more() > 0}>
        <tr>
          <td colspan="6" class="py-2 px-7">
            <button
              class="text-[13px] text-brand-crimson hover:underline font-semibold"
              onClick={() => props.onShowAll(props.group.key)}
            >
              +{more()} more · Show all
            </button>
          </td>
        </tr>
      </Show>
    </tbody>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function MyWorkTasks() {
  const [sp, setSp] = useSearchParams();

  const filter = () => sp.filter ?? "open";

  const [data, { refetch }] = createResource(
    () => ({ filter: filter(), cm: sp.cm, group_limit: sp.group_limit ?? 5 }),
    fetchMyWorkTasks,
  );

  // If the API says enabled:false, show the old My Work page.
  const enabled = () => !data.loading && data()?.enabled === false ? false : true;

  const [openTaskId, setOpenTaskId] = createSignal(sp.task ? Number(sp.task) : null);
  const [showNRDialog, setShowNRDialog] = createSignal(false);
  const [pendingNRRow, setPendingNRRow] = createSignal(null);
  const [showLogComplaint, setShowLogComplaint] = createSignal(false);
  const [showAssignTask, setShowAssignTask] = createSignal(false);
  const { show: showToast, View: ToastView } = useToast();

  // Open drawer for ?task=<id> on load or when param changes
  createEffect(() => {
    if (sp.task) setOpenTaskId(Number(sp.task));
    else setOpenTaskId(null);
  });

  const headline = () => data()?.headline;
  const scope = () => data()?.scope;
  const chips = () => data()?.chips ?? {};
  const groups = () => data()?.groups ?? [];
  const footer = () => data()?.footer;
  const team = () => data()?.team;
  const noisy = () => data()?.noisy;

  const headlineSentence = () => getHeadlineSentence(headline(), scope());
  const aiFixedText = () => {
    const n = headline()?.ai_fixed_overnight ?? 0;
    return n > 0 ? `AI fixed ${n} small ${n === 1 ? "thing" : "things"} overnight.` : "";
  };

  const handleChip = (key) => setSp({ filter: key });

  const handleRowClick = (row) => {
    setOpenTaskId(row.id);
    setSp({ task: row.id });
  };

  const handleDrawerClose = () => {
    setOpenTaskId(null);
    setSp({ task: undefined });
  };

  const handleStatusChange = (row, val) => {
    if (val === "not_required") {
      setPendingNRRow(row);
      setShowNRDialog(true);
    } else {
      refetch();
    }
  };

  const handleNRSave = async (reason, note) => {
    const row = pendingNRRow();
    if (!row) return;
    try {
      await setTaskStatus(row.id, "not_required", reason, note);
      showToast("Marked as not required");
      setShowNRDialog(false);
      setPendingNRRow(null);
      refetch();
    } catch (e) {
      showToast(e?.message ?? "Failed", "crimson");
    }
  };

  const handleShowAll = () => {
    setSp({ group_limit: "all", filter: filter() });
  };

  const CHIP_LABELS = {
    open: "Open",
    overdue: "Overdue",
    mine: "Mine",
    ai: "AI-fixed",
    resolved: "Resolved",
    not_required: "Not required",
  };

  // Fall back to old My Work when the backend has MY_WORK_TASKS_ENABLED=False
  return (
    <Show when={!enabled()} fallback={
      <div class="px-4 sm:px-6 lg:px-8 py-6 min-h-screen bg-gray-50 dark:bg-[#0d1120]">
        {/* Header */}
        <div class="flex flex-wrap items-start justify-between gap-4 mb-6">
          <div>
            <div class="flex flex-wrap items-center gap-2 text-[13px] text-brand-mute dark:text-gray-400 mb-1">
              <span class="font-semibold">My work</span>
              <span>·</span>
              <span>{new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</span>
              <span>·</span>
              <span>{scope()?.label ?? "All clients"}</span>
            </div>
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 class="text-xl font-extrabold text-brand-ink dark:text-gray-50 tracking-tight">{headlineSentence()}</h1>
              <AboutChip />
            </div>
            <Show when={aiFixedText()}>
              <p class="mt-1 text-sm text-brand-mute dark:text-gray-400">{aiFixedText()}</p>
            </Show>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <Show when={isAdmin() && scope()?.cm_filter_allowed}>
              <select
                class={inputCls + " !w-auto text-sm"}
                value={sp.cm ?? ""}
                onChange={(e) => setSp({ cm: e.currentTarget.value || undefined })}
              >
                <option value="">All CMs</option>
              </select>
            </Show>
            <Button kind="ghost" onClick={() => setShowLogComplaint(true)}>+ Log complaint</Button>
            <Button kind="ghost" onClick={() => setShowAssignTask(true)}>+ Assign task</Button>
          </div>
        </div>

        {/* Stat tiles */}
        <Show when={!data.loading}>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
            <Show when={isAdmin()}>
              <Card class="px-4 py-3">
                <p class="text-[13px] text-brand-mute dark:text-gray-400 font-medium">Open</p>
                <p class="text-xl font-bold tabular-nums text-brand-ink dark:text-gray-50 mt-1">{headline()?.open ?? 0}</p>
              </Card>
              <Card class="px-4 py-3">
                <p class="text-[13px] text-brand-mute dark:text-gray-400 font-medium">Overdue</p>
                <p class={`text-xl font-bold tabular-nums mt-1 ${(headline()?.overdue ?? 0) > 0 ? "text-red-500" : "text-brand-ink dark:text-gray-50"}`}>
                  {headline()?.overdue ?? 0}
                </p>
              </Card>
              <Card class="px-4 py-3">
                <p class="text-[13px] text-brand-mute dark:text-gray-400 font-medium">Fixed by AI today</p>
                <p class="text-xl font-bold tabular-nums text-violet-600 dark:text-violet-300 mt-1">{headline()?.fixed_by_ai_today ?? 0}</p>
              </Card>
              <Card class="px-4 py-3">
                <p class="text-[13px] text-brand-mute dark:text-gray-400 font-medium">Resolved today</p>
                <p class="text-xl font-bold tabular-nums text-status-green dark:text-green-300 mt-1">{headline()?.resolved_today ?? 0}</p>
              </Card>
            </Show>
            <Show when={!isAdmin()}>
              <Card class="px-4 py-3">
                <p class="text-[13px] text-brand-mute dark:text-gray-400 font-medium">My open tasks</p>
                <p class="text-xl font-bold tabular-nums text-brand-ink dark:text-gray-50 mt-1">{headline()?.open ?? 0}</p>
              </Card>
              <Card class="px-4 py-3">
                <p class="text-[13px] text-brand-mute dark:text-gray-400 font-medium">Overdue</p>
                <p class={`text-xl font-bold tabular-nums mt-1 ${(headline()?.overdue ?? 0) > 0 ? "text-red-500" : "text-brand-ink dark:text-gray-50"}`}>
                  {headline()?.overdue ?? 0}
                </p>
              </Card>
              <Card class="px-4 py-3">
                <p class="text-[13px] text-brand-mute dark:text-gray-400 font-medium">Fixed by AI today</p>
                <p class="text-xl font-bold tabular-nums text-violet-600 dark:text-violet-300 mt-1">{headline()?.fixed_by_ai_today ?? 0}</p>
              </Card>
              <Card class="px-4 py-3">
                <p class="text-[13px] text-brand-mute dark:text-gray-400 font-medium">Resolved this week</p>
                <p class="text-xl font-bold tabular-nums text-status-green dark:text-green-300 mt-1">{headline()?.resolved_week ?? 0}</p>
              </Card>
            </Show>
          </div>
        </Show>

        {/* Filter chips */}
        <div class="flex flex-wrap items-center gap-2 mb-5">
          <For each={Object.entries(CHIP_LABELS)}>
            {([key, label]) => (
              <Show when={chips()[key] != null}>
                <button
                  onClick={() => handleChip(key)}
                  class={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-semibold transition border ${
                    filter() === key
                      ? "bg-brand-crimson text-white border-brand-crimson"
                      : "bg-white dark:bg-gray-800 text-brand-mute dark:text-gray-300 border-brand-line dark:border-gray-600 hover:border-brand-crimson hover:text-brand-crimson"
                  }`}
                >
                  {label}
                  <Show when={(chips()[key] ?? 0) > 0}>
                    <span class={`text-[13px] font-bold ${filter() === key ? "text-white/80" : "text-brand-grey"}`}>
                      {chips()[key]}
                    </span>
                  </Show>
                </button>
              </Show>
            )}
          </For>
          <span class="ml-auto text-[13px] text-brand-mute dark:text-gray-500">Most urgent first</span>
        </div>

        {/* Table */}
        <Show when={!data.loading} fallback={<Loading />}>
          <Show when={data.error}><ErrorNote error={data.error} /></Show>
          <Card class="overflow-hidden">
            <table class="w-full table-fixed">
              <thead>
                <tr class="border-b border-brand-line dark:border-gray-700">
                  <th class="py-2.5" style="width:20px;padding-left:28px;padding-right:0;" />
                  <th class="py-2.5 px-6 text-left text-[13px] uppercase tracking-wide font-bold text-brand-grey">Task</th>
                  <th class="py-2.5 px-6 text-left text-[13px] uppercase tracking-wide font-bold text-brand-grey" style="width:170px;">Owner</th>
                  <th class="py-2.5 px-6 text-left text-[13px] uppercase tracking-wide font-bold text-brand-grey" style="width:120px;">Due</th>
                  <th class="py-2.5 px-6 text-left text-[13px] uppercase tracking-wide font-bold text-brand-grey" style="width:170px;">Status</th>
                  <th class="py-2.5 px-6 text-left text-[13px] uppercase tracking-wide font-bold text-brand-grey" style="width:150px;padding-right:28px;">Action</th>
                </tr>
              </thead>
              <Show when={groups().length > 0} fallback={
                <tbody><tr><td colspan="6"><Empty>No tasks here.</Empty></td></tr></tbody>
              }>
                <For each={groups()}>
                  {(group) => (
                    <GroupBlock
                      group={group}
                      onRowClick={handleRowClick}
                      onStatusChange={handleStatusChange}
                      onShowAll={handleShowAll}
                    />
                  )}
                </For>
              </Show>
            </table>
            {/* Footer line */}
            <Show when={footer() && (footer().resolved_on_own > 0 || footer().not_required > 0)}>
              <div class="px-7 py-3 border-t border-brand-line dark:border-gray-700 text-[13px] text-brand-mute dark:text-gray-500">
                {footer().resolved_on_own > 0 && `${footer().resolved_on_own} resolved on their own`}
                {footer().resolved_on_own > 0 && footer().not_required > 0 && " · "}
                {footer().not_required > 0 && `${footer().not_required} not required`}
              </div>
            </Show>
          </Card>
        </Show>

        {/* Admin cards — team table + noisiest alerts */}
        <Show when={isAdmin() && (team() || noisy())}>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
            <Show when={team()}>
              <Card class="p-4">
                <p class="text-[13px] font-bold uppercase tracking-wide text-brand-mute dark:text-gray-400 mb-3">Team today</p>
                <table class="w-full text-[13px]">
                  <thead>
                    <tr class="text-[13px] uppercase tracking-wide text-brand-grey border-b border-brand-line dark:border-gray-700">
                      <th class="text-left pb-1.5">Person</th>
                      <th class="text-right pb-1.5">Open</th>
                      <th class="text-right pb-1.5">Late</th>
                      <th class="text-right pb-1.5">Done</th>
                      <th class="text-right pb-1.5">Avg fix</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={team()}>
                      {(r) => (
                        <tr class="border-b border-[#F0F3F8] dark:border-gray-800">
                          <td class="py-1.5 font-semibold text-brand-ink dark:text-gray-100">{r.name}</td>
                          <td class="py-1.5 text-right tabular-nums">{r.open}</td>
                          <td class={`py-1.5 text-right tabular-nums ${r.late > 0 ? "text-red-500" : ""}`}>{r.late}</td>
                          <td class="py-1.5 text-right tabular-nums text-status-green dark:text-green-300">{r.done}</td>
                          <td class="py-1.5 text-right tabular-nums text-brand-mute dark:text-gray-400">
                            {r.avg_fix_min != null ? `${Math.round(r.avg_fix_min / 60)} h` : "—"}
                          </td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </Card>
            </Show>
            <Show when={noisy()}>
              <Card class="p-4">
                <div class="flex items-center justify-between mb-3">
                  <p class="text-[13px] font-bold uppercase tracking-wide text-brand-mute dark:text-gray-400">Noisiest alerts this week</p>
                  <a href="/alert-settings" class="text-[13px] text-brand-crimson hover:underline">Tune these rules</a>
                </div>
                <div class="space-y-2">
                  <For each={noisy()}>
                    {(r) => (
                      <div class="flex items-center justify-between gap-3 py-1.5 border-b border-[#F0F3F8] dark:border-gray-800">
                        <div class="min-w-0">
                          <p class="text-[13px] font-semibold text-brand-ink dark:text-gray-100 truncate">{r.title}</p>
                          <Show when={r.note}>
                            <p class="text-[13px] text-brand-mute dark:text-gray-500 truncate">"{r.note}"</p>
                          </Show>
                        </div>
                        <span class="text-[13px] font-bold text-brand-mute dark:text-gray-400 flex-shrink-0">{r.count}&times;</span>
                      </div>
                    )}
                  </For>
                </div>
              </Card>
            </Show>
          </div>
        </Show>

        {/* Modals */}
        <NotRequiredDialog
          open={showNRDialog()}
          onClose={() => { setShowNRDialog(false); setPendingNRRow(null); }}
          onSave={handleNRSave}
        />
        <Show when={showLogComplaint()}>
          <LogComplaintModal brand onClose={() => setShowLogComplaint(false)} onCreated={() => refetch()} />
        </Show>
        <Show when={showAssignTask()}>
          <AssignTaskModal brand onClose={() => setShowAssignTask(false)} onCreated={() => refetch()} />
        </Show>

        {/* Drawer */}
        <Show when={openTaskId()}>
          <TaskDrawer taskId={openTaskId()} onClose={handleDrawerClose} onRefresh={refetch} />
        </Show>

        <ToastView />
      </div>
    }>
      {/* MY_WORK_TASKS_ENABLED=False — render the previous My Work page unchanged */}
      <OldMyWork />
    </Show>
  );
}
