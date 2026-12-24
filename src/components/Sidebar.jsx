import { A, useLocation, useNavigate } from "@solidjs/router";
import { useSidebar } from "../context/SidebarContext";
import {
  createSignal,
  For,
  Show,
  createMemo,
  createEffect,
  onMount,
  onCleanup,
} from "solid-js";
import { handleLogout } from "../pages/login/LoginForm";
import { clearClientDashboardContext } from "../cacheStore/appStore";
import {
  canUseCplSetup,
  isSeniorCM,
  isSuperuser,
  canSeeCampaignAnalysis,
  canLaunchByChat,
  canSeeGuidance,
  canSeeAiCosts,
  hasKnowledgeBase,
  hasMyWorkTasks,
} from "../stores/currentUser";
import { cplSetupLeft } from "../stores/cplSetupLeft";
import {
  budgetGuardPending,
  watchBudgetGuardPending,
} from "../stores/budgetGuardPending";
import {
  fundRequestsBadge,
  watchFundRequestsBadge,
} from "../stores/fundRequestsBadge";
import {
  bankTransfersBadge,
  watchBankTransfersBadge,
} from "../stores/bankTransfersBadge";
import {
  automationPending,
  watchAutomationPending,
} from "../stores/automationPending";
import {
  nomenIssuesOpen,
  refreshNomenIssuesCount,
} from "../stores/nomenIssuesCount";
import { audiencesOn, loadAudienceFeature } from "./audiences/shared/feature";

// Expanded submenu group, remembered across reloads (see openMenu below).
const OPEN_MENU_KEY = "sidebarOpenMenu";

const getAuthToken = () => {
  try {
    return !!JSON.parse(localStorage.getItem("auth"))?.token;
  } catch {
    return false;
  }
};

const getUserRole = () => {
  try {
    return JSON.parse(localStorage.getItem("auth"))?.role ?? "client";
  } catch {
    return "client";
  }
};

// Logo click: navigation to /dashboard is handled by the <A> itself. Here we
// only reset any drilled-in client context so /dashboard renders the admin's
// own dashboard instead of the last-opened client's. ("/" is the public
// marketing intro now, not the app home.) (Previously this called an undefined
// `navigate`, so it threw and was never wired up.)
const handleLogoClick = () => {
  try {
    const role = JSON.parse(localStorage.getItem("auth") || "{}")?.role;
    // Coordination's home is the same dashboard, so it resets the same way.
    if (role === "admin" || role === "coordination") clearClientDashboardContext();
  } catch {
    /* ignore malformed auth */
  }
};

// ── Icon helpers ────────────────────────────────────────────────────────────

const Icon = ({ d, d2 }) => (
  <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path
      stroke-linecap="round"
      stroke-linejoin="round"
      stroke-width="2"
      d={d}
    />
    {d2 && (
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        stroke-width="2"
        d={d2}
      />
    )}
  </svg>
);

const SmallIcon = ({ d }) => (
  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path
      stroke-linecap="round"
      stroke-linejoin="round"
      stroke-width="2"
      d={d}
    />
  </svg>
);

// A solid caret, not an outlined chevron: the nav's own icons are all 2px
// strokes, so a filled mark reads as a control rather than as one more icon.
// Stroked in its own colour with round joins, which softens the three corners
// without needing a rounded-triangle path. No chip behind it — the colour
// swap (slate → crimson) carries the open state on its own.
// props.open is read through `props`, NOT destructured: destructuring in the
// parameter list reads the prop getter once, at creation, so the caret would
// freeze in whatever state the group had on first render — a group that was
// remembered as open in localStorage kept a red, flipped caret forever, even
// while a different group was the expanded one.
const ChevronIcon = (props) => (
  <svg
    class={
      "w-4 h-4 flex-shrink-0 transition-all duration-300 ease-out group-hover:scale-110 " +
      (props.open
        ? "text-[#990010] dark:text-red-300 drop-shadow-[0_1px_1px_rgba(153,0,16,.25)]"
        : "text-[#5d6478] group-hover:text-[#990010] dark:text-gray-400 dark:group-hover:text-red-300")
    }
    style={{ transform: props.open ? "rotate(180deg)" : "rotate(0deg)" }}
    viewBox="0 0 24 24"
    fill="currentColor"
    stroke="currentColor"
    stroke-width="2.5"
    stroke-linejoin="round"
  >
    <path d="M12 15.75L6 9.5h12L12 15.75z" />
  </svg>
);

