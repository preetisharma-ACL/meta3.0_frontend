import { api } from "../api/api";

// ✅ Login API (POST). `otp` is sent only when the server asked for two-step
// sign-in (Security SEC-13): the 6-digit code from the app, or a recovery code.
export const loginUser = async (email, password, otp) => {
  return await api("/auth/login/", {
    method: "POST",
    body: JSON.stringify(otp ? { email, password, otp } : { email, password }),
  });
};

// Two-step sign-in set-up (Security SEC-13). `setupToken` comes with the login
// answer "two_factor_setup_required"; no access token is needed or sent.
// Set-up answers { secret, otpauth_uri, issuer, account }.
export const startTwoFactorSetup = async (setupToken) =>
  await api("/auth/2fa/setup/", {
    method: "POST",
    body: JSON.stringify({ setup_token: setupToken }),
  });

// Confirm answers the usual login data plus `recovery_codes` (shown once).
export const confirmTwoFactor = async (setupToken, code) =>
  await api("/auth/2fa/confirm/", {
    method: "POST",
    body: JSON.stringify({ setup_token: setupToken, code }),
  });