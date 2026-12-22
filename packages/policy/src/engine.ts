// The evaluator (docs/policy/PLAN.md, 1.3): small, pure and fast. A lookup
// reads its question's rules as one page (page.ts): the usual answer, the
// exceptions that cover this person on the day, and the limits, so the same
// question always gets the same answer. A check runs its lookups the
// same way, and has no answer if any of them has none.
import type { DecideRequest, DecideResponse, PolicyAccess, PolicyAccessRequest, PolicyAdditions, PolicyAnswer, PolicyCatalogue, PolicyFact, PolicyOverview, PolicyOverviewRequest, PolicyPageList, RuleRef } from "@one/contract";
import { z } from "zod";
import { ACCESS, accessFacts, rightsOf } from "./access.ts";
import { findTies, findUnknownWords, workOutAll, type FactList } from "./analysis.ts";
import { describePages, labelOf, valueWords } from "./describe.ts";
import { look, partsOf, type Looked } from "./page.ts";
import { QUESTIONS, questionOf, type Answered, type Lookup, type Questions } from "./questions.ts";
import { canon, digest, nameOf, type Facts, type Picked, type Rule, type RuleVersion } from "./rule.ts";
import { addsNothing, badAdditions, factsWith, questionsWith } from "./topics.ts";

const refOf = ({ rule, version: v }: Picked): RuleRef => ({ id: rule.id, version: v.version, title: rule.title, from: v.from, until: v.until });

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
/** `additions`: topics and words this rule set brings along. */
export type EngineOptions = { facts?: FactList | null; checks?: readonly CheckCase[]; additions?: PolicyAdditions | null };

/** What is wrong with an exception's changes, taken one by one; whether they fit together is workOutAll's. */
function badChanges(q: Lookup, { changes = {} }: RuleVersion): string[] {
  const out: string[] = [], parts = partsOf(q);
  const item = q.value instanceof z.ZodArray ? (q.value.element as z.ZodType) : null;
  if (changes.add && !item) out.push('"add" is for answers that are a list');
  if (changes.remove && !item) out.push('"remove" is for answers that are a list');
  if (item) for (const x of changes.add ?? []) if (!item.safeParse(x).success) out.push(`${JSON.stringify(x)} can't be added to this list`);
  if (item) for (const x of changes.remove ?? []) if (!item.safeParse(x).success) out.push(`${JSON.stringify(x)} is never in this list, so it can't be removed`);
  for (const [how, given] of [["set", changes.set], ["atMost", changes.atMost], ["atLeast", changes.atLeast]] as const) for (const [part, x] of Object.entries(given ?? {})) {
    const schema = parts && Object.hasOwn(parts, part) ? parts[part]! : null;
    if (!schema) out.push(`"${part}" isn't part of this answer${parts ? ` (${Object.keys(parts).join(", ")})` : "; give the whole answer instead"}`);
    else if (!schema.safeParse(x).success) out.push(`${JSON.stringify(x)} can't be the ${how === "set" ? "value" : "limit"} of "${part}"`);
  }
  return out;
}

/** The problems in a rule set: unknown questions, answers of the wrong shape, versions that overlap, ties; with the tenant's words, also gaps and unknown words; and whether every answer they can make is usable. */
export function checkRules(rules: readonly Rule[], facts: FactList | null = null, questions: Questions = QUESTIONS): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  facts = accessFacts(facts);
  for (const r of rules) {
    if (seen.has(r.id)) out.push(`${r.id}: the ID is used twice.`);
    seen.add(r.id);
    const q = questionOf(questions, r.question);
    if (!q) { out.push(`${r.id}: "${r.question}" isn't a question the engine answers.`); continue; }
    if (q.kind !== "lookup") { out.push(`${r.id}: "${r.question}" is worked out from other rules; a rule can't answer it.`); continue; }
    const versions = [...r.versions].sort((a, b) => a.from.localeCompare(b.from));
    versions.forEach((v, i) => {
      if (v.changes) out.push(...badChanges(q, v).map((p) => `${r.id} v${v.version}: ${p}.`));
      const parsed = v.changes ? { success: true as const } : q.value.safeParse(v.gives);
      if (!parsed.success) out.push(`${r.id} v${v.version}: "gives" isn't a ${q.title.toLowerCase()} answer (${parsed.error.issues[0]?.message}).`);
      if (v.until !== null && v.until < v.from) out.push(`${r.id} v${v.version}: it ends before it starts.`);
      const next = versions[i + 1];
      if (next && (v.until === null || v.until >= next.from)) out.push(`${r.id}: versions ${v.version} and ${next.version} are both in force on ${next.from}.`);
    });
    if (new Set(r.versions.map((v) => v.version)).size !== r.versions.length) out.push(`${r.id}: a version number is used twice.`);
  }
  if (out.length) return out; // ties and gaps only mean something once each rule is sound
  out.push(...findTies(rules, facts?.order, questions));
  if (facts) out.push(...findUnknownWords(rules, facts));
  if (!out.length) out.push(...workOutAll(rules, facts, questions).problems);
  return out;
}

