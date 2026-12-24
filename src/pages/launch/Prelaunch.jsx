// Batch 2 item 2 (16 Dec 2026): the pre-launch list and the preview banner.
//
// PrelaunchList: every blocker (red) and warning (amber) the server can find the moment the client and
// the project are both set (GET prelaunch/), each with the button that fixes it: Ask for ideal CPL,
// Create lead form, Add client to pilot and Allow area (admins), Add to sheet, Add RERA number (an
// inline box), Request funds (the fund-request form, prefilled) and Top up (online payment; "switched
// off" on the preview). Under it, the money line: "Balance ₹X · Ad account ₹Y · enough for N days".
// A blocker that appeared only at Create carries `why_new`, shown in grey under the line.
//
// It reads itself again whenever `version` moves (every time the server sends the draft back), or
// shows the list it is given (`data`: the chat's draft row carries the same dict as `prelaunch`).
// While the server's switch is off (`enabled: false`, or 404 on an older server) nothing is drawn.
//
// The RERA rule's own lines (24 Dec 2026, keys rera_* and pre_rera_*) are in the same list, with a button
// that goes to the place where each is sorted out: the RERA part of this page (components/prerera/
// LaunchPanel.jsx), the page where projects are marked, or the admin settings. Nobody can allow or tick
// one here, an admin included. `panel` is that part's own answer when it is on this page: it lists them
// already, so they are one line here (foldRera).
import { For, Show, createEffect, createMemo, createResource, createSignal, on } from "solid-js";
import { Badge, Button, currentRole, inputCls } from "../../components/crm/ui";
import { prelaunch, prelaunchAction } from "../../services/launch";
import { fetchFundAccounts } from "../../services/fundRequests";
import { RaiseModal } from "../../components/funding/checkoutBits";
import AskIdealCpl from "../../components/cpl/AskIdealCpl";
import { isAdmin, isCoordination } from "../../stores/currentUser";
import {
  LEVEL_TONE, PREVIEW_BANNER, actionAskText, actionLabel, canPressAction, moneyLine, postsToPrelaunch,
  prelaunchVisible, showPreviewBanner, topUpLabel, topUpOff, whyNew,
} from "./launchFixes";
import { foldRera, goToPart, isPreReraAction, isPreReraKey, launchScope, partOf } from "./preReraRules";
import { ReraLine, SETTINGS_HREF, markHref } from "../../components/prerera/LaunchPanel";

const DOT = { crimson: "bg-[#990010]", gold: "bg-[#B07A14]" };
const TEXT = { crimson: "text-[#990010]", gold: "text-[#B07A14]" };

// Fix 10: the one banner, at the top of every launch page, when Meta writes are off on the server.
export function PreviewBanner(props) {
  return (
    <Show when={showPreviewBanner(props.options)}>
      <div class={`rounded-lg border border-[#F2DFB6] bg-[#FBF3E2] dark:bg-amber-900/30 dark:border-amber-800 px-4 py-3 text-sm font-semibold text-[#7a5410] dark:text-[#E9AE5C] ${props.class ?? "mb-4"}`} role="status">
        {PREVIEW_BANNER}
      </div>
    </Show>
  );
}

// The role as the server knows it (the store), else as the login mirrored it (before /auth/me is back).
const role = () => (isAdmin() ? "admin" : isCoordination() ? "coordination" : currentRole());

