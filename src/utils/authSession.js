// ─── Sessions: keep the new refresh token, sign out properly, two-step sign-in ──
// Security SEC-13 (Dec 2026). No imports on purpose: scripts/verify-auth.mjs runs
// these functions directly with a stand-in window, storage and fetch.
//
// WHY THE REFRESH KEEPER EXISTS. The server now gives a NEW refresh token on every
// refresh and refuses the old one (simplejwt rotation + blacklist). The refresh
// itself lives in src/api/api.js, which by project rule is not changed, and it
// keeps the old refresh token. So installRefreshKeeper() wraps window.fetch once,
// at start-up: when a refresh answer comes back it notes the new pair
// {access, refresh}, and as soon as api.js has written the new access token to
// localStorage, it puts the new refresh token next to it. It reacts to api.js's
// own "token_refresh" broadcast, to writes from other tabs ("storage" events), and
// polls briefly as a fallback, so the order of those never matters.
//
// It also covers two tabs refreshing at the same moment (a browser that reopens
// several tabs at once, say): the slower one sends a refresh token the faster one
// has just used up, and gets 401. The keeper then waits up to 3 seconds for the
// other tab to store its new refresh token and sends the refresh again with that
// one (up to 3 times), so api.js only ever sees the good answer.
//
// When the server refuses a token anyway (signed out elsewhere, password changed,
// login switched off), api.js does what it always did: softLogout() clears the
// session and the app goes to /login.

export const AUTH_KEY = "auth";

const trimSlash = (s) => String(s || "").replace(/\/+$/, "");

export const isRefreshCall = (url, method, baseUrl) =>
  String(method || "GET").toUpperCase() === "POST" &&
  trimSlash(String(url || "").split("?")[0]) === `${trimSlash(baseUrl)}/auth/refresh`;

// The tokens in a refresh answer. The server puts them at the top level and in
// `data`; either is accepted.
export const tokensFromRefreshBody = (body) => {
  const access = body?.access ?? body?.data?.access ?? body?.access_token ?? body?.data?.access_token ?? null;
  const refresh = body?.refresh ?? body?.data?.refresh ?? body?.refresh_token ?? body?.data?.refresh_token ?? null;
  return { access, refresh };
};

export const refreshSentIn = (init) => {
  try {
    return JSON.parse(init?.body || "null")?.refresh ?? null;
  } catch {
    return null;
  }
};

// The stored session with the new refresh token put in, or null when nothing has
// to change: no session, a different access token (another refresh came after
// this one, or the person signed out), or the new token is already there.
export const withRotatedRefresh = (authRaw, pending) => {
  if (!pending?.access || !pending?.refresh) return null;
  let auth = null;
  try {
    auth = JSON.parse(authRaw || "null");
  } catch {
    return null;
  }
  if (!auth || auth.token !== pending.access || auth.refreshToken === pending.refresh) return null;
  return JSON.stringify({ ...auth, refreshToken: pending.refresh });
};

export function installRefreshKeeper({
  win = globalThis.window,
  baseUrl,
  pollMs = 50,
  pollFor = 5000,
  waitMs = 3000,
  waitStepMs = 100,
  maxRetries = 3,
} = {}) {
  if (!win?.fetch || win.__refreshKeeper) return win?.__refreshKeeper || null;
  const storage = win.localStorage;
  const realFetch = win.fetch.bind(win);
  const later = (ms) => new Promise((resolve) => (win.setTimeout || setTimeout)(resolve, ms));
  let pending = null;
  let pollTimer = null;

  const storedRefresh = () => {
    try {
      return JSON.parse(storage.getItem(AUTH_KEY) || "null")?.refreshToken ?? null;
    } catch {
      return null;
    }
  };

  // A refresh token other than `sent`, once another tab has stored one; null
  // when nothing changes in time or the session is gone (signed out).
  const otherTokenSoon = async (sent) => {
    const until = Date.now() + waitMs;
    for (;;) {
      const now = storedRefresh();
      if (!now) return null;
      if (now !== sent) return now;
      if (Date.now() >= until) return null;
      await later(waitStepMs);
    }
  };

  const apply = () => {
    if (!pending) return false;
    const next = withRotatedRefresh(storage.getItem(AUTH_KEY), pending);
    if (next) storage.setItem(AUTH_KEY, next);
    return Boolean(next);
  };

  const startPolling = () => {
    if (pollTimer || !win.setInterval) return;
    const until = Date.now() + pollFor;
    pollTimer = win.setInterval(() => {
      apply();
      if (Date.now() > until) {
        win.clearInterval(pollTimer);
        pollTimer = null;
      }
    }, pollMs);
  };

  const keeperFetch = async (input, init) => {
    const url = typeof input === "string" ? input : input?.url;
    const method = init?.method || input?.method;
    if (!isRefreshCall(url, method, baseUrl)) return realFetch(input, init);

    let res = await realFetch(input, init);
    let sent = refreshSentIn(init);
    // 401: another tab may have used this refresh token a moment ago. Only a
    // refused token is worth another go (not 429, not a server error).
    for (let tries = 0; res.status === 401 && sent && tries < maxRetries; tries++) {
      const other = await otherTokenSoon(sent);
      if (!other) break;
      sent = other;
      res = await realFetch(input, { ...init, body: JSON.stringify({ refresh: other }) });
    }
    if (res.ok) {
      try {
        const { access, refresh } = tokensFromRefreshBody(await res.clone().json());
        if (access && refresh) {
          pending = { access, refresh };
          startPolling();
        }
      } catch {}
    }
    return res;
  };

  win.fetch = keeperFetch;
  try {
    const ch = new win.BroadcastChannel("token_refresh");
    ch.onmessage = () => apply();
  } catch {}
  try {
    win.addEventListener?.("storage", (e) => {
      if (!e || e.key === AUTH_KEY) apply();
    });
  } catch {}

  const keeper = { apply, pending: () => pending };
  win.__refreshKeeper = keeper;
  return keeper;
}

// Sign-out ends the refresh token on the server too (POST /auth/logout/), so a
// copied token stops working. Fire and forget: keepalive lets it finish while
// the page goes to /login, and signing out never waits for or depends on it.
export function logoutOnServer({ baseUrl, storage = globalThis.localStorage, fetchImpl = globalThis.fetch } = {}) {
  try {
    const refresh = JSON.parse(storage?.getItem(AUTH_KEY) || "null")?.refreshToken;
    if (!refresh || !fetchImpl) return false;
    fetchImpl(`${trimSlash(baseUrl)}/auth/logout/`, {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh }),
    }).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

// What the login screen should do with an error from POST /auth/login/:
//   "code"   ask for the 6-digit code (or a recovery code) and send again
//   "wrong"  the code did not work: say so, stay on the code step
//   "setup"  two-step sign-in has to be set up first (err.data.data.setup_token)
//   null     an ordinary failure (wrong password, too many attempts, ...)
export const twoFactorStep = (err) =>
  ({
    two_factor_required: "code",
    two_factor_invalid: "wrong",
    two_factor_setup_required: "setup",
  })[err?.code] ?? null;

export const setupTokenFrom = (err) => err?.data?.data?.setup_token ?? null;

// The key shown for typing into an authenticator app, in groups of four.
export const groupKey = (secret) => (String(secret || "").match(/.{1,4}/g) || []).join(" ");
