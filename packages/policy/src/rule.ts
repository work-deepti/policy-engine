// A rule is a small, dated, owned document (docs/policy/PLAN.md). It answers
// one question from the catalogue for the people its conditions cover, either
// with a whole answer (`gives`) or by changing part of one (`changes`), and
// keeps every version it has had, each with the dates it was in force, a
// reason in plain words and who approved it. Its tests travel with it.
import { createHash } from "node:crypto";
import { PolicyChanges, PolicySource } from "@one/contract";
import { z } from "zod";

const date = z.iso.date();
const factValue = z.union([z.string(), z.number(), z.boolean()]);

/** A fact (a subject attribute such as "locationKind", or a context key such as "leaveType") is one of, or none of, these values; or a number from `min` up to, not including, `below`. */
export const Condition = z.discriminatedUnion("op", [
  z.strictObject({ fact: z.string().min(1), op: z.enum(["in", "notIn"]), values: z.array(factValue).min(1) }),
  z.strictObject({ fact: z.string().min(1), op: z.literal("range"), min: z.number().nonnegative().optional(), below: z.number().positive().optional() })
    .refine((c) => (c.min !== undefined || c.below !== undefined) && (c.min ?? 0) < (c.below ?? Infinity), "A range needs a min, a below, or both, with min first."),
]);
export type Condition = z.infer<typeof Condition>;

export const RuleVersion = z.object({
  version: z.number().int().positive(),
  /** In force from this day, both ends included; `until` null means open. */
  from: date,
  until: date.nullable().default(null),
  /** Every condition must hold; none means everyone the question is asked about. */
  when: z.array(Condition).default([]),
  /** The answer; its shape is the question's (checked when rules load). */
  gives: z.unknown().optional(),
  /** Instead of a whole answer: only what this exception changes. */
  changes: PolicyChanges.strict().optional(),
  reason: z.string().min(10).max(300),
  approvedBy: z.string().min(2),
  /** What changed from the version before. */
  note: z.string().max(300).optional(),
  /** The law, settlement or policy the value comes from. */
  source: PolicySource.optional(),
  /** Rules this version beats wherever both cover someone, when neither is simply narrower. */
  overrides: z.array(z.string()).optional(),
}).refine((v) => (v.gives === undefined || v.gives === null) === (v.changes !== undefined && Object.keys(v.changes).length > 0), 'A version has either "gives", a whole answer, or "changes", what an exception changes.');
export type RuleVersion = z.infer<typeof RuleVersion>;

/** A case the rule must get right: these facts on this day give this answer, decided by this rule (or `by`). */
export const RuleTest = z.object({
  name: z.string().min(3),
  asOf: date,
  facts: z.record(z.string(), factValue.nullable()),
  expect: z.unknown(),
  by: z.string().optional(),
});
export type RuleTest = z.infer<typeof RuleTest>;

export const Rule = z.object({
  id: z.string().regex(/^[A-Z][A-Z0-9-]{2,31}$/, "A rule ID is capitals, digits and hyphens: LV-ENT-PL."),
  question: z.string().min(3),
  title: z.string().min(3).max(80),
  owner: z.string().min(2),
  /** When two rules cover the same person: one that overrides the other wins, then the higher priority, then the more specific one. */
  priority: z.number().int().default(0),
  versions: z.array(RuleVersion).min(1),
  tests: z.array(RuleTest).default([]),
});
export type Rule = z.infer<typeof Rule>;

/** The version of a rule in force on a day, if any. */
export const versionOn = (rule: Rule, asOf: string): RuleVersion | null =>
  rule.versions.find((v) => v.from <= asOf && (v.until === null || asOf <= v.until)) ?? null;

export type Facts = Record<string, unknown>;
/** A null or missing fact is never "in" a list or a range, so it is always "not in" a list. */
export const holds = (c: Condition, facts: Facts): boolean => {
  const v = facts[c.fact];
  if (c.op === "range") return typeof v === "number" && v >= (c.min ?? 0) && v < (c.below ?? Infinity);
  const has = v !== null && v !== undefined && c.values.some((x) => x === v);
  return c.op === "in" ? has : !has;
};

type Value = z.infer<typeof factValue>;

