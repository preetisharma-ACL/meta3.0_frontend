import { Router, Route, Navigate } from "@solidjs/router";
import { ThemeProvider } from "./context/ThemeContext";
import { SidebarProvider } from "./context/SidebarContext";
import { useSidebar } from "./context/SidebarContext";
import { useNavigate, useSearchParams } from "@solidjs/router";
import { onMount, onCleanup, Show } from "solid-js";
import Sidebar from "./components/Sidebar";
import Header from "./components/Header";
import CMBanner from "./components/CMBanner";
import SuspendedAccountsBanner from "./components/SuspendedAccountsBanner";
import MainDashboard from "./pages/ClientDashboard";
import Billing from "./pages/Billing";
import ClientDelivery from "./pages/Client-Delivery";
import Settings from "./pages/Settings";
import Notifications from "./pages/Alert";
import ProjectDetails from "./pages/ProjectDetails";
import CampaignDetails from "./pages/CampaignDetails";
import Activity from "./pages/Activity";
import Login from "./pages/login/LoginForm";
import ProtectedRoute from "./routes/ProtectedRoute";
import LeadsPage from "./pages/LeadPerformance";
import FollowUp from "./pages/FollowUp";
import DailyReports from "./pages/DailyReports";
import MyTeam from "./pages/MyTeam";
import Clients from "./pages/admin/client/Clients";
import ImpersonationBanner from "./pages/admin/component/ImpersonationBanner";
import ProjectDisplayConfig from "./pages/admin/client/ProjectDisplayConfig";
import ClientNomen from "./pages/admin/client/ClientNomen";
import EditClients from "./pages/admin/client/EditClients";
import ClientStatusBoard from "./pages/clients/ClientStatusBoard";
import ValueTierBoard from "./pages/clients/ValueTierBoard";
import CommandBoard from "./pages/command/CommandBoard";
import DeadClients from "./pages/clients/DeadClients";
import DriveAdmin from "./pages/drive/DriveAdmin";
import HomeBrief from "./pages/home/HomeBrief";
import HomeBoard from "./pages/home/HomeBoard.jsx";
import ProjectLedger from "./pages/performance/ProjectLedger";
import LeadCheck from "./pages/leads/LeadCheck";
import withFallback from "./components/common/withFallback";
import { fetchHomeBrief } from "./services/home";
import NomenIssues from "./pages/nomen/NomenIssues";
import { NOMEN_ISSUE_ROLES } from "./services/nomenIssues";
import GateRoute from "./utils/GateRoute";
import NoticeToast from "./components/common/NoticeToast";
import { canSeeCampaignAnalysis } from "./stores/currentUser";
import { SuperuserRoute } from "./pages/control/ControlUI";
import ControlModels from "./pages/control/ControlModels";
import ControlChangeList from "./pages/control/ControlChangeList";
import ControlRecord from "./pages/control/ControlRecord";
import ControlAudit from "./pages/control/ControlAudit";
import ControlHealth from "./pages/control/ControlHealth";
import CplPromiseBackfill from "./pages/admin/client/CplPromiseBackfill";
import Campaigns from "./pages/admin/campaigns/Campaigns";
import CampaignsOverview from "./pages/admin/campaigns/CampaignsOverview";
import CreativeScorecard from "./pages/admin/campaigns/CreativeScorecard";
import CampaignDrilldown from "./pages/admin/campaigns/CampaignDrilldown";
import AudienceLibrary from "./pages/audiences/AudienceLibrary";
import AudiencePage from "./pages/audiences/AudiencePage";
import NewAudience from "./pages/audiences/NewAudience";
import AdAccounts from "./pages/admin/client/AdAccounts";
import AdAccountClients from "./pages/admin/client/AdAccountClients";
import AdAccountCampaigns from "./pages/admin/client/AdAccountCampaigns";
import FeededLeads from "./pages/admin/leads/FeededLeads";
import ManualBatches from "./pages/admin/leads/FeededLeads";
import Projects from "./pages/admin/projects/Projects";
import AdminRoute from "./utils/AdminRoute";
import SalesDashboard from "./pages/sales/SalesDashboard";
import SalesClients from "./pages/sales/SalesClients";
import SalesManagers from "./pages/admin/sales/SalesManagers";
import SalesLeaderboard from "./pages/admin/sales/SalesLeaderboard";
import CMDailyReport from "./pages/CMDailyReport";
import AccountFunding from "./pages/funding/AccountFunding";
import FundsAdded from "./pages/funding/FundsAdded";
import SpendSegregation from "./pages/spend/SpendSegregation";
import AllowedBudget from "./pages/budget/AllowedBudget";
import BudgetGuard from "./pages/budget/BudgetGuard";
import ManagerPerformance from "./pages/performance/ManagerPerformance";
import AdminCampaignManagers from "./pages/admin/cm/AdminCampaignManagers";
import CampaignManagerClients from "./pages/admin/cm/CampaignManagerClients";
import BulkCampaignOperations from "./pages/admin/cm/BulkCampaignOperations";
import CmProfiles from "./pages/cmProfiles/CmProfiles";
import AccountMonitor from "./pages/monitor/AccountMonitor";
import MyWork from "./pages/worklog/MyWork";
import MyWorkTasks from "./pages/worklog/MyWorkTasks.jsx";
import KnowledgeBase from "./pages/help/KnowledgeBase.jsx";
import KbFallbackChip from "./components/kb/KbFallbackChip";
import ClientWorkspace from "./pages/worklog/ClientWorkspace";
import CplRules from "./pages/cpl/CplRules";
import LeadReplacements from "./pages/leads/LeadReplacements";
import LeadDisqualifications from "./pages/leads/LeadDisqualifications";
import ClientBilling from "./pages/billing/ClientBilling";
import AdditionalServices from "./pages/billing/AdditionalServices";
import PaymentLinks from "./pages/billing/PaymentLinks";
import BankTransfers from "./pages/billing/BankTransfers";
import OnlinePaymentsReport from "./pages/billing/OnlinePaymentsReport";
import BankDetailsSettings from "./pages/billing/BankDetailsSettings";
import PaymentResult from "./pages/billing/PaymentResult";
import PaymentLinkPay from "./pages/billing/PaymentLinkPay";
import OnboardingWizard from "./pages/onboarding/OnboardingWizard";
import Assignments from "./pages/assignments/Assignments";
import PaymentsList from "./pages/payments/PaymentsList";
import RecordPayment from "./pages/payments/RecordPayment";
import NeedsDocs from "./pages/payments/NeedsDocs";
import MyPaymentEntries from "./pages/payments/MyPaymentEntries";
import PaymentsRoute from "./utils/PaymentsRoute";
import AlertsPanel from "./components/AlertsPanel";
import ReportingIntro from "./pages/landing/ReportingIntro";
import CreativeLibrary from "./pages/creatives/CreativeLibrary";
import CreativeRanking from "./pages/creatives/CreativeRanking";
import CreativeDetail from "./pages/creatives/CreativeDetail";
import UntaggedAds from "./pages/creatives/UntaggedAds";
import { CREATIVE_READ_ROLES, UNTAGGED_ROLES } from "./services/creatives";
import ProposalsList from "./pages/proposals/ProposalsList";
import ProposalBuilder from "./pages/proposals/ProposalBuilder";
import ProposalLibrary from "./pages/proposals/ProposalLibrary";
import { PROPOSAL_ROLES, LIBRARY_ROLES } from "./services/proposals";
import { loadCurrentUser, canHaveAlerts } from "./stores/currentUser";
import CrmLeadsPage from "./pages/crm/LeadsPage";
import FollowUpsPage from "./pages/crm/FollowUpsPage";
import MyCallsPage from "./pages/crm/MyCallsPage";
import SalesTeamPage from "./pages/crm/SalesTeamPage";
import LeadQualityPage from "./pages/crm/LeadQualityPage";
import SpeedToLeadPage from "./pages/crm/SpeedToLeadPage";
import SiteVisitsPage from "./pages/crm/SiteVisitsPage";
import MessagesPage from "./pages/automation/MessagesPage";
import WeeklyReportPage from "./pages/growth/WeeklyReportPage";
import ClientHealthPage from "./pages/clients/ClientHealthPage";
import LowBalancePage from "./pages/billing/LowBalancePage";
import LeadsGatePage from "./pages/crm/LeadsGatePage";
import LeadDownloadsPage from "./pages/crm/LeadDownloadsPage";
import ClientCrmSetupPage from "./pages/crm/ClientCrmSetupPage";
import LeadFeedbackPage from "./pages/crm/LeadFeedbackPage";
import BrokerListPage from "./pages/crm/BrokerListPage";
import LaunchPage from "./pages/launch/LaunchPage";
import IdealCplSetup from "./pages/automation/IdealCplSetup";
import MarkRera from "./pages/prerera/MarkRera";
import PreReraSettings from "./pages/prerera/PreReraSettings";
import ChatPage from "./pages/chat/ChatPage";
import GuidancePage from "./pages/chat/GuidancePage";
import AiCostsPage from "./pages/chat/AiCostsPage";
import {
  InboxApprovals, InboxAlerts, LeadFixesHub, CreativesHub, AdAccountsHub, CampaignsHub, ProposalsHub,
  ClientsHub, FundingHub, FundRequestsRedirect, TeamManagersHub, SalesTeamHub, RatesHub, NamesHub, AutomationHub,
} from "./pages/hub/Hubs";