// ── Animated collapse container ─────────────────────────────────────────────

function AnimatedCollapse(props) {
  let ref;
  return (
    <div
      ref={ref}
      style={{
        display: "grid",
        "grid-template-rows": props.open ? "1fr" : "0fr",
        transition: "grid-template-rows 300ms cubic-bezier(0.4, 0, 0.2, 1)",
        opacity: props.open ? 1 : 0,
        "transition-property": "grid-template-rows, opacity",
        "transition-duration": "300ms",
        "transition-timing-function": "cubic-bezier(0.4, 0, 0.2, 1)",
      }}
    >
      <div style={{ overflow: "hidden" }}>{props.children}</div>
    </div>
  );
}

// ── Nav item class sets (project theme) ───────────────────────────────────────
// Crimson #990010 / navy #141826 (src/styles/brand.js) — the same palette every ledger
// and KPI card on this dashboard uses. The nav used to be blue-500/blue-50,
// which belonged to no other screen in the product.
const NAV_BASE =
  "group relative flex items-center gap-2.5 px-2.5 min-h-[44px] rounded-[10px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson-light";

// Tinted wash + a hairline inset ring, so the active row reads as a raised
// surface rather than a flat colour block.
const NAV_ACTIVE =
  "bg-brand-crimson text-white shadow-[0_8px_18px_-10px_rgba(153,0,16,.8)]";

const NAV_INACTIVE = "text-[#e6e8f2] hover:bg-white/[.05]";

