// Small pieces the screens share: names and icons for areas, facts and roles,
// and a rule's conditions as chips.
import type { Lookup } from "../../../packages/policy/src/questions.ts";
import type { Condition } from "../../../packages/policy/src/rule.ts";
import { cap, clock, human, low } from "./logic.ts";
import { Icon } from "./ui.tsx";
import type { Role, TrailStep, World } from "./world.ts";

const AREAS: Record<string, [string, string]> = { leave: ["Leave", "beach_access"], extraHours: ["Extra hours", "more_time"], eligibility: ["Eligibility", "how_to_reg"], travel: ["Travel", "flight_takeoff"], transfer: ["Transfer", "moving"] };
export const areaOf = (q: string): [string, string] => AREAS[q.split(".")[0] ?? ""] ?? [cap(human(q.split(".")[0] ?? q)), "policy"];
export const FACT_ICON: Record<string, string> = { businessUnit: "apartment", vertical: "account_tree", division: "lan", department: "workspaces", locationId: "location_on", level: "workspace_premium" };
export const ROLES: Record<Role, { name: string; hint: string; icon: string }> = {
  maker: { name: "Maker", hint: "Writes and sends changes", icon: "edit_square" },
  checker: { name: "Checker", hint: "Approves or sends back", icon: "verified_user" },
};

/** Who a version is for: what it is about, who is included, who is excluded. */
export function Who({ when, q, world }: { when: readonly Condition[]; q: Lookup; world: World }) {
  const chip = (c: Condition) => {
    const f = world.facts.facts[c.fact], label = f?.label ?? cap(human(c.fact)), names = c.op === "range" ? "" : c.values.map((v) => f?.values?.[String(v)] ?? String(v)).join(" or ");
    if (q.context.includes(c.fact)) return <span className="chip about" key={c.fact}><Icon name="label" />{names}</span>;
    if (c.op === "range") return <span className="chip in" key={c.fact}><Icon name="check" />{label}: {c.below === undefined ? `${c.min} or more` : c.min ? `${c.min} to under ${c.below}` : `under ${c.below}`}</span>;
    return c.op === "in" ? <span className="chip in" key={c.fact}><Icon name="check" />{label}: {names}</span> : <span className="chip out" key={c.fact}><Icon name="block" />{label}: not {names}</span>;
  };
  const about = when.filter((c) => q.context.includes(c.fact)), people = when.filter((c) => !q.context.includes(c.fact));
  return <span className="chips">{about.map(chip)}{people.length ? people.map(chip) : <span className="chip"><Icon name="groups" />Everyone</span>}</span>;
}

/** Who did what to a change, and when. */
export const Trail = ({ steps }: { steps: readonly TrailStep[] }) => <ul className="trail">
  {steps.map((t, i) => { const r = t.who === "files" ? null : ROLES[t.who];
    return <li key={i}><Icon name={r?.icon ?? "description"} /><span>{r ? <><b>{r.name}</b> {low(t.did)}</> : t.did}{t.at ? <small> · {clock(t.at)}</small> : null}{t.note ? <em> “{t.note}”</em> : null}</span></li>; })}
</ul>;
