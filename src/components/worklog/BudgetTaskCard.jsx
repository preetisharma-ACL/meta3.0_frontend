import { createSignal, For, Show } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { taskAction } from "../../services/worklog";
import { OKAY_REASON_MIN, rupees, isNum } from "../../services/budgetControl";
import { showNotice } from "../common/NoticeToast";
import { errorMessage } from "../../utils/apiErrors";
import { fmtDateTime, initialsOf } from "./worklogTokens";

// ─── My work: the Budget control task cards (Step 2g) ────────────────────────
// B1 overspend          the client's CM: Okay (a 20+ character reason when a B2
//                       is open for them), Request more budget, Undo (admin),
//                       Put cut budgets back (after an approved request)
// B2 overspend_repeat   the CM's senior: Reviewed (optional note)
// B3 funds_short        the client's CM: Pay in Ads Manager (the Fund requests
//                       checkout on this account), Undo (admin), Apply (when the
//                       account's auto-adjust is off)
// B4 no_allowed_budget  admin: a list; it closes on its own. Since 16 Dec each
//                       campaign manager also gets one (payload.cm_id) listing
//                       their own such clients, with "Request allowed budget"
//                       per client (the existing request flow; only an admin
//                       sets the limit) or "Requested · waiting for an admin".
// The buttons come from the server's `actions` list, never from the kind alone.
// The texts follow the Tasks table in the Budget control prompt; every figure is
// the server's payload, printed as sent. Styled inside the My work `.wl` paper
// theme (see styles/worklog.css, "budget-control task cards").

const KIND_WORD = {
  overspend: "Over budget",
  overspend_repeat: "Repeat overspend",
  funds_short: "Funds short",
  no_allowed_budget: "No allowed budget",
};

const BRAND_AVATAR = ["#1e3a8a", "#990010"];
const brandAvatar = (seed) => {
  const s = String(seed ?? "");
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0xffff;
  return BRAND_AVATAR[h % BRAND_AVATAR.length];
};