// Staff Home is the Morning brief (Step 2e, Dec 2026). The server decides
// whether it is on: GET /home/brief/ answering 404 (HOME_BRIEF_ENABLED=False, or
// not deployed yet) shows the old Home for the rest of the session. ProjectLedger
// IS the old Home, role by role (admin ledger, CM dashboard, coordination queue,
// payments ledger), and stays reachable at Performance ▸ Project ledger.
const STAFF_HOME_ROLES = new Set(["admin", "campaign_manager", "coordination", "accounts"]);
// Two layouts read the same answer: the Section board (Batch 3 item 1, the
// default) when the server says layout "board", else the Morning brief
// (HOME_LAYOUT=brief brings it back exactly as it was).
const HomeLayout = (props) => (props.initial?.layout === "board" ? <HomeBoard {...props} /> : <HomeBrief {...props} />);
const StaffHome = withFallback(HomeLayout, ProjectLedger, () => fetchHomeBrief(), "home-brief");

// The home route ("/") branches on role: staff get the Morning brief (old Home
// behind it), everyone else keeps the existing client dashboard. Role is read
// from the auth blob the login flow already stores, so this resolves synchronously.
function RoleHome() {
  const role = (() => {
    try {
      return JSON.parse(localStorage.getItem("auth") || "{}")?.role;
    } catch {
      return null;
    }
  })();
  // Client sales staff only ever work leads: their home is the lead list.
  if (role === "client_staff") return <Navigate href="/leads/all" />;
  if (STAFF_HOME_ROLES.has(role)) return <StaffHome />;
  if (role === "sales") return <SalesDashboard />;
  // The creative desk is 403ed everywhere but /creatives/, so its home IS the
  // library. Redirect rather than render so the sidebar row lights up.
  if (role === "creative") return <Navigate href="/creatives" />;
  return <MainDashboard />;
}

// /setup?account=<id> → Meta ad accounts with that account searched;
// /setup?page=<id> → LeadsGate ▸ Lead intake, where the Pages are. Plain /setup
// opens the ad accounts list.
function SetupEntry() {
  const [sp] = useSearchParams();
  if (sp.page) return <Navigate href={`/leads/intake?section=intake&page=${encodeURIComponent(sp.page)}`} />;
  const account = sp.account ? `&account=${encodeURIComponent(sp.account)}` : "";
  return <Navigate href={`/hub/ad-accounts?section=accounts${account}`} />;
}

