// "Who would this change affect, and how?" Two rule sets are asked the same
// questions for the same groups of people. Groups come in as counts by
// attributes and go out as counts per effect, with 1 to 4 people hidden.
import type { PolicyDryRun, PolicyDryRunRequest, PolicyFact } from "@one/contract";
import type { FactList } from "./analysis.ts";
import { QUESTIONS, isQuestion } from "./questions.ts";
import { canon, pickRule, shiftDay, type Rule } from "./rule.ts";

const SMALL = 5;
type Effect = PolicyDryRun["effects"][number];

export function dryRun(before: readonly Rule[], after: readonly Rule[], facts: FactList | null, req: PolicyDryRunRequest): PolicyDryRun {
  const old = new Map(before.map((r) => [r.id, r]));
  const changed = after.filter((r) => canon(old.get(r.id)) !== canon(r));
  const effects: Effect[] = [];
  for (const q of new Set(changed.map((r) => r.question))) {
    if (!isQuestion(q)) continue;
    const was = before.filter((r) => r.question === q), now = after.filter((r) => r.question === q);
    // The days on which a version that is new, or ends differently, takes effect.
    const days = new Set(req.dates ?? changed.filter((r) => r.question === q).flatMap((r) => r.versions
      .filter((v) => canon(old.get(r.id)?.versions.find((x) => x.version === v.version)) !== canon(v))
      .flatMap((v) => (old.get(r.id)?.versions.some((x) => x.version === v.version) ? [] : [v.from]).concat(v.until ? [shiftDay(v.until, 1)] : []))));
    let contexts: Record<string, PolicyFact>[] = [{}];
    for (const key of QUESTIONS[q]!.context) {
      const named = [...was, ...now].flatMap((r) => r.versions.flatMap((v) => v.when.filter((c) => c.fact === key).flatMap((c) => c.values)));
      const closed = facts?.facts[key]?.values;
      const values = closed ? Object.keys(closed) : [...new Set(named)];
      contexts = contexts.flatMap((c) => values.map((v) => ({ ...c, [key]: v })));
    }
    for (const asOf of [...days].sort()) for (const context of contexts) {
      const groups = new Map<string, Effect & { people: number }>();
      for (const g of req.population) {
        const f = { ...g.attributes, ...context };
        const a = pickRule(was, f, asOf), b = pickRule(now, f, asOf);
        const x = a?.version.gives ?? null, y = b?.version.gives ?? null;
        if (canon(x) === canon(y)) continue;
        const key = canon([x, y, a?.rule.id ?? null, b?.rule.id ?? null]);
        const group = groups.get(key) ?? { q, context, asOf, before: x, after: y, ruleBefore: a?.rule.id ?? null, ruleAfter: b?.rule.id ?? null, people: 0 };
        group.people += g.people;
        groups.set(key, group);
      }
      for (const g of groups.values()) effects.push({ ...g, people: g.people < SMALL ? null : g.people });
    }
  }
  return { effects };
}
