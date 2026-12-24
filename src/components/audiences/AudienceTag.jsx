import { Show } from "solid-js";
import { INK, LINK, MUTED } from "../../pages/prerera/bits";
import { audiencePath } from "./shared/words";

// "Audience: AUD-PLOT-014 Investors, Gurugram" on an approval, a change and the like. `audience` is what the row
// itself carries ({ code, name, words? }); null, or a server without audience tracking, shows nothing.
export const AudienceTag = (props) => (
  <Show when={props.audience?.code || props.audience?.words}>
    <p class={`text-[14px] break-words ${props.class ?? ""}`}>
      <span class={MUTED}>Audience: </span>
      <Show when={props.audience.code} fallback={<span class={INK}>{props.audience.words}</span>}>
        <a href={audiencePath(props.audience.code)} class={`font-mono font-bold whitespace-nowrap ${LINK}`}>{props.audience.code}</a>{" "}
        <span class={`font-semibold ${INK}`}>{props.audience.name}</span>
      </Show>
    </p>
  </Show>
);