// /leads → /leads/all, keeping the query. filter=hot_waiting opens Not called.
function LeadsEntry() {
  const [sp] = useSearchParams();
  const q = new URLSearchParams();
  Object.entries(sp).forEach(([k, v]) => {
    if (v != null && v !== "") q.set(k, v);
  });
  if (sp.filter === "hot_waiting" && !sp.tab) q.set("tab", "not_called");
  const s = q.toString();
  return <Navigate href={`/leads/all${s ? `?${s}` : ""}`} />;
}

//  Layout is a named component — SolidJS reuses the SAME instance across all
//    child route navigations, so Header and Sidebar mount exactly ONCE
function Layout(props) {
  const { isCollapsed } = useSidebar();

  return (
    <div class="min-h-screen bg-gray-50 dark:bg-gray-900">
      <ImpersonationBanner />
      <Sidebar />
      <div
        class={`transition-all duration-300 ${isCollapsed() ? "lg:ml-20" : "lg:ml-64"}`}
      >
        <Header />
        <CMBanner />
        <Show when={canHaveAlerts()}>
          <SuspendedAccountsBanner />
        </Show>
        <main class="relative min-h-[calc(100vh-4rem)]">
          <KbFallbackChip />
          {props.children}
        </main>
        <NoticeToast />
      </div>
    </div>
  );
}

//  Root is a proper component — onMount is valid here
//    It catches softLogout() events from api.js without a hard page reload
function Root(props) {
  const navigate = useNavigate();

  onMount(() => {
    const handleLogout = (e) => {
      console.warn("[App] Auth logout event:", e.detail?.reason);
      navigate("/login", { replace: true });
    };

    window.addEventListener("auth-logout", handleLogout);
    onCleanup(() => window.removeEventListener("auth-logout", handleLogout));
  });

  return (
    <>
      {/* Tricolour backdrop for every route. Mounted HERE rather than in Layout
          so it also covers /login and the public intro, which render outside
          it. Purely decorative; see components/common/TricolourWash. */}
      {/* META 3.0 design: plain #f3f4f8 page, no tricolour wash (Dec 2026). */}
      {props.children}
    </>
  );
}

//  ProtectedLayout combines auth guard + layout in one reusable component
//    so routes stay clean and Layout is never re-instantiated
function ProtectedLayout(props) {
  // Fetch the logged-in user's identity (role + cm_profile.tier) once per
  // authenticated session. The CM UI gates on this.
  onMount(() => {
    loadCurrentUser();
  });

  return (
    <ProtectedRoute>
      <Layout>{props.children}</Layout>
    </ProtectedRoute>
  );
}

