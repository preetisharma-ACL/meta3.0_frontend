// Checks the sign-in and session rules of Security SEC-13 and SEC-22.
// Run: node scripts/verify-auth.mjs   (part of `npm run verify`)
//
// WHAT IS CHECKED, AND WHY IT MATTERS
//   • After login, `?next=` sends a person only to a path on this site. "//x",
//     "/\x", a tab or a full address would hand a freshly signed-in person to
//     someone else's page (an open redirect).
//   • The server now gives a new refresh token on every refresh and refuses the
//     old one. src/api/api.js is not changed (project rule), so the keeper in
//     src/utils/authSession.js has to store the new one. This script runs the
//     REAL api.js against a stand-in server to show that it does, that two tabs
//     refreshing at once do not sign each other out, and that a refused token
//     still ends the session the way it always did (auth removed, "auth-logout").
//   • Sign-out tells the server (POST /auth/logout/), and the login screen reads
//     the two-step sign-in answers correctly.
//
// Nothing here goes over the network: fetch is a stand-in for the whole run.

// Lets the real modules below be imported outside Vite: see the shim for why.
import "./vite-env-shim.mjs";
import { registerHooks } from "node:module";

// Vite resolves extensionless relative imports ("../stores/cmScope"); Node does
// not. Same resolve hook as scripts/verify-online-pay.mjs.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) {
        return nextResolve(specifier + ".js", context);
      }
      throw err;
    }
  },
});

