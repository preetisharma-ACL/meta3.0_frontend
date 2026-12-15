import { TabbedPage } from "../../components/crm/ui";
import LeadIntakePage from "./LeadIntakePage";
import LeadDeliveriesPage from "./LeadDeliveriesPage";
import MetaFeedbackPage from "./MetaFeedbackPage";
import BuyerAudiencesPage from "./BuyerAudiencesPage";

// Leads ▸ LeadsGate (admin). The lead intake page is its first tab, as it always was; the second
// lists leads that could not be delivered to a client's own CRM. The last two are Growth: what
// META 3.0 tells Meta about each client's leads, and the buyer lookalike audiences. Those two are
// for admins only on the server too.
export default function LeadsGatePage() {
  return (
    <TabbedPage
      title="LeadsGate"
      tabs={[
        { key: "intake", label: "Lead intake", component: LeadIntakePage },
        { key: "deliveries", label: "Leads not delivered", component: LeadDeliveriesPage },
        { key: "meta-feedback", label: "Meta feedback", component: MetaFeedbackPage, roles: ["admin"] },
        { key: "buyer-audiences", label: "Buyer audiences", component: BuyerAudiencesPage, roles: ["admin"] },
      ]}
    />
  );
}
