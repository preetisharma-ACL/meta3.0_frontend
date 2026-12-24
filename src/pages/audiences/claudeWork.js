import { createRoot } from "solid-js";
import { createStore } from "solid-js/store";
import { aiSuggestAudiences } from "../../services/audiences";
import { errorWords } from "../../components/audiences/shared/words.js";
import { askBody, mayAsk } from "./audienceLogic";

// What was typed for Claude and what it answered, kept outside the page. The answer can take a minute: the person may
// open another page meanwhile, and finds it here when they come back. Nothing is written to the browser's storage, and
// another login in the same tab starts empty.
const empty = () => ({ project: null, property_type: "", city: "", price: "", notes: "", research: "", reply: "", session: "", busy: false, since: 0, round: 0, result: null, error: "", about: null });
const [work, setWork] = createRoot(() => createStore({ ...empty(), owner: "" }));
export { work, setWork };

const me = () => {
  try {
    const a = JSON.parse(localStorage.getItem("auth") || "null");
    return a ? String(a.user?.id ?? a.user?.email ?? a.user?.username ?? a.role ?? "") : "";
  } catch {
    return "";
  }
};
export const startAgain = (keep = {}) => setWork({ ...empty(), owner: me(), ...keep });
export const openWork = () => { if (work.owner !== me()) startAgain(); };
globalThis.window?.addEventListener?.("auth-logout", () => setWork({ ...empty(), owner: "" }));

// reply "" = the first question, else what should change. One question at a time, however often the button is pressed.
export async function askClaude(reply = "") {
  if (work.busy || (reply ? !work.session : !mayAsk(work))) return;
  const owner = me();
  setWork({ busy: true, since: Date.now(), error: "", ...(reply ? {} : { session: "", result: null }) });
  try {
    const d = (await aiSuggestAudiences(askBody(work, reply ? work.session : "", reply)))?.data;
    if (work.owner !== owner || me() !== owner) return;       // somebody else is signed in now
    if (!d) throw new Error("");
    setWork({
      result: d, session: d.session || (reply ? work.session : ""), round: work.round + 1, reply: d.ai === false ? work.reply : "",
      // The project as it was when Claude was asked: what is saved goes with that one, whatever is typed above since.
      ...(reply ? {} : { about: { project: work.project ? { ...work.project } : null, property_type: work.property_type, city: work.city } }),
    });
  } catch (e) {
    if (work.owner !== owner || me() !== owner) return;
    setWork({ error: errorWords(e, "Claude did not answer in time. Try again."), ...(e?.code === "session_ended" ? { session: "" } : {}) });
  } finally {
    if (work.owner === owner) setWork({ busy: false });
  }
}