const text = (v) => (v == null ? "" : String(v));
const pct = (factor) => {
  const f = Number(factor);
  if (!Number.isFinite(f) || f <= 0 || f >= 1) return null;
  return `${Math.round((1 - f) * 100)}%`;
};
const untilText = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const t = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
  if (sameDay) return `${t} today`;
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  if (d.toDateString() === tomorrow.toDateString()) return `${t} tomorrow`;
  return `${t} on ${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
};
const isClosed = (it) => ["done", "resolved", "closed"].includes(String(it.status ?? "").toLowerCase());

// The change list B1 and B3 share: "<name>: ₹1,200 → ₹900" or "<name>: paused".
function Changes(props) {
  const list = () => (Array.isArray(props.changes) ? props.changes : []);
  return (
    <Show when={list().length}>
      <ul class="bc-list">
        <For each={list()}>
          {(c) => (
            <li>
              <b>{text(c.name) || `Campaign ${text(c.campaign_id)}`}</b>
              <span class="num">
                {c.paused
                  ? `${isNum(c.before) ? rupees(c.before) + " → " : ""}paused`
                  : `${rupees(c.before)} → ${rupees(c.after)}`}
              </span>
            </li>
          )}
        </For>
      </ul>
    </Show>
  );
}

// An inline reason / note box with a character count.
function ReasonBox(props) {
  const [value, setValue] = createSignal("");
  const min = () => props.min ?? 0;
  const ok = () => value().trim().length >= min();
  return (
    <div class="bc-reason" onClick={(e) => e.stopPropagation()}>
      <label>{props.label}</label>
      <textarea
        rows="2"
        value={value()}
        onInput={(e) => setValue(e.currentTarget.value)}
        placeholder={props.placeholder}
        autofocus
      />
      <div class="row">
        <button type="button" class="btn-primary" disabled={!ok() || props.busy} onClick={() => props.onConfirm(value().trim())}>
          {props.busy ? "Saving…" : props.confirmLabel}
        </button>
        <button type="button" class="btn-ghost" disabled={props.busy} onClick={props.onCancel}>
          Cancel
        </button>
        <Show when={min() > 0}>
          <span class={`count ${ok() ? "" : "short"}`}>
            {value().trim().length}/{min()} characters
          </span>
        </Show>
      </div>
    </div>
  );
}

export default function BudgetTaskCard(props) {
  const navigate = useNavigate();
  const it = () => props.item;
  const p = () => it().payload ?? {};
  const kind = () => it().taskKind;
  const actions = () => new Set(Array.isArray(it().actions) ? it().actions : []);
  const closed = () => isClosed(it());
  const urgent = () => !!it().urgent || !!p().urgent;
  const overdue = () => !!it().overdue || (it().overdueAt && new Date(it().overdueAt).getTime() < Date.now() && !closed());

  const [mode, setMode] = createSignal(null); // "okay" | "reviewed" | "undo" | "put_back" | null
  const [busy, setBusy] = createSignal(false);
  // B4 for a campaign manager: the clients whose request went out from this card, before My work refreshes.
  const [requestedHere, setRequestedHere] = createSignal(new Set());
  const cmList = () => kind() === "no_allowed_budget" && !!p().cm_id;
  const requested = (c) => !!c.requested || requestedHere().has(c.client_id);

  const who = () => {
    if (kind() === "overspend_repeat") return text(p().cm) || "Campaign manager";
    if (kind() === "funds_short") return text(p().account) || it().clientNomenName || "Ad account";
    if (kind() === "no_allowed_budget") return cmList() ? "Your clients" : "All clients";
    return text(p().client) || it().clientNomenName || `Client #${it().clientNomen ?? "—"}`;
  };

  const act = async (action, extra = {}) => {
    setBusy(true);
    try {
      const row = await taskAction(it().id, { action, ...extra });
      showNotice(
        {
          okay: "Noted. The task is closed.",
          reviewed: "Reviewed. The task is closed.",
          undo: "Undone: the budget is back where it was.",
          apply: "Applied on Meta.",
          put_back: "The cut budgets are back, up to the new allowed budget.",
        }[action] ?? "Done.",
      );
      setMode(null);
      props.onChanged?.(row);
    } catch (err) {
      if (err?.status === 422 || err?.code === "reason_required") {
        showNotice(`Write a reason of at least ${OKAY_REASON_MIN} characters first.`, "warn");
      } else if (err?.status === 403) {
        showNotice("Only the task's owner or an admin can do this.", "warn");
      } else {
        showNotice(errorMessage(err, "That didn't go through."), "warn");
      }
    } finally {
      setBusy(false);
    }
  };

  const okay = () => {
    if (it().needsReason) setMode(mode() === "okay" ? null : "okay");
    else act("okay");
  };
  const requestBudget = () => {
    const pre = p().request_prefill ?? {};
    props.onRequestBudget?.({
      clientId: pre.client_id ?? p().client_id ?? null,
      clientName: text(p().client) || it().clientNomenName || "",
      budgetKind: pre.budget_kind || "daily",
      requestedValue: pre.requested_value ?? p().allocated ?? null,
      reason: "",
    });
  };
  // B4 (a campaign manager's list): ask an admin for one client's allowed daily budget, prefilled with what
  // is running now. The same request flow as everywhere else; the row then reads "Requested".
  const requestAllowedFor = (c) => {
    props.onRequestBudget?.({
      clientId: c.client_id ?? null,
      clientName: text(c.client),
      budgetKind: "daily",
      requestedValue: c.allocated ?? null,
      reason: "",
      onSaved: () => setRequestedHere((s) => new Set([...s, c.client_id])),
    });
  };
  const pay = () => {
    const acct = p().account_id ?? it().clientNomen;
    navigate(`/inbox/approvals?section=funds${acct != null ? `&account=${encodeURIComponent(acct)}` : ""}`);
  };

  const cls = () =>
    `card budget${urgent() ? " urgent" : ""}${overdue() ? " overdue" : ""}${closed() ? " closed" : ""}`;

  return (
    <div class={cls()}>
      <div class="card-top">
        <span class="actor">
          <span class="av" style={`background:${brandAvatar(who())}`}>{initialsOf(who())}</span>
          <b>{who()}</b>
        </span>
        <span class="rolechip">{KIND_WORD[kind()] ?? kind()}</span>
        <Show when={urgent() && !closed()}>
          <span class="pill urgent">Urgent</span>
        </Show>
        <span class="time">
          {closed()
            ? "Closed"
            : overdue()
              ? `Overdue${it().overdueAt ? ` since ${fmtDateTime(it().overdueAt)}` : ""}`
              : it().overdueAt
                ? `Due ${fmtDateTime(it().overdueAt)}`
                : it().createdAt
                  ? fmtDateTime(it().createdAt)
                  : "—"}
        </span>
      </div>

      <div class="title">{it().title || KIND_WORD[kind()]}</div>

      {/* ── B1: client over its allowed daily budget ───────────────────── */}
      <Show when={kind() === "overspend"}>
        <p class="bc-text">
          <Show when={isNum(p().over) && isNum(p().allowed)} fallback={text(it().description)}>
            You went <b>{rupees(p().over)}</b> over {text(p().client) || "this client"}'s allowed <b>{rupees(p().allowed)}/day</b>
            <Show when={isNum(p().allocated)}> (running {rupees(p().allocated)}/day)</Show>.
            <Show when={(p().changes ?? []).length}>
              {" "}We changed {p().changes.length === 1 ? "one campaign" : `${p().changes.length} campaigns`}:
            </Show>
          </Show>
        </p>
        <Changes changes={p().changes} />
        <Show when={text(p().could_not)}>
          <p class="bc-note warn">{p().could_not}</p>
        </Show>
        <Show when={Number(p().events_today) > 1}>
          <p class="bc-note">Over {p().events_today} times today.</p>
        </Show>
        <Show when={!closed() && (p().changes ?? []).length}>
          <p class="bc-note">If you need more, request a budget increase.</p>
        </Show>
      </Show>

      {/* ── B2: a CM overspent 3 times in 7 days ───────────────────────── */}
      <Show when={kind() === "overspend_repeat"}>
        <p class="bc-text">
          <b>{text(p().cm) || "This campaign manager"}</b> went over budget{" "}
          <b>{(p().events ?? []).length || "several"} times</b>
          <Show when={p().window_days}> in {p().window_days} days</Show>.
          <Show when={!text(p().cm) && !(p().events ?? []).length}> {text(it().description)}</Show>
        </p>
        <Show when={(p().events ?? []).length}>
          <ul class="bc-list">
            <For each={p().events}>
              {(e) => (
                <li>
                  <span>{fmtDateTime(e.at)}</span>
                  <b>{text(e.client)}</b>
                  <span class="num">{rupees(e.over)} over</span>
                  <Show when={text(e.cut)}><span>· {e.cut}</span></Show>
                  <Show when={text(e.reason)}><span>· “{e.reason}”</span></Show>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </Show>

      {/* ── B3: ad account balance won't last until the top-up ─────────── */}
      <Show when={kind() === "funds_short"}>
        <p class="bc-text">
          <Show when={isNum(p().balance) && isNum(p().need)} fallback={text(it().description)}>
            <b>{rupees(p().balance)} left</b>, {rupees(p().need)} needed until {untilText(p().until) || "the next top-up"}.
            <Show when={(p().changes ?? []).length}>
              {" "}We lowered {p().changes.length} {p().changes.length === 1 ? "campaign" : "campaigns"}
              <Show when={pct(p().factor)}> by {pct(p().factor)}</Show>:
            </Show>
          </Show>
        </p>
        <Changes changes={p().changes} />
        <Show when={isNum(p().topup_amount)}>
          <p class="bc-text">
            Top up <b>{rupees(p().topup_amount)}</b> to restore them. A campaign cut below what it already spent today restarts at midnight on the lower budget.
          </p>
        </Show>
        <Show when={p().paying_now}>
          <p class="bc-note">A payment for this account is on its way, so the job left it alone this hour.</p>
        </Show>
      </Show>

      {/* ── B4: clients with live campaigns but no allowed daily budget ─── */}
      <Show when={kind() === "no_allowed_budget" && !cmList()}>
        <p class="bc-text">
          <b>{(p().clients ?? []).length || "Some"} {(p().clients ?? []).length === 1 ? "client has" : "clients have"}</b> live campaigns but no allowed daily budget. Until it is set, nothing can be cut for them.
        </p>
        <Show when={(p().clients ?? []).length}>
          <ul class="bc-list">
            <For each={p().clients}>
              {(c) => (
                <li>
                  <b>{text(c.client) || `Client ${text(c.client_id)}`}</b>
                  <span>{text(c.live_campaigns)} live</span>
                  <Show when={isNum(c.allocated)}><span class="num">· {rupees(c.allocated)}/day running</span></Show>
                </li>
              )}
            </For>
          </ul>
        </Show>
        <p class="bc-note">Closes on its own once every listed client has an allowed daily budget.</p>
      </Show>

      {/* ── B4 for a campaign manager: their own clients, a request per row ── */}
      <Show when={cmList()}>
        <p class="bc-text">
          <b>{(p().clients ?? []).length || "Some"} of your {(p().clients ?? []).length === 1 ? "clients has" : "clients have"}</b> live campaigns but no allowed daily budget. Only an admin can set one; ask for it here and the row closes once it is set.
        </p>
        <Show when={(p().clients ?? []).length}>
          <ul class="bc-list bc-list-rows">
            <For each={p().clients}>
              {(c) => (
                <li>
                  <b>{text(c.client) || `Client ${text(c.client_id)}`}</b>
                  <span>{text(c.live_campaigns)} live</span>
                  <Show when={isNum(c.allocated)}><span class="num">· {rupees(c.allocated)}/day running</span></Show>
                  <Show
                    when={!closed() && !requested(c)}
                    fallback={<Show when={requested(c)}><span class="waiting">Requested · waiting for an admin</span></Show>}
                  >
                    <button type="button" class="btn-soft mini" disabled={busy()} onClick={() => requestAllowedFor(c)}>
                      Request allowed budget
                    </button>
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </Show>
        <p class="bc-note">Closes on its own once every client listed here has an allowed daily budget.</p>
      </Show>

      <Show when={closed() && text(it().closedReason)}>
        <p class="bc-note">Closed: “{it().closedReason}”</p>
      </Show>

      {/* ── buttons: only what the server listed ──────────────────────── */}
      <Show when={!closed()}>
        <div class="bc-actions">
          <Show when={actions().has("okay")}>
            <button type="button" class="btn-primary" disabled={busy()} onClick={okay}>
              Okay
            </button>
          </Show>
          <Show when={actions().has("request_budget") && !cmList()}>
            <button type="button" class="btn-soft" disabled={busy()} onClick={requestBudget}>
              Request more budget
            </button>
          </Show>
          <Show when={actions().has("put_back")}>
            <button type="button" class="btn-primary" disabled={busy()} onClick={() => setMode(mode() === "put_back" ? null : "put_back")}>
              Put cut budgets back
            </button>
          </Show>
          <Show when={actions().has("pay")}>
            <button type="button" class="btn-primary" disabled={busy()} onClick={pay}>
              Pay in Ads Manager
            </button>
          </Show>
          <Show when={actions().has("apply")}>
            <button type="button" class="btn-soft" disabled={busy()} onClick={() => act("apply")}>
              {busy() ? "Applying…" : "Apply"}
            </button>
          </Show>
          <Show when={actions().has("reviewed")}>
            <button type="button" class="btn-primary" disabled={busy()} onClick={() => setMode(mode() === "reviewed" ? null : "reviewed")}>
              Reviewed
            </button>
          </Show>
          <Show when={actions().has("undo") && props.isAdmin}>
            <button type="button" class="btn-danger" disabled={busy()} onClick={() => setMode(mode() === "undo" ? null : "undo")}>
              Undo
            </button>
          </Show>
          <Show when={kind() === "no_allowed_budget" && !cmList()}>
            <button type="button" class="btn-soft" onClick={() => navigate("/allowed-budget")}>
              Set allowed budgets ›
            </button>
          </Show>
          <Show when={actions().has("okay") && it().needsReason}>
            <span class="hint">A reason is needed: a repeat-overspend review is open for you.</span>
          </Show>
        </div>

        <Show when={mode() === "okay"}>
          <ReasonBox
            label="Why did this happen?"
            placeholder="The senior reviewing the repeat overspends reads this."
            min={OKAY_REASON_MIN}
            confirmLabel="Okay, close it"
            busy={busy()}
            onConfirm={(reason) => act("okay", { reason })}
            onCancel={() => setMode(null)}
          />
        </Show>
        <Show when={mode() === "reviewed"}>
          <ReasonBox
            label="Note (optional)"
            placeholder="Anything the campaign manager should hear."
            min={0}
            confirmLabel="Mark reviewed"
            busy={busy()}
            onConfirm={(note) => act("reviewed", note ? { note } : {})}
            onCancel={() => setMode(null)}
          />
        </Show>
        <Show when={mode() === "undo"}>
          <div class="bc-reason">
            <label>Undo this change?</label>
            <p class="bc-text" style="margin-top:0">
              Every campaign this task changed goes back to its earlier budget and status on Meta.{" "}
              {kind() === "overspend" ? "The client is skipped for the rest of today." : "The account is skipped for the rest of today."}
            </p>
            <div class="row">
              <button type="button" class="btn-primary" disabled={busy()} onClick={() => act("undo")}>
                {busy() ? "Undoing…" : "Yes, undo it"}
              </button>
              <button type="button" class="btn-ghost" disabled={busy()} onClick={() => setMode(null)}>Cancel</button>
            </div>
          </div>
        </Show>
        <Show when={mode() === "put_back"}>
          <div class="bc-reason">
            <label>Put the cut budgets back?</label>
            <p class="bc-text" style="margin-top:0">
              The budget request was approved. The campaigns cut today go back up, best campaign first, up to the new allowed budget. This writes to Meta.
            </p>
            <div class="row">
              <button type="button" class="btn-primary" disabled={busy()} onClick={() => act("put_back")}>
                {busy() ? "Restoring…" : "Yes, put them back"}
              </button>
              <button type="button" class="btn-ghost" disabled={busy()} onClick={() => setMode(null)}>Cancel</button>
            </div>
          </div>
        </Show>
      </Show>
    </div>
  );
}
