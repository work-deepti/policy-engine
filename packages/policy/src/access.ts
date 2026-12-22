// Who may see or do what with someone's data (docs/decisions.md, P10). Access
// rules are ordinary rules for one question, "access.rights", so they are
// dated, tested, approved and released like any other. Nothing is open until a
// rule adds it; a rule that removes holds whatever added it. A rule can't
// compare two people, so how they are linked is worked out here, as facts:
// - "self", "reports": from the caller, who reads the reporting lines;
// - "in.<fact>" for each fact in the company's order: the person is in the
//   asker's business unit, site, division (the asker's own, or the ones they
//   are assigned to cover).
// Someone with several roles gets what any of them opens.
import type { PolicyAccessAction, PolicyAccessRequest, PolicyAccessRight, RuleRef } from "@one/contract";
import type { FactList } from "./analysis.ts";
import type { Looked } from "./page.ts";
import { holds, versionOn, type Condition, type Facts, type Picked, type Rule } from "./rule.ts";

export const ACCESS = "access.rights";
const YES = "yes", NO = "no";
/** "Site" inside a sentence is "site"; "HR business partner" stays. */
const low = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const a = (s: string) => `${/^([aeiou]|[AEFHILMNORSX][A-Z])/.test(s) ? "an" : "a"} ${s}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (xs: string[], last = "and") => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${last} ${xs.at(-1)}`);
const refOf = ({ rule, version: v }: Picked): RuleRef => ({ id: rule.id, version: v.version, title: rule.title, from: v.from, until: v.until });

/** The tenant's words, with the links access rules can ask about. */
export function accessFacts(facts: FactList | null): FactList | null {
  if (!facts || Object.hasOwn(facts.facts, "self")) return facts;
  const link = (label: string) => ({ label, values: { [YES]: "Yes", [NO]: "No" }, kind: "word" as const, whenMissing: "unknown" as const, sent: true });
  return { ...facts, facts: {
    ...facts.facts, self: link("Own data"), reports: link("Reports to them"),
    ...Object.fromEntries(facts.order.filter((f) => Object.hasOwn(facts.facts, f)).map((f) => [`in.${f}`, link(`In their ${low(facts.facts[f]!.label)}`)])),
  } };
}

/** What the rules see for one of the asker's roles. A link is null when a side of it isn't known. */
export function linkFacts(req: PolicyAccessRequest, role: string, facts: FactList | null): Facts {
  const out: Facts = { ...req.actor.attributes, role, self: req.self ? YES : NO, reports: req.reports ? YES : NO };
  for (const f of facts?.order ?? []) {
    const theirs = req.target.attributes[f] ?? null, covers = req.actor.covers[f], mine = req.actor.attributes[f] ?? null;
    out[`in.${f}`] = theirs === null ? null : covers ? (covers.includes(String(theirs)) ? YES : NO) : mine === null ? null : mine === theirs ? YES : NO;
  }
  return out;
}

