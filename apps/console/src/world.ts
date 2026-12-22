// Everything the console knows before anyone touches it: the company's shape,
// the facts rules may ask about, groups of people to count, and the releases
// the rule book opens with. The rules are the engine's own sample rules.
import { FactList } from "../../../packages/policy/src/analysis.ts";
import { createEngine, type Engine } from "../../../packages/policy/src/engine.ts";
import { takeReading, toChange, type Live } from "../../../packages/policy/src/reading.ts";
import { Rule } from "../../../packages/policy/src/rule.ts";
import { mergeAdditions, questionsWith } from "../../../packages/policy/src/topics.ts";
import facts from "../../../config/policy/msil/_facts.json" with { type: "json" };
import eligibility from "../../../config/policy/msil/eligibility.json" with { type: "json" };
import extraHours from "../../../config/policy/msil/extra-hours.json" with { type: "json" };
import entitlement from "../../../config/policy/msil/leave-entitlement.json" with { type: "json" };
import limits from "../../../config/policy/msil/leave-limits.json" with { type: "json" };
import reasons from "../../../config/policy/msil/leave-reasons.json" with { type: "json" };

export type { Live };
export type Company = {
  order: string[];
  facts: Record<string, { label: string; values: Record<string, string> }>;
  places: { id: string; name: string; facts: Record<string, string> }[];
  headcount: Record<string, Record<string, number>>;
  sample: { name: string; text: string; reading: unknown };
};
export type Role = "maker" | "checker";
export type TrailStep = { who: Role | "files"; did: string; at?: string; note?: string };
export type Release = { title: string; was: string | null; now: string; from: string; why: string; q?: string; live: Live; trail: TrailStep[] };
export type Group = { place: Company["places"][number]; level: string; people: number; attributes: Record<string, string> };

export const OWNER = "HR policy";
const NONE = { topics: [], words: {} };

export function makeWorld(company: Company) {
  const base = FactList.parse(facts);
  const FACTS: FactList = { ...base, order: [...company.order, "level"], facts: {
    ...base.facts, serviceYears: { ...base.facts.serviceYears!, sent: true },
    ...Object.fromEntries(Object.entries(company.facts).map(([k, f]) => [k, { kind: "word" as const, whenMissing: "unknown" as const, sent: true, ...f }])),
  } };
  const levels = company.facts.level?.values ?? {};
  const groups: Group[] = company.places.flatMap((place) => Object.keys(levels).map((level) => ({ place, level, people: company.headcount[place.id]?.[level] ?? 0, attributes: { ...place.facts, persona: "employee", level } })));

  // What is live before anyone changes anything: the prototype's rules, then
  // the sample travel policy, read from a document, as an earlier release.
  const first: Live = { rules: [...eligibility, ...extraHours, ...entitlement, ...limits, ...reasons].map((r) => Rule.parse(r)), additions: NONE };
  const seeds: Release[] = [{ title: "Leave and extra hours", was: null, now: `${first.rules.length} sample rules from the One App prototype`, from: "2026-01-01", why: "", live: first, trail: [{ who: "files", did: "Loaded from the rule files" }] }];
  try {
    const r = takeReading(company.sample.reading);
    r.rules = r.rules.filter((x) => !x.topic.startsWith("leave.") && !/junior/i.test(JSON.stringify(x.who)));
    const out = toChange(r, { live: first, facts: FACTS, text: company.sample.text, document: r.title, owner: OWNER, from: "2026-10-01" });
    if (!out.problems.length && out.rules.length) seeds.push({ title: `${r.title} (sample)`, was: null, now: `${out.rules.length} rules read from an uploaded document`, from: "2026-10-01", why: "", live: { rules: [...first.rules, ...out.rules], additions: mergeAdditions(NONE, out.additions) }, trail: [{ who: "files", did: "Read from an uploaded document, then checked line by line" }] });
  } catch { /* the rule book opens with the first release only */ }

  const engines = new WeakMap<Live, Engine>();
  return {
    company, facts: FACTS, groups, seeds, levels,
    /** The facts an exception can include or exclude people by. */
    who: [...company.order, "level"].filter((f) => company.facts[f]),
    everyone: groups.reduce((n, g) => n + g.people, 0),
    engine(live: Live): Engine { let e = engines.get(live); if (!e) engines.set(live, e = createEngine(live.rules, { facts: FACTS, additions: live.additions })); return e; },
    questions: (live: Live) => questionsWith(live.additions),
  };
}
export type World = ReturnType<typeof makeWorld>;
