import { Show, onMount } from "solid-js";
import { loadWearingOut, wearingOutAd, wearingOutCampaign } from "../../stores/wearingOut";

// ─── "Wearing out" chip (Growth 2) ────────────────────────────────────────────
// Beside a campaign (campaignId) or an ad (metaAdId) that has an open "Wearing out"
// flag: frequency high and CTR or CPL worse than the ad's own best week. Only a
// warning: nothing is ever paused. Shows nothing for roles that cannot see flags.
export default function WearingOutChip(props) {
  onMount(() => loadWearingOut());
  const n = () => {
    if (props.campaignId != null) return wearingOutCampaign(props.campaignId);
    if (props.metaAdId != null) return wearingOutAd(props.metaAdId) ? 1 : 0;
    return 0;
  };
  return (
    <Show when={n() > 0}>
      <span
        class={`inline-flex items-center px-1.5 py-px rounded-full text-[10.5px] font-semibold leading-4 whitespace-nowrap align-middle bg-[#fbe9ea] text-[#990010] ring-1 ring-inset ring-[#F3CBD1] dark:bg-red-900/30 dark:text-red-300 dark:ring-red-900 ${props.class ?? "ml-1.5"}`}
        title={props.campaignId != null
          ? `${n()} ad${n() === 1 ? "" : "s"} here wearing out: frequency high and CTR or CPL worse than its best week. Nothing was paused.`
          : "Wearing out: frequency high and CTR or CPL worse than its best week. Nothing was paused."}
      >
        Wearing out
      </span>
    </Show>
  );
}
