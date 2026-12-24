import { Show, createSignal } from "solid-js";
import { saveLaunch } from "../../services/launch";
import { Badge, Button, Card } from "../../components/crm/ui";

// Growth on the launch form (full and Quick): "Optimise for" and the buyer lookalike test ad set.
//
// Both are switched off on the server until AAJneeti turns them on, and each is offered only when
// this client is ready for it: Meta has been told enough about the client's leads (Conversion
// leads), or the client's buyer lookalike exists in this ad account. A choice is saved at once, as
// the split card does. Once the ad set is in Meta the choice can't change here, because Meta does
// not allow the optimisation of a published ad set to change.
//
// Props: l (the launch as the server sent it), toast, editable, source, onChange(launch)

export default function GrowthOptions(p) {
  const g = () => p.l?.growth;
  const [busy, setBusy] = createSignal("");
  const shown = () => {
    const x = g();
    return !!x && !!(x.conversion_leads?.switch_on || x.lookalike?.switch_on || x.optimise_for !== "leads"
      || x.lookalike_adset || x.note);
  };
  const locked = (k) => !p.editable || (g()?.locked || []).includes(k);

  // Returns true when the server took it.
  const choose = async (body, what) => {
    setBusy(what);
    try {
      const r = await saveLaunch(p.l.id, { ...body, _source: p.source || "form" });
      p.onChange(r.data);
      p.toast.show("Saved");
      return true;
    } catch (e) {
      const why = e.fields ? Object.values(e.fields).flat().join(" ") : "";
      p.toast.show(why || e.message, "crimson");
      return false;
    } finally {
      setBusy("");
    }
  };

  const conversionOpen = () =>
    !locked("optimise_for") && !busy() && (g().conversion_leads?.offered || g().optimise_for === "conversion_leads");

  return (
    <Show when={shown()}>
      <Card class="p-5 mb-4">
        <h2 class="text-base font-bold mb-3">Growth options</h2>

        <Show when={g().conversion_leads?.switch_on || g().optimise_for === "conversion_leads"}>
          <div class="mb-4">
            <p class="text-sm font-semibold mb-1.5">Optimise for</p>
            <div class="flex flex-wrap gap-2">
              <Button kind={g().optimise_for === "leads" ? "primary" : "ghost"}
                disabled={locked("optimise_for") || !!busy()}
                onClick={() => g().optimise_for !== "leads" && choose({ optimise_for: "leads" }, "opt")}>
                Leads (default)
              </Button>
              <Button kind={g().optimise_for === "conversion_leads" ? "primary" : "ghost"}
                disabled={!conversionOpen()}
                onClick={() => g().optimise_for !== "conversion_leads" && choose({ optimise_for: "conversion_leads" }, "opt")}>
                Conversion leads
              </Button>
              <Show when={g().conversion_leads?.sent}><Badge tone="green">Sent to Meta</Badge></Show>
            </div>
            <p class="text-xs text-[#8f96ad] mt-1.5">
              Conversion leads asks Meta for people likely to become good leads (site visits, meetings,
              bookings), learning from what META 3.0 tells Meta about this client's leads. Leads asks for
              as many form fills as the budget buys, as every campaign did before.
            </p>
            <Show when={!g().conversion_leads?.offered && g().conversion_leads?.why && !g().conversion_leads?.sent}>
              <p class="text-xs text-[#B07A14] mt-1">Conversion leads is not available for this launch: {g().conversion_leads.why}.</p>
            </Show>
            <Show when={locked("optimise_for") && p.editable}>
              <p class="text-xs text-[#8f96ad] mt-1">The ad set is already in Meta, so this is fixed. Change it in Ads Manager if needed.</p>
            </Show>
          </div>
        </Show>

        <Show when={g().lookalike?.switch_on || g().lookalike_adset}>
          <label class="flex items-start gap-2.5 text-sm">
            <input type="checkbox" class="mt-1 accent-[#990010]" checked={!!g().lookalike_adset}
              disabled={locked("lookalike_adset") || !!busy() || (!g().lookalike?.offered && !g().lookalike_adset)}
              onChange={async (e) => {
                const el = e.currentTarget;
                const want = el.checked;
                if (!(await choose({ lookalike_adset: want }, "look"))) el.checked = !want;
              }} />
            <span>
              <span class="font-semibold">Also add a buyer lookalike test ad set</span>
              <span class="block text-xs text-[#8f96ad] mt-0.5">
                A second ad set in the same campaign: the same cities, ages and ads, aimed at people like
                this client's own buyers, with no interests or behaviours. It is created paused with the rest of the
                launch and goes live with it when the launch is approved.
              </span>
            </span>
          </label>
          <Show when={!g().lookalike?.offered && g().lookalike?.why && !g().lookalike?.adset_id}>
            <p class="text-xs text-[#B07A14] mt-1 ml-6">Not available for this launch: {g().lookalike.why}.</p>
          </Show>
          <Show when={g().lookalike?.adset_id}>
            <p class="text-xs text-[#15966A] mt-1 ml-6">
              In Meta: ad set {g().lookalike.adset_id} with {g().lookalike.ads} ad{g().lookalike.ads === 1 ? "" : "s"}.
            </p>
          </Show>
        </Show>

        <Show when={g().note}>
          <p class="text-sm text-[#B07A14] mt-3">{g().note}</p>
        </Show>
      </Card>
    </Show>
  );
}
