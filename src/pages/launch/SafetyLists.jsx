// What the safety checks compare every launch with (Step 3d), kept once per client:
//
//   PhonesAndSites  the client's own phone numbers and websites. An ad or a lead form that shows
//                   a number or links to a site that isn't here is stopped until someone answers.
//   ProjectAreas    where each project may be advertised: cities (picked from Meta's own list, so
//                   each carries Meta's key), whole states, and a centre point with a radius for
//                   measuring map pins. Until it is set, the location check stops every launch on
//                   the project for a Tier 1 manager or an admin to allow.
//
// A Tier 1 manager or an admin changes them; every campaign manager of the client can read them.
import { For, Show, createResource, createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import {
  clientProjects, clientSafety, launchOptions, metaCities, saveClientSafety, saveProjectArea,
} from "../../services/launch";
import { Badge, Button, Card, ErrorNote, Field, Loading, Modal, inputCls } from "../../components/crm/ui";
import { Chip, Search } from "./parts";

const lines = (text) => String(text || "").split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
const fieldErrors = (e) => (e?.fields ? Object.values(e.fields).flat().join(" ") : "");

export function PhonesAndSites(p) {
  const [phones, setPhones] = createSignal("");
  const [sites, setSites] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [err, setErr] = createSignal(null);
  const [changed, setChanged] = createSignal(false);
  const fill = (d) => {
    setPhones((d.approved_phones || []).join("\n"));
    setSites((d.approved_domains || []).join("\n"));
    setChanged(false);
    return d;
  };
  const [data, { mutate }] = createResource(() => p.clientId,
    (cid) => clientSafety(cid).then((r) => fill(r.data)).catch((e) => { setErr(e); return null; }));

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await saveClientSafety(p.clientId, { approved_phones: lines(phones()), approved_domains: lines(sites()) });
      mutate(fill(r.data));
      p.toast.show("Saved.");
    } catch (e) {
      setErr(new Error(`${e.message} ${fieldErrors(e)}`.trim()));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card class="p-5 mb-4">
      <h2 class="text-base font-bold text-[#141826] dark:text-gray-50 mb-1">Phone numbers and websites</h2>
      <p class="text-xs text-[#8f96ad] mb-3">
        The numbers and sites this client's ads and lead forms may show. Anything else in an ad stops the launch
        until someone answers for it. Put one on each line.
      </p>
      <ErrorNote error={err()} />
      <Show when={data()} fallback={<Show when={data.loading}><Loading /></Show>}>
        <div class="grid md:grid-cols-2 gap-x-4">
          <Field label={`Phone numbers (${lines(phones()).length})`}>
            <textarea class={inputCls + " min-h-[110px] tabular-nums"} disabled={!data().can_edit} value={phones()}
              placeholder={"9876543210\n01204567890\n18001234567"}
              onInput={(e) => { setPhones(e.currentTarget.value); setChanged(true); }} />
            <span class="block mt-1 text-xs text-[#8f96ad]">Ten digits (a mobile, or a landline with its STD code), or an 1800 number.</span>
          </Field>
          <Field label={`Websites (${lines(sites()).length})`}>
            <textarea class={inputCls + " min-h-[110px]"} disabled={!data().can_edit} value={sites()}
              placeholder={"example.com\nprojectname.in"}
              onInput={(e) => { setSites(e.currentTarget.value); setChanged(true); }} />
            <span class="block mt-1 text-xs text-[#8f96ad]">
              Write it like example.com.
              <Show when={(data().always_allowed || []).length}> Always allowed: {data().always_allowed.join(", ")}.</Show>
            </span>
          </Field>
        </div>
        <Show when={data().can_edit} fallback={
          <p class="text-xs text-[#5d6478]">Only a Tier 1 manager for this client or an admin can change these.</p>
        }>
          <Button kind="primary" class="!min-h-[36px]" disabled={busy() || !changed()} onClick={save}>{busy() ? "Saving…" : changed() ? "Save" : "Saved"}</Button>
        </Show>
      </Show>
    </Card>
  );
}

