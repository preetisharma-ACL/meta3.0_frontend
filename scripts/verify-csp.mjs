// Checks the BUILT site against the Content-Security-Policy and the other security
// headers in public/_headers (security review SEC-22, Dec 2026).
// Run: npm run build, then node scripts/verify-csp.mjs (part of npm run verify).
//
// A wrong policy breaks the live site for everybody, and only in the browser. So this
// reads dist/, which is exactly what Cloudflare Pages serves, lists everything the
// pages load or run, and asks of each item: would the policy allow it? It fails with
// the list when anything would be blocked, when a required header is missing, or when
// dist/ is missing or was built from a different public/_headers.
//
// What it reads, and the rules it applies:
//   HTML  every tag that loads something (script, link, img, audio, video, source,
//         track, iframe, embed, object, input, form, base) against the directive that
//         governs it; inline <script> blocks (each needs its 'sha256-...' in
//         script-src); on...="" handler attributes and javascript: URLs (blocked
//         unless script-src has 'unsafe-inline'); <style> blocks and style=""
//         attributes (style-src). <link rel=preconnect> is not a load and is skipped.
//   CSS   url(...) inside @font-face, or naming a font file, needs font-src; any other
//         url(...) img-src; @import style-src.
//   JS    every string literal that STARTS with http://, https://, ws:// or wss://,
//         and every such address in a src/href/... attribute of an HTML template
//         string (Solid compiles JSX to those). Each is classed by what it names:
//         .js script-src, .css or Google Fonts CSS style-src, a font file font-src,
//         an image img-src, audio or video media-src, ws:// or wss:// connect-src,
//         anything else connect-src (fetch or XHR). Addresses the code only links
//         to or never requests are in NEVER_LOADED, each with its reason: a new
//         address must be added either to the policy (it is loaded) or to that
//         list (it is not), never silently passed.
//   Run time  RUNTIME_NEEDS: loads no literal shows (blob: previews, server-sent
//         image and font addresses, injected <style>). Each must stay allowed, or
//         the feature named next to it breaks.
// Plain Node, no dependencies, no network.

import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative, extname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const HEADERS_FILE = join(ROOT, "public", "_headers");
const DIST = join(ROOT, "dist");
// Stands in for the site's own origin: a relative address is 'self'.
const SITE = new URL("https://site.invalid/");

const problems = [];
const fail = (msg) => problems.push(msg);
const finish = () => {
  if (problems.length) {
    console.log(`\nFAIL  ${problems.length} problem(s):`);
    for (const p of problems) console.log(`  - ${p}`);
    process.exit(1);
  }
  console.log("\nAll CSP and header checks passed.");
};

// ── 1. public/_headers ───────────────────────────────────────────────────────
// Cloudflare Pages format: a path line (e.g. /*), then indented "Name: value" lines.
if (!existsSync(HEADERS_FILE)) {
  fail("public/_headers is missing");
  finish();
}
const headersText = readFileSync(HEADERS_FILE, "utf8");
const rules = [];
for (const raw of headersText.split(/\r?\n/)) {
  if (!raw.trim() || raw.trim().startsWith("#")) continue;
  if (!/^\s/.test(raw)) {
    rules.push({ path: raw.trim(), headers: new Map() });
    continue;
  }
  const m = raw.trim().match(/^([A-Za-z0-9-]+):\s*(.*)$/);
  if (!rules.length || !m) {
    fail(`public/_headers: cannot read the line "${raw.trim()}"`);
    continue;
  }
  if (raw.length > 2000) fail(`public/_headers: a line is over Cloudflare's 2,000-character limit (${m[1]})`);
  rules.at(-1).headers.set(m[1].toLowerCase(), m[2].trim());
}
const all = rules.find((r) => r.path === "/*");
if (!all) {
  fail('public/_headers has no "/*" rule, so the headers would not reach every page');
  finish();
}
const header = (name) => all.headers.get(name.toLowerCase()) ?? "";

