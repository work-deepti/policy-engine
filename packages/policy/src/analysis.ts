// What can be proved about a rule set before anyone is answered by it
// (docs/policy/PLAN.md, 1.4). Conditions only test whether a fact is in a
// list or a number in a range, so these are exact, not samples:
// - ties: two rules that set the same thing for the same person on the same
//   day with nothing to say which wins;
// - gaps: people or days a question's rules leave without an answer;
// - mixes: exceptions and limits that together make an answer no one meant;
// - words: a fact or value no caller sends, such as "plnat".
import { z } from "zod";
import { partsOf, sets, valuesOf, workOut } from "./page.ts";
import { QUESTIONS, questionOf, type Questions } from "./questions.ts";
import { moreSpecific, nameOf, nobody, overlap, shiftDay, type Condition, type Facts, type Rule, type RuleVersion } from "./rule.ts";

const value = z.union([z.string(), z.number(), z.boolean()]);
/** A tenant's words (config/policy/<tenant>/_facts.json): what rules may ask about, and the values each can have where that list is closed. */
export const FactList = z.object({
  /** Every question that has rules must have an answer for everyone from this day on. */
  coversFrom: z.iso.date(),
  /** Facts from the broadest to the most specific. When two rules set the same thing for someone and neither is simply narrower, the one naming the more specific fact wins. Empty: such rules are refused until one names the other. */
  order: z.array(z.string()).default([]),
  facts: z.record(z.string(), z.object({
    label: z.string().min(2),
    values: z.record(z.string(), z.string()).nullable().default(null),
    /** "number" facts are compared with ranges, the rest with lists. */
    kind: z.enum(["word", "number"]).default("word"),
    /** What null means: "unknown" (HR's record is incomplete) or "none", a real answer (office staff have no shift). */
    whenMissing: z.enum(["unknown", "none"]).default("unknown"),
    /** False until callers send it: rules can't use it yet, or no one it touches would get an answer. */
    sent: z.boolean().default(true),
  })),
});
export type FactList = z.infer<typeof FactList>;
const sameDays = (a: RuleVersion, b: RuleVersion) => (a.until === null || b.from <= a.until) && (b.until === null || a.from <= b.until);

/** The parts of the answer both versions set. Limits and additions join whatever is set, so they never tie. */
const bothSet = (questions: Questions, q: string, v: RuleVersion, w: RuleVersion) => {
  const question = questionOf(questions, q);
  const parts = question?.kind === "lookup" ? partsOf(question) : null;
  return (parts ? Object.keys(parts) : ["*"]).filter((p) => sets(v, p) && sets(w, p));
};

export type Tie = { a: Rule; b: Rule; from: string; words: string };
/** Pairs of rules that can set the same thing for the same person, with nothing to say which wins. */
export function tiesBetween(rules: readonly Rule[], order: readonly string[] = [], questions: Questions = QUESTIONS): Tie[] {
  const out: Tie[] = [];
  // The same order as `winner` in rule.ts.
  const beats = (r: Rule, v: RuleVersion, s: Rule, w: RuleVersion) =>
    r.priority > s.priority || (r.priority === s.priority && moreSpecific(v.when, w.when, order));
  rules.forEach((r, i) => rules.slice(i + 1).forEach((s) => {
    if (r.question !== s.question || r.id === s.id) return;
    for (const v of r.versions) for (const w of s.versions) {
      if (!sameDays(v, w) || !bothSet(questions, r.question, v, w).length || !overlap(v.when, w.when)) continue;
      const rOver = v.overrides?.includes(s.id) ?? false, sOver = w.overrides?.includes(r.id) ?? false;
      const pair = `${r.id} v${v.version} and ${s.id} v${w.version}`, from = v.from > w.from ? v.from : w.from;
      if (rOver && sOver) out.push({ a: r, b: s, from, words: `${pair} override each other.` });
      else if (!rOver && !sOver && !beats(r, v, s, w) && !beats(s, w, r, v))
        out.push({ a: r, b: s, from, words: `${pair} can both cover the same person from ${from}, and nothing says which wins. Make one name the other in "overrides", or give it a higher priority.` });
    }
  }));
  return out;
}

