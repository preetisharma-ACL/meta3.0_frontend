import { Show } from "solid-js";
import { currentRole } from "../crm/ui";
import { isStaffRole, noteText } from "./preReraLogic";

// ─── The note on a lead of a pre-RERA campaign (spec 1.6) ─────────────────────
// Give it the lead's own `rera_note` ({ text, developer } or null): registration is awaited, take no
// booking and no payment, and who the developer is. For AAJneeti staff only (Alok, 24 Dec 2026): the
// server sends null to a client login, and a client login is not shown one here either.
//
//   <LeadNote note={lead.rera_note} />            the whole note, on the lead's page
//   <LeadNote note={row.rera_note} compact />     two short lines, in a list
export default function LeadNote(props) {
  const staff = isStaffRole(currentRole());
  return (
    <Show when={staff && noteText(props.note)}>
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
