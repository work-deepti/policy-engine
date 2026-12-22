// What can be proved about a rule set before anyone is answered by it
// (docs/policy/PLAN.md, 1.4). Conditions only test whether a fact is in a
// list, so these are exact, not samples:
// - ties: two rules that can cover the same person on the same day with
//   nothing to say which wins;
// - gaps: people or days a question's rules leave without an answer;
// - words: a fact or value no caller sends, such as "plnat".
import { z } from "zod";
import { QUESTIONS, isQuestion } from "./questions.ts";
import { holds, pickRule, shiftDay, type Condition, type Facts, type Rule, type RuleVersion } from "./rule.ts";

const value = z.union([z.string(), z.number(), z.boolean()]);
/** A tenant's words (config/policy/<tenant>/_facts.json): what rules may ask about, and the values each can have where that list is closed. */
export const FactList = z.object({
  /** Every question that has rules must have an answer for everyone from this day on. */
  coversFrom: z.iso.date(),
  facts: z.record(z.string(), z.object({ label: z.string().min(2), values: z.record(z.string(), z.string()).nullable().default(null) })),
});
export type FactList = z.infer<typeof FactList>;
type Value = z.infer<typeof value>;

// The values a version allows for one fact: only these, or anything but these.
const without = (a: Set<Value>, b: Set<Value>) => new Set([...a].filter((x) => !b.has(x)));
const shared = (a: Set<Value>, b: Set<Value>) => new Set([...a].filter((x) => b.has(x)));
const inside = (a: Set<Value>, b: Set<Value>) => [...a].every((x) => b.has(x));
type Allowed = { only: Set<Value> } | { not: Set<Value> };
function allowed(when: readonly Condition[]): Map<string, Allowed> {
  const out = new Map<string, Allowed>();
  for (const c of when) {
    const was: Allowed = out.get(c.fact) ?? { not: new Set() };
    const vs = new Set<Value>(c.values);
    if (c.op === "in") out.set(c.fact, { only: "only" in was ? shared(was.only, vs) : without(vs, was.not) });
    else out.set(c.fact, "only" in was ? { only: without(was.only, vs) } : { not: new Set([...was.not, ...vs]) });
  }
  return out;
}
const nobody = (m: Map<string, Allowed>) => [...m.values()].some((a) => "only" in a && a.only.size === 0);

const overlap = (a: readonly Condition[], b: readonly Condition[]) => !nobody(allowed([...a, ...b]));
/** Everyone `a` covers, `b` covers too. */
function within(a: readonly Condition[], b: readonly Condition[]): boolean {
  const A = allowed(a);
  return [...allowed(b)].every(([fact, y]) => {
    const x = A.get(fact);
    if (!x) return false;
    if ("only" in x) return "only" in y ? inside(x.only, y.only) : shared(x.only, y.not).size === 0;
    return "not" in y && inside(y.not, x.not);
  });
}
const sameDays = (a: RuleVersion, b: RuleVersion) => (a.until === null || b.from <= a.until) && (b.until === null || a.from <= b.until);

export function findTies(rules: readonly Rule[]): string[] {
  const out: string[] = [];
  const ids = new Map(rules.map((r) => [r.id, r]));
  for (const r of rules) for (const v of r.versions) {
    if (nobody(allowed(v.when))) out.push(`${r.id} v${v.version}: its conditions can never all hold.`);
    for (const o of v.overrides ?? []) if (o === r.id || ids.get(o)?.question !== r.question) out.push(`${r.id} v${v.version}: it overrides ${o}, which isn't another rule for the same question.`);
  }
  // `beats` follows the same order as pickRule. More conditions only settles
  // it fairly when that rule really is the narrower one.
  const beats = (r: Rule, v: RuleVersion, s: Rule, w: RuleVersion) =>
    r.priority > s.priority || (r.priority === s.priority && v.when.length > w.when.length && within(v.when, w.when));
  rules.forEach((r, i) => rules.slice(i + 1).forEach((s) => {
    if (r.question !== s.question || r.id === s.id) return;
    for (const v of r.versions) for (const w of s.versions) {
      if (!sameDays(v, w) || !overlap(v.when, w.when)) continue;
      const rOver = v.overrides?.includes(s.id) ?? false, sOver = w.overrides?.includes(r.id) ?? false;
      const pair = `${r.id} v${v.version} and ${s.id} v${w.version}`;
      if (rOver && sOver) out.push(`${pair} override each other.`);
      else if (!rOver && !sOver && !beats(r, v, s, w) && !beats(s, w, r, v))
        out.push(`${pair} can both cover the same person from ${v.from > w.from ? v.from : w.from}, and nothing says which wins. Make one name the other in "overrides", or give it a higher priority.`);
    }
  }));
  // Three or more rules that override each other in a ring would leave no winner.
  const over = new Map(rules.map((r) => [r.id, new Set(r.versions.flatMap((v) => v.overrides ?? []))]));
  const reaches = (from: string, to: string, seen = new Set<string>()): boolean =>
    [...(over.get(from) ?? [])].some((n) => n === to || (!seen.has(n) && reaches(n, to, seen.add(n))));
  for (const r of rules) if (reaches(r.id, r.id) && ![...over.get(r.id)!].some((o) => over.get(o)?.has(r.id))) out.push(`${r.id}: its overrides lead back to itself.`);
  return out;
}