/** Raise it when the same rules would answer differently: it is part of the rule set hash. 2: pages, and "can't say" for facts that aren't known. */
const EVALUATOR = 2;

export type Engine = ReturnType<typeof createEngine>;

export function createEngine(rules: readonly Rule[], opts: EngineOptions = {}) {
  const added = addsNothing(opts.additions) ? null : opts.additions!;
  const unusable = added ? badAdditions(added, opts.facts ?? null) : [];
  if (unusable.length) throw new RuleSetError(unusable);
  const questions = questionsWith(added), list = accessFacts(factsWith(opts.facts ?? null, added));
  const problems = checkRules(rules, list, questions);
  if (problems.length) throw new RuleSetError(problems);
  const byQuestion = new Map<string, Rule[]>();
  for (const r of rules) byQuestion.set(r.question, [...(byQuestion.get(r.question) ?? []), r]);
  const revisions = Object.fromEntries(Object.entries(QUESTIONS).flatMap(([id, q]) => (q.kind === "check" ? [[id, q.revision]] : [])));
  const order = opts.facts?.order ?? [];
  const rulesetHash = digest({ evaluator: EVALUATOR, ...(order.length ? { order } : {}), ...(added ? { added } : {}), rules: [...rules].sort((a, b) => (a.id < b.id ? -1 : 1)), revisions });
  type Omitted = "unknown" | "other";
  const find = (q: string, facts: Facts, asOf: string, omitted: Omitted): Looked => look(questions[q] as Lookup, byQuestion.get(q) ?? [], facts, asOf, list, omitted);
  const cantSay = (needs: string[]) => {
    const names = needs.map((n) => { const l = list?.facts[n]?.label ?? n; return l.charAt(0).toLowerCase() + l.slice(1); });
    return `Can't say: ${names.join(" and ")} ${names.length > 1 ? "aren't" : "isn't"} known for this person.`;
  };

  function answer(q: string, subject: Facts, context: Facts, asOf: string, omitted: Omitted = "unknown"): PolicyAnswer {
    const question = questionOf(questions, q);
    if (!question) return { q, value: null, rule: null, reason: null, uses: [], error: "unknown-question", source: null, needs: [] };
    const facts = { ...subject, ...context };
    const missing = question.context.filter((k) => context[k] === undefined || context[k] === null);
    const bad = (reason: string): PolicyAnswer => ({ q, value: null, rule: null, reason, uses: [], error: "bad-context", source: null, needs: [] });
    if (missing.length) return bad(`Missing: ${missing.join(", ")}.`);
    if (question.kind === "lookup") {
      const found = find(q, facts, asOf, omitted);
      if (found && "needs" in found) return { q, value: null, rule: null, reason: cantSay(found.needs), uses: [], error: null, source: null, needs: found.needs };
      if (!found) return { q, value: null, rule: null, reason: "No rule covers this for this person on this day.", uses: [], error: null, source: null, needs: [] };
      return { q, value: found.value, rule: refOf(found.lead), reason: found.reason, uses: found.used.length > 1 ? found.used.map(refOf) : [], error: null, source: found.lead.version.source ?? null, needs: [] };
    }
    const input = question.input.safeParse(context);
    if (!input.success) return bad(`Not usable: ${[...new Set(input.error.issues.map((i) => String(i.path[0])))].join(", ")}.`);
    const uses = new Map<string, RuleRef>(), needs = new Set<string>();
    const ask = (sub: string, more: Facts = {}): Answered => {
      const found = find(sub, { ...facts, ...more }, asOf, omitted);
      if (found && "needs" in found) { for (const n of found.needs) needs.add(n); return { value: null, ruleId: null }; }
      for (const l of found?.used ?? []) uses.set(nameOf(l), refOf(l));
      return { value: found?.value ?? null, ruleId: found?.lead.rule.id ?? null };
    };
    const { value, reason } = question.run(context, ask);
    if (needs.size) return { q, value: null, rule: null, reason: cantSay([...needs]), uses: [...uses.values()], error: null, source: null, needs: [...needs] };
    return { q, value, rule: null, reason, uses: [...uses.values()], error: null, source: null, needs: [] };
  }

  return {
    rulesetHash,
    decide(req: DecideRequest): DecideResponse {
      const subject: Facts = { ...req.subject.attributes };
      return { asOf: req.asOf, rulesetHash, decisionId: null, answers: req.questions.map((x) => answer(x.q, subject, x.context ?? {}, req.asOf)) };
    },
    /** Every question's rules as a page in words, as of a day. */
    pages: (asOf: string): PolicyPageList => ({ asOf, rulesetHash, pages: describePages(rules, list, asOf, questions) }),
    /** Everything the rules say for one person, in words. A question that needs an amount or a date can't be listed; `asksMore` names it. */
    overview({ subject, asOf }: PolicyOverviewRequest): PolicyOverview & { answers: PolicyAnswer[] } {
      const out: PolicyOverview & { answers: PolicyAnswer[] } = { asOf, rulesetHash, decisionId: null, policies: [], asksMore: [], answers: [] };
      for (const q of byQuestion.keys()) {
        if (q === ACCESS) continue; // asked through `access`, about two people
        const question = questions[q] as Lookup, choices = question.context.map((k) => list?.facts[k]?.values ?? null);
        if (choices.some((c) => !c) || choices.reduce((n, c) => n * Object.keys(c!).length, 1) > 200) { out.asksMore.push(q); continue; }
        let asked: { context: Record<string, PolicyFact>; about: string[] }[] = [{ context: {}, about: [] }];
        question.context.forEach((k, i) => { asked = asked.flatMap((a) => Object.entries(choices[i]!).map(([v, label]) => ({ context: { ...a.context, [k]: v }, about: [...a.about, label] }))); });
        const lines = asked.flatMap(({ context, about }) => {
          const a = answer(q, { ...subject.attributes }, context, asOf);
          out.answers.push(a);
          const whole = a.value !== null && typeof a.value === "object" && !Array.isArray(a.value) ? (a.value as Record<string, unknown>) : null;
          // What the policy doesn't say isn't shown as if it said something.
          const parts = a.value === null ? [] : whole ? Object.entries(whole).filter(([, v]) => v !== null).map(([name, v]) => ({ name, label: labelOf(question, name), value: v, words: valueWords(question, name, v) }))
            : [{ name: "value", label: question.title, value: a.value, words: valueWords(question, "value", a.value) }];
          return parts.length || a.needs.length ? [{ about: about.join(", ") || null, parts, reason: a.reason, rule: a.rule, source: a.source, needs: a.needs }] : [];
        });
        if (lines.length) out.policies.push({ q, title: question.title, lines });
      }
      return out;
    },
    /** What someone may do with each kind of someone's data. `answers` is for the decision log. */
    access(req: PolicyAccessRequest): PolicyAccess & { answers: PolicyAnswer[] } {
      const rights = rightsOf(req, (facts) => find(ACCESS, facts, req.asOf, "unknown"), byQuestion.get(ACCESS) ?? [], list);
      const answers = rights.map((r): PolicyAnswer => ({ q: `${ACCESS}:${r.data}`, value: r.can.length ? r.can : null, rule: r.rules.at(-1) ?? null, reason: r.reason, uses: r.rules, error: null, source: null, needs: r.needs }));
      return { asOf: req.asOf, rulesetHash, decisionId: null, rights, answers };
    },
    /** Every rule's own tests, and the tenant's cases for checks; each failure in words. A fact a test leaves out is one no exception names; null is one that isn't known. */
    runTests(): string[] {
      const failures: string[] = [];
      for (const r of rules) for (const t of r.tests) {
        const got = answer(r.question, {}, Object.fromEntries(Object.entries(t.facts)), t.asOf, "other");
        const by = t.by ?? r.id;
        if (by === "none" ? got.rule : got.rule?.id !== by && !got.uses.some((u) => u.id === by)) failures.push(`${r.id} "${t.name}": decided by ${got.rule?.id ?? "no rule"}, expected ${by}.`);
        else if (canon(got.value) !== canon(t.expect)) failures.push(`${r.id} "${t.name}": gave ${JSON.stringify(got.value)}, expected ${JSON.stringify(t.expect)}.`);
      }
      for (const c of opts.checks ?? []) {
        const got = answer(c.q, c.attributes, c.context, c.asOf, "other");
        if (got.error) failures.push(`${c.q} "${c.name}": ${got.error}. ${got.reason ?? ""}`.trim());
        else if (canon(got.value) !== canon(c.expect)) failures.push(`${c.q} "${c.name}": gave ${JSON.stringify(got.value)}, expected ${JSON.stringify(c.expect)}.`);
      }
      return failures;
    },
    catalogue(): PolicyCatalogue {
      return {
        rulesetHash,
        questions: Object.entries(questions).map(([id, q]) => ({
          id, title: q.title, yesNo: q.kind === "lookup" && q.yesNo, context: [...q.context],
          fields: q.kind === "lookup" ? Object.entries(q.fields).map(([name, label]) => { const f = q.topic?.fields.find((x) => x.name === name); return { name, label, type: f?.type ?? null, unit: f?.unit ?? null, choices: f?.choices ?? null }; }) : [],
        })),
        rules: [...rules].sort((a, b) => a.id.localeCompare(b.id)).map((r) => ({
          id: r.id, question: r.question, title: r.title, owner: r.owner, priority: r.priority, tests: r.tests.length,
          versions: r.versions.map((v) => ({ version: v.version, from: v.from, until: v.until, when: v.when.map((c) => ({ fact: c.fact, op: c.op, values: c.op === "range" ? [] : c.values, min: c.op === "range" ? c.min ?? null : null, below: c.op === "range" ? c.below ?? null : null })), gives: v.gives ?? null, changes: v.changes ?? null, reason: v.reason, approvedBy: v.approvedBy, note: v.note ?? null, source: v.source ?? null, overrides: v.overrides ?? [] })),
          cases: r.tests.map((t) => ({ name: t.name, asOf: t.asOf, facts: t.facts, expect: t.expect, by: t.by ?? null })),
        })),
      };
    },
  };
}
