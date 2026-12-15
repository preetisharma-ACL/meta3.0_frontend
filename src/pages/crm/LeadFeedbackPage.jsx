import { For, Show, createResource, createSignal } from "solid-js";
import {
  FEEDBACK_RESULTS,
  downloadFeedbackTemplate,
  feedbackBatches,
  switchedOff,
  undoFeedbackBatch,
  uploadFeedback,
} from "../../services/leadGate";
import {
  Badge, Button, Card, Empty, ErrorNote, Field, Loading, PageHeader, Table, Tile, ago, currentRole, fmtInt, inputCls,
  useToast,
} from "../../components/crm/ui";
import ClientPicker from "../../components/crm/ClientPicker";

// Lead feedback upload, for clients who keep their leads in their own CRM.
//
// Uploading shows what WOULD happen and changes nothing. Only "Apply" writes, and an applied
// upload can be undone for seven days. That order matters: a file of a few thousand rows with
// the wrong column mapping would otherwise rewrite months of history in one click.
//
// Every row gets its own answer. One bad row - a date that does not exist, a lead id that is
// not a number - is refused by itself and the rest of the file still goes in, so the table under
// the counts says which rows those were and why.

const PROBLEMS = ["unmatched", "unknown_stage", "bad_row"];

export default function LeadFeedbackPage() {
  // A client login is its own client. AAJneeti staff choose the client by name; nobody types an id.
  const isClient = currentRole() === "client";
  // A coordinator may check a file. Applying it changes many leads at once, and the server
  // keeps that for admin, the client's campaign manager and the client admin.
  const canApply = currentRole() !== "coordination";
  const [clientId, setClientId] = createSignal("");
  const chosen = () => (isClient ? "self" : clientId() || null);
  const [batches, { refetch }] = createResource(chosen, (who) =>
    feedbackBatches(who === "self" ? undefined : who).then((r) => ({ for: who, rows: r.data })));
  const [file, setFile] = createSignal(null);
  const [preview, setPreview] = createSignal(null);
  const [everyRow, setEveryRow] = createSignal(false);
  const [err, setErr] = createSignal(null);
  const [busy, setBusy] = createSignal(false);
  const toast = useToast();

  // The uploads on screen belong to the client that is chosen now, or nothing is shown.
  const list = () => {
    if (batches.error) return null;
    const b = batches();
    return b && b.for === chosen() ? b.rows : null;
  };
  const resultRows = () => {
    const all = preview()?.results || [];
    return everyRow() ? all : all.filter((x) => PROBLEMS.includes(x.result));
  };

  const run = async (fn) => {
    setErr(null);
    setBusy(true);
    try {
      return await fn();
    } catch (e) {
      setErr(e);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const send = (apply) =>
    run(async () => {
      const r = await uploadFeedback(file(), { client_id: clientId() || undefined, apply });
      setPreview(r.data);
      setEveryRow(false);
      if (apply) {
        setFile(null);
        await refetch();
      }
      return r;
    });

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <toast.View />
      <PageHeader
        title="Lead feedback upload"
        sub={isClient
          ? "Send us what happened to your leads. Nothing is changed until you press Apply, and an upload can be undone for seven days."
          : "What happened to a client's leads in their own CRM. Nothing is changed until you press Apply, and an upload can be undone for seven days."}
        actions={<Button onClick={downloadFeedbackTemplate}>Download the template</Button>}
      />
      <Show when={err() && switchedOff(err())} fallback={<ErrorNote error={err()} />}>
        <Card class="p-4 mb-4">
          <p class="text-sm">
            {err().message || "Uploading statuses is not switched on yet."}
            {isClient ? " Ask your account manager." : ""}
          </p>
        </Card>
      </Show>

      <Card class="p-4 mb-4">
        <div class="grid md:grid-cols-2 gap-3">
          <Show when={!isClient}>
            <Field label="Client">
              <ClientPicker value={clientId()}
                onChange={(v) => { setClientId(v); setPreview(null); setErr(null); }} />
            </Field>
          </Show>
          <Field label={isClient ? "Your file (.csv or .xlsx, up to 20,000 rows)" : "Their file (.csv or .xlsx, up to 20,000 rows)"}>
            <input type="file" class={inputCls} accept=".csv,.xlsx,.xlsm"
              onChange={(e) => { setFile(e.currentTarget.files?.[0] || null); setPreview(null); }} />
          </Field>
        </div>
        <p class="text-xs text-[#8f96ad] mt-2">
          Columns: <code>meta_lead_id</code> or <code>phone</code>, <code>status</code>,{" "}
          <code>status_date</code>, and optionally <code>site_visit_date</code>,{" "}
          <code>booking_date</code> and <code>notes</code>. A site-visit date is recorded on the day it
          happened, so cost per site visit lands in the right week even if you tell us later.
        </p>
        <div class="flex justify-end gap-2 mt-3">
          <Button disabled={!file() || busy() || !chosen()} onClick={() => send(false)}>Check the file</Button>
          <Show when={canApply}>
            <Button kind="primary" disabled={!file() || busy() || !preview() || !chosen()} onClick={() => send(true)}>
              Apply
            </Button>
          </Show>
        </div>
      </Card>

      <Show when={preview()}>
        {(p) => (
          <Card class="p-4 mb-4">
            <div class="flex items-center gap-2 mb-3">
              <h2 class="font-semibold">{p().state === "preview" ? "Nothing has been changed yet" : "Applied"}</h2>
              <Show when={p().state === "preview"}><Badge tone="gold">Preview</Badge></Show>
            </div>
            <div class="grid grid-cols-2 md:grid-cols-5 gap-3">
              <Tile label="Rows" value={fmtInt(p().rows)} />
              <Tile label="Matched" value={fmtInt(p().matched)} />
              <Tile label={p().state === "preview" ? "Would change" : "Changed"} value={fmtInt(p().applied)} />
              <Tile label="Older than what we hold" value={fmtInt(p().kept_as_history)}
                sub="Kept as history" />
              <Tile label="No match" value={fmtInt(p().unmatched)}
                valueClass={p().unmatched ? "text-[#B07A14]" : ""} />
            </div>
            <Show when={(p().unknown_stages || []).length}>
              <p class="text-sm mt-3">
                <b>Stages we do not recognise:</b> {p().unknown_stages.join(", ")}.{" "}
                {isClient
                  ? "Your account manager can map them to ours, and then these rows will work."
                  : "Add them under Where leads go, in \"Their words for each stage\", and then these rows will work."}
              </p>
            </Show>
            <Show when={(p().results || []).length} fallback={
              <Show when={(p().problems || []).length}>
                <div class="mt-3 text-sm">
                  <p class="font-semibold mb-1">First problems</p>
                  <For each={p().problems}>
                    {(x) => <div class="text-xs">Row {x.row}: {x.detail || x.problem}</div>}
                  </For>
                </div>
              </Show>
            }>
              <div class="mt-4">
                <div class="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <p class="font-semibold text-sm">Row by row</p>
                  <Button onClick={() => setEveryRow(!everyRow())}>
                    {everyRow() ? "Show only rows with a problem" : "Show every row"}
                  </Button>
                </div>
                <p class="text-xs text-[#8f96ad] mb-2">
                  A row with a problem is left out by itself. Every other row {p().state === "preview" ? "will go" : "went"} in.
                  Row 1 is the first row under the headings.
                </p>
                <Show when={resultRows().length} fallback={<Empty>No row has a problem.</Empty>}>
                  <div class="max-h-[360px] overflow-y-auto border border-[#E6E9F0] dark:border-gray-700 rounded-lg">
                    <Table rows={resultRows()} cols={[
                      { key: "row", label: "Row" },
                      { key: "result", label: "What happened", render: (x) => {
                        const [label, tone] = FEEDBACK_RESULTS[x.result] ?? [x.result, "slate"];
                        return <Badge tone={tone}>{label}</Badge>;
                      } },
                      { key: "detail", label: "Why", render: (x) => x.detail || "—" },
                    ]} />
                  </div>
                </Show>
                <Show when={p().results_cut}>
                  <p class="text-xs text-[#B07A14] mt-2">
                    Only the first 1,000 rows are listed here. The counts above are for the whole file.
                  </p>
                </Show>
              </div>
            </Show>
          </Card>
        )}
      </Show>

      <Card>
        <Show when={list()} fallback={
          !chosen() ? <Empty>Choose a client to see their uploads.</Empty>
            : batches.loading ? <Loading />
            : batches.error && !switchedOff(batches.error) ? <ErrorNote error={batches.error} /> : null
        }>
          <Show when={list().length} fallback={<Empty>Nothing uploaded yet.</Empty>}>
            <Table rows={list()} cols={[
              { key: "created_at", label: "When", render: (r) => ago(r.created_at) },
              { key: "source", label: "How", render: (r) => (r.source === "api" ? "Their system" : "File") },
              { key: "file_name", label: "File", render: (r) => r.file_name || "—" },
              { key: "rows", label: "Rows", render: (r) => fmtInt(r.rows) },
              { key: "applied", label: "Changed", render: (r) => fmtInt(r.applied) },
              { key: "kept_as_history", label: "Kept as history", render: (r) => fmtInt(r.kept_as_history) },
              { key: "unmatched", label: "No match", render: (r) => fmtInt(r.unmatched) },
              { key: "by", label: "By", render: (r) => r.by?.name ?? "—" },
              { key: "state", label: "", render: (r) => (
                <div class="flex items-center gap-2">
                  <Badge tone={r.state === "applied" ? "green" : r.state === "reverted" ? "slate" : "gold"}>
                    {r.state === "applied" ? "Applied" : r.state === "reverted" ? "Undone" : "Preview only"}
                  </Badge>
                  <Show when={r.can_undo}>
                    <Button disabled={busy()}
                      onClick={() => run(async () => {
                        const done = await undoFeedbackBatch(r.id);
                        await refetch();
                        toast.show(done?.message || "Undone.");
                      })}>
                      Undo
                    </Button>
                  </Show>
                </div>
              ) },
            ]} />
          </Show>
        </Show>
      </Card>
    </div>
  );
}