let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : " " + extra}`);
  if (!cond) failures++;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ── A browser stand-in: storage, events, and a fetch that is the test server ──
const memoryStorage = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear(),
  };
};
const events = new EventTarget();
const dispatched = [];
globalThis.localStorage = memoryStorage();
globalThis.sessionStorage = memoryStorage();
globalThis.window = globalThis;
globalThis.addEventListener = (t, fn) => events.addEventListener(t, fn);
globalThis.removeEventListener = (t, fn) => events.removeEventListener(t, fn);
globalThis.dispatchEvent = (e) => {
  dispatched.push(e.type);
  return events.dispatchEvent(e);
};
globalThis.location ??= { origin: "https://reports.aajneeti.social", search: "" };
globalThis.atob ??= (b) => Buffer.from(b, "base64").toString("binary");

// A made-up JWT whose only job is to carry an expiry (api.js reads `exp`).
const jwt = (name, expSeconds) =>
  ["e30", Buffer.from(JSON.stringify({ exp: expSeconds, n: name })).toString("base64url"), "c2ln"].join(".");
const soon = () => Math.floor(Date.now() / 1000) + 3600;

// The stand-in server: refresh tokens are single-use, like simplejwt with the
// blacklist; an access token is good until the next one is issued.
const server = {
  refreshable: new Map(), // refresh token -> true while it may be used
  goodAccess: new Set(),
  calls: [],
  counter: 0,
  issue() {
    this.counter += 1;
    const access = jwt(`a${this.counter}`, soon());
    const refresh = `r${this.counter}`;
    this.goodAccess.add(access);
    this.refreshable.set(refresh, true);
    return { access, refresh };
  },
  refuseEverything() {
    this.refreshable.clear();
    this.goodAccess.clear();
  },
};
const reply = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u.endsWith("/auth/refresh/") && (init.method || "GET").toUpperCase() === "POST") {
    const sent = JSON.parse(init.body || "{}").refresh;
    server.calls.push(["refresh", sent]);
    if (!server.refreshable.get(sent)) {
      return reply(401, {
        success: false,
        message: "Token is blacklisted",
        error: { code: "token_not_valid", detail: "Token is blacklisted", fields: {} },
        data: null,
      });
    }
    server.refreshable.delete(sent); // used once
    const t = server.issue();
    return reply(200, { success: true, message: "", data: t, ...t });
  }
  const auth = (init.headers || {}).Authorization || "";
  server.calls.push(["get", u.replace(/^.*\/api/, "")]);
  if (!server.goodAccess.has(auth.replace(/^Bearer /, ""))) {
    return reply(401, { success: false, message: "Not signed in", error: { code: "not_authenticated" }, data: null });
  }
  return reply(200, { success: true, message: "", data: { ok: true } });
};

// ── The real modules ──
const { isSafeNext, nextAfterLogin } = await import("../src/utils/loginNext.js");
const S = await import("../src/utils/authSession.js");
const { api, BASE_URL } = await import("../src/api/api.js");

console.log("\nafter login, ?next= only goes to a path on this site (SEC-22)");
check("a plain path is kept", isSafeNext("/dashboard"));
check("a path with a query is kept", isSafeNext("/payment-result?order_id=ABC"));
check("//evil.test is refused", !isSafeNext("//evil.test"));
check("/\\evil.test is refused (a browser reads \\ as /)", !isSafeNext("/\\evil.test"));
check("a backslash later in the path is refused too", !isSafeNext("/a\\b"));
check("https://evil.test is refused", !isSafeNext("https://evil.test"));
check("javascript: is refused", !isSafeNext("javascript:alert(1)"));
check("a path without the leading slash is refused", !isSafeNext("dashboard"));
check("a tab or new line inside is refused (browsers drop them: /\\t/x is //x)",
  !isSafeNext("/\t/evil.test") && !isSafeNext("/\n/evil.test"));
check("not a string is refused", !isSafeNext(null) && !isSafeNext(undefined) && !isSafeNext(42));
check("nextAfterLogin: %2F%5C (/\\) falls back to the dashboard",
  nextAfterLogin("?next=%2F%5Cevil.test") === "/dashboard");
check("nextAfterLogin: %2F%09%2F (/<tab>/) falls back to the dashboard",
  nextAfterLogin("?next=%2F%09%2Fevil.test") === "/dashboard");
check("nextAfterLogin: a good path is kept",
  nextAfterLogin("?next=%2Fpayment-result%3Forder_id%3DABC") === "/payment-result?order_id=ABC");

console.log("\nthe pieces of the refresh keeper");
check("tokens at the top level are read",
  JSON.stringify(S.tokensFromRefreshBody({ access: "A", refresh: "R" })) === '{"access":"A","refresh":"R"}');
check("tokens inside data are read",
  JSON.stringify(S.tokensFromRefreshBody({ success: true, data: { access: "A", refresh: "R" } })) ===
    '{"access":"A","refresh":"R"}');
check("no tokens gives nulls", S.tokensFromRefreshBody({}).refresh === null && S.tokensFromRefreshBody(null).access === null);
const base = "https://api.example.test/api";
check("a POST to /auth/refresh/ is the refresh", S.isRefreshCall(`${base}/auth/refresh/`, "POST", base));
check("without the last slash too", S.isRefreshCall(`${base}/auth/refresh`, "post", base));
check("a GET is not", !S.isRefreshCall(`${base}/auth/refresh/`, "GET", base));
check("another address is not", !S.isRefreshCall(`${base}/auth/refresh-all/`, "POST", base) &&
  !S.isRefreshCall(`${base}/auth/login/`, "POST", base));
check("the token sent is read from the body", S.refreshSentIn({ body: '{"refresh":"R1"}' }) === "R1");
check("a body that is not JSON gives null", S.refreshSentIn({ body: "x" }) === null && S.refreshSentIn(undefined) === null);
{
  const stored = JSON.stringify({ token: "A2", refreshToken: "R1", role: "admin", user: { id: 1 } });
  const next = JSON.parse(S.withRotatedRefresh(stored, { access: "A2", refresh: "R2" }) || "null");
  check("the new refresh token goes next to its access token", next?.refreshToken === "R2" && next?.token === "A2");
  check("everything else in the session is kept", next?.role === "admin" && next?.user?.id === 1);
  check("not when the access token is another one (a later refresh, or signed out)",
    S.withRotatedRefresh(stored, { access: "A9", refresh: "R2" }) === null);
  check("not when it is already there",
    S.withRotatedRefresh(JSON.stringify({ token: "A2", refreshToken: "R2" }), { access: "A2", refresh: "R2" }) === null);
  check("not without a session", S.withRotatedRefresh(null, { access: "A2", refresh: "R2" }) === null &&
    S.withRotatedRefresh("{bad", { access: "A2", refresh: "R2" }) === null);
  check("not without both new tokens", S.withRotatedRefresh(stored, { access: "A2" }) === null);
}

console.log("\nthe real api.js with the keeper: each refresh keeps the new refresh token");
const keeper = S.installRefreshKeeper({ win: globalThis, baseUrl: BASE_URL, pollMs: 10, waitMs: 600, waitStepMs: 20 });
check("the keeper is installed once", keeper && S.installRefreshKeeper({ win: globalThis, baseUrl: BASE_URL }) === keeper);
const readAuth = () => JSON.parse(localStorage.getItem("auth") || "null");
const expireAccess = () => {
  const a = readAuth();
  localStorage.setItem("auth", JSON.stringify({ ...a, tokenExpiresAt: Date.now() - 1000 }));
};
{
  const first = server.issue(); // what a login hands out: a1 / r1
  localStorage.setItem("auth", JSON.stringify({
    token: first.access, refreshToken: first.refresh, tokenExpiresAt: Date.now() - 1000,
    role: "admin", isAuthenticated: true, user: { id: 7, email: "made.up@example.com" },
  }));
  const out = await api("/clients/me/");
  await wait(80);
  const a = readAuth();
  check("the call went through after the refresh", out?.data?.ok === true, JSON.stringify(out));
  check("api.js stored the new access token", a?.token && a.token !== first.access);
  check("the keeper stored the NEW refresh token", a?.refreshToken === "r2", a?.refreshToken);
  check("the rest of the session is untouched", a?.role === "admin" && a?.user?.id === 7);

  expireAccess();
  const out2 = await api("/clients/me/");
  await wait(80);
  check("the next refresh uses it and works", out2?.data?.ok === true && readAuth()?.refreshToken === "r3",
    JSON.stringify(server.calls.filter((c) => c[0] === "refresh")));
  check("no refresh token was sent twice",
    new Set(server.calls.filter((c) => c[0] === "refresh").map((c) => c[1])).size ===
      server.calls.filter((c) => c[0] === "refresh").length);
  check("nobody was signed out", !dispatched.includes("auth-logout"));
}

console.log("\ntwo tabs refreshing at the same moment do not sign each other out");
{
  // The other tab uses r3 first and stores its new pair a moment later.
  const mine = readAuth();
  server.refreshable.delete(mine.refreshToken);
  const theirs = server.issue(); // a4 / r4
  setTimeout(() => {
    const a = readAuth();
    localStorage.setItem("auth", JSON.stringify({ ...a, token: theirs.access, refreshToken: theirs.refresh }));
  }, 150);
  expireAccess();
  server.calls.length = 0;
  const out = await api("/clients/me/");
  await wait(80);
  const refreshes = server.calls.filter((c) => c[0] === "refresh").map((c) => c[1]);
  check("this tab was refused once, then sent the other tab's new token",
    JSON.stringify(refreshes) === JSON.stringify([mine.refreshToken, theirs.refresh]), JSON.stringify(refreshes));
  check("the call went through", out?.data?.ok === true, JSON.stringify(out));
  check("and the newest refresh token is stored", readAuth()?.refreshToken === "r5", readAuth()?.refreshToken);
  check("still nobody signed out", !dispatched.includes("auth-logout"));
}

console.log("\na refused token ends the session as before (password changed, switched off, signed out)");
{
  server.refuseEverything();
  expireAccess();
  server.calls.length = 0;
  const started = Date.now();
  const out = await api("/clients/me/");
  const refreshes = server.calls.filter((c) => c[0] === "refresh");
  check("api.js gives up (no data)", out === undefined);
  check("the session is removed", localStorage.getItem("auth") === null);
  check("auth-logout is sent, so the app goes to /login", dispatched.includes("auth-logout"));
  check("the refused token is sent once only", refreshes.length === 1, JSON.stringify(refreshes));
  check("after waiting no longer than the keeper's limit", Date.now() - started < 2000, `${Date.now() - started} ms`);
}

console.log("\nsign-out tells the server");
{
  const sent = [];
  const fakeFetch = (url, init) => {
    sent.push([url, init]);
    return Promise.resolve(reply(200, { success: true }));
  };
  const storage = memoryStorage();
  check("nothing is sent without a session",
    S.logoutOnServer({ baseUrl: base, storage, fetchImpl: fakeFetch }) === false && sent.length === 0);
  storage.setItem("auth", JSON.stringify({ token: "A", refreshToken: "R-made-up" }));
  check("with a session it is sent", S.logoutOnServer({ baseUrl: base, storage, fetchImpl: fakeFetch }) === true);
  const [url, init] = sent[0] || [];
  check("to POST /auth/logout/", url === `${base}/auth/logout/` && init?.method === "POST", url);
  check("with the refresh token in the body", JSON.parse(init?.body || "{}").refresh === "R-made-up");
  check("and keepalive, so it finishes while the page changes", init?.keepalive === true);
  check("a failing server never throws",
    S.logoutOnServer({ baseUrl: base, storage, fetchImpl: () => Promise.reject(new Error("down")) }) === true);
}

console.log("\nthe login screen reads the two-step sign-in answers");
check("two_factor_required asks for the code", S.twoFactorStep({ code: "two_factor_required" }) === "code");
check("two_factor_invalid says the code was wrong", S.twoFactorStep({ code: "two_factor_invalid" }) === "wrong");
check("two_factor_setup_required starts the set-up", S.twoFactorStep({ code: "two_factor_setup_required" }) === "setup");
check("anything else is an ordinary error",
  S.twoFactorStep({ code: "rate_limited" }) === null && S.twoFactorStep(undefined) === null);
check("the set-up token is read from the error body",
  S.setupTokenFrom({ data: { data: { setup_token: "T" } } }) === "T" && S.setupTokenFrom({}) === null);
check("the key is shown in groups of four", S.groupKey("ABCDEFGHIJ") === "ABCD EFGH IJ" && S.groupKey(null) === "");

console.log(failures === 0 ? "\nAll sign-in checks passed.\n" : `\n${failures} check(s) FAILED.\n`);
process.exit(failures === 0 ? 0 : 1);
