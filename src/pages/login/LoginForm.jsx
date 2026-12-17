import { createSignal, onMount, For } from "solid-js";
import { useNavigate } from "@solidjs/router";
import {
  loginUser,
  startTwoFactorSetup,
  confirmTwoFactor,
} from "../../services/login-service";
import { BASE_URL } from "../../api/api";
import { clearAllCache } from "../../cacheStore/appStore";
import { nextAfterLogin } from "../../utils/loginNext";
import AboutChip from "../../components/kb/AboutChip";
import {
  logoutOnServer,
  twoFactorStep,
  setupTokenFrom,
  groupKey,
} from "../../utils/authSession";

// ✅ Decode JWT expiry
const getTokenExpiry = (token) => {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    return payload.exp * 1000;
  } catch {
    return null;
  }
};

export const handleLogout = () => {
  // Security SEC-13: end the refresh token on the server too, so a copy of it
  // stops working. Reads the token before it is removed below; never waits.
  logoutOnServer({ baseUrl: BASE_URL });
  clearAllCache(); // wipe sessionStorage cache so next login starts fresh
  localStorage.removeItem("auth");
  localStorage.removeItem("selectedClientNomen");

  localStorage.removeItem("selectedClientNomenId");
  localStorage.removeItem("selectedClientId");

  localStorage.removeItem("selectedClientName");
  // Sidebar groups differ by role — don't carry the last one into the next login.
  localStorage.removeItem("sidebarOpenMenu");
  window.location.href = "/login";
};