// One project's area, in words.
const areaLine = (a, fallbackKm) => {
  const bits = [];
  const cities = (a?.cities || []).map((c) => c.name || c.key).filter(Boolean);
  if (cities.length) bits.push(`Cities: ${cities.join(", ")}`);
  if ((a?.states || []).length) bits.push(`States: ${a.states.join(", ")}`);
  if (a?.center) bits.push(`Centre ${a.center.lat}, ${a.center.lng}`);
  bits.push(`up to ${a?.radius_km || fallbackKm} km`);
  return bits.join(" · ");
};

export function ProjectAreas(p) {
  const [readErr, setReadErr] = createSignal(null);
  const [data, { mutate }] = createResource(() => p.clientId,
    (cid) => clientProjects(cid).then((r) => r.data).catch((e) => { setReadErr(e); return null; }));
  // Meta's city search needs an ad account to ask through. Any of the client's will do.
  const [opts] = createResource(() => p.clientId, (cid) => launchOptions(cid).then((r) => r.data).catch(() => ({})));
  const acct = () => (opts()?.ad_accounts || [])[0]?.id || null;
  const [ed, setEd] = createStore({ open: false, id: null, name: "", cities: [], states: "", lat: "", lng: "", radius: "", typed: "" });
  const [busy, setBusy] = createSignal(false);
  const [err, setErr] = createSignal(null);

  const open = (row) => {
    const a = row.allowed_area || {};
    setErr(null);
    setEd({
      open: true, id: row.id, name: row.name, typed: "",
      cities: (a.cities || []).map((c) => ({ key: c.key || "", name: c.name || "", region: c.region || "" })),
      states: (a.states || []).join(", "),
      lat: a.center?.lat ?? "", lng: a.center?.lng ?? "",
      radius: a.radius_km ?? row.default_radius_km ?? "",
    });
  };
  const addCity = (c) => {
    if (ed.cities.some((x) => (c.key && x.key === c.key) || (!c.key && x.name.toLowerCase() === c.name.toLowerCase()))) return;
    setEd("cities", [...ed.cities, { key: c.key || "", name: c.name || "", region: c.region || "" }]);
  };
  const addTyped = () => {
    const name = ed.typed.trim();
    if (!name) return;
    addCity({ key: "", name, region: "" });
    setEd("typed", "");
  };
  const save = async () => {
    const hasCentre = String(ed.lat).trim() !== "" || String(ed.lng).trim() !== "";
    setBusy(true); setErr(null);
    try {
      const r = await saveProjectArea(ed.id, {
        cities: ed.cities, states: lines(ed.states),
        center: hasCentre ? { lat: ed.lat, lng: ed.lng } : null,
        radius_km: ed.radius === "" ? null : ed.radius,
      });
      mutate((d) => ({ ...d, projects: (d?.projects || []).map((x) => (x.id === r.data.id ? { ...x, ...r.data } : x)) }));
      setEd("open", false);
      p.toast.show("Saved. Open drafts on this project were checked again.");
    } catch (e) {
      setErr(new Error(`${e.message} ${fieldErrors(e)}`.trim()));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card class="p-5 mb-4">
      <h2 class="text-base font-bold text-[#141826] dark:text-gray-50 mb-1">Where each project may be advertised</h2>
      <p class="text-xs text-[#8f96ad] mb-3">
        The location check compares every audience with this. A city outside it, or a map pin too far from the centre, stops the launch.
        A project with nothing set uses its own city plus the usual radius: the campaign manager ticks the city, and any other
        city, a wider radius or a map pin waits for a Tier 1 manager or an admin. Set it once here.
      </p>
      <ErrorNote error={readErr()} />
      <Show when={data()} fallback={<Show when={data.loading}><Loading /></Show>}>
        <Show when={(data().projects || []).length} fallback={
          <p class="text-sm text-[#8f96ad]">This client has no project yet. A project shows here once a campaign or a launch uses it.</p>
        }>
          <ul>
            <For each={data().projects}>{(row) => (
              <li class="py-2.5 border-b border-[#e3e5ee] dark:border-gray-700 last:border-0 flex items-start justify-between gap-3 flex-wrap">
                <div class="min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="text-sm font-semibold text-[#141826] dark:text-gray-100">{row.name}</span>
                    <Show when={row.city}><span class="text-xs text-[#8f96ad]">{row.city}</span></Show>
                    <Show when={row.area_set} fallback={<Badge tone={row.city ? "gold" : "crimson"}>Not set</Badge>}><Badge tone="green">Set</Badge></Show>
                  </div>
                  <p class="text-xs text-[#5d6478] mt-0.5">
                    {row.area_set ? areaLine(row.allowed_area, row.default_radius_km)
                      : row.city ? `Nothing set, so ${row.city} plus ${row.default_radius_km ?? 60} km is used. Any other city, a wider radius or a map pin is stopped.`
                      : "Nothing set, and the project has no city. Every launch on this project stops at the location check."}
                  </p>
                </div>
                <Show when={data().can_edit}>
                  <Button class="!min-h-[34px]" onClick={() => open(row)}>{row.area_set ? "Change" : "Set the area"}</Button>
                </Show>
              </li>
            )}</For>
          </ul>
        </Show>
        <Show when={!data().can_edit}>
          <p class="mt-2 text-xs text-[#5d6478]">Only a Tier 1 manager or an admin can set a project's area.</p>
        </Show>
      </Show>

      <Modal open={ed.open} wide title={`Where ${ed.name} may be advertised`} onClose={() => setEd("open", false)}>
        <ErrorNote error={err()} />
        <Field label="Cities and localities (pick from Meta's list, so the same name in another state can't slip through)">
          <Search acct={acct()} find={metaCities} placeholder="Type a city, e.g. Ghaziabad" onPick={addCity}
            label={(c) => `${c.name}${c.region ? ", " + c.region : ""}`} />
          <div class="flex flex-wrap gap-2 mt-2">
            <For each={ed.cities}>{(c, i) => (
              <Chip onRemove={() => setEd("cities", ed.cities.filter((_, j) => j !== i()))}>
                {c.name || c.key}{c.region ? `, ${c.region}` : ""}<Show when={!c.key}> <span class="text-[11px] text-[#B07A14]">by name only</span></Show>
              </Chip>
            )}</For>
          </div>
          <Show when={!acct()}>
            <div class="flex gap-2 mt-2">
              <input class={inputCls} value={ed.typed} placeholder="No ad account to search with. Type the city name."
                onInput={(e) => setEd("typed", e.currentTarget.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addTyped())} />
              <Button onClick={addTyped}>Add</Button>
            </div>
          </Show>
        </Field>
        <Field label="Whole states (optional, separated by commas)">
          <input class={inputCls} value={ed.states} placeholder="e.g. Uttar Pradesh, Delhi" onInput={(e) => setEd("states", e.currentTarget.value)} />
        </Field>
        <div class="grid sm:grid-cols-3 gap-x-4">
          <Field label="Centre: latitude">
            <input class={inputCls} inputmode="decimal" value={ed.lat} placeholder="28.5355" onInput={(e) => setEd("lat", e.currentTarget.value)} />
          </Field>
          <Field label="Centre: longitude">
            <input class={inputCls} inputmode="decimal" value={ed.lng} placeholder="77.3910" onInput={(e) => setEd("lng", e.currentTarget.value)} />
          </Field>
          <Field label="How far from the centre (km)">
            <input class={inputCls} type="number" min="1" max="500" value={ed.radius} onInput={(e) => setEd("radius", e.currentTarget.value)} />
          </Field>
        </div>
        <p class="text-xs text-[#8f96ad] mb-3">
          The centre is the project site. Map pins are measured from it: a pin, plus its own radius, has to fit inside this distance.
          Without a centre a map pin can't be measured, and the launch stops for a Tier 1 manager or an admin.
          Empty everything and save to clear the area.
        </p>
        <div class="flex justify-end gap-2">
          <Button onClick={() => setEd("open", false)}>Cancel</Button>
          <Button kind="primary" disabled={busy()} onClick={save}>{busy() ? "Saving…" : "Save"}</Button>
        </div>
      </Modal>
    </Card>
  );
}
