import { isPilotClient } from "../../stores/currentUser";
import { For, createResource } from "solid-js";
import { crmClients } from "../../services/leadGate";
import { inputCls } from "./ui";

// One client picker for every LeadsGate screen.
//
// The value is the CLIENT's id - the one every /crm/ route takes as client_id - straight from
// /crm/clients/. Other pickers in this app are built from nomen rosters, whose ids are a
// different number for almost every client; typing or borrowing one of those here would save a
// setting against the wrong client with the right name on screen. So these screens no longer
// have a "Client id" box to type into.
//
// A campaign manager is offered only the clients they look after: the server decides the list.

// The list itself. A screen with many pickers (one per row of a table) reads it once with this
// and hands it to each of them as `clients`, rather than asking the server once per row.
export const useCrmClients = () => createResource(() => crmClients().then((r) => r.data))[0];

export default function ClientPicker(props) {
  const clients = props.clients ?? useCrmClients();
  const label = () =>
    clients.loading ? "Loading clients…" : clients.error ? "Could not load the clients" : props.placeholder ?? "Choose a client";
  return (
    <select
      class={`${inputCls} ${props.class ?? ""}`}
      disabled={props.disabled || clients.loading || !!clients.error}
      onChange={(e) => props.onChange?.(e.currentTarget.value)}
    >
      <option value="" selected={!props.value}>{label()}</option>
      <For each={clients.error ? [] : clients() ?? []}>
        {(c) => (
          <option value={c.id} selected={String(c.id) === String(props.value ?? "")}>
            {c.name}{c.is_active ? "" : " (not active)"}{isPilotClient({ clientId: c.id }) ? " · Pilot" : ""}
          </option>
        )}
      </For>
    </select>
  );
}
