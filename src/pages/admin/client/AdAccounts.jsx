import { createSignal, createMemo, createEffect, on, onMount, For, Show } from "solid-js";
import { scopeKey } from "../../../stores/cmScope";
import { useNavigate, useSearchParams, A } from "@solidjs/router";
import { fetchAdAccounts } from "../services/adAccount";
import { fetchAllAdminCampaigns, normAccountId } from "../services/campaigns";
import Avatar from "../../../components/common/Avatar";
import { patchAdAccountBudgetControl, rupees, isNum, hhmm, validHHMM } from "../../../services/budgetControl";
import { isAdmin } from "../../../stores/currentUser";
import { showNotice } from "../../../components/common/NoticeToast";
import { errorMessage } from "../../../utils/apiErrors";
import { Modal } from "../../../components/crm/ui";
import AboutChip from "../../../components/kb/AboutChip";
import ApprovedChanges from "../../../components/meta/ApprovedChanges";

// Meta's account_status codes: 1 = Active, anything else = Disabled/Suspended
// (2 disabled, 3 unsettled, 7/8/9/100/101/… all unusable). Treat it as a binary.
const isActive = (a) => Number(a?.account_status) === 1;

// Budget control (Step 2g). Each row also carries auto_adjust_budgets (bool),
// next_topup_time ("HH:MM" | null, empty = the server's default 10:00),
// available_balance, is_prepay_account, balance_synced_at and live_daily_budget.
// Admins switch auto-adjust and set the top-up time here (PATCH
// /campaigns/admin/ad-accounts/<id>/budget-control/); switching OFF needs a
// one-line reason. Everyone else reads the values. When the job sees a
// switched-off account it changes nothing and leaves an Apply button on the
// task instead.
const REASON_MIN = 5;
const syncedAgo = (iso) => {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return "synced just now";
  if (m < 60) return `synced ${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 48 ? `synced ${h} h ago` : `synced ${Math.floor(h / 24)} d ago`;
};

// The per-row top-up time box: HH:MM, blank for the default. Saved on Enter or
// when the box loses focus, only when the value changed and is a real time.
function TopupTimeCell(props) {
  const [value, setValue] = createSignal(hhmm(props.account.next_topup_time));
  const [busy, setBusy] = createSignal(false);
  createEffect(() => setValue(hhmm(props.account.next_topup_time)));
  const save = async () => {
    const v = value().trim();
    const was = hhmm(props.account.next_topup_time);
    if (v === was || busy()) return;
    if (v && !validHHMM(v)) {
      showNotice("Write the time as HH:MM, for example 10:00.", "warn");
      setValue(was);
      return;
    }
    setBusy(true);
    try {
      const row = await patchAdAccountBudgetControl(props.account.id, { next_topup_time: v || null });
      props.onSaved(row);
      showNotice(v ? `Top-up time for ${props.account.name} is now ${v}.` : `${props.account.name} is back on the default top-up time.`);
    } catch (err) {
      showNotice(errorMessage(err, "Couldn't save the top-up time."), "warn");
      setValue(was);
    } finally {
      setBusy(false);
    }
  };
  return (
    <input
      type="text"
      inputmode="numeric"
      value={value()}
      disabled={busy()}
      placeholder="10:00"
      aria-label={`Top-up time for ${props.account.name}`}
      onClick={(e) => e.stopPropagation()}
      onInput={(e) => setValue(e.currentTarget.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setValue(hhmm(props.account.next_topup_time));
      }}
      class="w-[72px] px-2 py-1 text-sm text-center tabular-nums rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 placeholder:text-gray-300 dark:placeholder:text-gray-600 focus:outline-none focus:ring-1 focus:ring-purple-400 disabled:opacity-50"
    />
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function AdAccounts() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [allAccounts, setAllAccounts] = createSignal([]);
  const [loading, setLoading]         = createSignal(true);
  // ?account=<id> (Home's "Open ›" / "Pay now ›" through /setup) lands with that
  // account searched; the search box matches the Meta account id, the name or the id.
  const [search, setSearch]           = createSignal(searchParams.account ? String(searchParams.account) : "");
  const [sortKey, setSortKey]         = createSignal("id");
  const [sortDir, setSortDir]         = createSignal("asc");

  // Status filter — "all" | "active" | "disabled". The URL is the source of
  // truth so the suspension banner / notifications can deep-link here with
  // ?status=disabled and land pre-filtered. An effect mirrors the URL into the
  // signal (also catches navigations that arrive while already on this page).
  const normStatus = (s) => (s === "active" || s === "disabled" ? s : "all");
  const [statusFilter, setStatusFilter] = createSignal(normStatus(searchParams.status));
  createEffect(() => setStatusFilter(normStatus(searchParams.status)));
  const setStatus = (v) =>
    setSearchParams({ status: v === "all" ? undefined : v });

  // Campaign counts per account (loaded in the background; non-blocking).
  // Tallied by Meta id first (names aren't unique), name only as a fallback —
  // mirrors campaignMatchesAccount().
  const [countsByKey, setCountsByKey]   = createSignal({ byId: new Map(), byName: new Map() });
  const [countsLoading, setCountsLoading] = createSignal(true);

  // ── Fetch all ad accounts ─────────────────────────────────────────────────
  const loadAccounts = async () => {
    setLoading(true);
    try {
      const res = await fetchAdAccounts();

      // API returns { success, data: [...] } — no pagination on this endpoint
      const raw = Array.isArray(res.data) ? res.data : [];

      // Keep only the fields we need (incl. account_status for the status filter)
      const trimmed = raw.map((a) => ({
        id:              a.id,
        name:            a.name,
        meta_account_id: a.meta_account_id,
        account_status:  a.account_status,
        // Budget control (Step 2g); absent until the server is deployed with it.
        auto_adjust_budgets: a.auto_adjust_budgets,
        next_topup_time:     a.next_topup_time ?? null,
        available_balance:   a.available_balance ?? null,
        is_prepay_account:   a.is_prepay_account,
        balance_synced_at:   a.balance_synced_at ?? null,
        live_daily_budget:   a.live_daily_budget ?? null,
        // Budget Guard "only warn, never act" and "can this account be changed on Meta" (26 Dec 2026)
        guard_warn_only:     a.guard_warn_only,
        guard_warn_to_name:  a.guard_warn_to_name || "",
        meta_changes_on:     a.meta_changes_on === true,
      }));

      setAllAccounts(trimmed);
    } catch (err) {
      console.error("Failed to load ad accounts:", err);
    } finally {
      setLoading(false);
    }
  };

  // ── Campaign counts per account ────────────────────────────────────────────
  // Sweep all campaigns once (cached + large pages) and tally per ad-account
  // identifier. Runs independently so the accounts table renders immediately.
  const loadCounts = async () => {
    setCountsLoading(true);
    try {
      const all = await fetchAllAdminCampaigns();
      // Mirror campaignMatchesAccount(): a campaign with a Meta id is tallied by
      // (normalised) id only; id-less campaigns fall back to a name tally. This
      // keeps two same-named accounts with different ids on separate counts.
      const byId = new Map();
      const byName = new Map();
      const bump = (map, key) => {
        if (key == null || key === "") return;
        const k = String(key);
        map.set(k, (map.get(k) ?? 0) + 1);
      };
      for (const c of all) {
        const cId = normAccountId(c.ad_account_id);
        if (cId != null) bump(byId, cId);
        else bump(byName, c.ad_account_name);
      }
      setCountsByKey({ byId, byName });
    } catch (err) {
      console.error("Failed to load campaign counts:", err);
    } finally {
      setCountsLoading(false);
    }
  };

  onMount(() => {
    loadAccounts();
    loadCounts();
  });

  // ── Budget control: auto-adjust and top-up time (admin) ───────────────────
  const admin = () => isAdmin();
  // The new columns show once the server sends the fields (any row has them).
  const hasBudgetFields = createMemo(() => allAccounts().some((a) => a.auto_adjust_budgets !== undefined || a.live_daily_budget != null));
  const hasWallet = createMemo(() => allAccounts().some((a) => a.available_balance != null));
  const [offFor, setOffFor] = createSignal(null); // the account being switched off (asks for a reason)
  const [offReason, setOffReason] = createSignal("");
  const [patching, setPatching] = createSignal(null); // account id in flight

  // One row came back from a PATCH: keep the list's trimmed shape.
  const mergeRow = (row) => {
    if (!row || row.id == null) return loadAccounts();
    setAllAccounts((list) =>
      list.map((a) =>
        a.id === row.id
          ? {
              ...a,
              auto_adjust_budgets: row.auto_adjust_budgets ?? a.auto_adjust_budgets,
              next_topup_time: row.next_topup_time ?? null,
              available_balance: row.available_balance ?? a.available_balance,
              is_prepay_account: row.is_prepay_account ?? a.is_prepay_account,
              balance_synced_at: row.balance_synced_at ?? a.balance_synced_at,
              live_daily_budget: row.live_daily_budget ?? a.live_daily_budget,
              guard_warn_only: row.guard_warn_only ?? a.guard_warn_only,
              guard_warn_to_name: row.guard_warn_to_name ?? a.guard_warn_to_name,
              meta_changes_on: row.meta_changes_on ?? a.meta_changes_on,
            }
          : a,
      ),
    );
  };

  const toggleAutoAdjust = (account) => {
    if (patching() != null) return;
    if (account.auto_adjust_budgets !== false) {
      // Switching OFF asks for a reason first.
      setOffReason("");
      setOffFor(account);
      return;
    }
    patchAuto(account, true, undefined);
  };

  const patchAuto = async (account, on, reason) => {
    setPatching(account.id);
    try {
      const body = { auto_adjust_budgets: on };
      if (reason) body.reason = reason;
      const row = await patchAdAccountBudgetControl(account.id, body);
      mergeRow(row);
      setOffFor(null);
      showNotice(on
        ? `Auto-adjust is on for ${account.name}. The job may cut or stretch its budgets again.`
        : `Auto-adjust is off for ${account.name}. The job will only suggest changes, with an Apply button.`);
    } catch (err) {
      if (err?.status === 422 || err?.code === "reason_required") showNotice("Write a reason of at least five characters.", "warn");
      else showNotice(errorMessage(err, "Couldn't change the switch."), "warn");
    } finally {
      setPatching(null);
    }
  };

  // Budget Guard on one account: acts (the default) or only warns. Letting it act again asks why.
  const hasGuardField = createMemo(() => allAccounts().some((a) => a.guard_warn_only !== undefined));
  const [guardFor, setGuardFor] = createSignal(null); // { account, warnOnly } being changed
  const [guardReason, setGuardReason] = createSignal("");
  const [changesFor, setChangesFor] = createSignal(null);
  const saveGuard = async () => {
    const { account, warnOnly } = guardFor();
    setPatching(account.id);
    try {
      const body = { guard_warn_only: warnOnly };
      if (guardReason().trim()) body.reason = guardReason().trim();
      mergeRow(await patchAdAccountBudgetControl(account.id, body));
      setGuardFor(null);
      showNotice(warnOnly
        ? `Budget Guard now only warns on ${account.name}. A person approves every change.`
        : `Budget Guard may act on ${account.name} again.`);
    } catch (err) {
      showNotice(errorMessage(err, "Couldn't change the setting."), "warn");
    } finally {
      setPatching(null);
    }
  };

  const colCount = () => (admin() && hasGuardField() ? 1 : 0) + 6 + (hasWallet() ? 1 : 0) + (hasBudgetFields() ? 1 : 0) + (admin() && hasBudgetFields() ? 2 : 0);

  // The "Viewing" switcher rides on every GET (api.js); re-read on a switch.
  createEffect(on(scopeKey, () => {
    loadAccounts();
    loadCounts();
  }, { defer: true }));

  const campaignCount = (account) => {
    const { byId, byName } = countsByKey();
    // Campaign ad_account_id may be the internal row id or the Meta id — check
    // both, mirroring campaignMatchesAccount().
    const accRowId = account.id != null ? String(account.id) : null;
    const accMetaId = normAccountId(account.meta_account_id);
    if (accRowId != null && byId.has(accRowId)) return byId.get(accRowId);
    if (accMetaId != null && byId.has(accMetaId)) return byId.get(accMetaId);
    if (account.name != null && byName.has(String(account.name)))
      return byName.get(String(account.name));
    return 0;
  };

  // Open the dedicated page listing every campaign on this ad account
  const openAccount = (account) => navigate(`/ad-accounts/${account.id}`);

  // ── Sort toggle ───────────────────────────────────────────────────────────
  const toggleSort = (key) => {
    if (sortKey() === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const sortIcon = (key) => {
    if (sortKey() !== key)
      return <span class="text-gray-300 ml-1">⇅</span>;
    return (
      <span class="ml-1 text-purple-600">
        {sortDir() === "asc" ? "↑" : "↓"}
      </span>
    );
  };

  // ── Client-side filter + sort ─────────────────────────────────────────────
  // Search-only pass (no status filter) so the status chips can show accurate
  // counts within the current search.
  const searched = createMemo(() => {
    const q = search().trim().toLowerCase();
    if (!q) return allAccounts();
    return allAccounts().filter(
      (a) =>
        a.name?.toLowerCase().includes(q) ||
        a.meta_account_id?.toLowerCase().includes(q),
    );
  });

  const statusCounts = createMemo(() => {
    let active = 0;
    for (const a of searched()) if (isActive(a)) active++;
    return { all: searched().length, active, disabled: searched().length - active };
  });

  const filtered = createMemo(() => {
    let data = [...searched()];

    // Status filter — active = account_status 1, disabled = everything else
    if (statusFilter() === "active") data = data.filter(isActive);
    else if (statusFilter() === "disabled") data = data.filter((a) => !isActive(a));

    // Sort
    data.sort((a, b) => {
      let va = a[sortKey()];
      let vb = b[sortKey()];

      if (sortKey() === "id") {
        va = Number(va);
        vb = Number(vb);
      } else {
        va = String(va ?? "").toLowerCase();
        vb = String(vb ?? "").toLowerCase();
      }

      if (va < vb) return sortDir() === "asc" ? -1 : 1;
      if (va > vb) return sortDir() === "asc" ? 1 : -1;
      return 0;
    });

    return data;
  });

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div class="min-h-screen bg-gray-50 dark:bg-gray-900 p-6 lg:p-8">

      {/* Page Header */}
      <div class="mb-6">
        {/* Same heading treatment as the dashboard: crimson→gold tile with
            this section's sidebar glyph, gradient wordmark, description
            indented by tile (36px) + gap (10px). */}
        <div class="flex items-center gap-2 flex-wrap">
          <h1 class="flex items-center gap-2.5 text-2xl font-semibold tracking-tight">
          <span class="inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand-crimson-dark to-brand-crimson text-white shadow-[0_2px_8px_rgba(126,21,34,.32)]">
            <svg
              class="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              stroke-width="2"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"
              />
            </svg>
          </span>
          <span class="inline-block pb-0.5 leading-tight bg-gradient-to-r from-brand-crimson-dark to-brand-crimson dark:from-brand-crimson-light dark:to-brand-crimson-pale bg-clip-text text-transparent">
            Ad Accounts
          </span>
        </h1>
          <AboutChip />
        </div>
        <p class="pl-[46px] text-sm text-gray-500 dark:text-gray-400 mt-0.5">
          {allAccounts().length} total · click a row to see its campaigns
        </p>

        {/* View switcher — Accounts table ⇄ Clients by account */}
        <div class="inline-flex items-center gap-1 p-1 rounded-lg bg-gray-100 dark:bg-gray-800 mt-3">
          <span class="px-3.5 py-1.5 text-sm rounded-md font-medium bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm">
            Accounts
          </span>
          <A
            href="/ad-account-clients"
            class="px-3.5 py-1.5 text-sm rounded-md font-medium text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
          >
            Clients by Account
          </A>
        </div>
      </div>

      {/* Filters Bar */}
      <div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200
                  dark:border-gray-700 p-4 mb-4 flex flex-wrap items-center gap-3">

        {/* Search */}
        <div class="relative flex w-[500px]">
          <svg
            class="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2"
            fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
          <input
            type="text"
            placeholder="Search by name or Meta account ID…"
            value={search()}
            onInput={(e) => setSearch(e.target.value)}
            class="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-200
                   dark:border-gray-700 dark:bg-gray-800 dark:text-white
                   focus:outline-none focus:ring-1 focus:ring-purple-400 dark:focus:ring-gray-600"
          />
        </div>

        {/* Status filter chips */}
        <div class="flex items-center gap-1 p-1 rounded-lg bg-gray-100 dark:bg-gray-800">
          <For each={[
            { key: "all",      label: "All" },
            { key: "active",   label: "Active" },
            { key: "disabled", label: "Disabled" },
          ]}>
            {(opt) => (
              <button
                onClick={() => setStatus(opt.key)}
                class={`px-3 py-1.5 text-sm rounded-md font-medium transition-colors ${
                  statusFilter() === opt.key
                    ? opt.key === "disabled"
                      ? "bg-red-600 text-white shadow-sm"
                      : "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm"
                    : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                }`}
              >
                {opt.label}
                <span class="ml-1.5 text-xs opacity-70">
                  {statusCounts()[opt.key]}
                </span>
              </button>
            )}
          </For>
        </div>

        {/* Clear */}
        <button
          onClick={() => { setSearch(""); setSortKey("id"); setSortDir("asc"); setStatus("all"); }}
          class="px-3 py-2 text-sm rounded-lg
                 bg-red-50 text-red-600 border border-red-200
                 hover:bg-red-100 hover:border-red-300
                 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700
                 transition-colors"
        >
          Clear All
        </button>

        <span class="ml-auto text-sm text-gray-400 dark:text-gray-500 whitespace-nowrap">
          {filtered().length} result{filtered().length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Table */}
      <div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200
                  dark:border-gray-700 overflow-auto max-h-[calc(100vh-16rem)]">
        <table class="min-w-full text-sm">

          {/* Table Head */}
          <thead class="sticky top-0 z-20">
            <tr class="border-b border-gray-200 dark:border-gray-700 bg-gray-50
                       dark:bg-gray-800 text-gray-500 dark:text-gray-400
                       uppercase text-xs tracking-wider">
              <th
                class="p-3 text-left cursor-pointer hover:text-purple-600 whitespace-nowrap"
                onClick={() => toggleSort("id")}
              >
                ID {sortIcon("id")}
              </th>
              <th
                class="p-3 text-left cursor-pointer hover:text-purple-600 whitespace-nowrap"
                onClick={() => toggleSort("name")}
              >
                Name {sortIcon("name")}
              </th>
              <th
                class="p-3 text-left cursor-pointer hover:text-purple-600 whitespace-nowrap"
                onClick={() => toggleSort("meta_account_id")}
              >
                Meta Account ID {sortIcon("meta_account_id")}
              </th>
              <th class="p-3 text-left whitespace-nowrap">Status</th>
              <th class="p-3 text-left whitespace-nowrap">Campaigns</th>
              <Show when={hasWallet()}>
                <th class="p-3 text-right whitespace-nowrap">Wallet</th>
              </Show>
              <Show when={hasBudgetFields()}>
                <th class="p-3 text-right whitespace-nowrap" title="Live daily budgets on this account, added up">Budget / day</th>
              </Show>
              <Show when={admin() && hasBudgetFields()}>
                <th class="p-3 text-left whitespace-nowrap" title="When on, Budget control may cut or stretch this account's budgets. When off, it only suggests, with an Apply button.">Auto-adjust</th>
                <Show when={hasGuardField()}>
                  <th class="p-3 text-left whitespace-nowrap" title="Acts: it may cut a budget and pause a campaign by itself. Only warns: it changes nothing, and a person approves every change on this account.">Budget Guard</th>
                </Show>
                <th class="p-3 text-left whitespace-nowrap" title="When the next top-up usually lands. Blank = the default (10:00).">Top-up time</th>
              </Show>
              <th class="p-3 text-right whitespace-nowrap" />
            </tr>
          </thead>

          {/* Loading Skeleton */}
          <Show
            when={!loading()}
            fallback={
              <tbody>
                <For each={Array(8).fill(0)}>
                  {() => (
                    <tr class="border-b border-gray-100 dark:border-gray-800 animate-pulse">
                      <td class="p-3">
                        <div class="h-3 w-10 bg-gray-200 dark:bg-gray-700 rounded" />
                      </td>
                      <td class="p-3">
                        <div class="h-3 w-56 bg-gray-200 dark:bg-gray-700 rounded" />
                      </td>
                      <td class="p-3">
                        <div class="h-3 w-44 bg-gray-200 dark:bg-gray-700 rounded" />
                      </td>
                      <td class="p-3">
                        <div class="h-3 w-16 bg-gray-200 dark:bg-gray-700 rounded" />
                      </td>
                      <td class="p-3">
                        <div class="h-3 w-8 bg-gray-200 dark:bg-gray-700 rounded" />
                      </td>
                      <td class="p-3">
                        <div class="h-3 w-6 bg-gray-200 dark:bg-gray-700 rounded ml-auto" />
                      </td>
                    </tr>
                  )}
                </For>
              </tbody>
            }
          >
            <tbody>
              <For each={filtered()}>
                {(account, i) => (
                  <tr
                    onClick={() => openAccount(account)}
                    class={`border-b border-gray-100 dark:border-gray-800
                            hover:bg-purple-50/60 dark:hover:bg-gray-800/60 cursor-pointer transition-colors
                            ${!isActive(account)
                              ? "bg-red-50/40 dark:bg-red-500/[0.06]"
                              : i() % 2 === 0
                              ? "bg-white dark:bg-gray-900"
                              : "bg-gray-50/60 dark:bg-gray-800/30"}`}
                  >
                    {/* ID */}
                    <td class="p-3 text-purple-700 dark:text-gray-300 font-medium">
                      {account.id}
                    </td>

                    {/* Name */}
                    <td class="p-3">
                      <div class="flex items-center gap-2">
                        <Avatar name={account.name} />
                        <span class="text-purple-700 dark:text-gray-300 font-medium">
                          {account.name}
                        </span>
                        <Show when={account.meta_changes_on}>
                          <span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#990010]/10 text-[#990010] dark:bg-red-500/20 dark:text-red-200 whitespace-nowrap" title="Changes made here really go to Meta for this account">
                            Real changes on
                          </span>
                        </Show>
                      </div>
                    </td>

                    {/* Meta Account ID */}
                    <td class="p-3 font-medium text-sm text-gray-500 dark:text-gray-400 whitespace-nowrap">
                      {account.meta_account_id}
                    </td>

                    {/* Status */}
                    <td class="p-3 whitespace-nowrap">
                      <Show
                        when={isActive(account)}
                        fallback={
                          <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300">
                            <span class="w-1.5 h-1.5 rounded-full bg-red-500" />
                            Disabled
                          </span>
                        }
                      >
                        <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300">
                          <span class="w-1.5 h-1.5 rounded-full bg-green-500" />
                          Active
                        </span>
                      </Show>
                    </td>

                    {/* Campaign count */}
                    <td class="p-3 whitespace-nowrap">
                      <span class="inline-flex items-center justify-center min-w-[1.75rem] px-2 py-0.5 rounded-full text-xs font-semibold bg-purple-100 text-purple-700 dark:bg-gray-700 dark:text-gray-200">
                        <Show when={!countsLoading()} fallback={"…"}>
                          {campaignCount(account)}
                        </Show>
                      </span>
                    </td>

                    {/* Wallet (prepaid balance) and live daily budget — Budget control */}
                    <Show when={hasWallet()}>
                      <td class="p-3 text-right whitespace-nowrap tabular-nums" title={syncedAgo(account.balance_synced_at)}>
                        <Show when={isNum(account.available_balance)} fallback={<span class="text-gray-300 dark:text-gray-600">—</span>}>
                          <span class={`font-semibold ${Number(account.available_balance) <= 0 ? "text-red-600 dark:text-red-300" : "text-gray-800 dark:text-gray-100"}`}>
                            {rupees(account.available_balance)}
                          </span>
                          <Show when={account.is_prepay_account === false}>
                            <span class="ml-1 text-[10px] uppercase text-gray-400">postpaid</span>
                          </Show>
                        </Show>
                      </td>
                    </Show>
                    <Show when={hasBudgetFields()}>
                      <td class="p-3 text-right whitespace-nowrap tabular-nums text-gray-700 dark:text-gray-200">
                        {isNum(account.live_daily_budget) ? rupees(account.live_daily_budget) : <span class="text-gray-300 dark:text-gray-600">—</span>}
                      </td>
                    </Show>

                    {/* Auto-adjust switch and top-up time (admin) */}
                    <Show when={admin() && hasBudgetFields()}>
                      <td class="p-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={account.auto_adjust_budgets !== false}
                          aria-label={`Auto-adjust budgets for ${account.name}`}
                          disabled={patching() === account.id}
                          onClick={() => toggleAutoAdjust(account)}
                          class="inline-flex items-center gap-2 group disabled:opacity-50"
                        >
                          <span class={`relative inline-block w-9 h-5 rounded-full transition-colors ${account.auto_adjust_budgets !== false ? "bg-green-500" : "bg-gray-300 dark:bg-gray-600"}`}>
                            <span class={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${account.auto_adjust_budgets !== false ? "translate-x-4" : ""}`} />
                          </span>
                          <span class={`text-xs font-semibold ${account.auto_adjust_budgets !== false ? "text-green-700 dark:text-green-300" : "text-gray-500 dark:text-gray-400"}`}>
                            {account.auto_adjust_budgets !== false ? "On" : "Off"}
                          </span>
                        </button>
                      </td>
                      <Show when={hasGuardField()}>
                        <td class="p-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            disabled={patching() === account.id}
                            onClick={() => { setGuardReason(""); setGuardFor({ account, warnOnly: !account.guard_warn_only }); }}
                            aria-label={`Budget Guard on ${account.name}: ${account.guard_warn_only ? "only warns" : "acts"}. Change`}
                            title={account.guard_warn_only && account.guard_warn_to_name ? `Warnings go to ${account.guard_warn_to_name} and the campaign manager` : undefined}
                            class={`px-2.5 py-1 rounded-full text-xs font-semibold border disabled:opacity-50 ${account.guard_warn_only
                              ? "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-500/40"
                              : "bg-white text-gray-600 border-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700"}`}
                          >
                            {account.guard_warn_only ? "Only warns" : "Acts"}
                          </button>
                          <Show when={account.guard_warn_only}>
                            <button type="button" onClick={() => setChangesFor(account)} class="ml-2 text-xs font-semibold text-[#990010] dark:text-red-300 underline">
                              Changes made
                            </button>
                          </Show>
                        </td>
                      </Show>
                      <td class="p-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <TopupTimeCell account={account} onSaved={mergeRow} />
                      </td>
                    </Show>

                    {/* View campaigns chevron */}
                    <td class="p-3 text-right whitespace-nowrap">
                      <span class="inline-flex items-center gap-1 text-sm text-purple-600 dark:text-purple-300">
                        View campaigns
                        <svg
                          class="w-4 h-4" fill="none" viewBox="0 0 24 24"
                          stroke="currentColor" stroke-width="2"
                        >
                          <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
                        </svg>
                      </span>
                    </td>
                  </tr>
                )}
              </For>

              {/* Empty State */}
              <Show when={filtered().length === 0}>
                <tr>
                  <td colspan={colCount()} class="py-16 text-center text-gray-400 dark:text-gray-500">
                    <svg
                      class="w-10 h-10 mx-auto mb-3 opacity-30"
                      fill="none" viewBox="0 0 24 24" stroke="currentColor"
                    >
                      <path
                        stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"
                        d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"
                      />
                    </svg>
                    No ad accounts match your filters
                  </td>
                </tr>
              </Show>
            </tbody>
          </Show>

          {/* Table Footer */}
          <tfoot>
            <tr class="border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60">
              <td colspan={colCount()} class="px-4 py-2.5 text-xs text-gray-500 dark:text-gray-400">
                {filtered().length} result{filtered().length !== 1 ? "s" : ""}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Total count — no pagination needed (single-page API response) */}
      <div class="mt-4 text-sm text-gray-500 dark:text-gray-400">
        {allAccounts().length === 0
          ? "No ad accounts found"
          : `Showing all ${filtered().length} of ${allAccounts().length} ad accounts`}
      </div>

      <ApprovedChanges account={changesFor()} onClose={() => setChangesFor(null)} />

      <Modal
        open={!!guardFor()}
        title={guardFor()?.warnOnly ? "Budget Guard: only warn on this account?" : "Let Budget Guard act on this account again?"}
        onClose={() => patching() == null && setGuardFor(null)}
      >
        <p class="text-sm text-gray-700 dark:text-gray-200">
          <Show
            when={guardFor()?.warnOnly}
            fallback={<>Budget Guard may again cut a budget to ₹100 and pause a campaign on <b>{guardFor()?.account?.name}</b> without asking, and changes there are no longer recorded one by one.</>}
          >
            On <b>{guardFor()?.account?.name}</b> Budget Guard will only warn you and the campaign manager. Nothing automatic can change
            this account: a person approves every change, and each one is recorded with the old and the new value.
          </Show>
        </p>
        <Show when={guardFor() && !guardFor().warnOnly}>
          <label class="block mt-4 text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">Why? (one line, required)</label>
          <input
            type="text"
            value={guardReason()}
            onInput={(e) => setGuardReason(e.currentTarget.value)}
            class="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-[#990010]/30"
          />
        </Show>
        <div class="mt-4 flex justify-end gap-2">
          <button type="button" disabled={patching() != null} onClick={() => setGuardFor(null)} class="px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50">
            Cancel
          </button>
          <button
            type="button"
            disabled={patching() != null || (guardFor() && !guardFor().warnOnly && guardReason().trim().length < REASON_MIN)}
            onClick={saveGuard}
            class="px-4 py-2 text-sm rounded-lg bg-[#141826] text-white font-bold hover:bg-[#1f2740] dark:bg-gray-50 dark:text-[#141826] disabled:opacity-50"
          >
            {patching() != null ? "Saving…" : guardFor()?.warnOnly ? "Only warn" : "Let it act"}
          </button>
        </div>
      </Modal>

      {/* Switching auto-adjust OFF asks why (the server writes it to the activity
          log and the learning record). */}
      <Modal open={!!offFor()} title="Switch auto-adjust off?" onClose={() => patching() == null && setOffFor(null)}>
        <p class="text-sm text-gray-700 dark:text-gray-200">
          Budget control will stop cutting and stretching budgets on <b>{offFor()?.name}</b>. It still works out the
          change every hour and leaves it on the task with an <b>Apply</b> button, for a person to press.
        </p>
        <label class="block mt-4 text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">Why? (one line, required)</label>
        <input
          type="text"
          value={offReason()}
          onInput={(e) => setOffReason(e.currentTarget.value)}
          onKeyDown={(e) => e.key === "Enter" && offReason().trim().length >= REASON_MIN && patchAuto(offFor(), false, offReason().trim())}
          placeholder="e.g. Client pays per campaign; budgets are agreed by hand"
          autofocus
          class="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-[#990010]/30"
        />
        <div class="mt-4 flex justify-end gap-2">
          <button
            type="button"
            disabled={patching() != null}
            onClick={() => setOffFor(null)}
            class="px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50"
          >
            Keep it on
          </button>
          <button
            type="button"
            disabled={patching() != null || offReason().trim().length < REASON_MIN}
            onClick={() => patchAuto(offFor(), false, offReason().trim())}
            class="px-4 py-2 text-sm rounded-lg bg-[#141826] text-white font-bold hover:bg-[#1f2740] dark:bg-gray-50 dark:text-[#141826] disabled:opacity-50"
          >
            {patching() != null ? "Saving…" : "Switch off"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