// The values a version allows for one fact: only these, anything but these, or
// a range. A fact is compared with lists or with ranges, never both (findUnknownWords).
const without = (a: Set<Value>, b: Set<Value>) => new Set([...a].filter((x) => !b.has(x)));
const shared = (a: Set<Value>, b: Set<Value>) => new Set([...a].filter((x) => b.has(x)));
const inside = (a: Set<Value>, b: Set<Value>) => [...a].every((x) => b.has(x));
type Allowed = { only: Set<Value> } | { not: Set<Value> } | { min: number; below: number };
function allowed(when: readonly Condition[]): Map<string, Allowed> {
  const out = new Map<string, Allowed>();
  for (const c of when) {
    const before = out.get(c.fact);
    if (c.op === "range") {
      const r = before && "min" in before ? before : { min: 0, below: Infinity };
      out.set(c.fact, { min: Math.max(r.min, c.min ?? 0), below: Math.min(r.below, c.below ?? Infinity) });
      continue;
    }
    const was = before && !("min" in before) ? before : { not: new Set<Value>() };
    const vs = new Set<Value>(c.values);
    if (c.op === "in") out.set(c.fact, { only: "only" in was ? shared(was.only, vs) : without(vs, was.not) });
    else out.set(c.fact, "only" in was ? { only: without(was.only, vs) } : { not: new Set([...was.not, ...vs]) });
  }
  return out;
}
export const nobody = (when: readonly Condition[]) => [...allowed(when).values()].some((a) => ("only" in a ? a.only.size === 0 : "min" in a && a.min >= a.below));

export const overlap = (a: readonly Condition[], b: readonly Condition[]) => !nobody([...a, ...b]);
/** Everyone `a` covers, `b` covers too. */
function within(a: readonly Condition[], b: readonly Condition[]): boolean {
  const A = allowed(a);
  return [...allowed(b)].every(([fact, y]) => {
    const x = A.get(fact);
    if (!x) return false;
    if ("min" in x || "min" in y) return "min" in x && "min" in y && x.min >= y.min && x.below <= y.below;
    if ("only" in x) return "only" in y ? inside(x.only, y.only) : shared(x.only, y.not).size === 0;
    return "not" in y && inside(y.not, x.not);
  });
}
/** `a` covers only people `b` covers too, and not all of them. */
export const narrower = (a: readonly Condition[], b: readonly Condition[]) => within(a, b) && !within(b, a);

/**
 * Whether `a` is the more specific of two sets of conditions. Narrower always
 * is. Otherwise the company's order decides (`order` in _facts.json, broadest
 * first: business unit, site, level): the one that names the most specific
 * fact, then the next. Facts outside the order, and "not in" lists, settle
 * nothing: `a` must then cover only people `b` does on those.
 */
export function moreSpecific(a: readonly Condition[], b: readonly Condition[], order: readonly string[] = []): boolean {
  if (narrower(a, b)) return true;
  if (!order.length || narrower(b, a)) return false;
  const ranks = (when: readonly Condition[]) => [...new Set(when.filter((c) => c.op !== "notIn").map((c) => order.indexOf(c.fact)))].filter((i) => i >= 0).sort((x, y) => y - x);
  const A = ranks(a), B = ranks(b), at = A.findIndex((x, i) => x !== B[i]);
  if (at < 0 || A[at]! < (B[at] ?? -1)) return false;
  return within(a, b.filter((c) => c.op === "notIn" || !order.includes(c.fact)));
}

export type Picked = { rule: Rule; version: RuleVersion };
export const nameOf = (p: Picked) => `${p.rule.id} v${p.version.version}`;
/** The versions in force on a day that cover these facts. */
export function covering(rules: readonly Rule[], facts: Facts, asOf: string): Picked[] {
  const out: Picked[] = [];
  for (const rule of rules) {
    const version = versionOn(rule, asOf);
    if (version && version.when.every((c) => holds(c, facts))) out.push({ rule, version });
  }
  return out;
}
const byRank = (order: readonly string[]) => (a: Picked, b: Picked) => b.rule.priority - a.rule.priority || (moreSpecific(a.version.when, b.version.when, order) ? -1 : moreSpecific(b.version.when, a.version.when, order) ? 1 : a.rule.id < b.rule.id ? -1 : 1);
/**
 * Which of several lines decides: drop any that another one overrides, then
 * take the highest priority, then the most specific ("10 years or more" before
 * "5 years or more"; a site before its business unit). Rules load only if that always settles it (analysis.ts);
 * the lowest ID is there so the order of files never matters.
 */
export function winner(lines: readonly Picked[], order: readonly string[] = []): Picked | null {
  if (lines.length < 2) return lines[0] ?? null;
  const beaten = new Set(lines.flatMap((c) => c.version.overrides ?? []));
  return lines.filter((c) => !beaten.has(c.rule.id)).sort(byRank(order))[0] ?? null;
}

/** JSON with object keys sorted, so two equal values compare equal whatever their key order. */
export const canon = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) =>
  x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x) ?? "undefined";
export const digest = (v: unknown): string => createHash("sha256").update(canon(v)).digest("hex").slice(0, 16);

/** The day before or after a day. */
export const shiftDay = (iso: string, by: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
