// "Who would this change affect, and how?" Two rule sets are asked the same
// questions for the same groups of people. Groups come in as counts by
// attributes and go out as counts per effect, with 1 to 4 people hidden.
import type { PolicyDryRun, PolicyDryRunRequest, PolicyFact } from "@one/contract";
import type { FactList } from "./analysis.ts";
import { look, valuesOf } from "./page.ts";
import { QUESTIONS, questionOf, type Questions } from "./questions.ts";
import { canon, shiftDay, type Rule } from "./rule.ts";

const SMALL = 5;
type Side = { value: unknown; rule: string | null };
type Effect = PolicyDryRun["effects"][number];

export function dryRun(before: readonly Rule[], after: readonly Rule[], facts: FactList | null, req: PolicyDryRunRequest, questions: Questions = QUESTIONS): PolicyDryRun {
  const old = new Map(before.map((r) => [r.id, r]));
  const changed = after.filter((r) => canon(old.get(r.id)) !== canon(r));
  const effects: Effect[] = [];
  for (const q of new Set(changed.map((r) => r.question))) {
    const question = questionOf(questions, q);
    if (question?.kind !== "lookup") continue;
    const was = before.filter((r) => r.question === q), now = after.filter((r) => r.question === q);
    // The days on which a version that is new, or ends differently, takes effect.
    const days = new Set(req.dates ?? changed.filter((r) => r.question === q).flatMap((r) => r.versions
      .filter((v) => canon(old.get(r.id)?.versions.find((x) => x.version === v.version)) !== canon(v))
      .flatMap((v) => (old.get(r.id)?.versions.some((x) => x.version === v.version) ? [] : [v.from]).concat(v.until ? [shiftDay(v.until, 1)] : []))));
    let contexts: Record<string, PolicyFact>[] = [{}];
    for (const key of question.context) {
      const conditions = [...was, ...now].flatMap((r) => r.versions.flatMap((v) => v.when));
      const closed = facts?.facts[key]?.values;
      const values = (closed ? Object.keys(closed) : valuesOf(key, conditions, facts)) as PolicyFact[];
      contexts = contexts.flatMap((c) => values.map((v) => ({ ...c, [key]: v })));
    }
    for (const asOf of [...days].sort()) for (const context of contexts) {
      const groups = new Map<string, Effect & { people: number }>();
      for (const g of req.population) {
        const f = { ...g.attributes, ...context };
        const [a, b] = [was, now].map((rules) => { const w = look(question, rules, f, asOf, facts); return w && "value" in w ? { value: w.value, rule: w.lead.rule.id } : { value: null, rule: null }; }) as [Side, Side];
        if (canon(a.value) === canon(b.value)) continue;
        const key = canon([a, b]);
        const group = groups.get(key) ?? { q, context, asOf, before: a.value, after: b.value, ruleBefore: a.rule, ruleAfter: b.rule, people: 0 };
        group.people += g.people;
        groups.set(key, group);
      }
      for (const g of groups.values()) effects.push({ ...g, people: g.people < SMALL ? null : g.people });
    }
  }
  return { effects };
}
