import { TabbedPage } from "../../components/crm/ui";
import LeadIntakePage from "./LeadIntakePage";
import LeadDeliveriesPage from "./LeadDeliveriesPage";

// Leads ▸ LeadsGate (admin). The lead intake page is its first tab, as it always was; the second
// lists leads that could not be delivered to a client's own CRM.
export default function LeadsGatePage() {
  return (
    <TabbedPage
      title="LeadsGate"
      tabs={[
        { key: "intake", label: "Lead intake", component: LeadIntakePage },
        { key: "deliveries", label: "Leads not delivered", component: LeadDeliveriesPage },
      ]}
    />
  );
}
