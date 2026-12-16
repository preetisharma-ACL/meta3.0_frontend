import { createStore } from "solid-js/store";
import { idealCplStatus } from "../services/cplSetup";

// ─── Does this project have an ideal CPL? ────────────────────────────────────
// What every "Ask for ideal CPL" button reads. A page like Campaigns or CPL alert rules shows
// one button per row and many rows share a project, so the answer is asked for ONCE per
// project (GET status/) and every button for that project reads the same entry. When one of
// them sends a request, the entry changes and every other button for the project turns into
// "Asked · waiting" at the same moment.
//
// An entry lives for a few minutes, then the next button to mount asks again: long enough for
// a page load, short enough that a value set on the setup screen shows up on the next visit.
//
// entry = { loading, error, ideal_cpl, request, can_ask, can_set, assignees, at }

const TTL_MS = 3 * 60_000;
// A page with 200 rows across 40 projects must not fire 40 requests at once.
const AT_ONCE = 4;

const [entries, setEntries] = createStore({});
const inFlight = new Map();
const waiting = [];
let running = 0;

const key = (projectId, clientId) => `${projectId}:${clientId ?? ""}`;

const pump = () => {
  while (running < AT_ONCE && waiting.length) {
    const job = waiting.shift();
    running++;
    job().finally(() => { running--; pump(); });
  }
};

const fetchOne = (k, projectId, clientId) => {
  if (inFlight.has(k)) return inFlight.get(k);
  const p = new Promise((resolve) => {
    waiting.push(async () => {
      try {
        const r = await idealCplStatus(projectId, clientId);
        const d = r?.data ?? r ?? {};
        setEntries(k, {
          loading: false, error: null, at: Date.now(),
          ideal_cpl: d.ideal_cpl ?? null, request: d.request ?? null,
          can_ask: d.can_ask === true, can_set: d.can_set === true,
          assignees: Array.isArray(d.assignees) ? d.assignees : [],
        });
      } catch (e) {
        setEntries(k, { loading: false, error: e?.message || "Could not check", at: Date.now() });
      } finally {
        inFlight.delete(k);
        resolve();
      }
    });
    pump();
  });
  inFlight.set(k, p);
  return p;
};

// The entry for a project (and, where the page knows it, the client). Reactive: read it inside
// JSX or a memo. Asks the server the first time, and again once the entry is stale. Until the
// first answer the entry is undefined, which callers treat as "still checking". The store is
// never written during the read itself (a write inside a tracked read re-runs the reader).
export const idealCplEntry = (projectId, clientId) => {
  if (projectId == null) return null;
  const k = key(projectId, clientId);
  const e = entries[k];
  if (!e || (!e.loading && Date.now() - (e.at || 0) > TTL_MS && !inFlight.has(k))) {
    queueMicrotask(() => {
      if (!entries[k]) setEntries(k, { loading: true, error: null, at: 0 });
      fetchOne(k, projectId, clientId);
    });
  }
  return e;
};

// After a request is sent: every button for the project shows it at once.
export const noteRequestSent = (projectId, clientId, request) => {
  Object.keys(entries).forEach((k) => {
    if (k.startsWith(`${projectId}:`)) setEntries(k, "request", request);
  });
  if (!entries[key(projectId, clientId)]) {
    setEntries(key(projectId, clientId), { loading: false, error: null, at: Date.now(), request });
  }
};

// The project already had a value (the server said so instead of creating a request).
export const noteIdealCpl = (projectId, idealCpl) => {
  Object.keys(entries).forEach((k) => {
    if (k.startsWith(`${projectId}:`)) setEntries(k, { ideal_cpl: idealCpl, request: null });
  });
};

// Ask again next time (after a save on the setup screen, for instance).
export const forgetIdealCplStatus = (projectId) => {
  Object.keys(entries).forEach((k) => {
    if (projectId == null || k.startsWith(`${projectId}:`)) setEntries(k, undefined);
  });
};
