// A rule is a small, dated, owned document (docs/policy/PLAN.md). It answers
// one question from the catalogue for the people its conditions cover, and
// keeps every version it has had, each with the dates it was in force, a
// reason in plain words and who approved it. Its tests travel with it.
import { createHash } from "node:crypto";
import { PolicySource } from "@one/contract";
import { z } from "zod";

const date = z.iso.date();
const factValue = z.union([z.string(), z.number(), z.boolean()]);

/** A fact (a subject attribute such as "locationKind", or a context key such as "leaveType") is one of, or none of, these values. */
export const Condition = z.object({
  fact: z.string().min(1),
  op: z.enum(["in", "notIn"]),
  values: z.array(factValue).min(1),
});
export type Condition = z.infer<typeof Condition>;

export const RuleVersion = z.object({
  version: z.number().int().positive(),
  /** In force from this day, both ends included; `until` null means open. */
  from: date,
  until: date.nullable().default(null),
  /** Every condition must hold; none means everyone the question is asked about. */
  when: z.array(Condition).default([]),
  /** The answer; its shape is the question's (checked when rules load). */
  gives: z.unknown(),
  reason: z.string().min(10).max(300),
  approvedBy: z.string().min(2),
  /** What changed from the version before. */
  note: z.string().max(300).optional(),
  /** The law, settlement or policy the value comes from. */
  source: PolicySource.optional(),
  /** Rules this version beats wherever both cover someone, when neither is simply narrower. */
  overrides: z.array(z.string()).optional(),
});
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
  /** When two rules cover the same person: one that overrides the other wins, then the higher priority, then the one with more conditions. */
  priority: z.number().int().default(0),
  versions: z.array(RuleVersion).min(1),
  tests: z.array(RuleTest).default([]),
});
export type Rule = z.infer<typeof Rule>;

/** The version of a rule in force on a day, if any. */
export const versionOn = (rule: Rule, asOf: string): RuleVersion | null =>
  rule.versions.find((v) => v.from <= asOf && (v.until === null || asOf <= v.until)) ?? null;

export type Facts = Record<string, unknown>;
/** A null or missing fact is never "in" a list, so it is always "not in" one. */
export const holds = (c: Condition, facts: Facts): boolean => {
  const v = facts[c.fact];
  const has = v !== null && v !== undefined && c.values.some((x) => x === v);
  return c.op === "in" ? has : !has;
};

export type Picked = { rule: Rule; version: RuleVersion };
/**
 * The rule that decides, among one question's rules: of those covering these
 * facts on the day, drop any that another one overrides, then take the highest
 * priority, then the most conditions. Rules load only if that always settles
 * it (analysis.ts); the lowest ID is there so the order of files never matters.
 */
export function pickRule(rules: readonly Rule[], facts: Facts, asOf: string): Picked | null {
  const covering: Picked[] = [];
  for (const rule of rules) {
    const version = versionOn(rule, asOf);
    if (version && version.when.every((c) => holds(c, facts))) covering.push({ rule, version });
  }
  if (covering.length < 2) return covering[0] ?? null;
  const beaten = new Set(covering.flatMap((c) => c.version.overrides ?? []));
  return covering.filter((c) => !beaten.has(c.rule.id)).sort((a, b) =>
    b.rule.priority - a.rule.priority || b.version.when.length - a.version.when.length || (a.rule.id < b.rule.id ? -1 : 1))[0] ?? null;
}

/** JSON with object keys sorted, so two equal values compare equal whatever their key order. */
export const canon = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) =>
  x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x) ?? "undefined";
export const digest = (v: unknown): string => createHash("sha256").update(canon(v)).digest("hex").slice(0, 16);

/** The day before or after a day. */
export const shiftDay = (iso: string, by: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