export default function Login() {
  const [email, setEmail] = createSignal("");
  const [password, setPassword] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal("");
  const [isLoggedIn, setIsLoggedIn] = createSignal(false);
  const [showPassword, setShowPassword] = createSignal(false);
  // Two-step sign-in (Security SEC-13). "password" is the usual form. The server
  // may answer "two_factor_required" -> "code" (send the password again with the
  // 6-digit code), or "two_factor_setup_required" -> "setup" (show the key, take
  // the first code) -> "codes" (the 10 recovery codes, shown once) -> signed in.
  const [step, setStep] = createSignal("password");
  const [otp, setOtp] = createSignal("");
  const [setupToken, setSetupToken] = createSignal(null);
  const [setupInfo, setSetupInfo] = createSignal(null);
  const [recoveryCodes, setRecoveryCodes] = createSignal([]);
  const [pendingLogin, setPendingLogin] = createSignal(null);
  const [copied, setCopied] = createSignal(false);

  const navigate = useNavigate();

  onMount(() => {
    const auth = JSON.parse(localStorage.getItem("auth") || "null");

    if (auth?.token && auth?.refreshToken) {
      // Both tokens present — safe to continue session
      setIsLoggedIn(true);
      navigate(nextAfterLogin(), { replace: true });
    } else if (auth?.token && !auth?.refreshToken) {
      // Access token only, no refresh token — clear and re-login
      console.warn("No refresh token found — clearing session");
      localStorage.removeItem("auth");
    }

    // Listen for token updates from other tabs
    try {
      const channel = new BroadcastChannel("token_refresh");
      channel.onmessage = (e) => {
        if (e.data.type === "TOKEN_REFRESHED") {
          const auth = JSON.parse(localStorage.getItem("auth") || "null");
          if (auth) {
            auth.token = e.data.token;
            auth.tokenExpiresAt = e.data.tokenExpiresAt;
            localStorage.setItem("auth", JSON.stringify(auth));
          }
        }
      };
    } catch {}
  });

  // Everything after the server has said yes: store the session and go on.
  // `data` is the login answer's data: { access_token, refresh_token, user }.
  const finishLogin = async (data) => {
    const accessToken = data?.access_token;
    const refreshToken = data?.refresh_token;

    if (!accessToken) throw new Error("Access token not found");

    if (!refreshToken) {
      console.warn(
        "⚠️ No refresh token received — user may be logged out when access token expires",
      );
    }

    // Fetch user role — don't block login if it fails
    let role = "client";
    try {
      const meRes = await fetch(
        BASE_URL + "/auth/me",
        { headers: { Authorization: "Bearer " + accessToken } },
      );
      const meData = await meRes.json();
      role = meData?.data?.role ?? "client";
    } catch (err) {
      console.warn("Could not fetch user role, defaulting to client:", err);
    }

    // Fetch client type — don't block login if it fails
    let client_type = null;
    let clientNomen = null; // ← add this
    let serviceCharge = 13; // default
    if (role === "client") {
      try {
        const clientRes = await fetch(
          BASE_URL + "/clients/me/",
          { headers: { Authorization: "Bearer " + accessToken } },
        );
        const clientData = await clientRes.json();
        client_type = clientData?.data?.client_type ?? null;
        clientNomen = clientData?.data?.client_nomen_name ?? null; // ← add this
         serviceCharge = Number(clientData?.data?.service_charge ?? 13);
      } catch (err) {
        console.warn("Could not fetch client type:", err);
      }
    }

    const authData = {
      token: accessToken,
      refreshToken: refreshToken ?? null,
      tokenExpiresAt: getTokenExpiry(accessToken),
      user: data?.user || null,
      isAuthenticated: true,
      role,
      client_type,
      clientNomen, // ← add this
      serviceCharge, // ← add this
    };

    localStorage.setItem("auth", JSON.stringify(authData));

    // FIX: Use window.location.href instead of navigate().
    //
    // navigate("/dashboard", { replace: true }) is an in-memory SolidJS
    // route change — it does NOT remount components that are already in
    // the tree. After a softLogout the router navigated to /login without
    // a page reload, so dashboard components were already mounted.
    // When the user logged back in and navigate() was called, those
    // components never re-ran their onMount data-fetching logic.
    //
    // window.location.href forces a full browser reload, guaranteeing
    // every component initialises from scratch with the new auth token
    // and an empty cache — exactly what handleLogout already does.

    // nextAfterLogin() keeps the full-reload behaviour above and only changes
    // WHERE it lands, so a client sent here from /payment-result returns to
    // that receipt instead of the dashboard.
    window.location.href = nextAfterLogin();
  };

  const backToPassword = () => {
    setStep("password");
    setOtp("");
    setSetupToken(null);
    setSetupInfo(null);
    setError("");
  };

  const beginSetup = async (token) => {
    if (!token) {
      setError("Two-step sign-in has to be set up, but the set-up did not start. Try again.");
      return;
    }
    try {
      const res = await startTwoFactorSetup(token);
      setSetupToken(token);
      setSetupInfo(res?.data || null);
      setOtp("");
      setStep("setup");
    } catch (err) {
      setError(err.message || "The set-up did not start. Try again.");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    // FIX: Clear stale sessionStorage cache from the expired session BEFORE
    // logging in. Previously, the cache was only cleared on manual logout
    // (handleLogout). After a softLogout (auto session expiry), the cache
    // survived into the new session. Dashboard components then read it on
    // mount and never fired fresh API calls, causing blank/stale data.
    clearAllCache();

    try {
      const code = step() === "code" ? otp().trim() : "";
      const res = await loginUser(
        email().trim().toLowerCase(),
        password(),
        code || undefined,
      );
      await finishLogin(res?.data);
    } catch (err) {
      const next = twoFactorStep(err);
      if (next === "code" || next === "wrong") {
        setStep("code");
        setOtp("");
        if (next === "wrong") setError(err.message || "That code did not work.");
      } else if (next === "setup") {
        await beginSetup(setupTokenFrom(err));
      } else {
        console.error(err);
        setError(err.message || "Login failed. Please try again.");
      }
      setLoading(false); // Only reset loading on error; success navigates away
    }
  };

  // Set-up: the first code from the app turns two-step sign-in on and signs in.
  const handleConfirm = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await confirmTwoFactor(setupToken(), otp().trim());
      setPendingLogin(res?.data || null);
      setRecoveryCodes(res?.data?.recovery_codes || []);
      setStep("codes");
    } catch (err) {
      if (err?.code === "setup_expired") backToPassword();
      setError(err.message || "That code did not match. Try the newest code.");
    }
    setLoading(false);
  };

  const copyCodes = async () => {
    try {
      await navigator.clipboard.writeText(recoveryCodes().join("\n"));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const handleCodesSaved = async () => {
    setLoading(true);
    setError("");
    try {
      await finishLogin(pendingLogin());
    } catch (err) {
      console.error(err);
      setError(err.message || "Login failed. Please sign in again.");
      setLoading(false);
    }
  };

  return (
    <>
      <div class="login-root">
        {/* ── Ambient backdrop (mobile only; display:none from 900px up) ──
            The >=900px layout gets its atmosphere from the artwork image on
            .login-left. Below that the artwork panel is gone, so these drawn
            layers — gradient wash, two orbit rings, four drifting bubbles —
            carry the whole screen behind the hero and the form card. Purely
            decorative, hence aria-hidden and no content of its own. */}
        <div class="login-bg" aria-hidden="true">
          <div class="lb-ring lb-ring-1" />
          <div class="lb-ring lb-ring-2" />
          <div class="lb-bubble lb-b1" />
          <div class="lb-bubble lb-b2" />
          <div class="lb-bubble lb-b3" />
          <div class="lb-bubble lb-b4" />
        </div>

        {/* ── Back to the landing page — top-left, over the gradient panel ──
            Always "/" rather than history.back(): /login is often opened
            directly (bookmark, session expiry, logout redirect), where going
            back would leave the app entirely. Mounted on .login-root rather
            than inside .login-left so it survives the <900px breakpoint that
            hides that panel (the CSS re-parks it on the form side there).

            Saturated gradient tile holding a curved return arrow. There is no
            visible label, so aria-label is the control's ONLY accessible name —
            it has to stay, and the svg stays decorative beneath it. */}
        <button
          type="button"
          class="lp-back"
          onClick={() => navigate("/")}
          aria-label="Back to home"
          title="Back to home"
        >
          {/* Clip layer for the travelling glare — exactly the button's shape.
              Putting the clip on the button itself would work now that nothing
              overhangs, but this keeps the glare independent of any future
              padding change. */}
          <span class="lp-back__sheen" aria-hidden="true" />
          {/* The RETURN arrow from the reference, traced rather than
              approximated. Two independent contours:

              1. A big OUTLINED arrow — not a stroked chevron. It's one closed
                 path: triangular head on the left, then a crescent swoosh that
                 leaves the head's shaft and sweeps down to a single point at
                 the lower right. Outer edge of the crescent runs long and
                 shallow, inner edge cuts back short and steep, and the two
                 meet at that point — which is what gives the swoosh its taper.
                 fill="none" on a closed path is what makes it read as an
                 outline drawing, exactly as in the reference.

              2. A rounded frame BEHIND it, open along its whole upper-left,
                 where the arrow sits.

              Coordinates come from measuring the reference and mapping its
              bounding box onto this 25x20 viewBox at uniform scale, so the
              proportions — head roughly twice the shaft's thickness, frame
              about 17 units wide by 11.5 tall, corner radius ~2.2 — are the
              reference's own, not invented.

              Three clearances were then opened up, because the reference is a
              large illustration and this renders at 37px, where its strokes
              merge into blobs. Each is ~1 unit of daylight, ~1.3px on screen:
              the frame's top edge starts at x=13, right of where the swoosh
              has already dived past it; the swoosh's point stops at y=14.6,
              above the frame's bottom edge rather than on it; and the frame's
              left edge stops at y=14.2, below the arrow's lower head edge.
              Without those three the glyph reads as one congested mass. */}
          <svg
            viewBox="0 0 25 20"
            fill="none"
            stroke="currentColor"
            stroke-width="1.3"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            {/* Frame first, so the arrow paints over it if they ever meet. */}
            <path d="M12.99 5.52h7.83a2.16 2.16 0 0 1 2.16 2.16v7.24a2.16 2.16 0 0 1-2.16 2.16H7.77a2.16 2.16 0 0 1-2.16-2.16V14.2" />
            {/* Arrow: tip → head top → shaft top → outer swoosh → point →
                inner swoosh → shaft bottom → head bottom → close to tip. */}
            <path d="M1.6 8.15 7.87 2.3v3.1c2.43.3 7.73 2.4 9.33 9.2-1.5-2.7-5.5-3.7-9.33-3.7v3.1Z" />
          </svg>
        </button>

        {/* ── Frame: holds both panels side by side on >=900px.
            display:contents below that, so the mobile layout is unaffected. */}
        <div class="login-frame">
        {/* ── LEFT PANEL — waves artwork and bubbles, with the content at
            the centre: the frosted content card. ── */}
        <div class="login-left">
          <div class="blob blob-1" />
          <div class="blob blob-2" />
          <div class="blob blob-3" />
          {/* Glossy floating bubbles over the waves (>=900px only). */}
          <span class="ll-bubble ll-b1" aria-hidden="true" />
          <span class="ll-bubble ll-b2" aria-hidden="true" />
          <span class="ll-bubble ll-b3" aria-hidden="true" />
          <span class="ll-bubble ll-b4" aria-hidden="true" />
          <span class="ll-bubble ll-b5" aria-hidden="true" />
          <span class="ll-bubble ll-b6" aria-hidden="true" />
          <div class="left-glass-card">
            {/* Colours live in CSS (.brand-dot:nth-child) rather than inline,
                so the mobile design can restate them — an inline style would
                have needed !important to override. */}
            <div class="brand-dots">
              <div class="brand-dot" />
              <div class="brand-dot" />
              <div class="brand-dot" />
            </div>
            <h2 class="left-tagline">
              Campaigns that
              <br />
              <em>convert.</em>
              <br />
              Insights that matter.
            </h2>
            <p class="left-desc">
              Your all-in-one marketing dashboard to track projects, manage
              campaigns, and measure real ROI — all in one place.
            </p>
            <div class="orb-ring" />
          </div>
        </div>

        {/* ── RIGHT LOGIN PANEL ── */}
        <div class="login-right">
          {/* ── Company logo — top-left ── */}
          <div class="rp-logo">
            <img src="/logo.webp" alt="Company Logo" class="rp-logo-img" />
          </div>
          <div class="form-wrapper">
            {/* Logo */}
            {/* <div class="form-logo">
                            <div class="form-logo-icon">
                                <svg viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                                </svg>
                            </div>
                            <span class="form-logo-text">Aajneeti Reporting Dashboard</span>
                        </div> */}

            <div class="flex items-center gap-2 flex-wrap">
          <h1 class="form-heading">Aajneeti Reporting Dashboard</h1>
          <AboutChip />
        </div>
            <p class="form-subheading mt-2">
              Login to your account to continue
            </p>
            {/* Error */}
            {error() && <div class="error-box">{error()}</div>}

            {/* Login Form */}
            {!isLoggedIn() && step() === "password" && (
              <form onSubmit={handleSubmit}>
                <div class="input-group">
                  <label class="input-label">Email</label>
                  {/* The wrapper carries no styling above 900px — it exists so
                      the mobile layout can put the border on the row and the
                      leading icon inside it. .field-ico is display:none there. */}
                  <div class="input-wrapper">
                    <svg
                      class="field-ico"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.8"
                      aria-hidden="true"
                    >
                      <rect x="3" y="5" width="18" height="14" rx="2.5" />
                      <path d="M3.5 7l8.5 6 8.5-6" stroke-linecap="round" />
                    </svg>
                    <input
                      type="email"
                      autocapitalize="none"
                      autocorrect="off"
                      spellcheck="false"
                      autocomplete="username"
                      value={email()}
                      onInput={(e) => setEmail(e.target.value)}
                      class="input-field"
                      placeholder="you@company.com"
                      required
                    />
                  </div>
                </div>

                <div class="input-group">
                  <label class="input-label">Password</label>
                  <div class="input-wrapper input-wrapper--eye">
                    <svg
                      class="field-ico"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.8"
                      aria-hidden="true"
                    >
                      <rect x="4" y="10.5" width="16" height="10" rx="2.5" />
                      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" stroke-linecap="round" />
                    </svg>
                    <input
                      type={showPassword() ? "text" : "password"}
                      value={password()}
                      onInput={(e) => setPassword(e.target.value)}
                      class="input-field"
                      placeholder="••••••••••"
                      required
                    />
                    <button
                      type="button"
                      class="eye-btn"
                      onClick={() => setShowPassword(!showPassword())}
                      aria-label={
                        showPassword() ? "Hide password" : "Show password"
                      }
                    >
                      {showPassword() ? (
                        // Eye-off icon (password visible → click to hide)
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                        >
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                          <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                        </svg>
                      ) : (
                        // Eye icon (password hidden → click to show)
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                        >
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                <button type="submit" disabled={loading()} class="submit-btn">
                  {loading() && <span class="spinner" />}
                  {loading() ? "Logging in..." : "Login "}
                </button>
              </form>
            )}

            {/* ── Two-step sign-in: the code (Security SEC-13) ── */}
            {!isLoggedIn() && step() === "code" && (
              <form onSubmit={handleSubmit}>
                <p class="tfa-help">
                  Enter the 6-digit code from your authenticator app. Lost your
                  phone? Enter one of your recovery codes instead.
                </p>
                <div class="input-group">
                  <label class="input-label" for="tfa-code">
                    Code
                  </label>
                  <div class="input-wrapper">
                    <input
                      id="tfa-code"
                      type="text"
                      autocomplete="one-time-code"
                      autocapitalize="none"
                      autocorrect="off"
                      spellcheck="false"
                      maxlength="20"
                      value={otp()}
                      onInput={(e) => setOtp(e.target.value)}
                      class="input-field"
                      placeholder="123456"
                      required
                    />
                  </div>
                </div>
                <button type="submit" disabled={loading()} class="submit-btn">
                  {loading() && <span class="spinner" />}
                  {loading() ? "Checking..." : "Verify"}
                </button>
                <button type="button" class="tfa-link-btn" onClick={backToPassword}>
                  Back
                </button>
              </form>
            )}

            {/* ── Two-step sign-in: first set-up (Security SEC-13) ──
                The key is shown as text to type into the app; there is no QR
                code because no QR library is part of this app. On a phone the
                link opens the authenticator app directly. */}
            {!isLoggedIn() && step() === "setup" && (
              <form onSubmit={handleConfirm}>
                <p class="tfa-help">
                  This login needs two-step sign-in. Set it up once with an
                  authenticator app on your phone (Google Authenticator,
                  Microsoft Authenticator or similar): add an account, choose
                  to enter a set-up key, and type this key for{" "}
                  <strong>{setupInfo()?.account}</strong> (time based):
                </p>
                <div class="tfa-key">{groupKey(setupInfo()?.secret)}</div>
                <p class="tfa-help">
                  Signing in on that phone?{" "}
                  <a href={setupInfo()?.otpauth_uri}>Open the authenticator app</a>.
                  Then enter the 6-digit code it shows.
                </p>
                <div class="input-group">
                  <label class="input-label" for="tfa-setup-code">
                    Code from the app
                  </label>
                  <div class="input-wrapper">
                    <input
                      id="tfa-setup-code"
                      type="text"
                      inputmode="numeric"
                      autocomplete="one-time-code"
                      maxlength="6"
                      value={otp()}
                      onInput={(e) => setOtp(e.target.value)}
                      class="input-field"
                      placeholder="123456"
                      required
                    />
                  </div>
                </div>
                <button type="submit" disabled={loading()} class="submit-btn">
                  {loading() && <span class="spinner" />}
                  {loading() ? "Checking..." : "Turn on two-step sign-in"}
                </button>
                <button type="button" class="tfa-link-btn" onClick={backToPassword}>
                  Cancel
                </button>
              </form>
            )}

            {/* ── Two-step sign-in: recovery codes, shown once (SEC-13) ── */}
            {!isLoggedIn() && step() === "codes" && (
              <div>
                <p class="tfa-help">
                  Two-step sign-in is on. Keep these recovery codes somewhere
                  safe, away from your phone. Each one works once if you lose
                  the phone. They are not shown again.
                </p>
                <ul class="tfa-codes">
                  <For each={recoveryCodes()}>{(c) => <li>{c}</li>}</For>
                </ul>
                <button type="button" class="tfa-link-btn" onClick={copyCodes}>
                  {copied() ? "Copied" : "Copy the codes"}
                </button>
                <button
                  type="button"
                  disabled={loading()}
                  class="submit-btn"
                  onClick={handleCodesSaved}
                >
                  {loading() && <span class="spinner" />}
                  {loading() ? "Signing in..." : "I have saved them. Continue"}
                </button>
              </div>
            )}

            {/* Logout */}
            {isLoggedIn() && (
              <button onClick={handleLogout} class="logout-btn">
                Sign out
              </button>
            )}

            {/* Both lines were bare text either side of a <br>. They're wrapped
                now so the mobile card can lay the security line out as an
                icon + label row; above 900px the spans stay inline and the
                shield is display:none, so it renders exactly as before. */}
            <p class="form-footer">
              <span class="ff-secure">
                <svg
                  class="ff-shield"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  aria-hidden="true"
                >
                  <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3Z" />
                </svg>
                Protected by enterprise-grade security.
              </span>
              <br />
              <span class="ff-copy">
                &copy; {new Date().getFullYear()} Aajneeti Connect Limited. All
                rights reserved.
              </span>
            </p>

            {/* ── Powered by ──
                Moved inside .form-wrapper so the mobile card can carry it as
                its last line. This does NOT move it above 900px: it stays
                position:absolute and .form-wrapper is static, so its containing
                block is still .login-right and it renders bottom-right exactly
                as before. */}
            <div class="rp-powered ">
              <span class="rp-powered-label">Powered by</span>
              <img src="/logo.webp" alt="Company Logo" class="logo-imgs" />
            </div>
          </div>
        </div>
        </div>
      </div>
    </>
  );
}
