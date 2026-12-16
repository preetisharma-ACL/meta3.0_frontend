import { isPilotClient } from "../../stores/currentUser";
import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createResource, createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import {
  ASSET_KIND_LABEL, addClientAsset, approveAllClientAssets, assetRequests, clientAssets, decideAssetRequest,
  launchOptions, proposeClientAssets, removeClientAsset,
} from "../../services/launch";
import {
  Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader, fmtWhen, inputCls, useToast,
} from "../../components/crm/ui";
import { PhonesAndSites, ProjectAreas } from "./SafetyLists";

// ─── Clients ▸ Approved Meta assets ──────────────────────────────────────────
// The Page, ad account, lead form and Instagram account each client is allowed to
// use. Once a list has something in it, the launch form shows nothing else and
// refuses anything typed by hand — which is how one client's ad stops going out on
// another client's Page. A list that is still empty binds nothing, so a client
// nobody has set up yet is not a client where everything is forbidden.

const KINDS = ["page", "ad_account", "lead_form", "instagram"];
// The kind inside a sentence.
const KIND_WORD = { page: "Page", ad_account: "ad account", lead_form: "lead form", instagram: "Instagram account" };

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
      }, () => { setMetaId(""); setName(""); setPageId(""); setUsual(false); setAdding(false); });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card class="p-5">
      <div class="flex items-center gap-2 mb-1">
        <h3 class="text-sm font-bold text-brand-ink dark:text-gray-50">{ASSET_KIND_LABEL[p.kind]}</h3>
        <Show when={p.locked} fallback={<Badge tone="gold">Nothing set yet</Badge>}>
          <Badge tone="green">Locked to this list</Badge>
        </Show>
      </div>
      <Show when={rows().length} fallback={
        <p class="text-xs text-brand-grey mb-2">
          {p.kind === "ad_account"
            ? "Nothing on the list. Until something is added, every ad account is offered."
            : `Nothing on the list. Until something is added, a campaign manager can pick any ${KIND_WORD[p.kind]} Meta lists for the ad account, but can't type an ID.`}
        </p>
      }>
        <ul class="mb-2">
          <For each={rows()}>{(a) => (
            <li class="py-2 border-b border-brand-line dark:border-gray-700 last:border-0 flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-sm font-semibold text-brand-ink dark:text-gray-100 truncate">{a.name || a.meta_id}</span>
                  <Show when={a.is_usual}><Badge tone="navy">The usual one</Badge></Show>
                </div>
                <p class="text-xs text-brand-grey tabular-nums">{a.meta_id}<Show when={a.page_id}> · on Page {a.page_id}</Show></p>
                <p class="text-xs text-brand-grey">Added by {a.added_by || "META"} · {fmtWhen(a.added_at)}</p>
                <Show when={a.override_reason}>
                  <p class="text-xs text-status-amber">Added anyway: {a.override_reason}</p>
                </Show>
              </div>
              <Show when={p.canEdit}>
                <button type="button" class="text-xs font-semibold text-brand-crimson dark:text-brand-crimson-light underline shrink-0"
                  onClick={() => confirm(`Take ${a.name || a.meta_id} off the ${KIND_WORD[p.kind]}s this client may use?`) && p.onRemove(p.kind, a.meta_id)}>
                  Take off
                </button>
              </Show>
            </li>
          )}</For>
        </ul>
      </Show>
      <Show when={p.canEdit}>
        <Show when={adding()} fallback={
          <button type="button" class="text-xs font-semibold text-brand-crimson dark:text-brand-crimson-light underline" onClick={() => setAdding(true)}>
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
            <label class="flex items-center gap-2 text-xs text-brand-mute dark:text-gray-400 mb-3">
              <input type="checkbox" checked={usual()} onChange={(e) => setUsual(e.currentTarget.checked)} />
              This is the usual one — fill it in by default
            </label>
            <div class="flex items-center gap-2">
              <Button kind="primary" class="!min-h-[34px]" disabled={busy()} onClick={add}>{busy() ? "Saving…" : "Approve it"}</Button>
              <button type="button" class="text-xs text-brand-grey" onClick={() => setAdding(false)}>Cancel</button>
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

  // Sharing a Page between two clients is an admin's decision, with a reason that is kept. The
  // server refuses the first try and says who else uses it; an admin is then asked why.
  const [why, setWhy] = createStore({ open: false, message: "", reason: "", busy: false, retry: null });
  const needsReason = (e) => e?.status === 409 && !!data()?.can_type_ids && /with a reason/i.test(e.message || "");
  const askWhy = (e, retry) => setWhy({ open: true, message: e.message, reason: "", busy: false, retry });
  const sendWhy = async () => {
    if (!why.reason.trim()) return toast.show("Write the reason first.", "crimson");
    setWhy("busy", true);
    try {
      await why.retry(why.reason.trim());
      setWhy({ open: false, message: "", reason: "", busy: false, retry: null });
    } catch (e) {
      toast.show(e.message, "crimson");
      setWhy("busy", false);
    }
  };

  const add = async (body, done) => {
    setErr(null);
    const send = async (override_reason) => {
      const r = await addClientAsset(Number(client()), override_reason ? { ...body, override_reason } : body);
      mutate((d) => ({ ...d, ...r.data }));
      toast.show("Approved.");
      done?.();
    };
    try {
      await send("");
    } catch (e) {
      if (needsReason(e)) return askWhy(e, send);
      setErr(e); toast.show(e.message, "crimson");
    }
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
    const send = async (override_reason) => {
      await decideAssetRequest(rid, override_reason ? { approve, note, override_reason } : { approve, note });
      toast.show(approve ? "Approved." : "Turned down.");
      refetchReqs();
      if (client()) refetch();
    };
    try {
      await send("");
    } catch (e) {
      if (approve && needsReason(e)) return askWhy(e, send);
      setErr(e); toast.show(e.message, "crimson");
    }
  };

  // "Find this client's Pages": read what the client's campaigns run with (Meta is only read) and
  // list each as a request. Nothing is approved until a person presses Approve.
  const [busy, setBusy] = createSignal("");
  const [found, setFound] = createSignal(null);        // { conflicts, left } from the last press
  const mine = () => data()?.requests || [];
  // The chosen client's own requests are listed with the client below, so not twice.
  const others = () => (reqs() || []).filter((r) => !(data()?.can_edit && String(r.client_id) === String(client())));
  const find = async () => {
    setBusy("find"); setErr(null);
    try {
      const r = await proposeClientAssets(Number(client()));
      mutate((d) => ({ ...d, ...r.data }));
      setFound({ conflicts: r.data.conflicts || [], left: [] });
      toast.show(r.message || "Done.");
      refetchReqs();
    } catch (e) { setErr(e); toast.show(e.message, "crimson"); } finally { setBusy(""); }
  };
  const approveAll = async () => {
    if (!confirm(`Approve all ${mine().length} for this client? Each one is logged under your name.`)) return;
    setBusy("all"); setErr(null);
    try {
      const r = await approveAllClientAssets(Number(client()));
      mutate((d) => ({ ...d, ...r.data }));
      setFound({ conflicts: found()?.conflicts || [], left: r.data.left || [] });
      toast.show(r.message || "Approved.");
      refetchReqs();
    } catch (e) { setErr(e); toast.show(e.message, "crimson"); } finally { setBusy(""); }
  };

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader
        title="Approved Meta assets"
        sub="The Page, ad account, lead form and Instagram account each client may be advertised on, the phone numbers and websites its ads may show, and where each project may be advertised. Once a list has something in it, the launch form offers nothing else. That is what stops one client's ad going out on another client's Page."
        actions={<Button onClick={props.onBack}>Back to campaigns</Button>}
      />
      <ErrorNote error={err()} />

      {/* ── "Page not listed?" — what campaign managers have asked for ───────── */}
      <Show when={others().length}>
        <Card class="p-5 mb-4">
          <h2 class="text-base font-bold text-brand-ink dark:text-gray-50 mb-2">Waiting for a decision ({others().length})</h2>
          <ul>
            <For each={others()}>{(r) => (
              <li class="py-2.5 border-b border-brand-line dark:border-gray-700 last:border-0">
                <div class="flex items-start justify-between gap-3 flex-wrap">
                  <div class="min-w-0">
                    <p class="text-sm font-semibold text-brand-ink dark:text-gray-100">
                      {r.client_name}<PilotBadge clientId={r.client_id} name={r.client_name} /> · {r.kind_label} · {r.name || r.meta_id}
                    </p>
                    <p class="text-xs text-brand-grey tabular-nums">{r.meta_id}<Show when={r.page_id}> · on Page {r.page_id}</Show></p>
                    <p class="text-xs text-brand-grey">Asked by {r.requested_by || "someone"} · {fmtWhen(r.requested_at)}</p>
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
          <select class={inputCls} value={client()} onChange={(e) => { setClient(e.currentTarget.value); setFound(null); }}>
            <option value="">Choose a client</option>
            <For each={opts()?.data?.clients || []}>{(c) => <option value={c.id}>{c.name}{isPilotClient({ clientId: c.id }) ? " · Pilot" : ""}</option>}</For>
          </select>
        </Field>
        <p class="text-xs text-brand-grey">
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
            {/* ── Fill the list once from what the client already runs with ───────── */}
            <Show when={data().can_edit}>
              <Card class="p-5 mb-4">
                <div class="flex items-start justify-between gap-3 flex-wrap">
                  <div class="min-w-0">
                    <h2 class="text-base font-bold text-brand-ink dark:text-gray-50">Fill the list from this client's campaigns</h2>
                    <p class="text-xs text-brand-grey mt-0.5 max-w-2xl">
                      META reads the Pages, ad accounts, lead forms and Instagram accounts this client's campaigns used in the last 180 days.
                      It only reads Meta. Each one is listed for you to check; nothing is approved until you approve it.
                    </p>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <Button class="!min-h-[36px]" disabled={!!busy()} onClick={find}>{busy() === "find" ? "Reading…" : "Find this client's Pages"}</Button>
                    <Show when={mine().length}>
                      <Button class="!min-h-[36px]" kind="primary" disabled={!!busy()} onClick={approveAll}>
                        {busy() === "all" ? "Approving…" : `Approve all (${mine().length})`}
                      </Button>
                    </Show>
                  </div>
                </div>
                <Show when={mine().length}>
                  <ul class="mt-3">
                    <For each={mine()}>{(r) => (
                      <li class="py-2 border-b border-brand-line dark:border-gray-700 last:border-0 flex items-start justify-between gap-3 flex-wrap">
                        <div class="min-w-0">
                          <p class="text-sm font-semibold text-brand-ink dark:text-gray-100">{r.kind_label} · {r.name || r.meta_id}</p>
                          <p class="text-xs text-brand-grey tabular-nums">{r.meta_id}<Show when={r.page_id}> · on Page {r.page_id}</Show></p>
                          <Show when={r.reason}><p class="text-xs text-brand-mute">{r.reason}</p></Show>
                          <Show when={(found()?.left || []).find((x) => x.id === r.id)}>
                            <p class="text-xs text-brand-crimson dark:text-brand-crimson-light">Left waiting: {(found().left.find((x) => x.id === r.id) || {}).why}</p>
                          </Show>
                        </div>
                        <div class="flex items-center gap-2 shrink-0">
                          <Button class="!min-h-[34px]" kind="danger" onClick={() => decide(r.id, false)}>No</Button>
                          <Button class="!min-h-[34px]" kind="primary" onClick={() => decide(r.id, true)}>Approve it</Button>
                        </div>
                      </li>
                    )}</For>
                  </ul>
                </Show>
                <Show when={(found()?.conflicts || []).length}>
                  <div class="mt-3 rounded-lg border border-[#F2DFB6] bg-[#FBF3E2] px-3 py-2 text-sm text-[#7a5410]">
                    <p class="font-semibold">Used by another client too, so not listed for this one:</p>
                    <ul class="list-disc pl-5">
                      <For each={found().conflicts}>{(c) => <li>{c.name || c.page_id} <span class="tabular-nums">({c.page_id})</span></li>}</For>
                    </ul>
                    <p class="text-xs mt-1">If two clients really share this Page, an admin adds it by hand below and writes why.</p>
                  </div>
                </Show>
              </Card>
            </Show>

            <div class="grid lg:grid-cols-2 gap-4 mb-4">
              <For each={KINDS}>{(k) => (
                <KindCard kind={k} rows={data()[k]} locked={data().locked?.[k]} canEdit={!!data().can_edit}
                  toast={toast} onAdd={add} onRemove={remove} />
              )}</For>
            </div>

            {/* ── What the checks compare every launch with ──────────────────────── */}
            <PhonesAndSites clientId={Number(client())} toast={toast} />
            <ProjectAreas clientId={Number(client())} toast={toast} />
          </Show>
        </Show>
      </Show>

      <Modal open={why.open} title="Another client uses this" onClose={() => setWhy("open", false)}>
        <p class="text-sm text-brand-crimson dark:text-brand-crimson-light mb-3">{why.message}</p>
        <Field label="Why may both clients be advertised on it? This is kept with the approval.">
          <textarea class={inputCls} rows="3" maxlength="300" value={why.reason} onInput={(e) => setWhy("reason", e.currentTarget.value)}
            placeholder="e.g. The builder's own Page, shared by both channel partners" />
        </Field>
        <div class="flex justify-end gap-2">
          <Button onClick={() => setWhy("open", false)}>Cancel</Button>
          <Button kind="primary" disabled={why.busy} onClick={sendWhy}>{why.busy ? "Saving…" : "Approve for both"}</Button>
        </div>
      </Modal>
      <toast.View />
    </div>
  );
}
