// The Policy Engine's Decision API (docs/policy/PLAN.md). Any app asks a batch
// of questions about one person as of a date; each answer carries its value,
// the rule that gave it and a reason in plain words, so every screen can say
// "Why?". The engine is a shared service; the BFF reaches it only through
// PolicyPort. The rules themselves (their files and checks) are in @one/policy.
import { z } from "zod";
import { IsoDate } from "./common.ts";

/** Who is asking about: attributes only (persona, site, grade…), never a name. */
export const PolicySubject = z.object({
  /** For audit on the engine's side; rules never read it. */
  employeeId: z.string().optional(),
  attributes: z.record(z.string(), z.string().nullable()),
});
export type PolicySubject = z.infer<typeof PolicySubject>;

export const PolicyFact = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export type PolicyFact = z.infer<typeof PolicyFact>;

/** One question: its ID from the engine's catalogue ("leave.reasons"), and its context ({ leaveType: "CL" }). */
export const PolicyQuestion = z.object({ q: z.string().min(1).max(80), context: z.record(z.string(), PolicyFact).default({}) });
export type PolicyQuestion = z.infer<typeof PolicyQuestion>;

export const DecideRequest = z.object({
  subject: PolicySubject,
  /** The day the answer is for (YYYY-MM-DD): rules in force on that day decide. */
  asOf: IsoDate,
  questions: z.array(PolicyQuestion).min(1).max(50),
});
export type DecideRequest = z.infer<typeof DecideRequest>;

/** The rule, and which version of it, that gave an answer. */
export const RuleRef = z.object({
  id: z.string(),
  version: z.number().int().positive(),
  title: z.string(),
  from: IsoDate,
  until: IsoDate.nullable(),
});
export type RuleRef = z.infer<typeof RuleRef>;

export const PolicyAnswer = z.object({
  q: z.string(),
  value: z.unknown(),
  /** The rule that decided it; null when no rule covers the question for this person (value is then null). */
  rule: RuleRef.nullable(),
  /** In plain words, for "Why?". */
  reason: z.string().nullable(),
  /** For a check that reads several rules: every rule it read. */
  uses: z.array(RuleRef).default([]),
  /** "unknown-question" or "bad-context"; the other answers still stand. */
  error: z.string().nullable().default(null),
});
export type PolicyAnswer = z.infer<typeof PolicyAnswer>;

export const DecideResponse = z.object({
  asOf: IsoDate,
  answers: z.array(PolicyAnswer),
  /** Changes whenever any rule changes, so a caller can cache answers safely. */
  rulesetHash: z.string(),
});
export type DecideResponse = z.infer<typeof DecideResponse>;

/** A fact (an attribute of the person, or a context key such as "leaveType") is one of, or none of, these values. */
export const PolicyCondition = z.object({
  fact: z.string(),
  op: z.enum(["in", "notIn"]),
  values: z.array(z.union([z.string(), z.number(), z.boolean()])),
});
export type PolicyCondition = z.infer<typeof PolicyCondition>;

/** A rule as the engine lists it: what it answers, who owns it, its versions and the checks it must pass. */
export const PolicyRuleSummary = z.object({
  id: z.string(),
  question: z.string(),
  title: z.string(),
  owner: z.string(),
  /** When two rules cover the same person, the higher wins. */
  priority: z.number().int().default(0),
  versions: z.array(z.object({
    version: z.number().int().positive(),
    from: IsoDate,
    until: IsoDate.nullable(),
    /** Every condition must hold; none means everyone the question is asked about. */
    when: z.array(PolicyCondition).default([]),
    /** What this version answers. */
    gives: z.unknown(),
    reason: z.string(),
    approvedBy: z.string(),
    /** What changed from the version before. */
    note: z.string().nullable().default(null),
  })),
  tests: z.number().int().nonnegative(),
  /** The checks themselves: these facts on this day give this answer, from this rule (or `by`; "none" for no rule). */
  cases: z.array(z.object({
    name: z.string(),
    asOf: IsoDate,
    facts: z.record(z.string(), PolicyFact),
    expect: z.unknown(),
    by: z.string().nullable().default(null),
  })).default([]),
});
export type PolicyRuleSummary = z.infer<typeof PolicyRuleSummary>;

/** A question the engine answers, from its catalogue. */
/** A part of a lookup's answer that words can quote, such as the "hours" of "leave.notice". */
export const PolicyValueField = z.object({ name: z.string(), label: z.string() });
export type PolicyValueField = z.infer<typeof PolicyValueField>;

export const PolicyQuestionInfo = z.object({
  id: z.string(), title: z.string(), yesNo: z.boolean(), context: z.array(z.string()),
  /** For lookups: the numbers and words in the answer that a text can quote. */
  fields: z.array(PolicyValueField).default([]),
});
export type PolicyQuestionInfo = z.infer<typeof PolicyQuestionInfo>;

export const PolicyCatalogue = z.object({ questions: z.array(PolicyQuestionInfo), rules: z.array(PolicyRuleSummary), rulesetHash: z.string() });
export type PolicyCatalogue = z.infer<typeof PolicyCatalogue>;

/** "Why?" beside a number on a screen: the rule, its version and date, in words. */
export const PolicyWhy = z.object({ rule: RuleRef, reason: z.string() });
export type PolicyWhy = z.infer<typeof PolicyWhy>;

/** The Policy Engine's own API (apps/policy). Only the BFF's policy adapter calls it. */
export const policyRoutes = {
  decide: "/v1/decide",
  rules: "/v1/rules",
  health: "/healthz",
} as const;
/** Header that carries the shared key when the engine is set to need one. */
export const POLICY_KEY_HEADER = "x-policy-key";
