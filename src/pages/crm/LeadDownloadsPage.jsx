import PilotBadge from "../../components/common/PilotBadge";
import { Show, createResource, createSignal } from "solid-js";
import { leadDownloads } from "../../services/crm";
import { Badge, Button, Card, Empty, ErrorNote, Loading, PageHeader, Table, currentRole, fmtWhen } from "../../components/crm/ui";

// Every lead download, logged by the server (Alok, 8 Dec 2026). Admin sees all;
// a client sees only the downloads made by its own logins.
export default function LeadDownloadsPage() {
  const [page, setPage] = createSignal(1);
  const [data] = createResource(page, (p) => leadDownloads(p));
  const pg = () => data()?.meta?.pagination;
  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="Lead downloads" sub={currentRole() === "admin" ? "Who downloaded leads, when, and how many." : "Downloads by your team"} />
      <ErrorNote error={data.error} />
      <Card>
        <Show when={data()} fallback={<Loading />}>
          <Show when={data().data?.length} fallback={<Empty>{currentRole() === "admin" ? "No downloads yet." : "No downloads by your team yet."}</Empty>}>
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
            <div class="flex justify-end gap-2 p-3">
              <Button kind="ghost" disabled={!pg()?.has_prev} onClick={() => setPage(page() - 1)}>Previous</Button>
              <Button kind="ghost" disabled={!pg()?.has_next} onClick={() => setPage(page() + 1)}>Next</Button>
            </div>
          </Show>
        </Show>
      </Card>
    </div>
  );
}