const REQUIRED = [
  ["Content-Security-Policy", (v) => v.length > 0, "a policy"],
  ["X-Frame-Options", (v) => /^DENY$/i.test(v), "DENY"],
  ["Strict-Transport-Security",
    (v) => /(^|;)\s*max-age=31536000\s*(;|$)/i.test(v) && /(^|;)\s*includeSubDomains\s*(;|$)/i.test(v) && !/preload/i.test(v),
    "max-age=31536000; includeSubDomains (no preload)"],
  ["X-Content-Type-Options", (v) => /^nosniff$/i.test(v), "nosniff"],
  ["Referrer-Policy", (v) => /^strict-origin-when-cross-origin$/i.test(v), "strict-origin-when-cross-origin"],
  ["Permissions-Policy", (v) => v.length > 0, "a list of features turned off"],
];
for (const [name, ok, want] of REQUIRED) {
  const v = header(name);
  if (!v) fail(`public/_headers: ${name} is missing (want ${want})`);
  else if (!ok(v)) fail(`public/_headers: ${name} is "${v}" (want ${want})`);
}

// ── 2. The policy ────────────────────────────────────────────────────────────
const csp = new Map();
for (const part of header("Content-Security-Policy").split(";")) {
  const [name, ...sources] = part.trim().split(/\s+/).filter(Boolean);
  if (!name) continue;
  const key = name.toLowerCase();
  if (csp.has(key)) fail(`Content-Security-Policy: ${key} is given twice; browsers ignore the second`);
  else csp.set(key, sources);
}
const listOf = (d) => (csp.get(d) ?? []).join(" ");
if (!csp.has("default-src")) fail("Content-Security-Policy: no default-src");
if (listOf("frame-ancestors") !== "'none'") fail("Content-Security-Policy: frame-ancestors must be 'none'");
if (!csp.has("object-src")) fail("Content-Security-Policy: object-src must be set");
if (!csp.has("base-uri")) fail("Content-Security-Policy: base-uri must be set");

// Which directive governs a load when the policy does not name it (CSP level 3).
const FALLBACK = {
  "script-src-elem": ["script-src", "default-src"],
  "script-src-attr": ["script-src", "default-src"],
  "style-src-elem": ["style-src", "default-src"],
  "style-src-attr": ["style-src", "default-src"],
  "frame-src": ["child-src", "default-src"],
  "worker-src": ["child-src", "script-src", "default-src"],
  "base-uri": [],
  "form-action": [],
  "frame-ancestors": [],
};
const governing = (directive) => {
  if (csp.has(directive)) return { from: directive, list: csp.get(directive) };
  for (const d of FALLBACK[directive] ?? ["default-src"]) if (csp.has(d)) return { from: d, list: csp.get(d) };
  return { from: "(none)", list: null }; // nothing restricts it
};

// Script must stay strict: that is the point of the policy.
{
  const { list } = governing("script-src-elem");
  const loose = (list ?? ["*"]).filter((s) => /^('unsafe-inline'|'unsafe-eval'|\*|https?:|data:|blob:)$/i.test(s));
  if (loose.length) fail(`Content-Security-Policy: script-src must not allow ${loose.join(" ")}`);
}

// CSP3 "scheme-part match": http: also covers https, ws: covers wss/http/https, wss: covers https.
const schemeMatches = (a, b) =>
  a === b || (a === "http" && b === "https") || (a === "ws" && ["wss", "http", "https"].includes(b)) || (a === "wss" && b === "https");

const sourceMatches = (url, source) => {
  const s = source.toLowerCase();
  const scheme = url.protocol.slice(0, -1);
  // 'self' never covers blob:, data: or filesystem: in browsers, though a blob: URL's
  // origin is the page's: those schemes must be listed by name.
  if (s === "'self'") return /^(https?|wss?):$/.test(url.protocol) && url.host === SITE.host;
  if (s === "*") return ["http", "https", "ws", "wss"].includes(scheme);
  if (s.startsWith("'")) return false; // keywords, hashes and nonces are not addresses
  if (/^[a-z][a-z0-9+.-]*:$/.test(s)) return schemeMatches(s.slice(0, -1), scheme);
  const m = s.match(/^(?:([a-z][a-z0-9+.-]*):\/\/)?(\*|\*\.[^/:]+|[^/:]+)(?::(\d+|\*))?(\/.*)?$/);
  if (!m) return false;
  const [, sScheme, sHost, sPort, sPath] = m;
  if (sScheme ? !schemeMatches(sScheme, scheme) : !schemeMatches("https", scheme)) return false;
  const host = url.hostname.toLowerCase();
  if (sHost.startsWith("*.") ? !host.endsWith(sHost.slice(1)) : sHost !== "*" && sHost !== host) return false;
  const dflt = { http: "80", https: "443", ws: "80", wss: "443" }[scheme];
  if (sPort !== "*" && (url.port || dflt) !== (sPort || dflt)) return false;
  if (sPath) {
    const path = decodeURIComponent(url.pathname);
    if (sPath.endsWith("/") ? !path.startsWith(sPath) : path !== sPath) return false;
  }
  return true;
};

