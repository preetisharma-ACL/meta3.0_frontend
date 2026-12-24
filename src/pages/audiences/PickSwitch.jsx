import { Show, createSignal, onMount } from "solid-js";
import { A } from "@solidjs/router";
import { Button, Card } from "../../components/crm/ui";
import { InlineError } from "../../components/proposals/ProposalUI";
import { INK, LINK, MUTED } from "../prerera/bits";
import { saveAudienceSettings } from "../../services/audiences";
import { audienceInfo, audiencesOn, loadAudienceFeature, setAudienceInfo } from "../../components/audiences/shared/feature";
import { LIBRARY, errorWords } from "../../components/audiences/shared/words.js";

// "Campaign managers must pick from the library", on Automation ▸ Switches. Everybody who opens that page reads it; only
// the people the server names (may_change_setting: admins) can change it. Nothing here while audience tracking is off.
export default function PickSwitch() {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  onMount(() => loadAudienceFeature());
  const on = () => audienceInfo()?.must_pick === true;
  const may = () => audienceInfo()?.may_change_setting === true;
  const flip = async () => {
    if (busy()) return;
    setBusy(true);
    setError("");
    try {
      setAudienceInfo((await saveAudienceSettings({ must_pick: !on() }))?.data);
    } catch (e) {
      setError(errorWords(e, "Could not save. Try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Show when={audiencesOn()}>
      <Card class="p-5 mb-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0 flex-1 basis-[280px]">
            <h2 class={`text-[16px] font-bold ${INK}`}>Campaign managers must pick from the library</h2>
            <p class={`mt-0.5 text-[14px] ${MUTED}`}>
              {on() ? "On: in a launch only admin and coordination can type a new audience." : "Off: a campaign manager can also type a new audience in a launch."}{" "}
              <A class={LINK} href={LIBRARY}>Open audiences</A>
            </p>
          </div>
          <Show when={may()} fallback={<p class={`text-[14px] font-semibold ${INK}`}>{on() ? "On" : "Off"}. Only admin can change this.</p>}>
            <Button type="button" kind={on() ? "ghost" : "primary"} disabled={busy()} aria-pressed={on()} onClick={flip}>{busy() ? "Saving…" : on() ? "Turn off" : "Turn on"}</Button>
          </Show>
        </div>
        <Show when={error()}><div class="mt-3"><InlineError message={error()} /></div></Show>
      </Card>
    </Show>
  );
}
