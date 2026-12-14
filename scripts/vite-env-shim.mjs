// Makes `import.meta.env` survive outside Vite, so a verify script can import the
// REAL app modules instead of a copy that drifts.
//
// Why this is needed: Vite replaces `import.meta.env.FOO` at build time. Under
// plain Node the whole `import.meta.env` object is undefined, so a module that
// reads it at import time — src/api/api.js line 9, `import.meta.env.VITE_API_BASE_URL
// || "https://api.meta.aajneeti.social/api"` — throws on import, before a single
// check has run. That is what killed verify:ledger and verify:online-pay.
//
// Why it is done here and not in api.js: api.js is not to be changed. So the
// expression is rewritten as the module is loaded, on the way into Node, and
// the file on disk stays exactly as Vite sees it.
//
// The stub deliberately has no VITE_API_BASE_URL, so api.js takes its `||`
// fallback and BASE_URL ends up the production default — the same value the
// built app uses. Nothing here makes a network call; BASE_URL only has to exist.
import { registerHooks } from "node:module";

export const viteEnv = { MODE: "test", DEV: false, PROD: true, SSR: false };
globalThis.__VITE_ENV_SHIM__ = viteEnv;

registerHooks({
  load(url, context, nextLoad) {
    const result = nextLoad(url, context);
    // Only our own source, and only files that actually mention it: everything
    // else is handed back untouched, including node_modules and builtins.
    if (!result.source || !url.includes("/src/")) return result;
    const text =
      typeof result.source === "string"
        ? result.source
        : Buffer.from(result.source).toString("utf8");
    if (!text.includes("import.meta.env")) return result;
    return {
      ...result,
      source: text.replaceAll("import.meta.env", "globalThis.__VITE_ENV_SHIM__"),
    };
  },
});
