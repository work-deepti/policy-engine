// A rule is a small, dated, owned document (docs/policy/PLAN.md). It answers
// one question from the catalogue for the people its conditions cover, and
// keeps every version it has had, each with the dates it was in force, a
// reason in plain words and who approved it. Its tests travel with it.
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
  /** When two rules cover the same person, the higher priority wins; then the one with more conditions. */
  priority: z.number().int().default(0),
  versions: z.array(RuleVersion).min(1),
  tests: z.array(RuleTest).default([]),
});
export type Rule = z.infer<typeof Rule>;

/** The version of a rule in force on a day, if any. */
export const versionOn = (rule: Rule, asOf: string): RuleVersion | null =>
  rule.versions.find((v) => v.from <= asOf && (v.until === null || asOf <= v.until)) ?? null;
