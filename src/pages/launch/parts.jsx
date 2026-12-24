// Pieces shared by the launch form (LaunchEditor) and the editor of a campaign that is already in
// Meta (LaunchChanges): the audience form with its Meta searches, and the Meta media library picker.
import { For, Show, createResource, createSignal } from "solid-js";
import { metaCities, metaInterests, metaLibrary } from "../../services/launch";
import { ErrorNote, Field, Loading, Modal, inputCls } from "../../components/crm/ui";

export function Search(p) {
  // Type to search Meta (cities or interests); pick to add.
  const [q, setQ] = createSignal("");
  const [res, setRes] = createSignal([]);
  const [msg, setMsg] = createSignal("");
  let t;
  const look = (v) => {
    setQ(v);
    clearTimeout(t);
    if (v.trim().length < 2 || !p.acct) return setRes([]);
    t = setTimeout(async () => {
      try {
        const r = await p.find(p.acct, v.trim());
        setRes(r.data || []);
        setMsg(r.data?.length ? "" : "Nothing found.");
      } catch (e) {
        setMsg(e.message);
      }
    }, 350);
  };
  return (
    <div class="relative">
      <input class={inputCls} disabled={p.disabled || !p.acct} placeholder={p.acct ? p.placeholder : "Choose the ad account first"} value={q()} onInput={(e) => look(e.currentTarget.value)} />
      <Show when={res().length || msg()}>
        <div class="absolute z-30 mt-1 w-full max-h-64 overflow-y-auto rounded-lg border border-[#e3e5ee] bg-white dark:bg-gray-800 shadow-lg">
          <Show when={msg()}><p class="px-3 py-2 text-xs text-[#8f96ad]">{msg()}</p></Show>
          <For each={res()}>
            {(r) => (
              <button class="block w-full text-left px-3 py-2 text-sm hover:bg-[#f3f4f8] dark:hover:bg-gray-700" onClick={() => { p.onPick(r); setQ(""); setRes([]); setMsg(""); }}>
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

export function Audience(p) {
  const t = () => p.f.targeting || {};
  const addCity = (c) => !t().cities?.some((x) => x.key === c.key) && p.setT("cities", [...(t().cities || []), { ...c, radius: 17 }]);
  const addInterest = (i) => !t().interests?.some((x) => x.id === i.id) && p.setT("interests", [...(t().interests || []), { id: i.id, name: i.name }]);
  const gender = () => (t().genders?.[0] === 1 ? "men" : t().genders?.[0] === 2 ? "women" : "all");
  return (
    <div>
      <Field label="Cities (radius in km, 17 to 80)">
        <Search acct={p.acct} disabled={p.locked} find={metaCities} placeholder="Type a city, e.g. Ghaziabad" onPick={addCity}
          label={(c) => `${c.name}${c.region ? ", " + c.region : ""}`} />
        <div class="flex flex-wrap gap-2 mt-2">
          <For each={t().cities || []}>
            {(c, i) => (
              <Chip locked={p.locked} onRemove={() => p.setT("cities", t().cities.filter((_, j) => j !== i()))}>
                {c.name}
                <input type="number" min="17" max="80" aria-label={`Radius around ${c.name} in km`} class="w-14 rounded border border-[#e3e5ee] px-1 text-[13px] bg-white dark:bg-gray-800" disabled={p.locked} value={c.radius}
                  onInput={(e) => p.setT("cities", t().cities.map((x, j) => (j === i() ? { ...x, radius: Number(e.currentTarget.value) } : x)))} />
                km
              </Chip>
            )}
          </For>
          <Show when={t().pins?.length}>
            <Chip locked={p.locked} onRemove={() => p.setT("pins", [])}>{t().pins.length} map pin{t().pins.length > 1 ? "s" : ""} (copied)</Chip>
          </Show>
        </div>
      </Field>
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
      <Field label="Interests (optional)">
        <Search acct={p.acct} disabled={p.locked} find={metaInterests} placeholder="e.g. Real estate investing, 99acres" onPick={addInterest} label={(i) => i.name} />
        <div class="flex flex-wrap gap-2 mt-2">
          <For each={t().interests || []}>
            {(i, k) => <Chip locked={p.locked} onRemove={() => p.setT("interests", t().interests.filter((_, j) => j !== k()))}>{i.name}</Chip>}
          </For>
        </div>
      </Field>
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
