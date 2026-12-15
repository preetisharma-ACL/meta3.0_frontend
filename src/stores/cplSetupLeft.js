import { createSignal } from "solid-js";
import { cplProgress } from "../services/cplSetup";
import { canUseCplSetup } from "./currentUser";

// ─── Projects still without an ideal CPL ──────────────────────────────────────
// The number on Automation ▸ Set ideal CPLs in the menu. Automation skips every
// campaign whose project has no ideal CPL, so this is "how much of Automation is
// still switched off" — worth one glance from every page.
//
// Same rules as the other menu counters (see budgetGuardPending.js): it starts
// at 0 and the menu shows a badge only above zero, and a failed read keeps the
// last number instead of dropping to "nothing left".
//
// It is asked for with GET progress/, which only counts. GET next/ would also
// hand this person a card and hold it for ten minutes, on every page they open.

const [left, setLeft] = createSignal(0);

// The page already holds the counter after every Save and Skip; pushing it here
// keeps the menu in step without a second request.
export const setCplSetupLeft = (n) => {
  const v = Number(n);
  if (Number.isFinite(v) && v >= 0) setLeft(v);
};

let inFlight = null;

export const refreshCplSetupLeft = async () => {
  if (!canUseCplSetup()) return;
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const r = await cplProgress();
      setCplSetupLeft(r?.data?.left);
    } catch (err) {
      console.warn("[cplSetup] counter refresh failed:", err?.message);
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
};

// The backlog moves when a person saves a card, not by itself, so a slow poll is
// plenty — and none at all while the tab is in the background.
const POLL_MS = 5 * 60_000;
let timer = null;

const watch = () => {
  if (timer || !canUseCplSetup()) return;
  refreshCplSetupLeft();
  timer = setInterval(() => {
    if (!document.hidden) refreshCplSetupLeft();
  }, POLL_MS);
};

// Read by the menu. Who may open the screen is only known for certain once
// /auth/me has answered (the CMs the server lists), so the watch starts from the
// first read that is allowed rather than from the sidebar's onMount — and the
// menu re-reads this by itself when that answer arrives. Anybody else gets 0 and
// no request is ever made for them.
export const cplSetupLeft = () => {
  if (!canUseCplSetup()) return 0;
  if (!timer) queueMicrotask(watch);
  return left();
};
