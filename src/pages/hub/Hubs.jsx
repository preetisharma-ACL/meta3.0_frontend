import { Show, onMount } from "solid-js";
import { Loading, TabbedPage, currentRole } from "../../components/crm/ui";
import PilotListLine from "../../components/common/PilotListLine";
import { CREATIVE_READ_ROLES, UNTAGGED_ROLES } from "../../services/creatives";
import { PROPOSAL_ROLES, LIBRARY_ROLES } from "../../services/proposals";
import ApprovalsPage from "../automation/ApprovalsPage";
import { approvesPreRera, refreshAutomationPending } from "../../stores/automationPending";
import BudgetGuard from "../budget/BudgetGuard";
import BudgetGuardBoard from "../budget/BudgetGuardBoard";
import AllowedBudget from "../budget/AllowedBudget";
import FundRequests from "../funding/FundRequests";
import FundRequestsCheckout from "../funding/FundRequestsCheckout";
import withFallback from "../../components/common/withFallback";
import { fetchBudgetGuardWatch } from "../../services/budgetGuard";
import { fetchMyPayer } from "../../services/fundRequests";
import Notifications from "../Alert";
import AlertsPanel from "../../components/AlertsPanel";
import LeadReplacements from "../leads/LeadReplacements";
import LeadDisqualifications from "../leads/LeadDisqualifications";
import CreativeLibrary from "../creatives/CreativeLibrary";
import CreativeRanking from "../creatives/CreativeRanking";
import UntaggedAds from "../creatives/UntaggedAds";
import AdAccounts from "../admin/client/AdAccounts";
import AdAccountClients from "../admin/client/AdAccountClients";
import ProposalsList from "../proposals/ProposalsList";
import ProposalLibrary from "../proposals/ProposalLibrary";
import SalesManagers from "../admin/sales/SalesManagers";
import SalesLeaderboard from "../admin/sales/SalesLeaderboard";
import { Navigate, useLocation, useSearchParams } from "@solidjs/router";
import Clients from "../admin/client/Clients";
import ClientStatusBoard from "../clients/ClientStatusBoard";
import DeadClients from "../clients/DeadClients";
import ValueTierBoard from "../clients/ValueTierBoard";
import EditClients from "../admin/client/EditClients";
import AccountFunding from "../funding/AccountFunding";
import FundsAdded from "../funding/FundsAdded";
import ProjectDisplayConfig from "../admin/client/ProjectDisplayConfig";
import CplPromiseBackfill from "../admin/client/CplPromiseBackfill";
import Projects from "../admin/projects/Projects";
import ClientNomen from "../admin/client/ClientNomen";
import AdminCampaignManagers from "../admin/cm/AdminCampaignManagers";
import CampaignManagerClients from "../admin/cm/CampaignManagerClients";
import CmProfiles from "../cmProfiles/CmProfiles";
import RulesPage from "../automation/RulesPage";
import LearningPage from "../automation/LearningPage";
import LearningRecordPage from "../automation/LearningRecordPage";
import SwitchesPage from "../automation/SwitchesPage";
import AutomationLogPage from "../automation/AutomationLogPage";
import BudgetControlPage from "../automation/BudgetControlPage";

// The menu redesign (Alok, 5 Dec 2026): one job, one place. Each page below
// shows existing screens as tabs. The old URLs still work, so bookmarks and
// links inside the app keep going where they went before.

const A = ["admin"];
const AC = ["admin", "campaign_manager"];
const ACC = ["admin", "coordination", "campaign_manager"];

// Inbox ▸ Approvals: everything waiting on a person's yes or no.
//
// Approvals redesign (Dec 2026): Budget Guard is the risk board and Fund
// requests the two-pane checkout. Each new screen probes one of its endpoints
// once; a 404 means the server runs with APPROVALS_REDESIGN_ENABLED=False, and
// the old page renders instead, unchanged. The Budget Guard tab is open to
// coordination and campaign managers too (read-only for decisions: only an
// admin can decide, as before).
//
// AI actions is an admin's and a campaign manager's. A coordination login has it only when it is on the
// pre-RERA approval list (24 Dec 2026), and then sees the pre-RERA campaigns in it and nothing else. The page
// waits for that one answer, so that the tabs do not move after somebody started to read.
const GuardTab = withFallback(BudgetGuardBoard, BudgetGuard, () => fetchBudgetGuardWatch(), "guard");
const FundsTab = withFallback(FundRequestsCheckout, FundRequests, () => fetchMyPayer(), "funds");

const onlyIfListed = () => currentRole() === "coordination";
export const InboxApprovals = () => {
  onMount(() => { if (onlyIfListed() && approvesPreRera() === null) refreshAutomationPending(); });
  return (
    <Show when={!onlyIfListed() || approvesPreRera() !== null} fallback={<Loading />}>
      <TabbedPage
        variant="pills"
        tabs={[
          { key: "ai", label: "AI actions", roles: ACC, component: ApprovalsPage, when: () => !onlyIfListed() || approvesPreRera() },
          { key: "guard", label: "Budget Guard", roles: ACC, component: GuardTab },
          { key: "funds", label: "Fund requests", roles: ["admin", "accounts", "campaign_manager"], component: FundsTab },
        ]}
      />
    </Show>
  );
};

// Inbox ▸ Alerts: admin and clients keep the notifications page; everyone else
// gets the alerts panel they had at /cm-alerts.
export const InboxAlerts = () => {
  const r = currentRole();
  return r === "admin" || r === "client" ? <Notifications /> : <AlertsPanel />;
};