const allows = (directive, address) => {
  const { from, list } = governing(directive);
  if (!list) return { ok: true, from };
  let url;
  try {
    url = new URL(address, SITE);
  } catch {
    return { ok: false, from, why: "not a valid address" };
  }
  if (list.length === 1 && list[0] === "'none'") return { ok: false, from };
  return { ok: list.some((s) => sourceMatches(url, s)), from };
};

// Inline code: a hash or nonce in the list makes browsers ignore 'unsafe-inline'.
const has = (list, kw) => (list ?? []).some((s) => s.toLowerCase() === kw);
const inlineAllowed = (directive, hash, { attribute = false } = {}) => {
  const { from, list } = governing(directive);
  if (!list) return { ok: true, from };
  const hashes = list.filter((s) => /^'sha(256|384|512)-/i.test(s)).map((s) => s.slice(1, -1));
  const strict = hashes.length > 0 || list.some((s) => /^'nonce-/i.test(s)) || has(list, "'strict-dynamic'");
  if (hashes.includes(hash) && (!attribute || has(list, "'unsafe-hashes'"))) return { ok: true, from };
  return { ok: has(list, "'unsafe-inline'") && !strict, from };
};
const sha256 = (text) => `sha256-${createHash("sha256").update(text, "utf8").digest("base64")}`;

// ── 3. dist/ ─────────────────────────────────────────────────────────────────
if (!existsSync(DIST) || !statSync(DIST).isDirectory()) {
  fail("dist/ does not exist: run npm run build first");
  finish();
}
const builtHeaders = join(DIST, "_headers");
if (!existsSync(builtHeaders) || readFileSync(builtHeaders, "utf8") !== headersText) {
  fail("dist/_headers is missing or differs from public/_headers, so dist/ is out of date: run npm run build first");
}
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(p);
  }
};
walk(DIST);
const rel = (p) => relative(ROOT, p).replace(/\\/g, "/");

const blocked = []; // what the policy would stop
const loads = new Map(); // "directive address" -> { directive, address, where: Set, from }
const counts = { html: 0, css: 0, js: 0, inlineScripts: 0, handlers: 0, styleBlocks: 0, styleAttrs: 0, skipped: [] };

const checkLoad = (directive, address, where) => {
  const r = allows(directive, address);
  const key = `${directive} ${address}`;
  if (!loads.has(key)) loads.set(key, { directive, address, where: new Set(), from: r.from });
  loads.get(key).where.add(where);
  if (!r.ok) blocked.push(`${where}: ${address} needs ${directive} (the policy uses ${r.from}${r.why ? `; ${r.why}` : ""})`);
};
const checkInline = (directive, code, where, what, opts) => {
  const hash = sha256(code);
  const r = inlineAllowed(directive, hash, opts);
  if (!r.ok) blocked.push(`${where}: ${what} would be blocked by ${r.from} (allow it with '${hash}' or move it to a file)`);
};