function App() {
  return (
    <ThemeProvider>
      <SidebarProvider>
        <Router root={Root}>
          {/* Public routes — no layout, no auth guard.
              "/" is the marketing intro for reports.aajneeti.social; its CTAs
              link to /login, and the app itself now lives at /dashboard. The
              ProtectedLayout branch below deliberately has NO index child, so
              "/" only ever matches this route. */}
          <Route path="/login" component={Login} />
          <Route path="/" component={ReportingIntro} />

          {/* ── HDFC online payments: the two PUBLIC pages ─────────────────
              Both sit out here on purpose, outside ProtectedRoute AND outside
              Layout. The person reading either one may hold nothing but a
              WhatsApp message: a payment link has no login behind it, and the
              gateway returns the browser to /payment-result with the link token
              in `t` rather than a session.

              /payment-result WITHOUT a `t` does need a login, and the page
              itself sends that caller to /login?next=<this url> so they come
              back to the same receipt. Guarding the ROUTE instead would bounce
              every link holder to a login screen they have no account for.

              A static first segment outranks a dynamic one in the router's
              scoring, so "/payment-result" always wins over the
              "/:client-nomen-name" client route inside the protected branch
              below. "/pay/:token" is two segments and never competes with it. */}
          <Route path="/payment-result" component={PaymentResult} />
          <Route path="/pay/:token" component={PaymentLinkPay} />

          {/*  All protected routes share ONE Layout instance via nesting.
               Header and Sidebar mount once and never remount on navigation. */}
          <Route path="/" component={ProtectedLayout}>
            {/* The app home. Static segments outrank dynamic ones in the
                router's scoring, so this always wins over the
                "/:client-nomen-name" client route further down. */}
            <Route path="/dashboard" component={RoleHome} />
            {/* Performance ▸ Project ledger: the old Home, kept whole (Step 2e). */}
            <Route
              path="/performance/ledger"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "coordination", "accounts"]}>
                  <ProjectLedger />
                </AdminRoute>
              )}
            />
            {/* Leads ▸ Lead check: Meta's lead count vs the CRM, per client (Step 2e). */}
            <Route
              path="/leads/lead-check"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager"]}>
                  <LeadCheck />
                </AdminRoute>
              )}
            />
            {/* /setup is where Home's "Open ›" / "Fix ›" links point for an ad account
                or a Page (Step 2e contract §5). There is no Setup page of its own: an
                account lives on Meta ad accounts, a Page on LeadsGate ▸ Lead intake. */}
            <Route path="/setup" component={SetupEntry} />
            {/* The two old alerts addresses, this one and /notifications (the bell's
                "View all"). Not for sales or creative: GET /alerts/ refuses them. It
                refuses client_staff too, whose screens are left as they were. */}
            <Route
              path="/cm-alerts"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "coordination", "accounts", "client", "client_staff"]}>
                  <AlertsPanel />
                </AdminRoute>
              )}
            />
            {/* ── Menu redesign + CRM + Automation (Dec 2026). Old URLs below still work. ── */}
            <Route
              path="/inbox/approvals"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "accounts", "coordination"]}>
                  <InboxApprovals />
                </AdminRoute>
              )}
            />
            <Route
              path="/inbox/alerts"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "coordination", "accounts", "client"]}>
                  <InboxAlerts />
                </AdminRoute>
              )}
            />
            <Route
              path="/leads/all"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager", "client", "client_staff"]}>
                  <CrmLeadsPage />
                </AdminRoute>
              )}
            />
            <Route
              path="/leads/follow-ups"
              component={() => (
                <AdminRoute roles={["client", "client_staff"]}>
                  <FollowUpsPage />
                </AdminRoute>
              )}
            />
            <Route
              path="/leads/my-calls"
              component={() => (
                <AdminRoute roles={["client", "client_staff"]}>
                  <MyCallsPage />
                </AdminRoute>
              )}
            />
            <Route
              path="/leads/sales-team"
              component={() => (
                <AdminRoute roles={["client"]}>
                  <SalesTeamPage />
                </AdminRoute>
              )}
            />
            <Route
              path="/leads/quality"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager"]}>
                  <LeadQualityPage />
                </AdminRoute>
              )}
            />
            {/* Growth 3. Speed to lead: staff and the client admin (never a client's salesperson).
                The old Speed to call address opens the same page, so saved links keep working. */}
            <Route
              path="/leads/speed-to-lead"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager", "client"]}>
                  <SpeedToLeadPage />
                </AdminRoute>
              )}
            />
            <Route
              path="/leads/speed-to-call"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager", "client"]}>
                  <SpeedToLeadPage />
                </AdminRoute>
              )}
            />
            {/* Growth 3. Site visits: staff read; the client admin and the client's salespeople
                (their own visits only, the server decides) work them. */}
            <Route
              path="/leads/site-visits"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager", "client", "client_staff"]}>
                  <SiteVisitsPage />
                </AdminRoute>
              )}
            />
            <Route
              path="/leads/downloads"
              component={() => (
                <AdminRoute roles={["admin", "client"]}>
                  <LeadDownloadsPage />
                </AdminRoute>
              )}
            />
            <Route
              path="/leads/intake"
              component={() => (
                <AdminRoute roles={["admin"]}>
                  <LeadsGatePage />
                </AdminRoute>
              )}
            />
            <Route
              path="/leads/client-crm"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager", "client"]}>
                  <ClientCrmSetupPage />
                </AdminRoute>
              )}
            />
            <Route
              path="/leads/feedback-upload"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager", "client"]}>
                  <LeadFeedbackPage />
                </AdminRoute>
              )}
            />
            <Route
              path="/leads/brokers"
              component={() => (
                <AdminRoute roles={["admin"]}>
                  <BrokerListPage />
                </AdminRoute>
              )}
            />
            <Route
              path="/leads/fixes"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager"]}>
                  <LeadFixesHub />
                </AdminRoute>
              )}
            />
            <Route
              path="/automation/ideal-cpl"
              component={() => (
                // Role is only half the gate: the CMs the server lists in CPL_SETUP_USERS are
                // campaign_manager too, and the endpoints 403 anyone it does not allow.
                <AdminRoute roles={["admin", "coordination", "campaign_manager"]}>
                  <IdealCplSetup />
                </AdminRoute>
              )}
            />
            {/* Pre-RERA. The three roles the server lets mark a project's RERA status; the
                settings are admin only. Clients, sales and creative see neither. */}
            <Route
              path="/rera-status"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager"]}>
                  <MarkRera />
                </AdminRoute>
              )}
            />
            <Route
              path="/pre-rera-settings"
              component={() => (
                <AdminRoute roles={["admin"]}>
                  <PreReraSettings />
                </AdminRoute>
              )}
            />
            {/* Coordination and accounts come in for the Budget control tab only
                (Step 2g); the hub shows them nothing else. */}
            <Route
              path="/automation"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "coordination", "accounts"]}>
                  <AutomationHub />
                </AdminRoute>
              )}
            />
            <Route
              path="/campaigns/launch"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "coordination"]}>
                  <LaunchPage />
                </AdminRoute>
              )}
            />
            {/* Growth 2: which creative, hook and format brings the cheapest qualified lead.
                AAJneeti staff only (spend is on it): never a client or a client's sales login. */}
            <Route
              path="/campaigns/creative-scorecard"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "coordination"]}>
                  <CreativeScorecard />
                </AdminRoute>
              )}
            />
            {/* Audience tracking (24 Dec 2026). Staff only, as the server (apps/audiences/access.py). Each page also
                asks the server whether the feature is on, and is shut while it is not. */}
            <Route
              path="/campaigns/audiences"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "coordination"]}>
                  <AudienceLibrary />
                </AdminRoute>
              )}
            />
            <Route
              path="/campaigns/audiences/new"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "coordination"]}>
                  <NewAudience />
                </AdminRoute>
              )}
            />
            <Route
              path="/campaigns/audiences/:code"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "coordination"]}>
                  <AudiencePage />
                </AdminRoute>
              )}
            />
            {/* Campaign chat. Role is only half the gate: each page also asks /auth/me whether the
                server has the chat switched on, and the endpoints answer 404 while it is off. */}
            <Route
              path="/campaigns/chat"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager"]}>
                  <ChatPage />
                </AdminRoute>
              )}
            />
            {/* Growth 3. Every message the system sent or would have sent. Admin only. */}
            <Route
              path="/automation/messages"
              component={() => (
                <AdminRoute roles={["admin"]}>
                  <MessagesPage />
                </AdminRoute>
              )}
            />
            {/* Growth 4. Weekly report: the client admin reads its own, staff preview it (never
                client staff). Client health: internal, admins and account managers (the server
                also limits a manager to their own clients). Low balance: staff only. */}
            <Route
              path="/reports/weekly"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager", "client"]}>
                  <WeeklyReportPage />
                </AdminRoute>
              )}
            />
            <Route
              path="/clients/health"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager"]}>
                  <ClientHealthPage />
                </AdminRoute>
              )}
            />
            <Route
              path="/money/low-balance"
              component={() => (
                <AdminRoute roles={["admin", "accounts", "coordination", "campaign_manager"]}>
                  <LowBalancePage />
                </AdminRoute>
              )}
            />
            <Route
              path="/automation/guidance"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager"]}>
                  <GuidancePage />
                </AdminRoute>
              )}
            />
            <Route
              path="/automation/ai-costs"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager"]}>
                  <AiCostsPage />
                </AdminRoute>
              )}
            />
            <Route
              path="/hub/campaigns"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager"]}>
                  <CampaignsHub />
                </AdminRoute>
              )}
            />
            <Route
              path="/hub/creatives"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "coordination", "creative"]}>
                  <CreativesHub />
                </AdminRoute>
              )}
            />
            <Route
              path="/hub/ad-accounts"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "accounts"]}>
                  <AdAccountsHub />
                </AdminRoute>
              )}
            />
            <Route
              path="/hub/clients"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager"]}>
                  <ClientsHub />
                </AdminRoute>
              )}
            />
            <Route
              path="/hub/funding"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "accounts", "coordination", "client"]}>
                  <FundingHub />
                </AdminRoute>
              )}
            />
            <Route
              path="/hub/proposals"
              component={() => (
                <AdminRoute roles={["admin", "sales"]}>
                  <ProposalsHub />
                </AdminRoute>
              )}
            />
            <Route
              path="/hub/team-managers"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "accounts", "campaign_manager"]}>
                  <TeamManagersHub />
                </AdminRoute>
              )}
            />
            <Route
              path="/hub/sales-team"
              component={() => (
                <AdminRoute roles={["admin"]}>
                  <SalesTeamHub />
                </AdminRoute>
              )}
            />
            <Route
              path="/hub/rates"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager"]}>
                  <RatesHub />
                </AdminRoute>
              )}
            />
            <Route
              path="/hub/names"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager"]}>
                  <NamesHub />
                </AdminRoute>
              )}
            />
            {/* CM daily report — page-gated to campaign managers; the backend
                scopes clients to the CM's own assigned accounts. */}
            <Route
              path="/cm-daily-report"
              component={() => (
                <AdminRoute roles={["campaign_manager", "admin"]}>
                  <CMDailyReport />
                </AdminRoute>
              )}
            />
            <Route path="/account-funding" component={AccountFunding} />
            <Route path="/funds-added" component={FundsAdded} />
            {/* Fund requests live at Inbox ▸ Approvals now. This address only
                forwards, for the roles that screen is for. */}
            <Route
              path="/fund-requests"
              component={() => (
                <AdminRoute
                  roles={["admin", "accounts", "campaign_manager"]}
                >
                  <FundRequestsRedirect />
                </AdminRoute>
              )}
            />
            <Route path="/spend-segregation" component={SpendSegregation} />
            <Route path="/allowed-budget" component={AllowedBudget} />
            {/* Budget Guard approval queue — ADMIN ONLY, and deliberately not
                widened to the roles that can otherwise write campaigns. This is
                the screen that puts a campaign the guard stopped back on air at
                its original daily budget; the endpoints 403 every other role. */}
            <Route
              path="/budget-guard"
              component={() => (
                <AdminRoute roles={["admin"]}>
                  <BudgetGuard />
                </AdminRoute>
              )}
            />
            <Route path="/manager-performance" component={ManagerPerformance} />
            <Route
              path="/campaign-managers"
              component={() => (
                <AdminRoute>
                  <AdminCampaignManagers />
                </AdminRoute>
              )}
            />
            <Route
              path="/campaign-manager-clients"
              component={() => (
                <AdminRoute>
                  <CampaignManagerClients />
                </AdminRoute>
              )}
            />
            {/* CM profiles — tier (what a manager may do) and team lead (whose
                dashboard their clients appear on). The route is the API's READ
                set, which is wider than the write set on purpose: accounts and
                campaign managers can look up why a client is or isn't in their
                view, and the page hides every control behind
                canWriteCmProfiles() so they are never handed a button that
                403s. */}
            <Route
              path="/cm-profiles"
              component={() => (
                <AdminRoute
                  roles={["admin", "coordination", "accounts", "campaign_manager"]}
                >
                  <CmProfiles />
                </AdminRoute>
              )}
            />
            {/* Admin roster of sales managers + their clients/payments. */}
            <Route
              path="/sales-managers"
              component={() => (
                <AdminRoute roles={["admin"]}>
                  <SalesManagers />
                </AdminRoute>
              )}
            />
            {/* Admin sales-manager leaderboard (billed vs collected). */}
            <Route
              path="/sales-leaderboard"
              component={() => (
                <AdminRoute roles={["admin"]}>
                  <SalesLeaderboard />
                </AdminRoute>
              )}
            />
            {/* Bulk campaign ops — route-gated to write-capable roles; the page
                further gates Tier-2 CMs out via canWriteCampaigns(). "accounts"
                is deliberately absent: they run the payments desk and never
                write campaigns, so a direct URL redirects rather than rendering
                a page whose every control is disabled. */}
            <Route
              path="/bulk-campaign-operations"
              component={() => (
                <AdminRoute
                  roles={["admin", "campaign_manager"]}
                >
                  <BulkCampaignOperations />
                </AdminRoute>
              )}
            />
            {/* Sales manager pages — sales-gated the same way the home
                dashboard branches to SalesDashboard for role "sales". */}
            <Route
              path="/sales/clients"
              component={() => (
                <AdminRoute roles={["sales"]}>
                  <SalesClients />
                </AdminRoute>
              )}
            />
            {/* Client Payments — ONE payments-overview screen for every role
                that reads this ledger. It replaced three near-identical pages
                (this one, /sales/payments and /payment-billing) that all called
                GET /billing/admin/payments-overview/ and differed only in
                chrome. The roles list is wide because the BACKEND scopes the
                response per caller: sales get their onboarded clients, a CM
                gets their tier-aware visible clients, admin/coordination/
                accounts get everything. The two retired paths redirect here
                rather than 404 — bookmarks and old links are still in the wild. */}
            <Route
              path="/client-payments"
              component={() => (
                <AdminRoute
                  roles={[
                    "admin",
                    "coordination",
                    "accounts",
                    "campaign_manager",
                    "sales",
                  ]}
                >
                  <ClientBilling />
                </AdminRoute>
              )}
            />
            <Route
              path="/sales/payments"
              component={() => <Navigate href="/client-payments" />}
            />
            {/* Additional services — the non-ad charges (website development,
                SEO, …) that come off a client's MAIN balance. NOT the service
                charge, which is the 13%/15% on ad spend.

                Route-gated to admin, accounts and campaign managers.
                Coordination is out because the server refuses it on every call;
                sales are deliberately out (they onboard clients, they don't bill
                them) and a CLIENT must never reach it — they see the charge on
                their own billing page and never the notes or who recorded it.
                Campaign managers are in at ROLE level so a tier-2 CM gets the
                read-only list; the write controls inside gate again on
                canWriteAdditionalServices(), which is the same read-wide/write-narrow split as Project
                Display Config. The API 403s are the backstop underneath. */}
            <Route
              path="/billing/additional-services"
              component={() => (
                <AdminRoute
                  roles={[
                    "admin",
                    "accounts",
                    "campaign_manager",
                  ]}
                >
                  <AdditionalServices />
                </AdminRoute>
              )}
            />
            {/* Payment links — issue a credit card link for one client and watch
                what the bank sends back.

                Gated to the same four staff roles the spec names. Sales are out
                (they onboard clients, they don't collect from them) and a
                CLIENT must never reach it: they pay from their own Billing page
                and never see another client's links. The BACKEND restricts a CM
                to their own clients and 403s anything else, so this gate only
                decides whether the screen is offered; the page shows the API's
                own sentence when it refuses. */}
            <Route
              path="/billing/payment-links"
              component={() => (
                <AdminRoute
                  roles={[
                    "admin",
                    "accounts",
                    "coordination",
                    "campaign_manager",
                  ]}
                >
                  <PaymentLinks />
                </AdminRoute>
              )}
            />
            {/* Bank transfers a client reported, and the account details they
                are told to send money to.

                ADMIN + ACCOUNTS ONLY, a narrower gate than Payment Links above
                on purpose: verifying is the one action in this feature that
                CREDITS a balance with money nobody charged, and the details
                screen publishes the account real money gets sent to. A wrong
                IFSC here is unrecoverable, so coordination and campaign
                managers are out of both. The endpoints 403 them regardless. */}
            <Route
              path="/billing/bank-transfers"
              component={() => (
                <AdminRoute roles={["admin", "accounts"]}>
                  <BankTransfers />
                </AdminRoute>
              )}
            />
            <Route
              path="/billing/bank-details"
              component={() => (
                <AdminRoute roles={["admin", "accounts"]}>
                  <BankDetailsSettings />
                </AdminRoute>
              )}
            />
            {/* The gateway reconciliation report: every client's orders over a
                date range, to check against the HDFC settlement report. Admin +
                accounts, the same gate as the two screens above. The backend
                scopes a CM to their own clients if this is ever widened, so
                that would be a roles change here and nothing more. */}
            <Route
              path="/billing/online-payments"
              component={() => (
                <AdminRoute roles={["admin", "accounts"]}>
                  <OnlinePaymentsReport />
                </AdminRoute>
              )}
            />
            {/* ── Payments desk ────────────────────────────────────────────
                Accounts + admin get the ledger and the needs-docs queue;
                Record Payment is shared with tier-1 CMs; My Entries is
                tier-1-CM-only. PaymentsRoute gates on role AND tier (a tier-2
                CM is bounced even though their role matches), and waits for
                /auth/me rather than guessing a CM's tier. The API 403s stay
                the backstop underneath. */}
            <Route
              path="/payments"
              component={() => (
                <PaymentsRoute allow="accounts">
                  <PaymentsList />
                </PaymentsRoute>
              )}
            />
            <Route
              path="/payments/record"
              component={() => (
                <PaymentsRoute allow="record">
                  <RecordPayment />
                </PaymentsRoute>
              )}
            />
            <Route
              path="/payments/needs-docs"
              component={() => (
                <PaymentsRoute allow="accounts">
                  <NeedsDocs />
                </PaymentsRoute>
              )}
            />
            <Route
              path="/payments/my-entries"
              component={() => (
                <PaymentsRoute allow="cm">
                  <MyPaymentEntries />
                </PaymentsRoute>
              )}
            />
            {/* ── Creatives ────────────────────────────────────────────────
                Library, ranking and per-creative detail: admin, CMs (both
                tiers), coordination and the "creative" desk. Add/edit inside
                is admin, coordination and creative (canWriteCreatives). Untagged Ads is
                the internal audit and leaves the creative desk out. Static
                segments outrank "/creatives/:id". */}
            <Route
              path="/creatives"
              component={() => (
                <AdminRoute roles={CREATIVE_READ_ROLES}>
                  <CreativeLibrary />
                </AdminRoute>
              )}
            />
            <Route
              path="/creatives/ranking"
              component={() => (
                <AdminRoute roles={CREATIVE_READ_ROLES}>
                  <CreativeRanking />
                </AdminRoute>
              )}
            />
            <Route
              path="/creatives/untagged"
              component={() => (
                <AdminRoute roles={UNTAGGED_ROLES}>
                  <UntaggedAds />
                </AdminRoute>
              )}
            />
            <Route
              path="/creatives/:id"
              component={() => (
                <AdminRoute roles={CREATIVE_READ_ROLES}>
                  <CreativeDetail />
                </AdminRoute>
              )}
            />
            {/* ── Proposals ────────────────────────────────────────────────
                Sales (own) and admin (all); the library is admin only. Every
                other role is 403ed by /api/proposals/. Static "library"
                outranks "/proposals/:id". */}
            <Route
              path="/proposals"
              component={() => (
                <AdminRoute roles={PROPOSAL_ROLES}>
                  <ProposalsList />
                </AdminRoute>
              )}
            />
            <Route
              path="/proposals/library"
              component={() => (
                <AdminRoute roles={LIBRARY_ROLES}>
                  <ProposalLibrary />
                </AdminRoute>
              )}
            />
            <Route
              path="/proposals/:id"
              component={() => (
                <AdminRoute roles={PROPOSAL_ROLES}>
                  <ProposalBuilder />
                </AdminRoute>
              )}
            />
            <Route path="/account-monitor" component={AccountMonitor} />
            {/* MY_WORK_TASKS_ENABLED: MyWorkTasks checks the API's enabled flag and
                falls back to the old MyWork page when it is false. Admin and
                campaign managers only, the two roles /worklog/ answers. */}
            <Route
              path="/my-work"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager"]}>
                  <MyWorkTasks />
                </AdminRoute>
              )}
            />
            <Route path="/client-workspace/:nomenId" component={ClientWorkspace} />
            <Route
              path="/cpl-rules"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager"]}>
                  <CplRules />
                </AdminRoute>
              )}
            />
            {/* Lead replacements — the record + audit surface. Route-gated to
                admin + CM; the RECORD action inside is further gated to admin
                and tier-1 CMs (canRecordReplacement), and revoke/audit-log to
                admin only. A tier-2 CM still gets the read-only list, which the
                backend scopes to their own + their team's batches. */}
            <Route
              path="/lead-replacements"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager"]}>
                  <LeadReplacements />
                </AdminRoute>
              )}
            />
            {/* Lead disqualifications — the CPL-only twin of the above, gated
                identically: route to admin + CM, the RECORD action to admin and
                tier-1 CMs, revoke/audit-log to admin. */}
            <Route
              path="/lead-disqualifications"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager"]}>
                  <LeadDisqualifications />
                </AdminRoute>
              )}
            />
            <Route path="/activity" component={Activity} />
            <Route path="/:client-nomen-name" component={MainDashboard} />
            <Route path="/billing" component={Billing} />
            <Route path="/daily-reports" component={DailyReports} />
            {/* Client-only; the endpoint 404s for every other role. Static
                segment, so it outranks the "/:client-nomen-name" catch-all. */}
            <Route path="/my-team" component={MyTeam} />
            <Route path="/client-delivery" component={ClientDelivery} />
            {/* pages/PerformingProjects.jsx is sample data, so it is off the menu and
                this address goes Home until the page is built. Without a route here it
                would open "/:client-nomen-name" as a client called performing-projects. */}
            <Route path="/performing-projects" component={() => <Navigate href="/dashboard" />} />
            <Route path="/settings" component={Settings} />
            <Route
              path="/notifications"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "coordination", "accounts", "client", "client_staff"]}>
                  <Notifications />
                </AdminRoute>
              )}
            />
            <Route path="/project/:id" component={ProjectDetails} />
            <Route path="/campaign/:id" component={CampaignDetails} />
            <Route path="/leads-performance" component={LeadsPage} />
            {/* /leads?filter=hot_waiting (Home's "See leads ›") lands on the real lead
                list with its Not called tab open. The old placeholder page at /leads
                had no data behind it. */}
            <Route path="/leads" component={LeadsEntry} />
            <Route path="/follow-up" component={FollowUp} />
            {/* admin pages */}
            <Route
              path="/clients"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager"]}>
                  <Clients />
                </AdminRoute>
              )}
            />
            {/* Per-project billing rules. The route is the API's READ set,
                which is wider than the write set on purpose: every CM, tier-2
                included, may look up the rule their client is billed at. The
                page hides Add/Edit/Close behind canWriteConfigs() so a tier-2
                is never handed a control that 403s. Coordination is OUT: every
                /clients/admin/configs/ endpoint except the CPL Promise ones
                403s it, so a direct URL sends it home. */}
            {/* CPL Promise % backfill — temporary. Rows are scoped server-side (CM:
                own + team); can_edit on the response decides writing (tier 3 reads). */}
            <Route
              path="/cpl-promise"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager"]}>
                  <CplPromiseBackfill />
                </AdminRoute>
              )}
            />
            <Route
              path="/project-display-config"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager"]}>
                  <ProjectDisplayConfig />
                </AdminRoute>
              )}
            />
            {/* Onboarding wizard — creates a login + its role profile in one
                atomic call. Admin + coordination ONLY: the endpoint 403s every
                other role, so a CM reaching this URL is bounced rather than
                shown a form that can only fail. */}
            <Route
              path="/onboarding"
              component={() => (
                <AdminRoute roles={["admin", "coordination"]}>
                  <OnboardingWizard />
                </AdminRoute>
              )}
            />
            {/* CM ↔ client assignments — the screen that decides which clients
                each manager can see. Admin + coordination ONLY, same gate as
                onboarding; the endpoints 403 every other role. */}
            <Route
              path="/assignments"
              component={() => (
                <AdminRoute roles={["admin", "coordination"]}>
                  <Assignments />
                </AdminRoute>
              )}
            />
            <Route
              path="/client-nomen"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager"]}>
                  <ClientNomen />
                </AdminRoute>
              )}
            />
            {/* Editing an already-onboarded client. Admin + coordination, the
                same gate as Onboarding — correcting a client is the same job as
                creating one, and the backend widened the endpoint to match
                (68ed57d). A CM is 403ed there and bounced here: before that
                deploy any CM whose team held the nomen could PATCH a client,
                client_type included. */}
            <Route
              path="/edit-clients"
              component={() => (
                <AdminRoute roles={["admin", "coordination"]}>
                  <EditClients />
                </AdminRoute>
              )}
            />
            {/* Engagement-status board. Open to admin + CM; the endpoint scopes
                the roster itself (admin: all, CM: their assigned clients) and
                403s a CM who tries to set a status outside their book. */}
            <Route
              path="/client-status"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager"]}>
                  <ClientStatusBoard />
                </AdminRoute>
              )}
            />
            {/* Control Centre — super admins only (is_superuser on /auth/me).
                Every /api/control/ endpoint 403s anyone else; SuperuserRoute
                only decides whether the screens are offered. "add" is a static
                segment, so it outranks the :pk route. */}
            <Route path="/control" component={() => <Navigate href="/control/health" />} />
            <Route
              path="/control/health"
              component={() => (
                <SuperuserRoute>
                  <ControlHealth />
                </SuperuserRoute>
              )}
            />
            <Route
              path="/control/data"
              component={() => (
                <SuperuserRoute>
                  <ControlModels />
                </SuperuserRoute>
              )}
            />
            <Route
              path="/control/data/:app/:model"
              component={() => (
                <SuperuserRoute>
                  <ControlChangeList />
                </SuperuserRoute>
              )}
            />
            <Route
              path="/control/data/:app/:model/add"
              component={() => (
                <SuperuserRoute>
                  <ControlRecord mode="add" />
                </SuperuserRoute>
              )}
            />
            <Route
              path="/control/data/:app/:model/:pk/change"
              component={() => (
                <SuperuserRoute>
                  <ControlRecord mode="change" />
                </SuperuserRoute>
              )}
            />
            <Route
              path="/control/audit"
              component={() => (
                <SuperuserRoute>
                  <ControlAudit />
                </SuperuserRoute>
              )}
            />
            {/* Campaign Analysis (formerly "Command") — every client on one
                screen over a chosen date range: what's live, what it spends,
                what it returns, what's owed and who owns it. Admin,
                coordination and TIER 1 CMs; /clients/command/ 403s Tier 2/3
                and every other role, so this gate only decides whether the
                screen is offered, never whether the data is safe to serve. */}
            <Route
              path="/campaign-analysis"
              component={() => (
                <GateRoute allow={canSeeCampaignAnalysis}>
                  <CommandBoard />
                </GateRoute>
              )}
            />
            {/* Wrong campaign names. Admin, coordination and every CM tier; the
                server scopes Tier 2/3 to their own clients / ad accounts and
                403s every other role. */}
            <Route
              path="/nomen-issues"
              component={() => (
                <AdminRoute roles={NOMEN_ISSUE_ROLES}>
                  <NomenIssues />
                </AdminRoute>
              )}
            />
            {/* Dead clients — every CM tier sees it; the server scopes Tier 2/3
                to their own clients. */}
            <Route
              path="/dead-clients"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager"]}>
                  <DeadClients />
                </AdminRoute>
              )}
            />
            {/* Google Drive: create log + clients without a folder. Admin +
                coordination only, same as the endpoints. */}
            <Route
              path="/google-drive"
              component={() => (
                <AdminRoute roles={["admin", "coordination"]}>
                  <DriveAdmin />
                </AdminRoute>
              )}
            />
            {/* Old URL — kept so bookmarks and shared links still land. */}
            <Route
              path="/command"
              component={() => (
                <Navigate
                  href={({ location }) =>
                    `/campaign-analysis${location.search}${location.hash}`
                  }
                />
              )}
            />
            {/* Value-tier board. Admin + coordination ONLY — deliberately NOT the
                same gate as the engagement board above: the tier is an INTERNAL
                commercial classification, a CM never sees it, and the endpoints
                403 every other role. */}
            <Route
              path="/client-value-tier"
              component={() => (
                <AdminRoute roles={["admin", "coordination"]}>
                  <ValueTierBoard />
                </AdminRoute>
              )}
            />
            {/* The dashboard, with today's flat list as its All campaigns tab. While
                CAMPAIGNS_OVERVIEW_ENABLED is off the endpoints 404 and the page falls back to
                that list, so this route behaves exactly as it did before the switch is flipped. */}
            <Route
              path="/campaigns"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager"]}>
                  <CampaignsOverview />
                </AdminRoute>
              )}
            />
            <Route
              path="/campaigns/client/:clientNomenId"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager"]}>
                  <CampaignDrilldown mode="client" />
                </AdminRoute>
              )}
            />
            <Route
              path="/campaigns/project/:projectId"
              component={() => (
                <AdminRoute roles={["admin", "coordination", "campaign_manager"]}>
                  <CampaignDrilldown mode="project" />
                </AdminRoute>
              )}
            />
            <Route
              path="/projects-nomen"
              component={() => (
                // Editable by admin, coordination and T1/T2 CMs; T3 reads only
                // (canEditProjects gates the controls).
                <AdminRoute roles={["admin", "coordination", "campaign_manager"]}>
                  <Projects />
                </AdminRoute>
              )}
            />
            <Route
              path="/ad-accounts"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "accounts"]}>
                  <AdAccounts />
                </AdminRoute>
              )}
            />
            <Route
              path="/ad-account-clients"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "accounts"]}>
                  <AdAccountClients />
                </AdminRoute>
              )}
            />
            <Route
              path="/ad-accounts/:id"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager", "accounts"]}>
                  <AdAccountCampaigns />
                </AdminRoute>
              )}
            />
            <Route
              path="/feeded-leads"
              component={() => (
                <AdminRoute roles={["admin", "campaign_manager"]}>
                  <ManualBatches />
                </AdminRoute>
              )}
            />
            {/* Knowledge base (Batch 3 item 3): /help and /help/:slug, all roles */}
            <Route path="/help" component={KnowledgeBase} />
            <Route path="/help/:slug" component={KnowledgeBase} />
            {/* Retired: the coordination payments dashboard was a third copy of
                /client-payments. It was also gated by a bare <AdminRoute> whose
                default roles=["admin"] locked the coordination team out of
                their own screen; the merged route's roles list fixes that. */}
            <Route
              path="/payment-billing"
              component={() => <Navigate href="/client-payments" />}
            />
          </Route>
        </Router>
      </SidebarProvider>
    </ThemeProvider>
  );
}

export default App;
