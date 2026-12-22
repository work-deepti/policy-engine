// The evaluator (docs/policy/PLAN.md, 1.3): small, pure and fast. For a
// lookup it finds every rule for the question whose version in force on the
// day covers this person and takes the one that wins (pickRule in rule.ts), so
// the same question always gets the same answer. A check runs its lookups the
// same way, and has no answer if any of them has none.
import type { DecideRequest, DecideResponse, PolicyAnswer, PolicyCatalogue, RuleRef } from "@one/contract";
import { z } from "zod";
import { findGaps, findTies, findUnknownWords, type FactList } from "./analysis.ts";
import { QUESTIONS, isQuestion, type Answered } from "./questions.ts";
import { canon, digest, pickRule, type Facts, type Rule, type RuleVersion } from "./rule.ts";

const refOf = (rule: Rule, v: RuleVersion): RuleRef => ({ id: rule.id, version: v.version, title: rule.title, from: v.from, until: v.until });

/** A rule set that can't be trusted: every problem, so they're fixed in one go. */
export class RuleSetError extends Error {
  constructor(readonly problems: string[]) { super(`The rules can't be used:\n- ${problems.join("\n- ")}`); }
}

/** A case a check must get right: this person, these facts, this day (config/policy/<tenant>/_checks.json). */
export const CheckCase = z.object({
  name: z.string().min(3), q: z.string(), asOf: z.iso.date(),
  attributes: z.record(z.string(), z.string().nullable()).default({}),
  context: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
  expect: z.unknown(),
});
export type CheckCase = z.infer<typeof CheckCase>;
export type EngineOptions = { facts?: FactList | null; checks?: readonly CheckCase[] };

/** The problems in a rule set: unknown questions, answers of the wrong shape, versions that overlap, ties; with the tenant's words, also gaps and unknown words. */
export function checkRules(rules: readonly Rule[], facts: FactList | null = null): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const r of rules) {
    if (seen.has(r.id)) out.push(`${r.id}: the ID is used twice.`);
    seen.add(r.id);
    const q = isQuestion(r.question) ? QUESTIONS[r.question]! : null;
    if (!q) { out.push(`${r.id}: "${r.question}" isn't a question the engine answers.`); continue; }
    if (q.kind !== "lookup") { out.push(`${r.id}: "${r.question}" is worked out from other rules; a rule can't answer it.`); continue; }
    const versions = [...r.versions].sort((a, b) => a.from.localeCompare(b.from));
    versions.forEach((v, i) => {
      const parsed = q.value.safeParse(v.gives);
      if (!parsed.success) out.push(`${r.id} v${v.version}: "gives" isn't a ${q.title.toLowerCase()} answer (${parsed.error.issues[0]?.message}).`);
      if (v.until !== null && v.until < v.from) out.push(`${r.id} v${v.version}: it ends before it starts.`);
      const next = versions[i + 1];
      if (next && (v.until === null || v.until >= next.from)) out.push(`${r.id}: versions ${v.version} and ${next.version} are both in force on ${next.from}.`);
    });
    if (new Set(r.versions.map((v) => v.version)).size !== r.versions.length) out.push(`${r.id}: a version number is used twice.`);
  }
  if (out.length) return out; // ties and gaps only mean something once each rule is sound
  out.push(...findTies(rules));
  if (facts) out.push(...findUnknownWords(rules, facts), ...findGaps(rules, facts));
  return out;
}

export type Engine = ReturnType<typeof createEngine>;

