import { Show, createResource, createSignal } from "solid-js";
import { For } from "solid-js";
import { addTeamMember, getCrmSettings, listTeam, saveCrmSettings, setTeamMemberActive } from "../../services/crm";
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, PageHeader, Table, inputCls, useToast } from "../../components/crm/ui";

// Client admin: add and remove their own sales staff; speed to call per person (last 7 days).
export default function SalesTeamPage() {
  const [data, { refetch }] = createResource(() => listTeam().then((r) => r.data));
  const [show, setShow] = createSignal(false);
  const [form, setForm] = createSignal({ name: "", email: "", phone: "", password: "" });
  const [err, setErr] = createSignal(null);
  const toast = useToast();
  const set = (k) => (e) => setForm({ ...form(), [k]: e.currentTarget.value });
  return (
    <div class="px-4 sm:px-6 lg:px-8 py-6">
      <PageHeader title="My Sales Team" sub="People who call your leads. Each sees only the leads you give them."
        actions={<Button kind="primary" onClick={() => setShow(true)}>Add sales person</Button>} />
      <ErrorNote error={data.error} />
      <RepeatLeadSetting toast={toast} />
      <Card>
        <Show when={data()} fallback={<Loading />}>
          <Show when={data().length} fallback={<Empty>No sales staff yet. Add the people who call your leads.</Empty>}>
            <Table rows={data()} cols={[
              { key: "user", label: "Name", render: (r) => <div><p class="font-semibold">{r.user.name}</p><p class="text-xs text-[#8f96ad]">{r.user.email}</p></div> },
              { key: "open_leads", label: "Open leads" },
              { key: "leads_7d", label: "Leads (7 days)" },
              { key: "median", label: "Time to first call", render: (r) => (r.median_minutes_to_call_7d == null ? "—" : `${r.median_minutes_to_call_7d} min`) },
              { key: "not_called_7d", label: "Not called (7 days)" },
              { key: "active", label: "", render: (r) => (
                <div class="flex items-center gap-2">
                  <Badge tone={r.is_active ? "green" : "slate"}>{r.is_active ? "Active" : "Off"}</Badge>
                  <Button kind={r.is_active ? "danger" : "ghost"} onClick={async () => { await setTeamMemberActive(r.id, !r.is_active); refetch(); }}>
                    {r.is_active ? "Remove access" : "Give access"}
                  </Button>
                </div>
              ) },
            ]} />
          </Show>
        </Show>
      </Card>
      <Modal open={show()} title="Add a sales person" onClose={() => setShow(false)}>
        <ErrorNote error={err()} />
        <Field label="Full name"><input class={inputCls} value={form().name} onInput={set("name")} /></Field>
        <Field label="Email (their login)"><input class={inputCls} value={form().email} onInput={set("email")} /></Field>
        <Field label="Mobile"><input class={inputCls} value={form().phone} onInput={set("phone")} /></Field>
        <Field label="First password (8+ characters, they can change it)"><input type="password" class={inputCls} value={form().password} onInput={set("password")} /></Field>
        <div class="flex justify-end gap-2">
          <Button onClick={() => setShow(false)}>Cancel</Button>
          <Button kind="primary" onClick={async () => {
            setErr(null);
            try {
              await addTeamMember(form());
              setShow(false);
              setForm({ name: "", email: "", phone: "", password: "" });
              toast.show("Sales person added");
              refetch();
            } catch (e) { setErr(e); }
          }}>Add</Button>
        </div>
      </Modal>
      <toast.View />
    </div>
  );
}

// Repeat enquiries (Alok, 8 Dec 2026): the client chooses who gets a lead from someone who
// already enquired in the last 90 days. Default: a different salesperson.
function RepeatLeadSetting(props) {
  const [st, { refetch }] = createResource(() => getCrmSettings().then((r) => r.data));
  const save = async (v) => {
    try {
      await saveCrmSettings({ repeat_lead_to: v });
      props.toast.show("Saved");
      refetch();
    } catch (e) {
      props.toast.show(e.message, "crimson");
    }
  };
  return (
    <Show when={st()}>
      <Card class="p-4 mb-4">
        <p class="font-semibold text-[#141826] dark:text-gray-100">When someone enquires again within 90 days</p>
        <p class="text-sm text-[#5d6478] mb-2">Who should get the repeat lead?</p>
        <select class={`${inputCls} max-w-sm`} value={st().repeat_lead_to} onChange={(e) => save(e.currentTarget.value)}>
          <For each={st().repeat_lead_choices}>{(c) => <option value={c.value}>{c.label}</option>}</For>
        </select>
      </Card>
    </Show>
  );
}
