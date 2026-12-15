// Text into a hand-built string of HTML, made safe: & < > " ' become entities.
//
// Use it for every value that goes into a string the browser will parse as
// HTML: SweetAlert2's `html` option (its `title`, `footer` and button texts are
// HTML too), a chart tooltip that returns markup, anything assigned to
// innerHTML. A name, a reason, a server message or anything a lead, Meta or
// Claude wrote is code once it lands there unescaped, and this site keeps its
// login token where any script on the page can read it (security review
// SEC-16, Dec 2026).
//
// In JSX, write {value} instead: Solid already renders that as text. For a
// SweetAlert2 title that is only text, use `titleText`, which is never parsed.
//
// null and undefined become "", not "null".
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
