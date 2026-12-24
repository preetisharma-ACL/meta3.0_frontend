import { For, Show, createSignal, createUniqueId } from "solid-js";
import { Portal } from "solid-js/web";
import { currentRole } from "../crm/ui";
import { InlineError, Modal } from "../proposals/ProposalUI";
import { getMeta, meta, setCampaignType } from "../../services/preRera";
import { markStale } from "../../services/campaignsOverview";
import { invalidateAllAdminCampaigns } from "../../pages/admin/services/campaigns";
import { mayChangeType, maySetType } from "./preReraLogic";

// ─── "Set type" on a live campaign that shows "Pre-RERA, type not set" ────────
// For an admin, or the client's own campaign manager (the server checks which clients are theirs and
// says so in words). It only labels the campaign: it approves nothing and changes nothing in Meta,
// and the box says that before anything is saved. `change` also offers "Change type" where a type was
// picked by hand (campaign details), so a wrong pick can be put right.
//
//   <SetType campaignId={c.id} name={c.name} preRera={c.pre_rera} onSet={(pre_rera) => …} />
//
// onSet gets the campaign's new `pre_rera`, so the row shows its label without reading the list again.
export default function SetType(props) {
  const role = currentRole();
  const [open, setOpen] = createSignal(false);
  const [picked, setPicked] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const group = createUniqueId();
  const changing = () => Boolean(props.change) && mayChangeType(props.preRera, role);

  const start = (e) => {
    e.preventDefault();
    e.stopPropagation();                       // the rows and cards this sits in open on click
    setPicked(changing() ? props.preRera.key : "");
    setError("");
    setOpen(true);
    getMeta().catch((err) => setError(err?.message || "Could not read the two types. Try again."));
  };
  const same = () => changing() && picked() === props.preRera.key;
  const save = async () => {
    if (!picked() || busy() || same()) return;
    setBusy(true);
    setError("");
    try {
      const r = await setCampaignType(props.campaignId, picked());
      const type = (meta()?.types ?? []).find((t) => t.key === picked());
      markStale();                             // the lists read this campaign afresh next time
      invalidateAllAdminCampaigns();
      setOpen(false);
      props.onSet?.(r?.data?.pre_rera ?? { ...props.preRera, key: type?.key, label: type?.name });
    } catch (err) {
      setError(err?.message || "Could not save the type.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Show when={maySetType(props.preRera, role) || changing()}>
      <button type="button" onClick={start}
              aria-label={`${changing() ? "Change type" : "Set type"}: the pre-RERA type of ${props.name ?? "this campaign"}`}
              class={`inline-flex items-center rounded-md px-2 py-0.5 text-[13px] font-semibold leading-5 text-brand-crimson dark:text-brand-crimson-light underline underline-offset-2 hover:no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson ${props.class ?? ""}`}>
        {changing() ? "Change type" : "Set type"}
      </button>
      {/* Outside the table it is opened from, so no row's own look or edge touches the box. */}
      <Show when={open()}><Portal>
      <Modal open busy={busy()} title="Set the pre-RERA type" width="max-w-lg" onClose={() => setOpen(false)}>
        <div class="text-left font-normal normal-case whitespace-normal" onClick={(e) => e.stopPropagation()}>
          <p class="text-sm font-semibold text-brand-ink dark:text-gray-100 break-words">{props.name}</p>
          <p class="mt-1 text-sm text-brand-mute dark:text-gray-400">
            This is only a label. It approves nothing and changes nothing in Meta.
          </p>
          <p class="mt-1 mb-4 text-sm text-brand-mute dark:text-gray-400">
            Once it has a type, switching this campaign on again or editing it in META 3.0 follows the
            rules of that type.
          </p>
          <fieldset disabled={busy()} class="space-y-2">
            <legend class="sr-only">Type of this campaign</legend>
            <For each={meta()?.types ?? []}>
              {(t) => (
                <label class={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 ${
                  picked() === t.key ? "border-brand-crimson ring-1 ring-brand-crimson"
                    : "border-brand-line dark:border-gray-600 hover:bg-[#F8FAFC] dark:hover:bg-gray-800"}`}>
                  <input type="radio" name={group} value={t.key} class="mt-1 accent-[#990010]"
                         checked={picked() === t.key} onChange={() => setPicked(t.key)} />
                  <span class="min-w-0">
                    <span class="block text-sm font-semibold text-brand-ink dark:text-gray-100">{t.name}</span>
                    <span class="block text-[13px] text-brand-mute dark:text-gray-400">{t.what_for}</span>
                  </span>
                </label>
              )}
            </For>
          </fieldset>
          <Show when={!meta() && !error()}>
            <p class="text-sm text-brand-mute dark:text-gray-400">Reading the two types…</p>
          </Show>
          <div class="mt-3"><InlineError message={error()} /></div>
          <div class="mt-4 flex justify-end gap-2">
            <button type="button" disabled={busy()} onClick={() => setOpen(false)}
                    class="min-h-[40px] rounded-[10px] border border-brand-line dark:border-gray-600 px-3.5 text-sm font-semibold text-brand-ink dark:text-gray-100 disabled:opacity-50">
              Cancel
            </button>
            <button type="button" disabled={busy() || !picked() || same()} onClick={save}
                    class="min-h-[40px] rounded-[10px] bg-brand-crimson px-3.5 text-sm font-semibold text-white hover:bg-brand-crimson-dark disabled:opacity-50 disabled:cursor-not-allowed">
              {busy() ? "Saving…" : "Save the label"}
            </button>
          </div>
        </div>
      </Modal>
      </Portal></Show>
    </Show>
  );
}
