import { createRoot, createSignal } from "solid-js";
import { audienceSettings } from "../../../services/audiences";
import { AUDIENCE_ROLES } from "./words.js";

// Is audience tracking switched on, and what may this person do? GET /audiences/settings/, asked once per login and
// kept here for the menu, the pages and the cards. Closed until the server has answered: no menu row, no card.
//   audiencesOn()       true only when the server said so
//   audienceInfo()      { enabled, must_pick, may_type, may_change_setting, web_search, ai_on, rules, property_types } or null
//   audienceFailed()    the error when the settings could not be read (then audiencesOn() is false)

const [state, setState] = createRoot(() => createSignal({ info: null, error: null, asked: false }));
export const audienceInfo = () => state().info;
export const audienceFailed = () => state().error;
export const audiencesOn = () => state().info?.enabled === true;
export const audienceAnswered = () => state().asked;
export const audienceRules = () => state().info?.rules ?? {};
export const productTypes = () => state().info?.property_types ?? [];

const role = () => {
  try {
    const auth = JSON.parse(localStorage.getItem("auth") || "null");
    return auth?.token ? auth.role : null;
  } catch {
    return null;
  }
};
export const mayOpenAudiences = () => AUDIENCE_ROLES.includes(role());

let asking = null;
// force: ask again (a new login, or after the switch was changed). Other roles are never asked: the server answers 403.
export function loadAudienceFeature(force = false) {
  if (!mayOpenAudiences()) {
    setState({ info: null, error: null, asked: true });
    return Promise.resolve(null);
  }
  if (asking) return asking;
  if (state().info && !force) return Promise.resolve(state().info);
  if (force) setState({ info: null, error: null, asked: false });      // nothing of the last login stays
  asking = audienceSettings()
    .then((r) => {
      setState({ info: r?.data ?? null, error: r?.data ? null : new Error("Could not read the settings."), asked: true });
      return r?.data ?? null;
    })
    .catch((e) => {
      setState({ info: null, error: e, asked: true });
      return null;
    })
    .finally(() => { asking = null; });
  return asking;
}
// The settings as the server answered them after a change.
export const setAudienceInfo = (info) => info && setState({ info, error: null, asked: true });
