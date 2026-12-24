import { Show } from "solid-js";
import { noteText } from "./preReraLogic";

// ─── The note on a lead of a pre-RERA campaign (spec 1.6) ─────────────────────
// Give it the lead's own `rera_note` ({ text, developer } or null). AAJneeti staff and the client's
// own sales team both see it, in the same words: registration is awaited, take no booking and no
// payment, and who the developer is. Shows nothing for null.
//
//   <LeadNote note={lead.rera_note} />            the whole note, on the lead's page
//   <LeadNote note={row.rera_note} compact />     two short lines, in a list
export default function LeadNote(props) {
  return (
    <Show when={noteText(props.note)}>
      <Show when={props.compact} fallback={
        <div role="note"
             class={`rounded-xl border border-[#F0DDB3] bg-[#FBF3E2] px-4 py-3 text-sm leading-relaxed text-[#6d4b0c] dark:border-amber-800 dark:bg-amber-900/20 dark:text-status-amber-light ${props.class ?? ""}`}>
          {noteText(props.note)}
        </div>
      }>
        <p title={noteText(props.note)}
           class={`text-[13px] leading-snug whitespace-normal text-[#8a5f10] dark:text-status-amber-light ${props.class ?? ""}`}>
          RERA awaited. No booking or payment.
          {" "}Developer: {props.note.developer || "not recorded"}.
        </p>
      </Show>
    </Show>
  );
}