/** Facts in conditions and tests, and values in conditions, that aren't in the tenant's words. A test may use an unknown value on purpose. */
export function findUnknownWords(rules: readonly Rule[], list: FactList): string[] {
  const out = new Set<string>();
  const check = (where: string, fact: string, values: readonly unknown[]) => {
    const known = Object.hasOwn(list.facts, fact) ? list.facts[fact]! : null;
    if (!known) { out.add(`${where}: "${fact}" isn't a fact callers send.`); return; }
    if (known.values) for (const v of values) if (v !== null && !Object.hasOwn(known.values, String(v))) out.add(`${where}: "${String(v)}" isn't a ${known.label.toLowerCase()}.`);
  };
  for (const r of rules) {
    for (const v of r.versions) for (const c of v.when) check(`${r.id} v${v.version}`, c.fact, c.values);
    for (const t of r.tests) for (const k of Object.keys(t.facts)) check(`${r.id} "${t.name}"`, k, []);
  }
  return [...out];
}

const OTHER = "(any other)";
const LIMIT = 200_000;
export function findGaps(rules: readonly Rule[], list: FactList): string[] {
  const out: string[] = [];
  for (const q of new Set(rules.map((r) => r.question))) {
    if (!isQuestion(q)) continue;
    const mine = rules.filter((r) => r.question === q);
    const conditions = mine.flatMap((r) => r.versions.flatMap((v) => v.when));
    const context = QUESTIONS[q]!.context;
    // One value per group that no condition tells apart keeps this small.
    const axes = [...new Set(conditions.map((c) => c.fact))].map((fact) => {
      const on = conditions.filter((c) => c.fact === fact);
      const closed = list.facts[fact]?.values;
      const values: (Value | null)[] = closed ? Object.keys(closed) : [...new Set(on.flatMap((c) => c.values)), OTHER];
      if (!context.includes(fact)) values.push(null);
      const groups = new Map(values.map((v) => [on.map((c) => (holds(c, { [fact]: v }) ? 1 : 0)).join(""), v]));
      return { fact, values: [...groups.values()] };
    });
    const size = axes.reduce((n, a) => n * a.values.length, 1);
    if (size > LIMIT) { out.push(`${q}: its rules use too many combinations of facts to check for gaps (${size}).`); continue; }
    let combos: Facts[] = [{}];
    for (const a of axes) combos = combos.flatMap((c) => a.values.map((v) => ({ ...c, [a.fact]: v })));
    // Answers can only change on a day a version starts or the day after one ends.
    const days = new Set([list.coversFrom, ...mine.flatMap((r) => r.versions.flatMap((v) => (v.until ? [v.from, shiftDay(v.until, 1)] : [v.from])))]);
    for (const day of [...days].filter((d) => d >= list.coversFrom).sort()) {
      const missing = combos.filter((c) => !pickRule(mine, c, day));
      if (!missing.length) continue;
      const who = Object.entries(missing[0]!).map(([k, v]) => `${list.facts[k]?.label ?? k}: ${v === null ? "not known" : String(v)}`).join(", ") || "anyone";
      out.push(`${q}: no rule answers from ${day} for ${who}${missing.length > 1 ? ` (and ${missing.length - 1} more)` : ""}.`);
      break;
    }
  }
  return out;
}
