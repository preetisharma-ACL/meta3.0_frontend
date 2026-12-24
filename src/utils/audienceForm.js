// The settings of an audience as the launch form, the library and a copied campaign hold them. Plain functions, so that
// scripts/verify-audience-form.mjs can run them. The server tidies and checks everything again
// (apps/launch/services.py clean_targeting).
//
//   interests, behaviors   the first group: a person needs at least one of them
//   also                   up to 3 more groups they must match as well: [{ interests: [], behaviors: [] }]
//   cities                 by Meta's key, 17 to 80 km
//   places                 a sector, colony or landmark, by Meta's key, 1 to 80 km
//   pins                   a point (latitude, longitude), 1 to 80 km
export const MOST_ALSO = 3;
export const blankAudience = () => ({
  cities: [], places: [], pins: [], interests: [], behaviors: [], also: [], genders: [], age_min: 25, age_max: 60, advantage_audience: false,
});
export const hasPlace = (t) => !!(t?.cities?.length || t?.places?.length || t?.pins?.length);
export const NO_PLACE = "Add at least one city, place or map pin.";

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const names = (rows) => (rows || []).map((i) => i.name || i.id).filter(Boolean);
export const groupNames = (g) => [...names(g?.interests), ...names(g?.behaviors)];
// The extra groups that ask for something. The form can hold an empty one while a person is filling it.
export const alsoGroups = (t) => (t?.also || []).filter((g) => g?.interests?.length || g?.behaviors?.length);

// "2 interests or 1 behaviour, must also match 1 interest", or "".
export const peopleText = (t) => [t, ...alsoGroups(t)].map((g, i) => {
  const said = [g?.interests?.length ? count(g.interests.length, "interest") : "", g?.behaviors?.length ? count(g.behaviors.length, "behaviour") : ""].filter(Boolean).join(" or ");
  return said && i ? `must also match ${said}` : said;
}).filter(Boolean).join(", ");
// "Gurugram +25 km, Sector 62 +3 km, 1 map pin"
export const placesText = (t, km = true) => [
  ...[...(t?.cities || []), ...(t?.places || [])].map((c) => `${c.name || c.key}${km && c.radius ? ` +${c.radius} km` : ""}`),
  ...(t?.pins?.length ? [count(t.pins.length, "map pin")] : []),
].join(", ");

// ── The groups people must also match ────────────────────────────────────────
const holds = (g) => !!(g?.interests?.length || g?.behaviors?.length);
// `n` = which group; the one after the last makes a new one. A thing that is there already is not added twice.
export const addAlso = (also, n, kind, item) => {
  const list = [...(also || [])];
  if (n >= list.length && list.length >= MOST_ALSO) return list;
  const at = Math.min(n, list.length), g = list[at] || {};
  if ((g[kind] || []).some((x) => String(x.id) === String(item.id))) return list;
  list[at] = { ...g, [kind]: [...(g[kind] || []), { id: item.id, name: item.name }] };
  return list;
};
// A group with nothing left in it goes.
export const dropAlso = (also, n, kind, k) =>
  (also || []).map((g, i) => (i === n ? { ...g, [kind]: (g[kind] || []).filter((_, j) => j !== k) } : g)).filter((g, i) => i !== n || holds(g));

// ── A point copied from Google Maps ──────────────────────────────────────────
const inIndia = ([lat, lng]) => lat >= 6 && lat <= 38 && lng >= 68 && lng <= 98;
const NUM = "(-?\\d{1,3}\\.\\d+)";
const SHAPES = [
  new RegExp(`!3d${NUM}!4d${NUM}`),                                                        // the place that was opened, in a long link
  new RegExp(`[?&](?:q|query|ll|destination|center)=(?:loc:)?${NUM},\\s*\\+?${NUM}`),
  new RegExp(`@${NUM},${NUM}`),                                                            // the middle of the map
  new RegExp(`^\\s*\\(?\\s*${NUM}\\s*°?\\s*N?\\s*[,;\\s]\\s*${NUM}\\s*°?\\s*E?\\s*\\)?\\s*$`, "i"),
];
const DMS = /(\d{1,2})°\s*(\d{1,2})['′’]\s*([\d.]+)["″”]\s*N[\s,]*(\d{1,3})°\s*(\d{1,2})['′’]\s*([\d.]+)["″”]\s*E/i;
// { lat, lng } or { error: a sentence }.
export const pointFrom = (text) => {
  let s = String(text ?? "").trim();
  if (!s) return { error: "" };
  try { s = decodeURIComponent(s); } catch { /* a link cut in the middle: read as it is */ }
  const d = DMS.exec(s);
  const got = d ? [Number(d[1]) + d[2] / 60 + d[3] / 3600, Number(d[4]) + d[5] / 60 + d[6] / 3600]
    : SHAPES.map((rx) => rx.exec(s)).filter(Boolean).slice(0, 1).map((m) => [Number(m[1]), Number(m[2])])[0];
  if (!got) {
    return { error: /goo\.gl|maps\.app/i.test(s)
      ? "This short link does not hold the point. Open it in Google Maps, right-click the spot (on a phone: press and hold) and copy the two numbers."
      : "We could not read a point here. In Google Maps, right-click the spot (on a phone: press and hold) and copy the two numbers, such as 28.4595, 77.0266." };
  }
  if (!inIndia(got)) return { error: "This point is not in India. Check the two numbers." };
  return { lat: Math.round(got[0] * 1e6) / 1e6, lng: Math.round(got[1] * 1e6) / 1e6 };
};
export const samePoint = (a, b) => Number(a.lat).toFixed(4) === Number(b.lat).toFixed(4) && Number(a.lng).toFixed(4) === Number(b.lng).toFixed(4);
export const mapLink = (p) => (p?.lat != null && p?.lng != null ? `https://www.google.com/maps?q=${encodeURIComponent(`${p.lat},${p.lng}`)}` : "");
export const pinName = (p, i, all) => p.name || (all > 1 ? `Map pin ${i + 1}` : "Map pin");