// HTML -----------------------------------------------------------------------
const decode = (v) =>
  v.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const ATTR = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const parseAttrs = (s) => {
  const out = {};
  for (const m of (s ?? "").matchAll(ATTR)) out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? "");
  return out;
};
const JS_TYPES = new Set(["", "module", "text/javascript", "application/javascript", "text/ecmascript", "application/ecmascript"]);
const PRELOAD_AS = { script: "script-src-elem", style: "style-src-elem", font: "font-src", image: "img-src", fetch: "connect-src", audio: "media-src", video: "media-src", track: "media-src", worker: "worker-src", document: "frame-src" };
const FONT_FILE = /\.(woff2?|ttf|otf|eot)([?#]|$)/i;
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp)([?#]|$)/i;
const MEDIA_FILE = /\.(mp3|wav|ogg|oga|m4a|aac|mp4|m4v|mov|webm)([?#]|$)/i;

// The directive a tag's address attribute needs; null when it is not a load.
const tagLoads = (tag, a) => {
  const out = [];
  const rel = (a.rel ?? "").toLowerCase().split(/\s+/);
  const srcset = (v) => v.split(",").map((x) => x.trim().split(/\s+/)[0]).filter(Boolean);
  switch (tag) {
    case "script": if (a.src) out.push(["script-src-elem", a.src]); break;
    case "link":
      if (!a.href) break;
      if (rel.includes("stylesheet")) out.push(["style-src-elem", a.href]);
      else if (rel.includes("modulepreload")) out.push(["script-src-elem", a.href]);
      else if (rel.includes("preload")) out.push([PRELOAD_AS[a.as] ?? "default-src", a.href]);
      else if (rel.includes("icon") || rel.includes("apple-touch-icon")) out.push(["img-src", a.href]);
      else if (rel.includes("manifest")) out.push(["manifest-src", a.href]);
      break; // preconnect, dns-prefetch, canonical, alternate: not loads the policy governs
    case "img": if (a.src) out.push(["img-src", a.src]); if (a.srcset) srcset(a.srcset).forEach((u) => out.push(["img-src", u])); break;
    case "source":
      if (a.srcset) srcset(a.srcset).forEach((u) => out.push(["img-src", u]));
      if (a.src) out.push(["media-src", a.src]);
      break;
    case "audio": case "video": case "track":
      if (a.src) out.push(["media-src", a.src]);
      if (a.poster) out.push(["img-src", a.poster]);
      break;
    case "iframe": case "frame": if (a.src) out.push(["frame-src", a.src]); break;
    case "embed": if (a.src) out.push(["object-src", a.src]); break;
    case "object": if (a.data) out.push(["object-src", a.data]); break;
    case "input": if ((a.type ?? "").toLowerCase() === "image" && a.src) out.push(["img-src", a.src]); break;
    case "form": if (a.action) out.push(["form-action", a.action]); break;
    case "button": if (a.formaction) out.push(["form-action", a.formaction]); break;
    case "base": if (a.href) out.push(["base-uri", a.href]); break;
  }
  return out;
};

const scanHtml = (file, text) => {
  counts.html++;
  const where = rel(file);
  let html = text.replace(/<!--[\s\S]*?-->/g, "");
  html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi, (_, attrs, body) => {
    const a = parseAttrs(attrs);
    if (!("src" in a) && body.trim() && JS_TYPES.has((a.type ?? "").toLowerCase())) {
      counts.inlineScripts++;
      checkInline("script-src-elem", body, where, "an inline <script>");
    }
    return `<script${attrs}></script>`;
  });
  html = html.replace(/<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi, (_, attrs, body) => {
    counts.styleBlocks++;
    checkInline("style-src-elem", body, where, "a <style> block");
    return `<style${attrs}></style>`;
  });
  for (const m of html.matchAll(/<([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g)) {
    const tag = m[1].toLowerCase();
    const a = parseAttrs(m[2]);
    for (const [name, value] of Object.entries(a)) {
      if (/^on[a-z]{3,}$/.test(name)) {
        counts.handlers++;
        checkInline("script-src-attr", value, where, `the inline handler <${tag} ${name}="${value}">`, { attribute: true });
      } else if (name === "style") {
        counts.styleAttrs++;
        checkInline("style-src-attr", value, where, `a style="" attribute on <${tag}>`, { attribute: true });
      } else if (/^\s*javascript:/i.test(value)) {
        checkInline("script-src-elem", value, where, `the javascript: URL in <${tag} ${name}>`);
      }
    }
    for (const [directive, address] of tagLoads(tag, a)) checkLoad(directive, address, `${where} <${tag}>`);
  }
};

// CSS ------------------------------------------------------------------------
const scanCss = (file, text) => {
  counts.css++;
  const where = rel(file);
  let css = text.replace(/\/\*[\s\S]*?\*\//g, "");
  // Minified CSS writes @import"...": no space, and a Google Fonts address has ";" in it.
  css = css.replace(/@import\s*(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^"')\s;]+))\s*\)?[^;]*;?/gi, (_, d, s, bare) => {
    checkLoad("style-src-elem", d ?? s ?? bare, `${where} @import`);
    return "";
  });
  const urls = (chunk) =>
    [...chunk.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]+))\s*\)/gi)]
      .map((m) => m[1] ?? m[2] ?? m[3])
      .filter((u) => u && !u.startsWith("#"));
  css = css.replace(/@font-face\s*\{[^}]*\}/gi, (block) => {
    for (const u of urls(block)) checkLoad("font-src", u, `${where} @font-face`);
    return "";
  });
  for (const u of urls(css)) checkLoad(FONT_FILE.test(u) ? "font-src" : "img-src", u, `${where} url()`);
};

// JS -------------------------------------------------------------------------
// Absolute addresses in the bundle that the page never requests, with the reason.
// An entry ending in "/" covers everything under it; any other entry is exact.
const NEVER_LOADED = [
  ["http://www.w3.org/", "an XML, SVG or MathML namespace name: an identifier, never fetched"],
  ["http://schemas.openxmlformats.org/", "a namespace SheetJS writes into .xlsx exports"],
  ["http://schemas.microsoft.com/", "a namespace SheetJS writes into .xlsx exports"],
  ["http://purl.org/", "a metadata namespace SheetJS writes into .xlsx exports"],
  ["http://purl.oclc.org/", "a namespace SheetJS reads in .xlsx files"],
  ["http://openoffice.org/", "a namespace SheetJS knows for .ods files"],
  ["http://docs.oasis-open.org/", "an OpenDocument namespace SheetJS knows for .ods files"],
  ["http://macVmlSchemaUri", "a SheetJS namespace placeholder"],
  ["http://jspdf.default.namespaceuri/", "a jsPDF metadata namespace"],
  ["https://github.com/zloirock/core-js", "core-js's licence and version text"],
  ["https://cdnjs.cloudflare.com/ajax/libs/pdfobject/", "only jsPDF's output('pdfobjectnewwindow'), which the app never calls"],
  ["http://x", "a base src/api/api.js parses relative addresses against"],
  ["http://sr", "a base @solidjs/router parses relative addresses against"],
  ["https://action/", "@solidjs/router's marker for form actions"],
  ["https://wa.me/", "a WhatsApp link: a person clicks it, the page never loads it"],
  ["https://...", "placeholder text in a form field"],
  ["https://sheetjs.com/", "a link SheetJS 0.20 writes into the string table of a .numbers export (a template value), never fetched"],
];
const neverLoaded = (address) =>
  NEVER_LOADED.find(([p]) => (p.endsWith("/") ? address.startsWith(p) : address === p || /^[/?#]/.test(address.slice(p.length)) && address.startsWith(p)));

const jsDirective = (address) => {
  const u = new URL(address);
  const path = u.pathname;
  if (u.protocol === "ws:" || u.protocol === "wss:") return "connect-src";
  if (/\.m?js$/i.test(path)) return "script-src-elem";
  if (/\.css$/i.test(path) || (u.hostname === "fonts.googleapis.com" && path.startsWith("/css"))) return "style-src-elem";
  if (FONT_FILE.test(path)) return "font-src";
  if (IMAGE_FILE.test(path)) return "img-src";
  if (MEDIA_FILE.test(path)) return "media-src";
  return "connect-src";
};
const jsAddresses = [];
const apiBases = new Set();
const checkJsAddress = (address, where, directiveHint) => {
  const skip = neverLoaded(address);
  if (skip) {
    counts.skipped.push(address);
    return;
  }
  let u;
  try {
    u = new URL(address);
  } catch {
    u = null;
  }
  if (!u || !/[a-z0-9]/i.test(u.hostname)) {
    counts.skipped.push(address); // "https://" on its own, "https://…": a prefix or a placeholder
    return;
  }
  const directive = directiveHint ?? jsDirective(address);
  if (directive === "link") return; // an <a href> in a template: followed by a person, not loaded
  jsAddresses.push(address);
  if (directive === "connect-src" && /\/api\/?$/.test(u.pathname)) apiBases.add(u.origin);
  checkLoad(directive, address, where);
};
const scanJs = (file, text) => {
  counts.js++;
  const where = rel(file);
  for (const m of text.matchAll(/["'`]((?:https?|wss?):\/\/[^"'`\s\\]*)/g)) {
    checkJsAddress(m[1].split("${")[0], where);
  }
  // Addresses inside HTML template strings: <img src=https://...>, <a href="https://...">.
  for (const m of text.matchAll(/<([a-zA-Z][a-zA-Z0-9-]*)\b[^<>]*?\s(src|href|poster|data|action|formaction|srcset)\s*=\s*["']?((?:https?|wss?):\/\/[^"'\s>]*)/g)) {
    const [, tag, attr, address] = m;
    const t = tag.toLowerCase();
    // A <link> in a template is read as a stylesheet: the strictest reading.
    const loads = tagLoads(t, { [attr.toLowerCase()]: address, rel: t === "link" ? "stylesheet" : undefined });
    if (t === "a" || t === "area" || !loads.length) checkJsAddress(address.split("${")[0], `${where} <${t} ${attr}>`, "link");
    else for (const [directive, a] of loads) checkJsAddress(a.split("${")[0], `${where} <${t} ${attr}>`, directive);
  }
  if (/\bjavascript:/i.test(text.replace(/["']java["']\s*\+/g, ""))) {
    for (const m of text.matchAll(/["'`=]\s*javascript:[^"'`]{0,40}/gi)) {
      // A literal the code only COMPARES against (href != "javascript:", as SheetJS 0.20 does to
      // refuse such links when it reads an HTML table) is never navigated to, so the policy
      // does not come into it. Anything else that says javascript: would be blocked.
      if (/[!=]==?\s*$/.test(text.slice(Math.max(0, m.index - 4), m.index))) continue;
      blocked.push(`${where}: a javascript: URL (${m[0].trim()}) needs 'unsafe-inline'`);
    }
  }
};

for (const file of files) {
  const ext = extname(file).toLowerCase();
  if (ext === ".html" || ext === ".htm") scanHtml(file, readFileSync(file, "utf8"));
  else if (ext === ".css") scanCss(file, readFileSync(file, "utf8"));
  else if (ext === ".js" || ext === ".mjs") scanJs(file, readFileSync(file, "utf8"));
}
if (counts.html === 0) fail("dist/ has no .html file: run npm run build first");

// ── 4. What the code does at run time with addresses no literal shows ────────
// Found by reading src/ (Dec 2026). Keep in step with the code.
const API = [...apiBases][0] ?? SITE.origin;
const runtimeLoads = [];
const BLOB = "blob:https://site.invalid/5f0c";
const RUNTIME_NEEDS = [
  // [directive, a sample address, what to call it, what needs it]
  ["img-src", "https://images.example.com/photo.jpg", "any https: image", "ad thumbnails from Meta, the bank QR, photos and other images by address"],
  ["img-src", "data:image/png;base64,iVBORw0KGgo=", "data:", "images the chart and PDF libraries make"],
  ["img-src", BLOB, "blob:", "previews of images picked for upload (NewProposalDialog), and image proofs and chat images opened in a new tab"],
  ["img-src", `${API}/api/proposals/assets/logo.png`, API, "the logo in the proposal preview"],
  ["font-src", `${API}/api/proposals/assets/Poppins-Regular.ttf`, API, "the fonts in the proposal preview, served by the API"],
  ["font-src", "https://fonts.gstatic.com/s/inter/v20/font.woff2", "https://fonts.gstatic.com", "the font files the Google Fonts stylesheets point to"],
  ["media-src", "/notification.mp3", "'self'", "the notification sound"],
  ["media-src", BLOB, "blob:", "a chat video opened in a new tab (src/services/chat.js)"],
  ["object-src", BLOB, "blob:", "a PDF bank-transfer proof opened in a new tab (src/pages/billing/BankTransfers.jsx)"],
  ["connect-src", "/notification.mp3", "'self'", "the check of the sound file in Alert.jsx, made with fetch()"],
];
for (const [directive, address, label, why] of RUNTIME_NEEDS) {
  const r = allows(directive, address);
  if (r.ok) runtimeLoads.push(`${directive.padEnd(14)} ${label.replace(SITE.origin, "'self'")}  for ${why}`);
  else fail(`run time: ${why} needs ${label.replace(SITE.origin, "'self'")} in ${directive} (the policy uses ${r.from})`);
}
const INLINE_NEEDS = [
  ["style-src-attr", "style=\"\" attributes Solid writes from JSX"],
  ["style-src-elem", "<style> elements SweetAlert2 and ApexCharts add"],
];
for (const [directive, why] of INLINE_NEEDS) {
  const r = inlineAllowed(directive, "sha256-none", { attribute: directive.endsWith("-attr") });
  if (!r.ok) fail(`run time: ${why} need 'unsafe-inline' in ${r.from}`);
}

// Permissions-Policy must not turn off a feature the code uses.
const bundle = files.filter((f) => /\.m?js$/i.test(f)).map((f) => readFileSync(f, "utf8")).join("\n");
const denied = new Set(
  header("Permissions-Policy").split(",").map((s) => s.trim()).filter((s) => /=\(\s*\)$/.test(s)).map((s) => s.split("=")[0].trim()),
);
const FEATURES = [
  ["fullscreen", /\brequestFullscreen\b/], ["clipboard-write", /navigator\.clipboard/], ["clipboard-read", /clipboard\.read(Text)?\b/],
  ["camera", /getUserMedia/], ["microphone", /getUserMedia/], ["display-capture", /getDisplayMedia/],
  ["geolocation", /navigator\.geolocation/], ["payment", /\bPaymentRequest\b/], ["usb", /navigator\.usb\b/],
  ["serial", /navigator\.serial\b/], ["hid", /navigator\.hid\b/], ["midi", /requestMIDIAccess/],
  ["accelerometer", /\bAccelerometer\b|DeviceMotionEvent/], ["gyroscope", /\bGyroscope\b|DeviceOrientationEvent/],
  ["magnetometer", /\bMagnetometer\b/], ["xr-spatial-tracking", /navigator\.xr\b/],
];
for (const [feature, used] of FEATURES) {
  if (denied.has(feature) && used.test(bundle)) fail(`Permissions-Policy turns off ${feature}, but the code uses it`);
}

// ── 5. Report ────────────────────────────────────────────────────────────────
for (const b of blocked) fail(`blocked: ${b}`);

const outside = new Map();
for (const { directive, address } of loads.values()) {
  let u;
  try {
    u = new URL(address, SITE);
  } catch {
    continue;
  }
  if (u.origin === SITE.origin || !/^(https?|wss?):$/.test(u.protocol)) continue;
  if (!outside.has(u.origin)) outside.set(u.origin, new Set());
  outside.get(u.origin).add(directive);
}
console.log("CSP check: public/_headers against dist/");
console.log(`  headers     ${REQUIRED.filter(([n]) => header(n)).length} of ${REQUIRED.length} required headers present`);
console.log(`  read        ${counts.html} html, ${counts.css} css, ${counts.js} js file(s)`);
console.log(`  inline      ${counts.inlineScripts} <script> block(s), ${counts.handlers} on...="" handler(s), ${counts.styleBlocks} <style> block(s), ${counts.styleAttrs} style="" attribute(s)`);
console.log(`  addresses   ${loads.size} distinct load(s) checked, ${jsAddresses.length} of them from JS; ${new Set(counts.skipped).size} JS literal(s) never loaded (namespaces, links, placeholders)`);
console.log("  outside origins named in the built files:");
for (const [origin, directives] of [...outside].sort()) console.log(`    ${origin}  (${[...directives].join(", ")})`);
console.log(`  run time (RUNTIME_NEEDS, read from src/; API at ${API === SITE.origin ? "the site itself" : API}):`);
for (const line of runtimeLoads) console.log(`    ${line}`);
for (const [directive, why] of INLINE_NEEDS) console.log(`    ${directive.padEnd(14)} 'unsafe-inline'  for ${why}`);
finish();
