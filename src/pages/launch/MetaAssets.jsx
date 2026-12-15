import { For, Show, createResource, createSignal } from "solid-js";
import {
  ASSET_KIND_LABEL, addClientAsset, assetRequests, clientAssets, decideAssetRequest,
  launchOptions, removeClientAsset,
} from "../../services/launch";
import {
  Badge, Button, Card, Empty, ErrorNote, Field, Loading, PageHeader, fmtWhen, inputCls, useToast,
} from "../../components/crm/ui";

// ─── Clients ▸ Approved Meta assets ──────────────────────────────────────────
// The Page, ad account, lead form and Instagram account each client is allowed to
// use. Once a list has something in it, the launch form shows nothing else and
// refuses anything typed by hand — which is how one client's ad stops going out on
// another client's Page. A list that is still empty binds nothing, so a client
// nobody has set up yet is not a client where everything is forbidden.

const KINDS = ["page", "ad_account", "lead_form", "instagram"];

function KindCard(p) {
  const [adding, setAdding] = createSignal(false);
  const [metaId, setMetaId] = createSignal("");
  const [name, setName] = createSignal("");
  const [pageId, setPageId] = createSignal("");
  const [usual, setUsual] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const rows = () => p.rows || [];

  const add = async () => {
    if (!metaId().trim()) return p.toast.show("Give the ID from Meta.", "crimson");
    setBusy(true);
    try {
      await p.onAdd({
        kind: p.kind, meta_id: metaId().trim(), name: name().trim(),
        page_id: pageId().trim(), is_usual: usual(),
      });
      setMetaId(""); setName(""); setPageId(""); setUsual(false); setAdding(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card class="p-5">
      <div class="flex items-center gap-2 mb-1">
        <h3 class="text-sm font-bold text-[#141826] dark:text-gray-50">{ASSET_KIND_LABEL[p.kind]}</h3>
        <Show when={p.locked} fallback={<Badge tone="gold">Nothing set — anything is allowed</Badge>}>
          <Badge tone="green">Locked to this list</Badge>
        </Show>
      </div>
      <Show when={rows().length} fallback={
        <p class="text-xs text-[#8f96ad] mb-2">
          Nothing on the list. Until something is added, a campaign manager can choose any {ASSET_KIND_LABEL[p.kind].toLowerCase()} in the ad account.
        </p>
      }>
        <ul class="mb-2">
          <For each={rows()}>{(a) => (
            <li class="py-2 border-b border-[#e3e5ee] dark:border-gray-700 last:border-0 flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-sm font-semibold text-[#141826] dark:text-gray-100 truncate">{a.name || a.meta_id}</span>
                  <Show when={a.is_usual}><Badge tone="navy">The usual one</Badge></Show>
                </div>
                <p class="text-xs text-[#8f96ad] tabular-nums">{a.meta_id}<Show when={a.page_id}> · on Page {a.page_id}</Show></p>
                <p class="text-xs text-[#8f96ad]">Added by {a.added_by || "META"} · {fmtWhen(a.added_at)}</p>
                <Show when={a.override_reason}>
                  <p class="text-xs text-[#B07A14]">Added anyway: {a.override_reason}</p>
                </Show>
              </div>
              <Show when={p.canEdit}>
                <button type="button" class="text-xs font-semibold text-[#990010] underline shrink-0"
                  onClick={() => confirm(`Take ${a.name || a.meta_id} off ${ASSET_KIND_LABEL[p.kind].toLowerCase()}s this client may use?`) && p.onRemove(p.kind, a.meta_id)}>
                  Take off
                </button>
              </Show>
            </li>
          )}</For>
        </ul>
      </Show>
      <Show when={p.canEdit}>
        <Show when={adding()} fallback={
          <button type="button" class="text-xs font-semibold text-[#990010] underline" onClick={() => setAdding(true)}>
            Add one
          </button>
        }>
          <div class="mt-2 rounded-lg bg-[#f3f4f8] dark:bg-gray-800 p-3">
            <Field label={`${ASSET_KIND_LABEL[p.kind]} ID in Meta`}>
              <input class={inputCls} value={metaId()} onInput={(e) => setMetaId(e.currentTarget.value)} placeholder="e.g. 102938475610293" />
            </Field>
            <Field label="Name (what people call it)">
              <input class={inputCls} value={name()} onInput={(e) => setName(e.currentTarget.value)} />
            </Field>
            <Show when={p.kind === "lead_form" || p.kind === "instagram"}>
              <Field label="The Page it belongs to (optional)">
                <input class={inputCls} value={pageId()} onInput={(e) => setPageId(e.currentTarget.value)} />
              </Field>
            </Show>
            <label class="flex items-center gap-2 text-xs text-[#5d6478] dark:text-gray-400 mb-3">
              <input type="checkbox" checked={usual()} onChange={(e) => setUsual(e.currentTarget.checked)} />
              This is the usual one — fill it in by default
            </label>
            <div class="flex items-center gap-2">
              <Button kind="primary" class="!min-h-[34px]" disabled={busy()} onClick={add}>{busy() ? "Saving…" : "Approve it"}</Button>
              <button type="button" class="text-xs text-[#8f96ad]" onClick={() => setAdding(false)}>Cancel</button>
            </div>
          </div>
        </Show>
      </Show>
    </Card>
  );
}

export default function MetaAssets(props) {
  const toast = useToast();
  const [client, setClient] = createSignal("");
  const [err, setErr] = createSignal(null);
  const [opts] = createResource(() => launchOptions());
  const [data, { mutate, refetch }] = createResource(
    () => (client() ? Number(client()) : null), (cid) => clientAssets(cid).then((r) => r.data));
  const [reqs, { refetch: refetchReqs }] = createResource(
    () => "pending", () => assetRequests("pending").then((r) => r.data));

  const add = async (body) => {
    setErr(null);
    try {
      const r = await addClientAsset(Number(client()), body);
      mutate((d) => ({ ...d, ...r.data }));
      toast.show("Approved.");
    } catch (e) { setErr(e); toast.show(e.message, "crimson"); throw e; }
  };
  const remove = async (kind, metaId) => {
    setErr(null);
    try {
      const r = await removeClientAsset(Number(client()), kind, metaId);
      mutate((d) => ({ ...d, ...r.data }));
      toast.show("Taken off the list.");
    } catch (e) { setErr(e); toast.show(e.message, "crimson"); }
  };
  const decide = async (rid, approve) => {
    const note = approve ? "" : (prompt("Why not? The campaign manager who asked will read this.") || "");
    setErr(null);
    try {
      await decideAssetRequest(rid, { approve, note });
      toast.show(approve ? "Approved." : "Turned down.");
      refetchReqs();
      if (client()) refetch();
    } catch (e) { setErr(e); toast.show(e.message, "crimson"); }
  };

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader
        title="Approved Meta assets"
        sub="The Page, ad account, lead form and Instagram account each client may be advertised on. Once a list has something in it, the launch form offers nothing else — that is what stops one client's ad from going out on another client's Page."
        actions={<Button onClick={props.onBack}>Back to campaigns</Button>}
      />
      <ErrorNote error={err()} />

      {/* ── "Page not listed?" — what campaign managers have asked for ───────── */}
      <Show when={(reqs() || []).length}>
        <Card class="p-5 mb-4">
          <h2 class="text-base font-bold text-[#141826] dark:text-gray-50 mb-2">Waiting for a decision ({reqs().length})</h2>
          <ul>
            <For each={reqs()}>{(r) => (
              <li class="py-2.5 border-b border-[#e3e5ee] dark:border-gray-700 last:border-0">
                <div class="flex items-start justify-between gap-3 flex-wrap">
                  <div class="min-w-0">
                    <p class="text-sm font-semibold text-[#141826] dark:text-gray-100">
                      {r.client_name} · {r.kind_label} · {r.name || r.meta_id}
                    </p>
                    <p class="text-xs text-[#8f96ad] tabular-nums">{r.meta_id}<Show when={r.page_id}> · on Page {r.page_id}</Show></p>
                    <p class="text-xs text-[#8f96ad]">Asked by {r.requested_by || "someone"} · {fmtWhen(r.requested_at)}</p>
                    <Show when={r.reason}><p class="text-sm mt-0.5">“{r.reason}”</p></Show>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <Button class="!min-h-[34px]" kind="danger" onClick={() => decide(r.id, false)}>No</Button>
                    <Button class="!min-h-[34px]" kind="primary" onClick={() => decide(r.id, true)}>Approve it</Button>
                  </div>
                </div>
              </li>
            )}</For>
          </ul>
        </Card>
      </Show>

      <Card class="p-5 mb-4">
        <Field label="Client">
          <select class={inputCls} value={client()} onChange={(e) => setClient(e.currentTarget.value)}>
            <option value="">Choose a client</option>
            <For each={opts()?.data?.clients || []}>{(c) => <option value={c.id}>{c.name}</option>}</For>
          </select>
        </Field>
        <p class="text-xs text-[#8f96ad]">
          Only an admin or a Tier 1 campaign manager can change a list. Everyone else can read it, and
          can ask for something to be added from the launch form.
        </p>
      </Card>

      <Show when={client()} fallback={<Empty>Choose a client to see what they may be advertised on.</Empty>}>
        <Show when={!data.loading || data()} fallback={<Loading />}>
          <Show when={data()}>
            <Show when={!data().can_edit}>
              <div class="mb-4 rounded-lg border border-[#F2DFB6] bg-[#FBF3E2] px-4 py-3 text-sm text-[#7a5410]">
                You can read this list. Only an admin or a Tier 1 campaign manager for this client can change it.
              </div>
            </Show>
            <div class="grid lg:grid-cols-2 gap-4">
              <For each={KINDS}>{(k) => (
                <KindCard kind={k} rows={data()[k]} locked={data().locked?.[k]} canEdit={!!data().can_edit}
                  toast={toast} onAdd={add} onRemove={remove} />
              )}</For>
            </div>
          </Show>
        </Show>
      </Show>
      <toast.View />
    </div>
  );
}
