import PilotBadge from "../../components/common/PilotBadge";
import { For, Show, createEffect, createResource, createSignal, on, onMount } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import { crmMeta, leadDownloads } from "../../services/crm";
import { AI_INTENTS } from "../../services/leadGate";
import { getMeta, meta as preReraMeta } from "../../services/preRera";
import { Badge, Button, Card, Empty, ErrorNote, Loading, PageHeader, Table, currentRole, fmtWhen } from "../../components/crm/ui";
import { BY, NO_ROWS, byOf, clientsOf, filterWords } from "./leadDownloadsLogic";

// Every lead download, logged by the server (Alok, 8 Dec 2026).
//   An AAJneeti admin sees all of them: who, when, how many leads, whose leads, and which filters were
//     on. Alok, 24 Dec 2026: admins see the downloads AAJneeti's own staff make; clients do not.
//   A client sees only the downloads made by its own logins, and nothing here says there are others.
export default function LeadDownloadsPage() {
  return currentRole() === "admin" ? <AdminDownloads /> : <OwnDownloads />;
}

function Pager(props) {
  const pg = () => props.data?.meta?.pagination;
  return (
    <div class="flex justify-end gap-2 p-3">
      <Button kind="ghost" disabled={!pg()?.has_prev} onClick={() => props.setPage(props.page - 1)}>Previous</Button>
      <Button kind="ghost" disabled={!pg()?.has_next} onClick={() => props.setPage(props.page + 1)}>Next</Button>
    </div>
  );
}

// Whose leads were in the file. A file can cover many clients: the first three, and the rest on a click.
const FEW = 3;
function Clients(props) {
  const [all, setAll] = createSignal(false);
  const who = () => clientsOf(props.row);
  const shown = () => (all() ? who().names : who().names.slice(0, FEW));
  const more = () => who().names.length - FEW;
  return (
    <Show when={who().names.length} fallback={<span class="text-brand-mute dark:text-gray-400">{who().text}</span>}>
      <ul class="space-y-0.5">
        <For each={shown()}>{(c) => <li>{c.name}<PilotBadge clientId={c.id} name={c.name} /></li>}</For>
      </ul>
      <Show when={more() > 0}>
        <button type="button" aria-expanded={all()} onClick={() => setAll(!all())}
                class="mt-0.5 text-[13px] font-semibold text-brand-crimson hover:underline dark:text-red-300">
          {all() ? "Show fewer" : `and ${more()} more`}
        </button>
      </Show>
    </Show>
  );
}

