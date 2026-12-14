import { For, Show, createResource, createSignal } from "solid-js";
import {
  downloadFeedbackTemplate,
  feedbackBatches,
  switchedOff,
  undoFeedbackBatch,
  uploadFeedback,
} from "../../services/leadGate";
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, PageHeader, Table, Tile, ago, fmtInt, inputCls } from "../../components/crm/ui";

// Lead feedback upload, for clients who keep their leads in their own CRM.
//
// Uploading shows what WOULD happen and changes nothing. Only "Apply" writes, and an applied
// upload can be undone for seven days. That order matters: a file of a few thousand rows with
// the wrong column mapping would otherwise rewrite months of history in one click.

export default function LeadFeedbackPage() {
  const [clientId, setClientId] = createSignal("");
  const [batches, { refetch }] = createResource(
    () => clientId() || "self",
    () => feedbackBatches(clientId() || undefined).then((r) => r.data),
  );
  const [file, setFile] = createSignal(null);
  const [preview, setPreview] = createSignal(null);
  const [err, setErr] = createSignal(null);
  const [busy, setBusy] = createSignal(false);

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
      if (apply) {
        setFile(null);
        await refetch();
      }
      return r;
    });

  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader
        title="Lead feedback upload"
        sub="Send us what happened to your leads. Nothing is changed until you press Apply, and an upload can be undone for seven days."
        actions={<Button onClick={downloadFeedbackTemplate}>Download the template</Button>}
      />
      <ErrorNote error={err()} />
      <Show when={batches.error && switchedOff(batches.error)}>
        <Card class="p-4 mb-4">
          <p class="text-sm">Uploading statuses is not switched on yet. Ask your account manager.</p>
        </Card>
      </Show>

      <Card class="p-4 mb-4">
        <div class="grid md:grid-cols-2 gap-3">
          <Field label="Client id (leave empty if you are the client)">
            <input class={inputCls} value={clientId()} onInput={(e) => setClientId(e.currentTarget.value.trim())} />
          </Field>
          <Field label="Your file (.csv or .xlsx, up to 20,000 rows)">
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
          <Button disabled={!file() || busy()} onClick={() => send(false)}>Check the file</Button>
          <Button kind="primary" disabled={!file() || busy() || !preview()} onClick={() => send(true)}>
            Apply
          </Button>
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
              <Tile label="Would change" value={fmtInt(p().applied)} />
              <Tile label="Older than what we hold" value={fmtInt(p().kept_as_history)}
                sub="Kept as history" />
              <Tile label="No match" value={fmtInt(p().unmatched)}
                valueClass={p().unmatched ? "text-[#B07A14]" : ""} />
            </div>
            <Show when={(p().unknown_stages || []).length}>
              <p class="text-sm mt-3">
                <b>Stages we do not recognise:</b> {p().unknown_stages.join(", ")}. Your account manager can
                map them to ours, and then these rows will work.
              </p>
            </Show>
            <Show when={(p().problems || []).length}>
              <div class="mt-3 text-sm">
                <p class="font-semibold mb-1">First problems</p>
                <For each={p().problems}>
                  {(x) => <div class="text-xs">Row {x.row}: {x.detail || x.problem}</div>}
                </For>
              </div>
            </Show>
          </Card>
        )}
      </Show>

      <Card>
        <Show when={batches()} fallback={batches.loading ? <Loading /> : null}>
          <Show when={batches().length} fallback={<Empty>Nothing uploaded yet.</Empty>}>
            <Table rows={batches()} cols={[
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
                      onClick={() => run(async () => { await undoFeedbackBatch(r.id); await refetch(); })}>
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