// ── Payments desk links (accounts + admin) ──────────────────────────────────
// Declared once and rendered twice, because the two roles want different
// shapes: accounts work out of these screens all day, so they get them as flat
// top-level items; admin already has a long sidebar, so the same links are
// nested under one "Payments Desk" group. Only `d` (the icon path) is stored —
// each surface wraps it in Icon or SmallIcon at the right size.
const PAYMENT_DESK_LINKS = [
  {
    name: "Payments",
    path: "/payments",
    d: "M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z",
  },
  {
    name: "Record Payment",
    path: "/payments/record",
    d: "M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z",
  },
  {
    name: "Needs Docs",
    path: "/payments/needs-docs",
    d: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
  },
  {
    name: "Billing",
    path: "/client-payments",
    d: "M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  },
];

// ── Main component ──────────────────────────────────────────────────────────

export default function Sidebar() {
  const { isCollapsed, isMobileOpen, closeMobileSidebar } = useSidebar();
  const location = useLocation();
  const navigate = useNavigate();
  // A sub-item may name a tab ("/automation?section=budget-control"). It is
  // active on that tab only, and the plain "/automation" item is not active
  // while a sibling's tab is open.
  const SECTION_LINKS = new Set(["/automation?section=budget-control"]);
  const FILTER_LINKS = new Set(["/my-work?filter=alerts"]);
  const isActive = (path) => {
    const [p, q] = String(path ?? "").split("?");
    if (p === "/help") return location.pathname === "/help" || location.pathname.startsWith("/help/");
    if (location.pathname !== p) return false;
    const here = new URLSearchParams(location.search);
    // "/my-work?filter=alerts" and "/my-work" are two rows: only one is lit.
    const filter = here.get("filter");
    const wants = new URLSearchParams(q ?? "");
    if (wants.has("filter")) return wants.get("filter") === filter;
    if (!q && filter && FILTER_LINKS.has(`${p}?filter=${filter}`)) return false;
    const have = here.get("section");
    if (q) return wants.get("section") === have;
    return have == null || !SECTION_LINKS.has(`${p}?section=${have}`);
  };
  // Any counter on a group's visible sub-items.
  const subBadge = (item) =>
    item.subMenus?.some(
      (sub) => sub.badge && (!sub.roles || sub.roles.includes(userRole())),
    );

  const goToDashboard = () => {
    const role = JSON.parse(localStorage.getItem("auth") || "{}")?.role;

    if (role === "admin" || role === "coordination") {
      clearClientDashboardContext();
    }

    navigate("/dashboard");
  };
  const [isLoggedIn, setIsLoggedIn] = createSignal(getAuthToken());
  const [userRole, setUserRole] = createSignal(getUserRole());
  // Which submenu group is expanded. Persisted so a browser refresh keeps the
  // section open: the route→group match below only recognises paths that appear
  // in subMenus, and the pages you drill into (/project/:id, /campaign/:id,
  // /ad-accounts/:id, /client-workspace/:nomenId) are not among them — so on a
  // reload there is nothing for it to match and the group would collapse while
  // the page itself stays put. Remembering the last-opened group covers every
  // drill-down without having to enumerate their routes.
  const [openMenu, setOpenMenu] = createSignal(
    localStorage.getItem(OPEN_MENU_KEY),
  );

  createEffect(() => {
    const name = openMenu();
    if (name) localStorage.setItem(OPEN_MENU_KEY, name);
    else localStorage.removeItem(OPEN_MENU_KEY);
  });

  onMount(() => {
    const handleStorage = () => {
      setIsLoggedIn(getAuthToken());
      setUserRole(getUserRole());
    };
    window.addEventListener("storage", handleStorage);
    onCleanup(() => window.removeEventListener("storage", handleStorage));

    // Budget Guard pending count. The sidebar mounts once per session and never
    // remounts on navigation, so this is where the poll belongs. It no-ops for
    // every role but admin (the endpoint 403s them anyway) — the badge on the
    // "Budget Guard" row is the only thing that tells anyone a campaign is
    // sitting paused, which is how this feature fails when it fails.
    watchBudgetGuardPending();
    // Fund Requests: urgent + stopped, every 60s. No-ops outside the four
    // roles that can open the page.
    watchFundRequestsBadge();
    // Bank transfers awaiting verification, every 60s. Admin + accounts only;
    // no-ops for every other role. A client who reported a payment is waiting
    // on this number being noticed.
    watchBankTransfersBadge();
    // Wrong campaign names: once per session, no poll. No-ops outside admin,
    // coordination and CMs (everyone else 403s).
    refreshNomenIssuesCount();
    // AI actions + learning suggestions waiting (admin and CMs; coordination: the pre-RERA campaigns it
    // can approve), every 60s.
    watchAutomationPending();
    // Is audience tracking on? Once per login; never asked for a role the server refuses.
    loadAudienceFeature(true);
  });

  // ── Menu: ten job-based sections (Alok, 5 Dec 2026) ─────────────────────────
  // Home · Inbox · Performance · Leads · Campaigns · Automation · Clients ·
  // Money · Team · Setup. Pages that did one job across several rows are now
  // tabs on one page (pages/hub/Hubs.jsx); every old URL still works. A
  // section's roles are worked out from its rows, and it hides when none of its
  // rows is visible, so a role never sees an empty group.
  const D = {
    home: "M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6",
    inbox: "M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4",
    perf: "M3 12h4l3 8 4-16 3 8h4",
    leads: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z",
    campaigns: "M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z",
    automation: "M13 10V3L4 14h7v7l9-11h-7z",
    clients: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z",
    money: "M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
    team: "M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z",
    setup: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z",
    dot: "M12 12h.01",
    logout: "M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1",
  };
  const ALL_STAFF = ["admin", "campaign_manager", "coordination", "accounts", "sales", "creative"];
  const ACC = ["admin", "coordination", "campaign_manager"];
  const AC = ["admin", "campaign_manager"];
  const CLIENT_SIDE = ["client", "client_staff"];
  const sub = (name, path, roles, extra = {}) => ({
    name, path, roles, icon: () => <SmallIcon d={extra.d ?? D.dot} />, ...extra,
  });
  const visibleSub = (s) =>
    (!s.roles || s.roles.includes(userRole())) && (s.when ? s.when() : true);
  const section = (name, d, subMenus) => ({
    name,
    icon: () => <Icon d={d} />,
    roles: [...new Set(subMenus.flatMap((s) => s.roles || []))],
    when: () => subMenus.some(visibleSub),
    subMenus,
  });
  const n = (v) => (v > 0 ? v : null);
  const nonCmOrSenior = () => userRole() !== "campaign_manager" || isSeniorCM();

  const menuItems = createMemo(() =>
    [
      {
        name: "Home",
        roles: [...ALL_STAFF, "client", "client_staff"],
        icon: () => <Icon d={D.home} />,
        path: "/dashboard",
        action: goToDashboard,
      },
      section("Inbox", D.inbox, [
        // Coordination joined for the Budget Guard risk board (Approvals redesign, Dec 2026).
        sub("Approvals", "/inbox/approvals", ["admin", "campaign_manager", "accounts", "coordination"], {
          badge: n(automationPending() + budgetGuardPending() + fundRequestsBadge()),
        }),
        // My work answers only admins and campaign managers (the server refuses the
        // other staff roles), so only they are sent to its alerts view, and only
        // while My work tasks is switched on (MY_WORK_TASKS_ENABLED). Everyone
        // else, and everyone while it is off, keeps the alerts page.
        sub("Alerts", "/my-work?filter=alerts", ["admin", "campaign_manager"], { when: hasMyWorkTasks }),
        sub("Alerts", "/inbox/alerts", ["admin", "campaign_manager"], { when: () => !hasMyWorkTasks() }),
        // Never sales or creative: they can have no alerts (canHaveAlerts, stores/currentUser.js).
        sub("Alerts", "/inbox/alerts", ["coordination", "accounts", "client"]),
        sub("Wrong campaign names", "/nomen-issues", ACC, { badge: n(nomenIssuesOpen()) }),
        sub("Bank transfers to verify", "/billing/bank-transfers", ["admin", "accounts"], {
          badge: n(bankTransfersBadge()),
        }),
        sub("My work", "/my-work", AC),
        sub("Daily report", "/cm-daily-report", ["campaign_manager"]),
      ]),
      section("Performance", D.perf, [
        // The old Home ("Active Projects" ledger and the other roles' old home
        // screens), moved here when the Morning brief became Home (Step 2e).
        sub("Project ledger", "/performance/ledger", ["admin", "campaign_manager", "coordination", "accounts"]),
        sub("Campaign analysis", "/campaign-analysis", ACC, { when: canSeeCampaignAnalysis }),
        sub("Daily reports", "/daily-reports", ["admin", "client"]),
        // Growth 4. The client admin reads its own; staff preview and send a test. Never client staff.
        sub("Weekly report", "/reports/weekly", [...ACC, "client"]),
        sub("Lead quality", "/leads/quality", ACC),
        sub("Manager performance", "/manager-performance", ["admin"]),
        sub("Creatives", "/hub/creatives", [...ACC, "creative"]),
        sub("Account monitor", "/account-monitor", ["admin", "accounts"]),
      ]),
      section("Leads", D.leads, [
        sub("All leads", "/leads/all", [...ACC, ...CLIENT_SIDE]),
        // Step 2e: Meta's lead count vs the CRM, per client. Staff only.
        sub("Lead check", "/leads/lead-check", ACC),
        sub("Follow-ups", "/leads/follow-ups", CLIENT_SIDE),
        sub("My calls", "/leads/my-calls", CLIENT_SIDE),
        // Growth 3. Speed to lead: staff and the client admin. Site visits: a client's
        // salesperson too (their own visits only).
        sub("Speed to lead", "/leads/speed-to-lead", [...ACC, "client"]),
        sub("Site visits", "/leads/site-visits", [...ACC, ...CLIENT_SIDE]),
        sub("Replacements & disqualified", "/leads/fixes", AC),
        sub("Lead feeding", "/feeded-leads", AC),
        sub("LeadsGate", "/leads/intake", ["admin"]),
        sub("Possible brokers", "/leads/brokers", ["admin"]),
        sub("Where leads go", "/leads/client-crm", [...AC, "coordination", "client"]),
        sub("Lead feedback upload", "/leads/feedback-upload", [...AC, "coordination", "client"]),
        sub("Lead downloads", "/leads/downloads", ["admin", "client"]),
      ]),
      section("Campaigns", D.campaigns, [
        // Shown only while the server has campaign chat switched on (/auth/me says so).
        sub("Launch by chat", "/campaigns/chat", AC, { when: canLaunchByChat }),
        sub("Campaigns", "/campaigns", AC),
        sub("Launch campaign", "/campaigns/launch", [...AC, "coordination"]),
        // Growth 2. Staff only: spend is on it, so never a client role.
        sub("Creative scorecard", "/campaigns/creative-scorecard", ACC),
        // Audience tracking. Staff only, and only while the server says it is switched on.
        sub("Audiences", "/campaigns/audiences", ACC, { when: audiencesOn }),
        sub("Allowed budget", "/allowed-budget", AC),
        sub("Meta ad accounts", "/hub/ad-accounts", ["admin", "campaign_manager", "accounts"]),
        sub("Spend segregation", "/spend-segregation", ["admin", "accounts"]),
      ]),
      section("Automation", D.automation, [
        sub("Rules, switches & learning", "/automation", AC),
        // The hourly job's log (Step 2g). The hub opens it from ?section=.
        sub("Budget control", "/automation?section=budget-control", ["admin", "coordination", "accounts", "campaign_manager"]),
        // Roles ACC plus the CMs the server lists in CPL_SETUP_USERS, which only
        // /auth/me can answer — hence `when` on top of `roles`.
        sub("Set ideal CPLs", "/automation/ideal-cpl", ACC, { when: canUseCplSetup, badge: n(cplSetupLeft()) }),
        // Pre-RERA: one project at a time, like Set ideal CPLs. Staff only.
        sub("RERA status", "/rera-status", ACC),
        sub("CPL alert rules", "/cpl-rules", ACC),
        sub("Budget Guard", "/budget-guard", ["admin"], { badge: n(budgetGuardPending()) }),
        sub("Guidance for Claude", "/automation/guidance", AC, { when: canSeeGuidance }),
        sub("AI costs", "/automation/ai-costs", AC, { when: canSeeAiCosts }),
        // Growth 3. Every alert and reminder sent, or held back while sending is off.
        sub("Messages", "/automation/messages", ["admin"]),
      ]),
      section("Clients", D.clients, [
        sub("Clients", "/hub/clients", ACC),
        // Growth 4. Internal: admins and each client's own account managers. Never a client.
        sub("Health", "/clients/health", AC),
        sub("Onboarding", "/onboarding", ["admin", "coordination"]),
        sub("Client assignments", "/assignments", ["admin", "coordination"]),
        sub("Google Drive", "/google-drive", ["admin", "coordination"]),
        sub("My clients", "/sales/clients", ["sales"]),
        sub("Proposals", "/hub/proposals", ["admin", "sales"]),
      ]),
      section("Money", D.money, [
        sub("Billing", "/billing", ["client"]),
        sub("Client payments", "/client-payments", ["admin", "accounts", "coordination", "campaign_manager", "sales"]),
        sub("Payments ledger", "/payments", ["admin", "accounts"]),
        sub("Record payment", "/payments/record", ["admin", "accounts", "campaign_manager"], { when: nonCmOrSenior }),
        sub("Needs docs", "/payments/needs-docs", ["admin", "accounts"]),
        sub("My payment entries", "/payments/my-entries", ["campaign_manager"], { when: isSeniorCM }),
        sub("Additional services", "/billing/additional-services", ["admin", "accounts", "campaign_manager"]),
        sub("Payment links", "/billing/payment-links", ["admin", "accounts", "coordination", "campaign_manager"]),
        // Growth 4. Staff only.
        sub("Low balance", "/money/low-balance", ["admin", "accounts", "coordination", "campaign_manager"]),
        sub("Funding", "/hub/funding", ["admin", "campaign_manager", "accounts"], { badge: n(fundRequestsBadge()) }),
        sub("Online payments", "/billing/online-payments", ["admin", "accounts"]),
        sub("Bank details", "/billing/bank-details", ["admin", "accounts"]),
      ]),
      section("Team", D.team, [
        sub("Campaign managers", "/hub/team-managers", ["admin", "coordination", "accounts", "campaign_manager"]),
        sub("Sales team", "/hub/sales-team", ["admin"]),
        sub("My sales team", "/leads/sales-team", ["client"]),
        sub("Meet your team", "/my-team", ["client"]),
        sub("Activity log", "/activity", AC),
      ]),
      section("Setup", D.setup, [
        sub("Rates & CPL promises", "/hub/rates", ACC),
        sub("Names", "/hub/names", ACC),
        sub("Pre-RERA settings", "/pre-rera-settings", ["admin"]),
        sub("System health", "/control/health", [...ALL_STAFF, "client"], { when: isSuperuser }),
        sub("Data console", "/control/data", [...ALL_STAFF, "client"], { when: isSuperuser }),
        sub("Audit log", "/control/audit", [...ALL_STAFF, "client"], { when: isSuperuser }),
      ]),
      {
        name: "Knowledge base",
        roles: [...ALL_STAFF, "client", "client_staff"],
        icon: () => <Icon d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.747 0-3.332.477-4.5 1.253" />,
        path: "/help",
        when: hasKnowledgeBase,
      },
      {
        name: isLoggedIn() ? "Logout" : "Login",
        roles: [...ALL_STAFF, "client", "client_staff"],
        icon: () => <Icon d={D.logout} />,
        path: isLoggedIn() ? null : "/login",
        action: isLoggedIn() ? handleLogout : null,
      },
    ].filter(
      // `roles` is the coarse gate; `when` is the second axis (CM tier,
      // superuser, "has at least one visible row").
      (item) =>
        item.roles.includes(userRole()) && (item.when ? item.when() : true),
    ),
  );

  // Keep the submenu group that owns the active route expanded — including on a
  // fresh page load / refresh, where openMenu() would otherwise reset to null
  // and collapse the group even though we're still on one of its sub-pages.
  // Runs on mount and whenever the route changes.
  //
  // The mirror case: landing on a TOP-LEVEL page (a row with no subMenus, e.g.
  // "CPL Rules & Alerts") collapses whatever group was open, so an expanded
  // group never sits open next to an active row it doesn't own. Only an exact
  // top-level path match closes it — drill-down routes (/project/:id,
  // /campaign/:id, /ad-accounts/:id, /client-workspace/:nomenId) match neither
  // branch and leave the remembered group alone, which is the whole reason
  // openMenu is persisted. A user manually collapsing a group while staying on
  // the same page (no pathname change) is likewise untouched.
  createEffect(() => {
    const path = location.pathname;
    const items = menuItems();
    const parent = items.find((item) =>
      item.subMenus?.some((sub) => sub.path === path),
    );
    if (parent) {
      setOpenMenu(parent.name);
      return;
    }
    if (items.some((item) => !item.subMenus && item.path === path)) {
      setOpenMenu(null);
    }
  });

  return (
    <>
      {/* Mobile Overlay */}
      <Show when={isMobileOpen()}>
        <div
          class="fixed inset-0 bg-black bg-opacity-50 z-40 lg:hidden transition-opacity"
          onClick={closeMobileSidebar}
        />
      </Show>

      {/* Sidebar: META 3.0 design (5 Dec 2026 mockup): dark navy rail, Inter,
          crimson-to-orange gradient on the active row, sections that fold open. */}
      <aside
        class={`fixed overflow-hidden flex flex-col top-0 left-0 h-full z-50 transition-all duration-300
          bg-[#0f1424] text-[#c9cee0] shadow-[0_20px_40px_-24px_rgba(0,0,0,.55)] dark:border-r dark:border-white/[.06] ${
            isCollapsed() ? "w-20" : "w-64"
          } ${isMobileOpen() ? "translate-x-0" : "-translate-x-full"} lg:translate-x-0`}
      >
        {/* Brand: the AAJneeti logo with a light "3.0" (Alok's design, 16 Dec 2026; files in public/brand/).
            The rail is dark navy in both themes, so the on-dark file is the one shown. Collapsed: the small tile. */}
        <A
          href="/dashboard"
          onClick={handleLogoClick}
          class={`flex-shrink-0 flex items-center px-4 pt-5 pb-4 mx-2 border-b border-white/[.08] ${
            isCollapsed() ? "justify-center" : ""
          }`}
        >
          <Show
            when={!isCollapsed()}
            fallback={
              <span class="w-9 h-9 flex-none rounded-[10px] bg-gradient-to-br from-brand-crimson to-brand-crimson-dark grid place-items-center text-white font-extrabold text-[15px] shadow-[0_6px_14px_-6px_rgba(153,0,16,.7)]">
                A
              </span>
            }
          >
            <img src="/brand/aajneeti-3.0-on-dark.svg" alt="AAJneeti 3.0" style="height:56px;width:auto" class="block" />
          </Show>
        </A>

        {/* Navigation */}
        <nav class="sidebar-scroll px-2.5 py-3 space-y-0.5 flex-1 min-h-0 overflow-y-auto">
          <For each={menuItems()}>
            {(item) => (
              <Show
                when={item.subMenus}
                fallback={
                  <A
                    href={item.path ?? "#"}
                    onClick={item.action ?? undefined}
                    title={isCollapsed() ? item.name : undefined}
                    class={`${NAV_BASE} ${isCollapsed() ? "justify-center" : ""} ${
                      isActive(item.path) ? NAV_ACTIVE : NAV_INACTIVE
                    }`}
                  >
                    <span class="relative flex-shrink-0 opacity-90">
                      {item.icon()}
                      <Show when={isCollapsed() && item.badge}>
                        <span class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-brand-crimson-light ring-2 ring-brand-navy" />
                      </Show>
                    </span>
                    <Show when={!isCollapsed()}>
                      <span class="flex-1 text-[15px] font-semibold">{item.name}</span>
                      <Show when={item.badge}>
                        <span class={`ml-auto rounded-full px-2 text-[12px] font-bold leading-5 ${isActive(item.path) ? "bg-white text-[#990010]" : "bg-[#990010] text-white"}`}>
                          {item.badge}
                        </span>
                      </Show>
                    </Show>
                  </A>
                }
              >
                <div>
                  <button
                    title={isCollapsed() ? item.name : undefined}
                    class={`group w-full flex items-center gap-2.5 px-2.5 min-h-[44px] rounded-[10px] text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson-light ${
                      openMenu() === item.name ? "text-white" : "text-[#e6e8f2] hover:bg-white/[.05]"
                    } ${isCollapsed() ? "justify-center" : ""}`}
                    onClick={() => setOpenMenu(openMenu() === item.name ? null : item.name)}
                  >
                    <span class="relative flex-shrink-0 opacity-85">
                      {item.icon()}
                      <Show when={openMenu() !== item.name && subBadge(item)}>
                        <span class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-brand-crimson-light ring-2 ring-brand-navy" />
                      </Show>
                    </span>
                    <Show when={!isCollapsed()}>
                      <span class="flex-1 text-[15px] font-semibold">{item.name}</span>
                      <svg
                        class="w-4 h-4 opacity-60 transition-transform duration-200"
                        style={{ transform: openMenu() === item.name ? "rotate(90deg)" : "none" }}
                        viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                        stroke-linecap="round" stroke-linejoin="round"
                      >
                        <path d="M9 6l6 6-6 6" />
                      </svg>
                    </Show>
                  </button>

                  <AnimatedCollapse open={openMenu() === item.name}>
                    <div class={`pt-0.5 pb-1.5 space-y-0.5 ${isCollapsed() ? "" : "pl-7"}`}>
                      <For
                        each={item.subMenus.filter(
                          (sub) =>
                            (!sub.roles || sub.roles.includes(userRole())) &&
                            (sub.when ? sub.when() : true),
                        )}
                      >
                        {(sub) => (
                          <A
                            href={sub.path}
                            title={isCollapsed() ? sub.name : undefined}
                            class={`relative flex items-center gap-2 rounded-[9px] min-h-[38px] text-[14.5px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand-crimson-light ${
                              isCollapsed() ? "justify-center px-0" : "px-3"
                            } ${
                              isActive(sub.path)
                                ? "bg-brand-crimson text-white font-semibold shadow-[0_8px_18px_-10px_rgba(153,0,16,.8)]"
                                : "text-[#c9cee0] hover:bg-white/[.05] hover:text-white"
                            }`}
                          >
                            <Show when={isCollapsed()}>
                              <span class="relative">
                                {sub.icon?.()}
                                <Show when={sub.badge}>
                                  <span class="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-brand-crimson-light ring-2 ring-brand-navy" />
                                </Show>
                              </span>
                            </Show>
                            <Show when={!isCollapsed()}>
                              <span class="flex-1">{sub.name}</span>
                              <Show when={sub.badge}>
                                <span class={`ml-auto rounded-full px-2 text-[12px] font-bold leading-5 ${isActive(sub.path) ? "bg-white text-[#990010]" : "bg-[#990010] text-white"}`}>
                                  {sub.badge}
                                </span>
                              </Show>
                            </Show>
                          </A>
                        )}
                      </For>
                    </div>
                  </AnimatedCollapse>
                </div>
              </Show>
            )}
          </For>
        </nav>

        {/* Footer */}
        <div class={`flex-shrink-0 mx-2 px-3 py-3 border-t border-white/[.08] ${isCollapsed() ? "text-center" : ""}`}>
          <Show when={!isCollapsed()}>
            <p class="text-[12px] text-[#8f96ad] leading-relaxed">Aajneeti Connect Ltd. © 2026</p>
          </Show>
        </div>
      </aside>
    </>
  );
}
