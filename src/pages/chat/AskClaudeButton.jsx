// "Ask Claude about this campaign", on the campaign page. It opens the chat about this campaign:
// the server gives back the one already open if there is one, so pressing twice never makes two.
// Shown only when the server says this person may (campaign chat and its "discuss a campaign" part
// are both switched on, and the login is an admin or an active campaign manager).
import { Show, createSignal } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { startChat } from "../../services/chat";
import { canAskClaude } from "../../stores/currentUser";
import { Button, useToast } from "../../components/crm/ui";

export default function AskClaudeButton(props) {
  const navigate = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = createSignal(false);

  const open = async () => {
    if (busy()) return;
    setBusy(true);
    try {
      const r = await startChat({ kind: "help", campaign_id: Number(props.campaignId) });
      navigate(`/campaigns/chat?thread=${r.data.thread.id}`);
    } catch (err) {
      toast.show(err.status === 404
        ? "Chat with Claude is switched off."
        : err.message || "Could not open the chat. Try again.", "crimson");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Show when={canAskClaude()}>
      <div class="flex justify-end mb-4">
        <Button kind="primary" disabled={busy()} onClick={open}
          title="Ask why this campaign is doing well or badly. Claude reads its numbers and can offer a fix for you to press.">
          {busy() ? "Opening…" : "Ask Claude about this campaign"}
        </Button>
      </div>
      <toast.View />
    </Show>
  );
}
