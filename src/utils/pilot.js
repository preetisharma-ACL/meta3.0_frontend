// ─── Pilot clients (Step 5): who is marked, and the Setup line ────────────────
// Plain functions with no imports, so scripts/verify-pilot.mjs can check them.
//
// `p` is the `pilot` block of GET /auth/me:
//   { restricted, ids, nomen_ids, names, unknown, unreadable }
// The server sends it only to AAJneeti staff. A client login has no block, so
// for them nothing is ever marked and no line is shown.

const sameName = (a, b) =>
  String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

const given = (v) => v != null && v !== "";

// A row on a screen carries the client's id, its nomenclature id, or only its
// name. Any one of them is enough; the server sends all three for each client.
// No list set (restricted is not true) means nobody is marked: then every
// client works as before and a badge would say nothing.
export function pilotMatches(p, { clientId, nomenId, name } = {}) {
  if (p?.restricted !== true) return false;
  if (given(clientId) && (p.ids ?? []).includes(Number(clientId))) return true;
  if (given(nomenId) && (p.nomen_ids ?? []).includes(Number(nomenId))) return true;
  if (given(name) && (p.names ?? []).some((n) => sameName(n, name))) return true;
  return false;
}

// The read-only line on the Setup pages, or null when it should not show.
export function pilotLine(p) {
  if (p?.restricted !== true) return null;
  const names = (p.names ?? []).filter(given);
  return `Pilot clients: ${names.length ? names.join(", ") : "none"} (set in server settings)`;
}

// Entries on the list that match no client (a wrong id, or a typing slip such
// as "12;57"). Named on the Setup page so they are noticed.
export function pilotOddEntries(p) {
  if (p?.restricted !== true) return [];
  return [...(p.unknown ?? []), ...(p.unreadable ?? [])].map(String);
}
