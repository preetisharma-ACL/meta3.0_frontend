import { For, Show } from "solid-js";
import { Badge, fmtRs } from "../../components/crm/ui";

export const STATUS_TONE = {
  pending: "gold", approved: "navy", executed: "green", failed: "crimson", rejected: "slate",
  expired: "slate", noted: "navy", undone: "slate",
};

export const KindBadge = (p) => (
  <Badge tone={p.kind === "pause" ? "crimson" : p.kind === "budget" ? "green" : "navy"}>{p.label}</Badge>
);

// Today's numbers the rule looked at, in plain words.
export function MetricsLine(p) {
  const m = () => p.metrics || {};
  const bits = () => [
    m().spend != null && `Spend ${fmtRs(m().spend)}`,
    m().leads != null && `${m().leads} leads`,
    m().cpl != null && `CPL ${fmtRs(m().cpl)}`,
    m().target_cpl != null && `ideal ${fmtRs(m().target_cpl)}`,
    m().frequency != null && `freq ${Number(m().frequency).toFixed(1)}`,
    m().good_pct_7d != null && `good ${Number(m().good_pct_7d).toFixed(0)}% (7d)`,
  ].filter(Boolean);
  return <p class="text-xs text-brand-mute tabular-nums">{bits().join(" · ")}</p>;
}

export function ConditionsText(p) {
  const label = (k) => (p.metrics?.find((x) => x.value === k)?.label ?? k).replace(/\s*\(.*\)/, "");
  return (
    <span class="text-sm">
      <For each={p.conditions}>
        {(c, i) => (
          <>
            <Show when={i() > 0}> <b>and</b> </Show>
            {label(c.metric)} {c.op} {c.value}
          </>
        )}
      </For>
    </span>
  );
}