export const LeadFixesHub = () => (
  <TabbedPage
    title="Replacements & disqualified"
    tabs={[
      { key: "replacements", label: "Replacements", roles: AC, component: LeadReplacements },
      { key: "disqualified", label: "Disqualified", roles: AC, component: LeadDisqualifications },
    ]}
  />
);

export const CreativesHub = () => (
  <TabbedPage
    tabs={[
      { key: "library", label: "Library", roles: CREATIVE_READ_ROLES, component: CreativeLibrary },
      { key: "ranking", label: "Ranking", roles: CREATIVE_READ_ROLES, component: CreativeRanking },
      { key: "untagged", label: "Untagged ads", roles: UNTAGGED_ROLES, component: UntaggedAds },
    ]}
  />
);

export const AdAccountsHub = () => (
  <TabbedPage
    tabs={[
      { key: "accounts", label: "Ad accounts", roles: ["admin", "campaign_manager", "accounts"], component: AdAccounts },
      { key: "clients", label: "Account ↔ client", roles: ["admin", "campaign_manager", "accounts"], component: AdAccountClients },
    ]}
  />
);

// The Campaigns dashboard took this page over (Dec 2026): the flat list is its "All campaigns"
// tab and Bulk changes is a tab beside it. Old links and bookmarks to /hub/campaigns still land
// on the thing they pointed at.
export const CampaignsHub = () => {
  const [sp] = useSearchParams();
  return <Navigate href={sp.section === "bulk" ? "/campaigns?view=bulk" : "/campaigns?view=all"} />;
};

export const ProposalsHub = () => (
  <TabbedPage
    tabs={[
      { key: "proposals", label: "Proposals", roles: PROPOSAL_ROLES, component: ProposalsList },
      { key: "library", label: "Library", roles: LIBRARY_ROLES, component: ProposalLibrary },
    ]}
  />
);

export const ClientsHub = () => (
  <TabbedPage
    tabs={[
      { key: "list", label: "All clients", roles: ACC, component: Clients },
      { key: "status", label: "Status", roles: AC, component: ClientStatusBoard },
      { key: "value", label: "Value tier", roles: ["admin", "coordination"], component: ValueTierBoard },
      { key: "dead", label: "Dead clients", roles: ACC, component: DeadClients },
      { key: "edit", label: "Edit details", roles: ["admin", "coordination"], component: EditClients },
    ]}
  />
);

// There is one fund requests screen: Inbox ▸ Approvals ▸ Fund requests. The Funding
// tab below and the old /fund-requests address both go there, keeping the rest of
// the query (?account= opens that ad account's card).
export const FundRequestsRedirect = () => {
  const q = new URLSearchParams(useLocation().search);
  q.set("section", "funds");
  return <Navigate href={`/inbox/approvals?${q}`} />;
};

// "requests" must never be the first tab a role can see: the first tab is what
// opens without ?section=, and this one leaves the page.
export const FundingHub = () => (
  <TabbedPage
    tabs={[
      { key: "funding", label: "Account funding", component: AccountFunding },
      { key: "added", label: "Funds added", component: FundsAdded },
      { key: "requests", label: "Fund requests", roles: ["admin", "accounts", "campaign_manager"], component: FundRequestsRedirect },
    ]}
  />
);

export const TeamManagersHub = () => (
  <TabbedPage
    tabs={[
      { key: "managers", label: "Campaign managers", roles: A, component: AdminCampaignManagers },
      { key: "clients", label: "Who handles which client", roles: A, component: CampaignManagerClients },
      { key: "profiles", label: "Profiles & tiers", roles: ["admin", "coordination", "accounts", "campaign_manager"], component: CmProfiles },
    ]}
  />
);

export const SalesTeamHub = () => (
  <TabbedPage
    tabs={[
      { key: "managers", label: "Sales managers", roles: A, component: SalesManagers },
      { key: "leaderboard", label: "Leaderboard", roles: A, component: SalesLeaderboard },
    ]}
  />
);

// Setup ▸ Rates and Setup ▸ Names show the pilot list (read-only) under the title.
export const RatesHub = () => (
  <TabbedPage
    title="Rates & CPL promises"
    note={<PilotListLine />}
    tabs={[
      { key: "display", label: "Project rates", roles: AC, component: ProjectDisplayConfig },
      { key: "promise", label: "CPL promises", roles: ACC, component: CplPromiseBackfill },
    ]}
  />
);

export const NamesHub = () => (
  <TabbedPage
    title="Names"
    note={<PilotListLine />}
    tabs={[
      { key: "projects", label: "Projects", roles: ACC, component: Projects },
      { key: "clients", label: "Client names", roles: AC, component: ClientNomen },
    ]}
  />
);

// Automation: Rules, Switches, Learning, Log in one place.
// Budget control (Step 2g) is the hourly job's own log: open to coordination and
// accounts as well, who see nothing else on this page (the route lets them in
// for this tab alone; see App.jsx).
export const AutomationHub = () => (
  <TabbedPage
    tabs={[
      { key: "rules", label: "Rules", roles: AC, component: RulesPage },
      { key: "switches", label: "Switches", roles: AC, component: SwitchesPage },
      { key: "learning", label: "Learning", roles: AC, component: LearningPage },
      // Admin only (Alok, 12 Dec): every client's briefs and numbers side by side.
      { key: "record", label: "Learning record", roles: A, component: LearningRecordPage },
      { key: "log", label: "What it did", roles: AC, component: AutomationLogPage },
      { key: "budget-control", label: "Budget control", roles: ["admin", "coordination", "accounts", "campaign_manager"], component: BudgetControlPage },
    ]}
  />
);