const DOES: Record<PolicyAccessAction, string> = { view: "see", edit: "change", approve: "approve", start: "start" };
/** A condition as part of a sentence: "the person is in their business unit". */
function clause(c: Condition, facts: FactList | null): string {
  const yes = c.op === "in" && c.values.length === 1 ? c.values[0] === YES : null;
  if (yes !== null && c.fact === "self") return yes ? "it is their own" : "it isn't their own";
  if (yes !== null && c.fact === "reports") return yes ? "the person reports to them" : "the person doesn't report to them";
  const fact = facts?.facts[c.fact.replace(/^in\./, "")], label = low(fact?.label ?? c.fact);
  if (yes !== null && c.fact.startsWith("in.")) return `the person ${yes ? "is" : "isn't"} in their ${label}`;
  if (c.op === "range") return `their ${label} is ${c.min ?? 0}${c.below === undefined ? " or more" : ` to ${c.below}`}`;
  return `their ${label} ${c.op === "in" ? "is" : "isn't"} ${list(c.values.map((v) => fact?.values?.[String(v)] ?? String(v)), "or")}`;
}
/** What a rule wanted and didn't get; several "in their" links read as one: "in their business unit and site". */
function wanted(failed: readonly Condition[], facts: FactList | null): string[] {
  const within = failed.filter((c) => c.fact.startsWith("in.") && c.op === "in" && c.values.length === 1 && c.values[0] === YES);
  const places = within.map((c) => low(facts?.facts[c.fact.slice(3)]?.label ?? c.fact.slice(3)));
  return [...failed.filter((c) => !within.includes(c)).map((c) => clause(c, facts)), ...(places.length ? [`the person is in their ${list(places)}`] : [])];
}
/** What isn't known, as the person reading would say it. */
const unknown = (need: string, facts: FactList | null) =>
  need.startsWith("in.") ? `whether the person is in their ${low(facts?.facts[need.slice(3)]?.label ?? need.slice(3))}` : `their ${low(facts?.facts[need]?.label ?? need)}`;

/**
 * The rights for each kind of data asked about. `find` looks up "access.rights"
 * for a set of facts; `rules` are that question's, to say what would have
 * opened something that stays closed.
 */
export function rightsOf(req: PolicyAccessRequest, find: (facts: Facts) => Looked, rules: readonly Rule[], facts: FactList | null): PolicyAccessRight[] {
  const roleName = (r: string) => low(facts?.facts.role?.values?.[r] ?? r);
  return req.data.map((data) => {
    const can = new Set<PolicyAccessAction>(), by = new Map<string, Picked>(), needs = new Set<string>(), taken = new Map<PolicyAccessAction, Picked>();
    const near: string[] = [];
    for (const role of req.actor.roles) {
      const known = { ...linkFacts(req, role, facts), data };
      const found = find(known);
      if (found && "needs" in found) { for (const n of found.needs) needs.add(n); continue; }
      for (const a of (found?.value ?? []) as PolicyAccessAction[]) can.add(a);
      for (const l of found?.used ?? []) if (l.version.changes) by.set(l.rule.id, l);
      for (const r of found?.removed ?? []) taken.set(r.value as PolicyAccessAction, r.by);
      // Rules for this role and this data that didn't cover the person: what they wanted.
      for (const rule of rules) {
        const v = versionOn(rule, req.asOf), adds = (v?.changes?.add ?? []) as PolicyAccessAction[];
        if (!v || !adds.length) continue;
        const failed = v.when.filter((c) => !holds(c, known));
        // A rule about someone's own records says nothing about looking at another person's.
        if (!failed.length || failed.some((c) => c.fact === "role" || c.fact === "data" || c.fact === "self")) continue;
        near.push(`${cap(a(roleName(role)))} can ${list(adds.map((a) => DOES[a]))} this only when ${list(wanted(failed, facts))}.`);
      }
    }
    const refused = [...taken].filter(([a]) => !can.has(a)).map(([action, l]) => ({ action, rule: refOf(l), reason: l.version.reason }));
    const opened = [...by.values()].filter((l) => l.version.changes?.add?.some((a) => can.has(a as PolicyAccessAction)));
    const reason = opened.length ? [...new Set(opened.map((l) => l.version.reason))].join(" ")
      : needs.size ? `Closed for now: ${list([...needs].map((n) => unknown(n, facts)))} ${needs.size > 1 ? "aren't" : "isn't"} known.`
      : refused.length ? [...new Set(refused.map((r) => r.reason))].join(" ")
      : near.length ? [...new Set(near)].join(" ")
      : `No access rule opens this to ${a(list(req.actor.roles.map(roleName), "or"))}.`;
    return { data, can: [...can], reason, rules: [...new Map([...opened.map(refOf), ...refused.map((r) => r.rule)].map((r) => [r.id, r])).values()], refused, needs: can.size ? [] : [...needs] };
  });
}