export default function PrelaunchList(props) {
  const [over, setOver] = createSignal(null);          // the answer of the last action, until the parent refreshes
  const [busy, setBusy] = createSignal("");
  const [rera, setRera] = createSignal(null);          // "" while the RERA box is open, null when closed
  const [funds, setFunds] = createSignal(null);        // { account_id, amount } while the fund request is open
  const [accounts, setAccounts] = createSignal([]);
  const [accountsLoading, setAccountsLoading] = createSignal(false);

  const [local, { mutate }] = createResource(
    () => (props.data !== undefined || !props.clientId || !props.projectId ? null
      : [props.clientId, props.projectId, props.launchId ?? null, props.version ?? 0]),
    ([c, p, l]) => prelaunch(c, p, l).then((r) => r?.data || null).catch(() => null),
  );
  createEffect(on(() => props.data, () => setOver(null), { defer: true }));
  const cur = () => over() ?? (props.data !== undefined ? props.data : local());
  const fold = createMemo(() => foldRera(cur()?.blockers, props.panel));
  const blockers = () => fold().lines;
  const blocks = () => blockers().length + fold().n;
  const warnings = () => cur()?.warnings || [];
  const money = () => cur()?.money || null;
  const clientId = () => props.clientId ?? cur()?.inputs?.client_id ?? null;
  const projectId = () => props.projectId ?? cur()?.inputs?.project_id ?? null;
  const launchId = () => props.launchId ?? cur()?.inputs?.launch_id ?? null;

  const took = (d) => {
    if (props.data !== undefined) setOver(d); else mutate(d);
    props.onChanged?.(d);
  };
  // The buttons that POST prelaunch/action/: the server does the thing, runs the checks again and
  // answers the new list plus `done.message`.
  const run = async (action, extra = {}) => {
    setBusy(action.kind);
    try {
      const r = await prelaunchAction({
        action: action.kind, client_id: clientId(), project_id: projectId(),
        ...(launchId() != null ? { launch_id: launchId() } : {}),
        payload: { ...(action.payload || {}), ...extra },
      });
      took(r.data);
      props.toast?.show(r.data?.done?.message || r.message || "Done.");
      setRera(null);
    } catch (e) {
      props.toast?.show(e.message, "crimson");
    } finally {
      setBusy("");
    }
  };
  const saveRera = (action) => {
    const n = (rera() || "").trim();
    if (!n) return props.toast?.show("Type the RERA number first.", "crimson");
    run(action, { rera_number: n });
  };
  // Request funds: the existing fund-request form, with the draft's ad account and the shortfall in it.
  const openFunds = async (payload = {}) => {
    const accountId = payload.ad_account_id ?? money()?.request_funds?.ad_account_id ?? props.adAccountId ?? null;
    setFunds({ account_id: accountId, amount: payload.amount_inr ?? null });
    setAccountsLoading(true);
    try {
      setAccounts(await fetchFundAccounts());
    } catch (e) {
      props.toast?.show(e.message, "crimson");
    } finally {
      setAccountsLoading(false);
    }
  };

  const ActionButton = (p) => {
    const a = () => p.action;
    const may = () => canPressAction(a(), role());
    return (
      <Show when={a()}>
        <Show when={may()} fallback={<Show when={actionAskText(a())}><span class="text-xs text-[#8f96ad]">{actionAskText(a())}</span></Show>}>
          <Show when={a().kind === "ask_ideal_cpl"}>
            <AskIdealCpl variant="button" projectId={a().payload?.project_id ?? projectId()} clientId={a().payload?.client_id ?? clientId()} launchId={launchId()} />
          </Show>
          <Show when={a().kind === "create_lead_form"}>
            <Show when={props.onLeadForm}>
              <Button class="!min-h-[32px] !px-3 text-xs" onClick={() => props.onLeadForm?.(a())}>{actionLabel(a())}</Button>
            </Show>
          </Show>
          <Show when={a().kind === "request_funds"}>
            <Button class="!min-h-[32px] !px-3 text-xs" onClick={() => openFunds(a().payload)}>{actionLabel(a())}</Button>
          </Show>
          <Show when={a().kind === "top_up"}>
            <TopUp action={a()} />
          </Show>
          <Show when={a().kind === "add_rera"}>
            <Show when={rera() !== null} fallback={
              <Button class="!min-h-[32px] !px-3 text-xs" disabled={!!busy()} onClick={() => setRera("")}>{actionLabel(a())}</Button>
            }>
              <div class="flex flex-wrap items-center gap-2 mt-1">
                <input class={inputCls + " !w-56 !py-1.5 text-xs"} placeholder="RERA number" value={rera() || ""}
                  onInput={(e) => setRera(e.currentTarget.value)} onKeyDown={(e) => e.key === "Enter" && saveRera(a())} />
                <Button kind="primary" class="!min-h-[32px] !px-3 text-xs" disabled={busy() === "add_rera"} onClick={() => saveRera(a())}>
                  {busy() === "add_rera" ? "Saving…" : "Save"}
                </Button>
                <button type="button" class="text-xs text-[#8f96ad]" onClick={() => setRera(null)}>Cancel</button>
              </div>
            </Show>
          </Show>
          <Show when={isPreReraAction(a().kind)}>
            <PreReraAction action={a()} item={p.item} />
          </Show>
          <Show when={postsToPrelaunch(a().kind) && a().kind !== "add_rera"}>
            <Button class="!min-h-[32px] !px-3 text-xs" disabled={!!busy()} onClick={() => run(a())}>
              {busy() === a().kind ? "Working…" : actionLabel(a())}
            </Button>
          </Show>
        </Show>
      </Show>
    );
  };
  // The RERA rule's buttons: they open the page, or the part of this page, where the thing is done.
  const PRE_BTN = "inline-flex items-center justify-center min-h-[36px] px-3 rounded-[10px] text-[13px] font-semibold border border-[#e3e5ee] dark:border-gray-600 bg-white dark:bg-gray-800 text-[#141826] dark:text-gray-100";
  const PreReraAction = (p) => {
    const href = () => (p.action.kind === "mark_rera" ? markHref(p.action.payload?.project_id ?? projectId())
      : p.action.kind === "pre_rera_settings" ? SETTINGS_HREF : "");
    const go = () => {
      // The RERA part is not on this page (a chat without the draft panel): it is on the launch's own page.
      if (!goToPart(launchScope(launchId()), partOf(p.item)) && launchId() != null) window.open(`/campaigns/launch?launch=${launchId()}`, "_blank", "noopener");
    };
    return (
      <Show when={href()} fallback={<button type="button" class={PRE_BTN} onClick={go}>{actionLabel(p.action) || "Show me where"}</button>}>
        <a class={PRE_BTN} href={href()} target="_blank" rel="noopener">{actionLabel(p.action) || "Open"} (new tab)</a>
      </Show>
    );
  };
  // Top up is the existing online payment (Fund requests ▸ Pay now). Off on the preview server.
  const TopUp = (p) => (
    <Show when={!topUpOff(p.action)} fallback={
      <Button class="!min-h-[32px] !px-3 text-xs" disabled title="Online payment is switched off on this server.">{topUpLabel(p.action)}</Button>
    }>
      <a class="inline-flex items-center justify-center !min-h-[32px] px-3 rounded-[10px] text-xs font-semibold border border-[#e3e5ee] dark:border-gray-600 bg-white dark:bg-gray-800 text-[#141826] dark:text-gray-100" href="/fund-requests">
        {topUpLabel(p.action)}
      </a>
    </Show>
  );

  const Item = (p) => {
    const tone = () => LEVEL_TONE[p.item.level] || "gold";
    return (
      <li class="py-2 border-b border-[#e3e5ee] dark:border-gray-700 last:border-0">
        <div class="flex items-start gap-2.5">
          <span class={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${DOT[tone()]}`} aria-hidden="true" />
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="text-sm font-semibold text-[#141826] dark:text-gray-100">{p.item.title}</span>
              <Badge tone={tone()}>{p.item.level === "block" ? "Blocks the launch" : "Worth a look"}</Badge>
              {/* a line of the RERA rule is nobody's to allow, so it never says "Needs admin" */}
              <Show when={p.item.needs_admin && !isPreReraKey(p.item.key)}><Badge tone="slate">Needs admin</Badge></Show>
            </div>
            <p class={`text-sm mt-0.5 ${TEXT[tone()]} ${isPreReraKey(p.item.key) ? "dark:text-red-300" : ""}`}>{p.item.message}</p>
            <Show when={whyNew(p.item)}><p class="text-xs text-[#8f96ad] mt-0.5">{whyNew(p.item)}</p></Show>
            <Show when={p.item.action}><div class="mt-1.5"><ActionButton action={p.item.action} item={p.item} /></div></Show>
          </div>
        </div>
      </li>
    );
  };

  return (
    <Show when={prelaunchVisible(cur())}>
      <div class={`rounded-xl border border-[#e3e5ee] dark:border-gray-700 bg-white dark:bg-gray-900 ${props.compact ? "p-3 mb-3" : "p-4 mb-4"} ${props.class ?? ""}`}>
        <div class="flex items-center gap-2 flex-wrap mb-1">
          <h2 class={`${props.compact ? "text-sm" : "text-base"} font-bold text-[#141826] dark:text-gray-50`}>Before launch</h2>
          <Show when={blocks()}><Badge tone="crimson">{blocks()} block{blocks() === 1 ? "s" : ""} it</Badge></Show>
          <Show when={warnings().length}><Badge tone="gold">{warnings().length} worth a look</Badge></Show>
          <Show when={!blocks() && !warnings().length}><Badge tone="green">Nothing in the way</Badge></Show>
        </div>
        <Show when={blocks() || warnings().length}>
          <ul>
            <Show when={fold().n}><ReraLine n={fold().n} scope={launchScope(launchId())} /></Show>
            <For each={blockers()}>{(it) => <Item item={it} />}</For>
            <For each={warnings()}>{(it) => <Item item={it} />}</For>
          </ul>
        </Show>
        {/* Fix 8: balance and wallet on one line, with the two money buttons */}
        <Show when={money() && moneyLine(money())}>
          <div class={`flex flex-wrap items-center gap-2 ${blocks() || warnings().length ? "mt-2 pt-2 border-t border-[#e3e5ee] dark:border-gray-700" : ""}`}>
            <p class={`text-xs ${money().enough === false ? "text-[#990010] font-semibold" : "text-[#5d6478] dark:text-gray-400"}`}>{moneyLine(money())}</p>
            <Show when={money().request_funds}>
              <Button class="!min-h-[28px] !px-2.5 text-xs" onClick={() => openFunds(money().request_funds)}>Request funds</Button>
            </Show>
            <Show when={money().top_up}>
              <TopUp action={{ kind: "top_up", payload: money().top_up }} />
            </Show>
          </div>
        </Show>
      </div>
      <Show when={funds()}>
        <RaiseModal accounts={accounts} accountsLoading={accountsLoading} initialAccountId={funds().account_id} initialAmount={funds().amount}
          onClose={() => setFunds(null)} onDone={() => { setFunds(null); props.toast?.show("Fund request raised."); }} reload={() => {}} />
      </Show>
    </Show>
  );
}