function AdminDownloads() {
  const [sp, setSp] = useSearchParams();
  const by = () => byOf(sp);
  const [page, setPage] = createSignal(1);
  createEffect(on(by, () => setPage(1), { defer: true }));
  const [data] = createResource(() => ({ page: page(), by: by() }), (p) => leadDownloads(p));
  // The names of the statuses and of the pre-RERA filter, read once, never per row. Without them the
  // words fall back to plain ones.
  const [leadMeta] = createResource(() => crmMeta().then((r) => r.data).catch(() => null));
  onMount(() => getMeta().catch(() => {}));
  const intents = AI_INTENTS.map(([key, label]) => ({ key, label }));
  const used = (r) => filterWords(r.filters, {
    statuses: leadMeta()?.statuses, intents, preRera: preReraMeta()?.filters, clients: r.clients,
  });
  const total = () => data()?.meta?.pagination?.total;

  const cols = [
    { label: "When", class: "whitespace-nowrap align-top", render: (r) => fmtWhen(r.at) },
    { label: "Who", class: "align-top", render: (r) => (
      <div>
        <p class="font-semibold">{r.user?.name ?? "Login removed"}</p>
        <p class="text-[13px] text-brand-mute dark:text-gray-400">
          {r.role_label || r.role}{r.by === "client" ? " · client's team" : r.by === "staff" ? " · AAJneeti" : ""}
        </p>
      </div>
    ) },
    { label: "Leads", class: "tabular-nums align-top", render: (r) => Number(r.rows ?? 0).toLocaleString("en-IN") },
    { label: "Whose leads", class: "align-top min-w-[160px]", render: (r) => <Clients row={r} /> },
    { label: "Phone and email", class: "align-top", render: (r) => <Badge tone={r.masked ? "slate" : "gold"}>{r.masked ? "Hidden" : "In full"}</Badge> },
    { label: "Filters used", class: "align-top min-w-[200px]", render: (r) => (
      <Show when={used(r).length} fallback={<span class="text-[13px] text-brand-mute dark:text-gray-400">None, the whole list</span>}>
        <ul class="space-y-0.5 text-[13px]"><For each={used(r)}>{(line) => <li class="break-words">{line}</li>}</For></ul>
      </Show>
    ) },
  ];

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="Lead downloads" sub="Who downloaded leads, when, how many, whose leads they were, and which filters were on. Only AAJneeti admins see the downloads made by AAJneeti staff." />
      <div class="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div role="group" aria-label="Whose downloads to show" class="flex flex-wrap gap-1.5">
          <For each={BY}>
            {(b) => (
              <button type="button" aria-pressed={by() === b.key}
                      onClick={() => setSp({ by: b.key === "all" ? undefined : b.key })}
                      class={`min-h-[40px] rounded-full border px-4 text-[14px] font-semibold transition ${
                        by() === b.key
                          ? "border-brand-crimson bg-brand-crimson-tint text-brand-crimson dark:border-red-400 dark:bg-red-900/30 dark:text-red-300"
                          : "border-brand-line text-brand-mute hover:text-brand-ink dark:border-gray-700 dark:text-gray-400 dark:hover:text-gray-100"}`}>
                {b.label}
              </button>
            )}
          </For>
        </div>
        <Show when={total() != null}>
          <span class="text-[13px] text-brand-mute dark:text-gray-400 tabular-nums" aria-live="polite">
            {total() === 1 ? "1 download" : `${Number(total()).toLocaleString("en-IN")} downloads`}
          </span>
        </Show>
      </div>
      <ErrorNote error={data.error} />
      <Card>
        <Show when={!data.error && data()} fallback={<Show when={!data.error}><Loading /></Show>}>
          <Show when={data().data?.length} fallback={<Empty>{NO_ROWS[by()]}</Empty>}>
            <Table rows={data().data} cols={cols} />
            <Pager data={data()} page={page()} setPage={setPage} />
          </Show>
        </Show>
      </Card>
    </div>
  );
}

// The client's own page. Alok, 17 and 24 Dec 2026: "Downloads by your team", and only those.
function OwnDownloads() {
  const [page, setPage] = createSignal(1);
  const [data] = createResource(page, (p) => leadDownloads({ page: p }));
  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="Lead downloads" sub="Downloads by your team" />
      <ErrorNote error={data.error} />
      <Card>
        <Show when={data()} fallback={<Loading />}>
          <Show when={data().data?.length} fallback={<Empty>No downloads by your team yet.</Empty>}>
            <Table rows={data().data} cols={[
              { label: "When", render: (r) => fmtWhen(r.at) },
              { label: "Who", render: (r) => <div><p class="font-semibold">{r.user?.name ?? "—"}</p><p class="text-xs text-[#8f96ad]">{r.role}</p></div> },
              { label: "Client", render: (r) => (
                <span>{r.client_name || "All in scope"}<Show when={r.client_name}><PilotBadge name={r.client_name} /></Show></span>
              ) },
              { label: "Rows", key: "rows" },
              { label: "Contacts", render: (r) => <Badge tone={r.masked ? "slate" : "gold"}>{r.masked ? "Masked" : "Full"}</Badge> },
              { label: "Filters", render: (r) => <span class="text-xs">{Object.entries(r.filters || {}).map(([k, v]) => `${k}: ${v}`).join(", ") || "—"}</span> },
            ]} />
            <Pager data={data()} page={page()} setPage={setPage} />
          </Show>
        </Show>
      </Card>
    </div>
  );
}
