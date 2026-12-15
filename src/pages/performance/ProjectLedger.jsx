import { Navigate } from "@solidjs/router";
import MainDashboard from "../ClientDashboard";
import CMDashboard from "../CMDashboard";
import CoordinationHome from "../coordination/CoordinationHome";
import PaymentsList from "../payments/PaymentsList";
import { currentRole } from "../../components/crm/ui";

// ─── Performance ▸ Project ledger ────────────────────────────────────────────
// The Home each staff role had before the Morning brief (Step 2e, Dec 2026),
// kept whole and reachable at /performance/ledger:
//   admin                 the "Active Projects" ledger (pages/ClientDashboard)
//   campaign_manager      the CM dashboard
//   coordination          the coordination work queue
//   accounts              the payments ledger
// The ledger itself still lives in ClientDashboard.jsx, because client roles keep
// that page unchanged as their Home (/dashboard): moving its 3,800 lines would
// have meant two copies or a broken client Home. This page is the staff door to
// it. RoleHome also renders this when GET /home/brief/ answers 404 (the brief is
// switched off on the server), so the old Home is never further than one read away.
export default function ProjectLedger() {
  const role = currentRole();
  if (role === "campaign_manager") return <CMDashboard />;
  if (role === "coordination") return <CoordinationHome />;
  if (role === "accounts") return <PaymentsList />;
  if (role === "client" || role === "client_staff") return <Navigate href="/dashboard" />;
  return <MainDashboard />;
}