export function createEngine(rules: readonly Rule[], opts: EngineOptions = {}) {
  const problems = checkRules(rules, opts.facts ?? null);
  if (problems.length) throw new RuleSetError(problems);
  const byQuestion = new Map<string, Rule[]>();
  for (const r of rules) byQuestion.set(r.question, [...(byQuestion.get(r.question) ?? []), r]);
  const revisions = Object.fromEntries(Object.entries(QUESTIONS).flatMap(([id, q]) => (q.kind === "check" ? [[id, q.revision]] : [])));
  const rulesetHash = digest({ rules: [...rules].sort((a, b) => (a.id < b.id ? -1 : 1)), revisions });
  const pick = (q: string, facts: Facts, asOf: string) => pickRule(byQuestion.get(q) ?? [], facts, asOf);

  function answer(q: string, subject: Facts, context: Facts, asOf: string): PolicyAnswer {
    if (!isQuestion(q)) return { q, value: null, rule: null, reason: null, uses: [], error: "unknown-question", source: null };
    const question = QUESTIONS[q]!;
    const facts = { ...subject, ...context };
    const missing = question.context.filter((k) => context[k] === undefined || context[k] === null);
    const bad = (reason: string): PolicyAnswer => ({ q, value: null, rule: null, reason, uses: [], error: "bad-context", source: null });
    if (missing.length) return bad(`Missing: ${missing.join(", ")}.`);
    if (question.kind === "lookup") {
      const found = pick(q, facts, asOf);
      if (!found) return { q, value: null, rule: null, reason: "No rule covers this for this person on this day.", uses: [], error: null, source: null };
      return { q, value: found.version.gives, rule: refOf(found.rule, found.version), reason: found.version.reason, uses: [], error: null, source: found.version.source ?? null };
    }
    const input = question.input.safeParse(context);
    if (!input.success) return bad(`Not usable: ${[...new Set(input.error.issues.map((i) => String(i.path[0])))].join(", ")}.`);
    const uses = new Map<string, RuleRef>();
    const ask = (sub: string, more: Facts = {}): Answered => {
      const found = pick(sub, { ...facts, ...more }, asOf);
      if (found) uses.set(found.rule.id, refOf(found.rule, found.version));
      return { value: found?.version.gives ?? null, ruleId: found?.rule.id ?? null };
    };
    const { value, reason } = question.run(context, ask);
    return { q, value, rule: null, reason, uses: [...uses.values()], error: null, source: null };
  }

  return {
    rulesetHash,
    decide(req: DecideRequest): DecideResponse {
      const subject: Facts = { ...req.subject.attributes };
      return { asOf: req.asOf, rulesetHash, decisionId: null, answers: req.questions.map((x) => answer(x.q, subject, x.context ?? {}, req.asOf)) };
    },
    /** Every rule's own tests, and the tenant's cases for checks; each failure in words. */
    runTests(): string[] {
      const failures: string[] = [];
      for (const r of rules) for (const t of r.tests) {
        const got = answer(r.question, {}, Object.fromEntries(Object.entries(t.facts)), t.asOf);
        const by = t.by ?? r.id;
        if ((got.rule?.id ?? null) !== (by === "none" ? null : by)) failures.push(`${r.id} "${t.name}": decided by ${got.rule?.id ?? "no rule"}, expected ${by}.`);
        else if (canon(got.value) !== canon(t.expect)) failures.push(`${r.id} "${t.name}": gave ${JSON.stringify(got.value)}, expected ${JSON.stringify(t.expect)}.`);
      }
      for (const c of opts.checks ?? []) {
        const got = answer(c.q, c.attributes, c.context, c.asOf);
        if (got.error) failures.push(`${c.q} "${c.name}": ${got.error}. ${got.reason ?? ""}`.trim());
        else if (canon(got.value) !== canon(c.expect)) failures.push(`${c.q} "${c.name}": gave ${JSON.stringify(got.value)}, expected ${JSON.stringify(c.expect)}.`);
      }
      return failures;
    },
    catalogue(): PolicyCatalogue {
      return {
        rulesetHash,
        questions: Object.entries(QUESTIONS).map(([id, q]) => ({
          id, title: q.title, yesNo: q.kind === "lookup" && q.yesNo, context: [...q.context],
          fields: q.kind === "lookup" ? Object.entries(q.fields).map(([name, label]) => ({ name, label })) : [],
        })),
        rules: [...rules].sort((a, b) => a.id.localeCompare(b.id)).map((r) => ({
          id: r.id, question: r.question, title: r.title, owner: r.owner, priority: r.priority, tests: r.tests.length,
          versions: r.versions.map((v) => ({ version: v.version, from: v.from, until: v.until, when: v.when, gives: v.gives, reason: v.reason, approvedBy: v.approvedBy, note: v.note ?? null, source: v.source ?? null, overrides: v.overrides ?? [] })),
          cases: r.tests.map((t) => ({ name: t.name, asOf: t.asOf, facts: t.facts, expect: t.expect, by: t.by ?? null })),
        })),
      };
    },
  };
}