export function findTies(rules: readonly Rule[], order: readonly string[] = [], questions: Questions = QUESTIONS): string[] {
  const out: string[] = [];
  const ids = new Map(rules.map((r) => [r.id, r]));
  for (const r of rules) for (const v of r.versions) {
    if (nobody(v.when)) out.push(`${r.id} v${v.version}: its conditions can never all hold.`);
    for (const o of v.overrides ?? []) if (o === r.id || ids.get(o)?.question !== r.question) out.push(`${r.id} v${v.version}: it overrides ${o}, which isn't another rule for the same question.`);
  }
  out.push(...tiesBetween(rules, order, questions).map((t) => t.words));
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
  for (const f of list.order) if (!Object.hasOwn(list.facts, f)) out.add(`_facts.json: "order" names "${f}", which isn't in its facts.`);
  if (new Set(list.order).size !== list.order.length) out.add(`_facts.json: "order" names a fact twice.`);
  const check = (where: string, fact: string, values: readonly unknown[]) => {
    const known = Object.hasOwn(list.facts, fact) ? list.facts[fact]! : null;
    if (!known) { out.add(`${where}: "${fact}" isn't a fact callers send.`); return; }
    if (known.values) for (const v of values) if (v !== null && !Object.hasOwn(known.values, String(v))) out.add(`${where}: "${String(v)}" isn't a ${known.label.toLowerCase()}.`);
  };
  for (const r of rules) {
    for (const v of r.versions) for (const c of v.when) {
      const where = `${r.id} v${v.version}`, fact = Object.hasOwn(list.facts, c.fact) ? list.facts[c.fact]! : null;
      check(where, c.fact, c.op === "range" ? [] : c.values);
      if (fact && (fact.kind === "number") !== (c.op === "range")) out.add(`${where}: "${c.fact}" is ${fact.kind === "number" ? "a number, so it needs a range" : "not a number, so it needs a list"}.`);
      if (fact && !fact.sent) out.add(`${where}: callers don't send "${c.fact}" yet, so no one could get this answer. Set "sent" in _facts.json once they do.`);
    }
    for (const t of r.tests) for (const k of Object.keys(t.facts)) check(`${r.id} "${t.name}"`, k, []);
  }
  return [...out];
}

const LIMIT = 200_000;
const PER_QUESTION = 5;
/** Lines whose value a limit changes for someone: allowed, but whoever wrote the line should know. */
export type HeldBack = { line: string; by: string; words: string };

/**
 * Works out every answer the rules can give, one for each kind of person they
 * tell apart, on each day an answer can change. Finds people left without an
 * answer (from `coversFrom` on, when the tenant's words are given), limits that
 * contradict each other, and answers put together from several lines that
 * don't make sense as a whole.
 */
export function workOutAll(rules: readonly Rule[], list: FactList | null, questions: Questions = QUESTIONS): { problems: string[]; held: HeldBack[] } {
  const problems: string[] = [], held = new Map<string, HeldBack>();
  for (const q of new Set(rules.map((r) => r.question))) {
    const question = questionOf(questions, q);
    if (question?.kind !== "lookup") continue;
    const mine = rules.filter((r) => r.question === q);
    const conditions = mine.flatMap((r) => r.versions.flatMap((v) => v.when));
    // One value per group that no condition tells apart keeps this small.
    const axes = [...new Set(conditions.map((c) => c.fact))].map((fact) => ({
      fact, values: [...valuesOf(fact, conditions, list), ...(list?.facts[fact]?.whenMissing === "none" ? [null] : [])],
    }));
    const size = axes.reduce((n, a) => n * a.values.length, 1);
    if (size > LIMIT) { problems.push(`${q}: its rules use too many combinations of facts to check (${size}).`); continue; }
    let combos: Facts[] = [{}];
    for (const a of axes) combos = combos.flatMap((c) => a.values.map((v) => ({ ...c, [a.fact]: v })));
    const who = (c: Facts) => Object.entries(c).map(([k, v]) => `${list?.facts[k]?.label ?? k}: ${v === null ? "none" : String(v)}`).join(", ") || "anyone";
    // A topic added as data starts with its first rule; before that there was no such policy here.
    const covers = question.topic ? mine.flatMap((r) => r.versions.map((v) => v.from)).sort()[0]! : list?.coversFrom ?? "";
    // Answers can only change on a day a version starts or the day after one ends.
    const days = new Set([...(list ? [covers] : []), ...mine.flatMap((r) => r.versions.flatMap((v) => (v.until ? [v.from, shiftDay(v.until, 1)] : [v.from])))]);
    const found = new Map<string, string>();
    let gap = false;
    for (const day of [...days].sort()) {
      const missing: Facts[] = [];
      for (const c of combos) {
        const got = workOut(question, mine, c, day, list?.order);
        if (got === null) { missing.push(c); continue; }
        if (typeof got === "string") { found.set(got, `${got}, from ${day} for ${who(c)}.`); continue; }
        for (const h of got.held) {
          const line = nameOf(h.line), by = nameOf(h.by);
          held.set(`${line}|${by}|${h.part}`, { line, by, words: `${line} says ${h.value} for "${h.part}", but ${by} holds it to ${h.to} for some people.` });
        }
        // A single whole answer was checked on its own; only a mix can go wrong here.
        if (got.used.length < 2 && !got.used[0]!.version.changes) continue;
        const parsed = question.value.safeParse(got.value);
        const lines = got.used.map(nameOf).join(" and ");
        if (!parsed.success) found.set(lines, `${q}: ${lines} together don't make a usable answer from ${day} for ${who(c)}. ${parsed.error.issues[0]?.message}`);
      }
      if (list && !gap && day >= covers && missing.length) {
        gap = true;
        found.set("gap", `${q}: no rule answers from ${day} for ${who(missing[0]!)}${missing.length > 1 ? ` (and ${missing.length - 1} more)` : ""}.`);
      }
    }
    problems.push(...[...found.values()].slice(0, PER_QUESTION));
  }
  return { problems, held: [...held.values()] };
}
