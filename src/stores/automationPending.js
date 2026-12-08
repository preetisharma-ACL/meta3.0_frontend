import { createSignal } from "solid-js";
import { automationSummary } from "../services/automation";

// Count for the Inbox ▸ Approvals badge: AI actions this person can approve,
// plus learning suggestions for admin. Same pattern as budgetGuardPending:
// a failed poll keeps the last number rather than hiding the badge.
const [automationPending, setAutomationPending] = createSignal(0);
const [killSwitchOn, setKillSwitchOn] = createSignal(false);
export { automationPending, killSwitchOn };

const ROLES = ["admin", "campaign_manager"];
export const canSeeAutomation = () => {
  try {
    const auth = JSON.parse(localStorage.getItem("auth") || "{}");
    return !!auth?.token && ROLES.includes(auth?.role);
  } catch {
    return false;
  }
};

let inFlight = null;
export const refreshAutomationPending = async () => {
  if (!canSeeAutomation()) return;
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const r = await automationSummary();
      const d = r?.data || {};
      setAutomationPending(Number(d.approvals_waiting || 0) + Number(d.suggestions_waiting || 0));
      setKillSwitchOn(!!d.kill_switch);
    } catch (err) {
      console.warn("[automation] pending refresh failed:", err?.message);
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
};

let timer = null;
export const watchAutomationPending = () => {
  if (!canSeeAutomation()) return;
  refreshAutomationPending();
  if (timer) return;
  timer = setInterval(refreshAutomationPending, 60_000);
};
