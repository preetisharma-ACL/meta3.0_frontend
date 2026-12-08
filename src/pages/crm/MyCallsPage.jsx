import { For, Show, createResource, createSignal } from "solid-js";
import { myCalls } from "../../services/crm";
import { Card, Empty, ErrorNote, Loading, PageHeader, Table, Tile, fmtWhen, inputCls, isoDay } from "../../components/crm/ui";

export default function MyCallsPage() {
  const [day, setDay] = createSignal(isoDay(new Date()));
  const [data] = createResource(day, (d) => myCalls(d).then((r) => r.data));
  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="My Calls" sub="What you did on the day you pick."
        actions={<input type="date" class={inputCls + " !w-auto"} value={day()} onInput={(e) => setDay(e.currentTarget.value)} />} />
      <ErrorNote error={data.error} />
      <Show when={data()} fallback={<Loading />}>
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          <Tile label="Calls" value={data().total} />
          <For each={Object.entries(data().by_outcome ?? {})}>{([k, v]) => <Tile label={k.replace(/_/g, " ")} value={v} />}</For>
        </div>
        <Card>
          <Show when={data().calls.length} fallback={<Empty>No calls logged on this day.</Empty>}>
            <Table rows={data().calls} cols={[
              { key: "at", label: "Time", render: (r) => fmtWhen(r.at) },
              { key: "lead_name", label: "Lead" },
              { key: "outcome_label", label: "Outcome" },
              { key: "note", label: "Note", render: (r) => r.note || "—" },
            ]} />
          </Show>
        </Card>
      </Show>
    </div>
  );
}
