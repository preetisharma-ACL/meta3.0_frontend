// Pieces shared by the launch form (LaunchEditor) and the editor of a campaign that is already in
// Meta (LaunchChanges): the audience form with its Meta searches, and the Meta media library picker.
import { For, Index, Show, createResource, createSignal, createUniqueId } from "solid-js";
import { metaBehaviors, metaCities, metaInterests, metaLibrary, metaPlaces, metaRegions, metaZips } from "../../services/launch";
import { Button, ErrorNote, Field, Loading, Modal, inputCls } from "../../components/crm/ui";
import { MOST_ALSO, MOST_ZIPS, WIDER, WIDER_WARNING, addAlso, dropAlso, leftOutNames, leftOutOf, mapLink, pinCodesIn, pinName, pointFrom, samePoint, withWider } from "../../utils/audienceForm.js";

export function Search(p) {
  // Type to search Meta (cities, places, interests or behaviours); pick to add. With `browse`, the whole list opens
  // as soon as the box is entered (Meta's behaviours: nobody knows their names by heart).
  const [q, setQ] = createSignal("");
  const [res, setRes] = createSignal([]);
  const [msg, setMsg] = createSignal("");
  let t;
  let asked = 0;                                   // only the last question's answer is shown
  const close = () => { clearTimeout(t); asked++; setRes([]); setMsg(""); };
  const look = (v) => {
    setQ(v);
    clearTimeout(t);
    if ((v.trim().length < 2 && !(p.browse && !v.trim())) || !p.acct) return close();
    const mine = ++asked;
    t = setTimeout(async () => {
      try {
        const r = await p.find(p.acct, v.trim());
        if (mine !== asked) return;
        setRes(r.data || []);
        setMsg(r.data?.length ? "" : "Nothing found.");
      } catch (e) {
        if (mine === asked) { setRes([]); setMsg(e.message); }
      }
    }, v.trim() ? 350 : 0);
  };
  // Leaving the box closes a list that opened by itself. A moment later, so that a click in the list still counts.
  const left = (e) => {
    const box = e.currentTarget;
    if (p.browse) setTimeout(() => !box.contains(document.activeElement) && close(), 200);
  };
  return (
    <div class={`relative ${p.class ?? ""}`} onFocusOut={left} onKeyDown={(e) => { if (e.key === "Escape" && (res().length || msg())) { e.stopPropagation(); close(); } }}>
      <input class={inputCls} disabled={p.disabled || !p.acct} aria-label={p.name} placeholder={p.acct ? p.placeholder : "Choose the ad account first"} value={q()} onInput={(e) => look(e.currentTarget.value)} onFocus={() => p.browse && !q().trim() && look("")} />
      <Show when={res().length || msg()}>
        <div class="absolute z-30 mt-1 w-full max-h-64 overflow-y-auto rounded-lg border border-[#e3e5ee] bg-white dark:bg-gray-800 shadow-lg">
          <Show when={msg()}><p class="px-3 py-2 text-xs text-[#8f96ad]">{msg()}</p></Show>
          <For each={res()}>
            {(r) => (
              <button type="button" class="block w-full text-left px-3 py-2 text-sm hover:bg-[#f3f4f8] dark:hover:bg-gray-700" onClick={() => { p.onPick(r); setQ(""); close(); }}>
                {p.label(r)}
              </button>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}

export const Chip = (p) => (
  <span class="inline-flex items-center gap-1.5 rounded-full bg-[#EEF2F7] dark:bg-[#1A2B45] px-2.5 py-1 text-sm">
    {p.children}
    <Show when={!p.locked}><button type="button" aria-label="Remove" class="text-[#8f96ad] hover:text-[#990010]" onClick={p.onRemove}>×</button></Show>
  </span>
);

// A part of the audience form. Not a <label>: it holds more than one box, and a click on a <label> goes to the first.
const Part = (p) => (
  <div class="mb-3" role="group" aria-label={p.label}>
    <p class="text-[12.5px] font-semibold text-brand-mute dark:text-gray-400 mb-1">{p.label}</p>
    <Show when={p.note}><p class="text-[12.5px] text-[#5d6478] dark:text-gray-400 mb-1.5">{p.note}</p></Show>
    {p.children}
  </div>
);
const Radius = (p) => (
  <>
    <input type="number" min={p.min} max="80" aria-label={`Radius around ${p.name} in km`} class="w-14 rounded border border-[#e3e5ee] px-1 text-[13px] bg-white dark:bg-gray-800" disabled={p.locked} value={p.value}
      onInput={(e) => p.onChange(e.currentTarget.value === "" ? "" : Number(e.currentTarget.value))} />
    km
  </>
);
const OnMap = (p) => (
  <Show when={mapLink(p.at)}>
    <a href={mapLink(p.at)} target="_blank" rel="noopener noreferrer" class="text-[12.5px] underline text-[#5d6478] dark:text-gray-300" aria-label={`See ${p.name} on the map`}>see on map</a>
  </Show>
);

// Two boxes side by side where there is room for both, else one under the other.
const HALF = "flex-1 basis-[280px] min-w-0";

// One group of people: interests and behaviours, side by side. Either is enough.
function People(p) {
  const chips = (kind) => (
    <For each={p.g?.[kind] || []}>
      {(i, k) => <Chip locked={p.locked} onRemove={() => p.onDrop(kind, k())}>{i.name || i.id}</Chip>}
    </For>
  );
  return (
    <>
      <div class="flex flex-wrap gap-x-4 gap-y-2">
        <Search class={HALF} acct={p.acct} disabled={p.locked} find={metaInterests} name={`${p.name}: interests`} placeholder="Interests, e.g. Real estate investing" onPick={(i) => p.onAdd("interests", i)} label={(i) => i.name} />
        <Search class={HALF} acct={p.acct} disabled={p.locked} find={metaBehaviors} browse name={`${p.name}: behaviours`} placeholder="Behaviours, e.g. travel, high-value goods" onPick={(b) => p.onAdd("behaviors", b)}
          label={(b) => <>{b.name}<Show when={b.path}><span class="block text-[12px] text-[#8f96ad]">{b.path}</span></Show></>} />
      </div>
      <Show when={p.g?.interests?.length || p.g?.behaviors?.length}><div class="flex flex-wrap gap-2 mt-2">{chips("interests")}{chips("behaviors")}</div></Show>
    </>
  );
}

// The places of an audience, or (`out`) the places it leaves out. `t` holds the lists, `set(kind, rows)` changes one.
function Places(p) {
  const t = () => p.t || {};
  const said = (name) => (p.out ? `Leave out: ${name}` : name);
  const change = (what, i, more) => p.set(what, t()[what].map((x, j) => (j === i ? { ...x, ...more } : x)));
  const drop = (what, i) => p.set(what, t()[what].filter((_, j) => j !== i));
  const addCity = (c) => !t().cities?.some((x) => x.key === c.key) && p.set("cities", [...(t().cities || []), p.out ? { ...c, radius: 0, city_only: true } : { ...c, radius: 17 }]);
  const addPlace = (c) => !t().places?.some((x) => x.key === c.key) && p.set("places", [...(t().places || []), { ...c, radius: 5 }]);
  const addRegion = (r) => !t().regions?.some((x) => x.key === r.key) && p.set("regions", [...(t().regions || []), { key: r.key, name: r.name }]);
  // A point from Google Maps
  const [point, setPoint] = createSignal("");
  const [pointError, setPointError] = createSignal("");
  const addPoint = () => {
    const got = pointFrom(point());
    if (got.lat == null) return setPointError(got.error || "Paste a point or a Google Maps link first.");
    if (t().pins?.some((x) => samePoint(x, got))) return setPointError("This point is already there.");
    p.set("pins", [...(t().pins || []), { ...got, name: "", radius: 5 }]);
    setPoint("");
    setPointError("");
  };
  // PIN codes: one or many at once. Each is asked for in Meta's list, so one that Meta does not have is said, not sent.
  const [zip, setZip] = createSignal("");
  const [zipSaid, setZipSaid] = createSignal("");
  const [zipBusy, setZipBusy] = createSignal(false);
  const addZips = async () => {
    const { codes, bad } = pinCodesIn(zip());
    const have = new Set((t().zips || []).map((z) => z.name));
    const ask = codes.filter((c) => !have.has(c)).slice(0, MOST_ZIPS - have.size);
    if (!codes.length) return setZipSaid("A PIN code has 6 digits, such as 201301.");
    setZipBusy(true);
    const got = [], gone = [...bad], unread = [];
    for (let i = 0; i < ask.length; i += 5) {
      await Promise.all(ask.slice(i, i + 5).map(async (c) => {
        try {
          const row = ((await metaZips(p.acct, c)).data || []).find((z) => z.name === c);
          if (row) got.push(row); else gone.push(c);
        } catch { unread.push(c); }
      }));
    }
    const now = t().zips || [];
    if (got.length) p.set("zips", [...now, ...got.filter((z) => !now.some((x) => x.key === z.key)).sort((a, b) => a.name.localeCompare(b.name))]);
    setZip([...gone, ...unread].join(", "));
    setZipSaid([
      gone.length ? `Meta has no PIN code ${gone.join(", ")}. Check ${gone.length === 1 ? "it" : "them"}.` : "",
      unread.length ? `${unread.join(", ")} could not be looked up just now. Press Add again.` : "",
      have.size + codes.filter((c) => !have.has(c)).length > MOST_ZIPS ? `Up to ${MOST_ZIPS} PIN codes can be used here.` : "",
      !ask.length ? "Already there." : "",
    ].filter(Boolean).join(" "));
    setZipBusy(false);
  };
  return (
    <>
      <Show when={p.out}>
        <Part label={said("states")}>
          <Search acct={p.acct} disabled={p.locked} find={metaRegions} name={said("states")} placeholder="Type a state, e.g. Bihar" onPick={addRegion} label={(r) => r.name} />
          <div class="flex flex-wrap gap-2 mt-2">
            <For each={t().regions || []}>{(r, i) => <Chip locked={p.locked} onRemove={() => drop("regions", i())}>{r.name || r.key}</Chip>}</For>
          </div>
        </Part>
      </Show>
      <Part label={p.out ? said("cities") : "Cities (radius in km, 16 to 80)"} note={p.out ? "" : "16 km is Meta's 10 miles, the smallest it takes. Tick City only for no radius."}>
        <Search acct={p.acct} disabled={p.locked} find={metaCities} name={said("Cities")} placeholder="Type a city, e.g. Ghaziabad" onPick={addCity}
          label={(c) => `${c.name}${c.region ? ", " + c.region : ""}`} />
        <div class="flex flex-wrap gap-2 mt-2">
          <Index each={t().cities || []}>
            {(c, i) => (
              <Chip locked={p.locked} onRemove={() => drop("cities", i)}>
                {c().name || c().key}
                <Show when={!c().city_only}><Radius min="16" name={c().name || c().key} locked={p.locked} value={c().radius} onChange={(v) => change("cities", i, { radius: v })} /></Show>
                <label class="inline-flex items-center gap-1 text-[12.5px]">
                  <input type="checkbox" disabled={p.locked} checked={!!c().city_only} aria-label={`${c().name || c().key}: the city only, no radius`}
                    onChange={(e) => change("cities", i, e.currentTarget.checked ? { city_only: true, radius: 0 } : { city_only: false, radius: 17 })} />
                  City only
                </label>
              </Chip>
            )}
          </Index>
        </div>
      </Part>
      <Part label={said("PIN codes")} note={p.out ? "" : "For one part of a city. Don't add the city itself as well: Meta takes the city or its PIN codes, not both."}>
        <div class="flex gap-2 max-w-[560px]">
          <input class={inputCls} disabled={p.locked || !p.acct || zipBusy()} aria-label={said("PIN codes")} placeholder={p.acct ? "Type or paste PIN codes, e.g. 201301, 201304" : "Choose the ad account first"} value={zip()}
            onInput={(e) => { setZip(e.currentTarget.value); setZipSaid(""); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (zip().trim() && !zipBusy()) addZips(); } }} />
          <Button type="button" class="whitespace-nowrap" disabled={p.locked || !p.acct || zipBusy() || !zip().trim()} onClick={addZips}>{zipBusy() ? "Looking…" : "Add"}</Button>
        </div>
        <Show when={zipSaid()}><p role="alert" class="mt-1 text-[13px] text-[#990010] dark:text-red-300">{zipSaid()}</p></Show>
        <div class="flex flex-wrap gap-2 mt-2">
          <For each={t().zips || []}>{(z, i) => <Chip locked={p.locked} onRemove={() => drop("zips", i())}>{z.name}<Show when={z.city}><span class="text-[12.5px] text-[#5d6478] dark:text-gray-300">{z.city}</span></Show></Chip>}</For>
        </div>
      </Part>
      <Part label={p.out ? said("places on the map") : "Places on the map (radius in km, 1 to 80)"}>
        <div class="flex flex-wrap gap-x-4 gap-y-2">
          <Search class={HALF} acct={p.acct} disabled={p.locked} find={metaPlaces} name={said("Places on the map")} placeholder="A sector, colony or landmark, e.g. Sector 150 Noida" onPick={addPlace}
            label={(c) => `${c.name}${[c.city, c.region].filter((x) => x && x !== c.name).map((x) => ", " + x).join("")}`} />
          <div class={`${HALF} flex gap-2`}>
            <input class={inputCls} disabled={p.locked} aria-label={said("A point from Google Maps")} placeholder="Or paste a point or link from Google Maps" value={point()}
              onInput={(e) => { setPoint(e.currentTarget.value); setPointError(""); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addPoint(); } }} />
            <Button type="button" class="whitespace-nowrap" disabled={p.locked || !point().trim()} onClick={addPoint}>Add pin</Button>
          </div>
        </div>
        <Show when={pointError()}><p role="alert" class="mt-1 text-[13px] text-[#990010] dark:text-red-300">{pointError()}</p></Show>
        <div class="flex flex-wrap gap-2 mt-2">
          <Index each={t().places || []}>
            {(c, i) => (
              <Chip locked={p.locked} onRemove={() => drop("places", i)}>
                {[c().name || c().key, c().city].filter(Boolean).join(", ")}
                <Radius min="1" name={c().name || c().key} locked={p.locked} value={c().radius} onChange={(v) => change("places", i, { radius: v })} />
                <OnMap at={c()} name={c().name || c().key} />
              </Chip>
            )}
          </Index>
          <Index each={t().pins || []}>
            {(c, i) => (
              <Chip locked={p.locked} onRemove={() => drop("pins", i)}>
                {pinName(c(), i, t().pins.length)}
                <Radius min="1" name={pinName(c(), i, t().pins.length)} locked={p.locked} value={c().radius} onChange={(v) => change("pins", i, { radius: v })} />
                <OnMap at={c()} name={pinName(c(), i, t().pins.length)} />
              </Chip>
            )}
          </Index>
        </div>
      </Part>
    </>
  );
}

export function Audience(p) {
  const t = () => p.f.targeting || {};
  const drop = (what, i) => p.setT(what, t()[what].filter((_, j) => j !== i));
  const add = (kind, i) => !t()[kind]?.some((x) => x.id === i.id) && p.setT(kind, [...(t()[kind] || []), { id: i.id, name: i.name }]);
  const gender = () => (t().genders?.[0] === 1 ? "men" : t().genders?.[0] === 2 ? "women" : "all");
  const warnId = createUniqueId();
  const housing = () => p.f.ad_category === "HOUSING";
  // The places left out are on screen when there are any, or when somebody asks for them.
  const [leaving, setLeaving] = createSignal(false);
  const leftOut = () => leftOutNames(t()).length > 0;
  // The next group is on screen before it holds anything, and in the form once something is picked.
  const [adding, setAdding] = createSignal(false);
  const also = () => t().also || [];
  const groups = () => also().length + (adding() && also().length < MOST_ALSO ? 1 : 0);
  return (
    <div>
      <Places t={t()} set={p.setT} acct={p.acct} locked={p.locked} />
      <Show when={leaving() || leftOut()} fallback={<Show when={!p.locked}><div class="mb-3"><Button type="button" onClick={() => setLeaving(true)}>Leave out places</Button></div></Show>}>
        <div class="mb-3 rounded-lg border border-[#e3e5ee] dark:border-gray-600 p-3" role="group" aria-label="Places left out">
          <p class="text-[14px] font-semibold">Places left out</p>
          <p class="text-[12.5px] text-[#5d6478] dark:text-gray-400 mb-2">Nobody in these places sees the ads.</p>
          <Places out t={leftOutOf(t())} set={(kind, rows) => p.setT("left_out", { ...leftOutOf(t()), [kind]: rows })} acct={p.acct} locked={p.locked} />
          <Show when={!p.locked && !leftOut()}>
            <button type="button" class="text-[13px] font-semibold underline text-[#5d6478] dark:text-gray-300" onClick={() => setLeaving(false)}>Close</button>
          </Show>
        </div>
      </Show>
      <div class="grid sm:grid-cols-4 gap-x-4">
        <Field label="Age from">
          <input class={inputCls} type="number" min="18" max="65" disabled={p.locked} value={t().age_min} onInput={(e) => p.setT("age_min", Number(e.currentTarget.value))} />
        </Field>
        <Field label="Age to">
          <input class={inputCls} type="number" min="18" max="65" disabled={p.locked} value={t().age_max} onInput={(e) => p.setT("age_max", Number(e.currentTarget.value))} />
        </Field>
        <Field label="Gender">
          <select class={inputCls} disabled={p.locked || p.f.ad_category === "HOUSING"} value={gender()}
            onChange={(e) => p.setT("genders", e.currentTarget.value === "men" ? [1] : e.currentTarget.value === "women" ? [2] : [])}>
            <option value="all">All</option><option value="men">Men</option><option value="women">Women</option>
          </select>
        </Field>
        <Field label="Advantage+ audience">
          <label class="flex items-center gap-2 py-2 text-sm">
            <input type="checkbox" disabled={p.locked} checked={!!t().advantage_audience} onChange={(e) => p.setT("advantage_audience", e.currentTarget.checked)} />
            Let Meta go beyond these settings
          </label>
        </Field>
      </div>
      <Show when={!t().advantage_audience}>
        <Part label="Meta may go wider on (off unless you tick it)">
          <div class="flex flex-wrap gap-x-5 gap-y-1">
            <For each={WIDER}>
              {([k, word]) => (
                <label class="inline-flex items-center gap-2 py-1 text-sm">
                  <input type="checkbox" disabled={p.locked || (housing() && k !== "geo")} checked={(t().wider || []).includes(k) && !(housing() && k !== "geo")} aria-describedby={warnId}
                    onChange={(e) => p.setT("wider", withWider(t().wider, k, e.currentTarget.checked))} />
                  {word}
                </label>
              )}
            </For>
          </div>
          <p id={warnId} class={`text-[13px] ${(t().wider || []).length ? "font-semibold text-[#990010] dark:text-red-300" : "text-[#5d6478] dark:text-gray-400"}`}>
            {WIDER_WARNING}{housing() ? " In the Housing category every age and gender is reached already." : ""}
          </p>
        </Part>
      </Show>
      <Part label="Interests and behaviours (optional)" note="A person needs at least one of these.">
        <People g={t()} name="First group" acct={p.acct} locked={p.locked} onAdd={add} onDrop={drop} />
      </Part>
      <Index each={Array.from({ length: groups() })}>
        {(_, n) => (
          <div class="mb-3 rounded-lg border border-[#e3e5ee] dark:border-gray-600 p-3">
            <Part label={also().length > 1 || n ? `People must also match (group ${n + 2})` : "People must also match"} note="And at least one of these too. This makes the audience smaller.">
              <People g={also()[n]} name={`Must also match, group ${n + 2}`} acct={p.acct} locked={p.locked}
                onAdd={(kind, i) => { if (n >= also().length) setAdding(false); p.setT("also", addAlso(also(), n, kind, i)); }}
                onDrop={(kind, k) => p.setT("also", dropAlso(also(), n, kind, k))} />
            </Part>
            <Show when={!p.locked}>
              <button type="button" class="text-[13px] font-semibold underline text-[#5d6478] dark:text-gray-300"
                onClick={() => (n < also().length ? p.setT("also", also().filter((_, j) => j !== n)) : setAdding(false))}>Remove this group</button>
            </Show>
          </div>
        )}
      </Index>
      <Show when={!p.locked && !adding() && also().length < MOST_ALSO}>
        <Button type="button" onClick={() => setAdding(true)}>{also().length ? "Add another group they must match" : "Add a group people must also match"}</Button>
      </Show>
    </div>
  );
}

export function LibraryPicker(p) {
  const [data] = createResource(() => (p.open && p.acct ? [p.acct, p.kind] : null), ([a, k]) => metaLibrary(a, k));
  return (
    <Modal open={p.open} wide title={p.kind === "video" ? "Videos already in this ad account" : "Images already in this ad account"} onClose={p.onClose}>
      <ErrorNote error={data.error} />
      <Show when={!data.loading} fallback={<Loading />}>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <For each={data()?.data || []}>
            {(x) => (
              <button class="text-left rounded-lg border border-[#e3e5ee] p-2 hover:border-[#990010]" onClick={() => p.onPick(x)}>
                <Show when={x.thumbnail}><img src={x.thumbnail} class="w-full h-24 object-cover rounded mb-1" alt="" /></Show>
                <p class="text-xs font-semibold truncate">{x.title}</p>
                <p class="text-[11px] text-[#8f96ad]">{x.created}{x.seconds ? ` · ${Math.round(x.seconds)} s` : ""}</p>
              </button>
            )}
          </For>
        </div>
      </Show>
    </Modal>
  );
}
