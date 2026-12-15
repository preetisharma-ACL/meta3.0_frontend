import { createSignal, For, Show } from "solid-js";
import Swal from "sweetalert2";
import { requestBudgetIncrease } from "../../services/allowedBudget";
import { errorMessage } from "../../utils/apiErrors";

// ─── Request a budget increase ────────────────────────────────────────────────
// The one request form for the whole app. It was the RequestModal inside
// pages/budget/AllowedBudget.jsx; Budget control (Step 2g) moved it here so the
// same form opens from a My work task (B1 "Request more budget") and from the
// "stop it at the door" refusal on a budget change or a launch, prefilled with
// what the campaign manager was trying to run. The request itself is unchanged:
// POST /cm/allowed-budget/clients/<id>/request/ { budget_kind, requested_value,
// reason }; an admin approves it on Clients ▸ Allowed budget ▸ Requests.
//
// Props, either shape:
//   client      the Allowed budget row { client_id, name, allowed_daily_budget,
//               allowed_monthly_budget } (the Allowed budget page keeps passing this)
//   clientId, clientName, budgetKind ("daily" | "monthly"), requestedValue, reason
//               the prefill (from a task payload's request_prefill or a 422 body)
//   allowedDaily, allowedMonthly   optional current ceilings for the caption
//   onClose()   required
//   onSaved()   optional, after a successful submit

const money2 = (v) => {
  if (v == null || v === "") return null;
  const n = parseFloat(v);
  if (!isFinite(n)) return null;
  return `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

// titleText, not title: SweetAlert2 parses `title` as HTML.
const toast = (icon, title) =>
  Swal.fire({ icon, titleText: title, toast: true, position: "top-end", timer: 3500, showConfirmButton: false });

const INPUT =
  "w-full px-3 py-2 rounded-lg border border-[#e3e5ee] dark:border-gray-600 bg-gray-50 dark:bg-gray-800 dark:text-white focus:ring-2 focus:ring-[#990010]/25 focus:border-[#990010] outline-none";

function Shell(props) {
  return (
    <div class="fixed inset-0 z-[90] flex items-center justify-center p-4">
      <div class="fixed inset-0 bg-[#101D31]/40 backdrop-blur-sm" onClick={props.onClose} />
      <div
        class="relative z-10 w-full max-w-md bg-gray-50 dark:bg-gray-900 rounded-2xl border border-[#e3e5ee] dark:border-gray-700 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div class="flex items-center justify-between px-5 py-4 border-b border-[#e3e5ee] dark:border-gray-800">
          <div>
            <h2 class="text-base font-bold text-[#141826] dark:text-white">{props.title}</h2>
            <Show when={props.subtitle}>
              <p class="text-xs text-[#5d6478] dark:text-gray-400">{props.subtitle}</p>
            </Show>
          </div>
          <button
            type="button"
            onClick={props.onClose}
            aria-label="Close"
            class="w-8 h-8 rounded-full flex items-center justify-center text-[#8f96ad] hover:bg-[#F1F4F9] dark:hover:bg-gray-800"
          >
            ✕
          </button>
        </div>
        <div class="px-5 py-5">{props.children}</div>
      </div>
    </div>
  );
}

export default function RequestBudgetModal(props) {
  const clientId = () => props.client?.client_id ?? props.clientId ?? null;
  const clientName = () => props.client?.name ?? props.clientName ?? "";
  const allowedDaily = () => props.client?.allowed_daily_budget ?? props.allowedDaily ?? null;
  const allowedMonthly = () => props.client?.allowed_monthly_budget ?? props.allowedMonthly ?? null;

  const startKind = props.budgetKind === "monthly" ? "monthly" : "daily";
  const startValue =
    props.requestedValue != null && props.requestedValue !== "" && isFinite(parseFloat(props.requestedValue))
      ? String(parseFloat(props.requestedValue))
      : "";

  const [kind, setKind] = createSignal(startKind);
  const [value, setValue] = createSignal(startValue);
  const [reason, setReason] = createSignal(props.reason ?? "");
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal("");

  const currentCeiling = () => (kind() === "daily" ? allowedDaily() : allowedMonthly());

  const submit = async (e) => {
    e.preventDefault();
    if (value() === "" || clientId() == null) return;
    setSaving(true);
    setError("");
    try {
      await requestBudgetIncrease(clientId(), {
        budget_kind: kind(),
        requested_value: String(value()),
        reason: reason(),
      });
      toast("success", "Request submitted for approval");
      props.onSaved?.();
      props.onClose();
    } catch (err) {
      const msg = errorMessage(err, "Failed to submit request");
      setError(msg);
      toast("error", msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Shell title="Request increase" subtitle={clientName()} onClose={props.onClose}>
      <form onSubmit={submit} class="space-y-4">
        <div>
          <label class="block text-sm font-semibold text-[#1A2B45] dark:text-gray-300 mb-1.5">Budget type</label>
          <div class="flex gap-2">
            <For each={[{ k: "daily", l: "Daily" }, { k: "monthly", l: "Monthly" }]}>
              {(o) => (
                <button
                  type="button"
                  onClick={() => setKind(o.k)}
                  class={`flex-1 px-3 py-2 text-sm rounded-lg border font-bold ${
                    kind() === o.k
                      ? "border-[#990010] bg-[#fbe9ea] dark:bg-red-900/20 text-[#990010] dark:text-red-300"
                      : "border-[#e3e5ee] dark:border-gray-600 text-[#5d6478] dark:text-gray-300"
                  }`}
                >
                  {o.l}
                </button>
              )}
            </For>
          </div>
          <Show when={props.client || allowedDaily() != null || allowedMonthly() != null}>
            <p class="text-xs text-[#8f96ad] dark:text-gray-500 mt-1">
              Current {kind()} budget: {currentCeiling() == null ? "Not set" : money2(currentCeiling())}
            </p>
          </Show>
        </div>
        <div>
          <label class="block text-sm font-semibold text-[#1A2B45] dark:text-gray-300 mb-1">Requested value (₹)</label>
          <input
            type="number"
            min="0"
            step="0.01"
            required
            value={value()}
            onInput={(e) => setValue(e.target.value)}
            class={INPUT}
          />
          <Show when={startValue}>
            <p class="text-xs text-[#8f96ad] dark:text-gray-500 mt-1">Filled in with what is running now. Change it if you need a different figure.</p>
          </Show>
        </div>
        <div>
          <label class="block text-sm font-semibold text-[#1A2B45] dark:text-gray-300 mb-1">Reason</label>
          <textarea
            rows="3"
            value={reason()}
            onInput={(e) => setReason(e.target.value)}
            placeholder="Why is this increase needed?"
            class={`${INPUT} resize-none`}
          />
        </div>
        <Show when={error()}>
          <p role="alert" class="text-sm text-[#990010] dark:text-red-300">{error()}</p>
        </Show>
        <div class="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={props.onClose}
            class="px-4 py-2 text-sm rounded-lg border border-[#e3e5ee] dark:border-gray-600 text-[#5d6478] dark:text-gray-300 hover:bg-[#F8FAFC] dark:hover:bg-gray-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving() || value() === "" || clientId() == null}
            class="px-4 py-2 text-sm rounded-lg bg-[#990010] text-white font-bold hover:bg-[#8E1C2B] disabled:opacity-60"
          >
            {saving() ? "Submitting…" : "Submit request"}
          </button>
        </div>
      </form>
    </Shell>
  );
}
