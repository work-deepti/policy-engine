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
  /** Null means not known, or "none" for a fact where that is an answer (no shift). Numbers for facts such as years of service. */
  attributes: z.record(z.string(), z.union([z.string(), z.number(), z.null()])),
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
  /** Which app is asking ("one-app", "orbit-x"), for the decision log. Never a person. */
  caller: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/).optional(),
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

/** Where a value comes from: a law, a standing order, a wage settlement, a company policy, or a system it was read from. */
export const PolicySource = z.object({
  kind: z.enum(["law", "standing-order", "settlement", "policy", "system"]),
  document: z.string().min(3).max(200),
  clause: z.string().max(80).nullable().default(null),
  /** For a state's own law or rules: "Haryana". */
  state: z.string().max(40).nullable().default(null),
});
export type PolicySource = z.infer<typeof PolicySource>;

export const PolicyAnswer = z.object({
  q: z.string(),
  value: z.unknown(),
  /** The rule that decided it; null when no rule covers the question for this person (value is then null). When several made the answer, the one that had the last word; `uses` has them all. */
  rule: RuleRef.nullable(),
  /** In plain words, for "Why?". */
  reason: z.string().nullable(),
  /** Every rule in the answer, when there is more than one: the usual answer and the exceptions and limits that changed it, or all that a check read. */
  uses: z.array(RuleRef).default([]),
  /** "unknown-question" or "bad-context"; the other answers still stand. */
  error: z.string().nullable().default(null),
  /** What the rule's value is taken from; null when the rule doesn't cite anything yet. */
  source: PolicySource.nullable().default(null),
  /** Facts that aren't known and would change the answer ("businessUnit"). The value is then null: the engine can't say. */
  needs: z.array(z.string()).default([]),
});
export type PolicyAnswer = z.infer<typeof PolicyAnswer>;

export const DecideResponse = z.object({
  asOf: IsoDate,
  answers: z.array(PolicyAnswer),
  /** Changes whenever any rule, or how a check works, changes, so a caller can cache answers safely. */
  rulesetHash: z.string(),
  /** Keep this with what was decided (a leave application, an approval): it finds the answer in the decision log. Null when the engine runs in-process. */
  decisionId: z.string().nullable().default(null),
});
export type DecideResponse = z.infer<typeof DecideResponse>;

/** A fact (an attribute of the person, or a context key such as "leaveType") is one of, or none of, these values; or a number from `min` up to, not including, `below`. */
export const PolicyCondition = z.object({
  fact: z.string(),
  op: z.enum(["in", "notIn", "range"]),
  values: z.array(z.union([z.string(), z.number(), z.boolean()])).default([]),
  min: z.number().nullable().default(null),
  below: z.number().nullable().default(null),
});
export type PolicyCondition = z.infer<typeof PolicyCondition>;

/** What an exception changes, and nothing else: values it sets, items it adds to a list, a most or a least that always holds. */
export const PolicyChanges = z.object({
  set: z.record(z.string(), z.unknown()).optional(),
  add: z.array(z.unknown()).min(1).optional(),
  /** Taken out of a list whatever added them: a line that always holds. */
  remove: z.array(z.unknown()).min(1).optional(),
  atMost: z.record(z.string(), z.number()).optional(),
  atLeast: z.record(z.string(), z.number()).optional(),
});
export type PolicyChanges = z.infer<typeof PolicyChanges>;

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
    /** What this version answers; null for an exception, which has `changes`. */
    gives: z.unknown(),
    changes: PolicyChanges.nullable().default(null),
    reason: z.string(),
    approvedBy: z.string(),
    /** What changed from the version before. */
    note: z.string().nullable().default(null),
    source: PolicySource.nullable().default(null),
    /** Rules this version beats wherever both cover someone. */
    overrides: z.array(z.string()).default([]),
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

// ---- Kinds of policy added as data (decision P9) ----

const Code = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_+-]{0,39}$/, "A code is letters, digits, - or _, without spaces.");
const Choices = z.record(Code, z.string().min(1).max(80));
const Name = z.string().regex(/^[a-z][a-zA-Z0-9]{1,39}$/, "A name is one word in camelCase: hotelPerNight.");
export const PolicyFieldType = z.enum(["number", "money", "yesNo", "choice", "text", "time", "steps"]);
export type PolicyFieldType = z.infer<typeof PolicyFieldType>;
/** One value in a topic's answer. Null in a rule means the policy doesn't say. */
export const PolicyTopicField = z.object({
  name: Name,
  label: z.string().min(2).max(80),
  type: PolicyFieldType,
  /** For numbers and money: "a night", "days a year". */
  unit: z.string().max(40).nullable().default(null),
  /** For "choice": what can be chosen, by code. */
  choices: Choices.nullable().default(null),
}).refine((f) => f.type !== "choice" || Object.keys(f.choices ?? {}).length > 0, "A choice needs its choices.");
export type PolicyTopicField = z.infer<typeof PolicyTopicField>;
/** Something the answer depends on that is about the request, not the person: the class of city, the kind of leave. */
export const PolicyTopicAsk = z.object({ name: Name, label: z.string().min(2).max(80), choices: Choices.refine((c) => Object.keys(c).length > 0, "It needs at least one choice.") });
export type PolicyTopicAsk = z.infer<typeof PolicyTopicAsk>;
/** A kind of policy the engine's code doesn't know: what it is called, what its answer holds and what it depends on. Rules answer it like any lookup. */
export const PolicyTopic = z.object({
  id: z.string().regex(/^[a-z][a-zA-Z0-9]{1,39}\.[a-z][a-zA-Z0-9]{1,39}$/, "A topic's ID is area.name: travel.hotel."),
  title: z.string().min(3).max(80),
  asks: z.array(PolicyTopicAsk).max(3).default([]),
  fields: z.array(PolicyTopicField).min(1).max(20),
});
export type PolicyTopic = z.infer<typeof PolicyTopic>;
/** What a rule set adds to the engine's own list of questions and words. It is approved, released and rolled back with the rules. */
export const PolicyAdditions = z.object({
  topics: z.array(PolicyTopic).max(500).default([]),
  /** New values for facts whose list is closed: { level: { SE: "Senior Engineer" } }. */
  words: z.record(z.string(), Choices).default({}),
});
export type PolicyAdditions = z.infer<typeof PolicyAdditions>;

/** A part of a lookup's answer that words can quote, such as the "hours" of "leave.notice". The type is there for topics added as data, so an app can show a value it has never seen. */
export const PolicyValueField = z.object({
  name: z.string(), label: z.string(),
  type: PolicyFieldType.nullable().default(null), unit: z.string().nullable().default(null), choices: z.record(z.string(), z.string()).nullable().default(null),
});
export type PolicyValueField = z.infer<typeof PolicyValueField>;

/** A question the engine answers, from its catalogue. */
export const PolicyQuestionInfo = z.object({
  id: z.string(), title: z.string(), yesNo: z.boolean(), context: z.array(z.string()),
  /** For lookups: the numbers and words in the answer that a text can quote. */
  fields: z.array(PolicyValueField).default([]),
});
export type PolicyQuestionInfo = z.infer<typeof PolicyQuestionInfo>;

export const PolicyCatalogue = z.object({ questions: z.array(PolicyQuestionInfo), rules: z.array(PolicyRuleSummary), rulesetHash: z.string() });
export type PolicyCatalogue = z.infer<typeof PolicyCatalogue>;

/** One line of a policy page, in words. */
export const PolicyPageLine = z.object({
  ruleId: z.string(), version: z.number().int().positive(), title: z.string(), owner: z.string(),
  /** "usual": the answer unless something below changes it; "exception"; "limit": a most or a least that always holds. */
  kind: z.enum(["usual", "exception", "limit"]),
  /** "Everyone", or "Site is North, and time at the company is 5 or more". */
  who: z.string(),
  /** "Hours a quarter, at most: 60". */
  does: z.string(),
  reason: z.string(),
  from: IsoDate, until: IsoDate.nullable(),
  state: z.enum(["past", "now", "next"]),
  overrides: z.array(z.string()),
  source: PolicySource.nullable(),
});
export type PolicyPageLine = z.infer<typeof PolicyPageLine>;
/** A question's rules read as one page: the usual answer, then the exceptions, then the limits. */
export const PolicyPage = z.object({ question: z.string(), title: z.string(), lines: z.array(PolicyPageLine) });
export type PolicyPage = z.infer<typeof PolicyPage>;

/** Everything the rules say for one person, in words, ready to show. An app that shows this shows a new policy the day it is released, without a change to the app. */
export const PolicyOverviewRequest = z.object({ subject: PolicySubject, asOf: IsoDate, caller: DecideRequest.shape.caller });
export type PolicyOverviewRequest = z.infer<typeof PolicyOverviewRequest>;
export const PolicyOverviewLine = z.object({
  /** What it is for, when the answer depends on the request: "Privilege leave". Null when it doesn't. */
  about: z.string().nullable(),
  parts: z.array(z.object({ name: z.string(), label: z.string(), value: z.unknown(), words: z.string() })),
  reason: z.string().nullable(),
  rule: RuleRef.nullable(),
  source: PolicySource.nullable(),
  /** Facts that aren't known and matter; there are then no parts. */
  needs: z.array(z.string()),
});
export type PolicyOverviewLine = z.infer<typeof PolicyOverviewLine>;
export const PolicyOverview = z.object({
  asOf: IsoDate, rulesetHash: z.string(), decisionId: z.string().nullable().default(null),
  policies: z.array(z.object({ q: z.string(), title: z.string(), lines: z.array(PolicyOverviewLine) })),
  /** Questions with rules that can't be listed, because they need an amount or a date first. */
  asksMore: z.array(z.string()),
});
export type PolicyOverview = z.infer<typeof PolicyOverview>;
/**
 * Access (docs/decisions.md, P10): may this person see or do this with that
 * person's data? Nothing is open unless a rule opens it. Never a name: the
 * caller sends both people's attributes, and how the reporting lines link them.
 */
export const PolicyAccessAction = z.enum(["view", "edit", "approve", "start"]);
export type PolicyAccessAction = z.infer<typeof PolicyAccessAction>;
export const PolicyAccessRequest = z.object({
  /** Who is asking: their roles, their own attributes, and what they are assigned to cover on the day ({ division: ["PROD"] }). */
  actor: z.object({
    roles: z.array(z.string().min(1).max(40)).min(1).max(12),
    attributes: PolicySubject.shape.attributes.default({}),
    covers: z.record(z.string(), z.array(z.string().max(80)).max(200)).default({}),
  }),
  /** Whose data it is. */
  target: z.object({ attributes: PolicySubject.shape.attributes }),
  /** It is the asker's own data. */
  self: z.boolean().default(false),
  /** The person reports to the asker, by the reporting lines on the day. */
  reports: z.boolean().default(false),
  /** The kinds of data on the screen ("leave", "pay"), from the tenant's words. */
  data: z.array(z.string().min(1).max(40)).min(1).max(40),
  asOf: IsoDate,
  caller: DecideRequest.shape.caller,
});
export type PolicyAccessRequest = z.infer<typeof PolicyAccessRequest>;
export const PolicyAccessRight = z.object({
  data: z.string(),
  /** Empty: closed. */
  can: z.array(PolicyAccessAction),
  /** The rules that opened it, or what keeps it closed, in words. */
  reason: z.string(),
  rules: z.array(RuleRef),
  /** What a rule that always holds took away. */
  refused: z.array(z.object({ action: PolicyAccessAction, rule: RuleRef, reason: z.string() })).default([]),
  /** Facts that aren't known and would change the answer; until they are, what depends on them stays closed. */
  needs: z.array(z.string()).default([]),
});
export type PolicyAccessRight = z.infer<typeof PolicyAccessRight>;
/** In the decision log each kind of data is one line, with `q` "access.rights:<data>". */
export const PolicyAccess = z.object({ asOf: IsoDate, rulesetHash: z.string(), decisionId: z.string().nullable().default(null), rights: z.array(PolicyAccessRight) });
export type PolicyAccess = z.infer<typeof PolicyAccess>;

export const PolicyPageList = z.object({ asOf: IsoDate, rulesetHash: z.string(), pages: z.array(PolicyPage) });
export type PolicyPageList = z.infer<typeof PolicyPageList>;

/** "Why?" beside a number on a screen: the rule, its version and date, in words. */
export const PolicyWhy = z.object({ rule: RuleRef, reason: z.string() });
export type PolicyWhy = z.infer<typeof PolicyWhy>;

// ---- Evidence: the decision log and shadow runs ----

/** One logged answer. It says what was decided and by which rule, never about whom: no attributes, no staff ID, no context. */
export const PolicyDecisionRecord = z.object({
  decisionId: z.string(),
  at: z.string(),
  caller: z.string().nullable(),
  q: z.string(),
  asOf: IsoDate,
  ruleId: z.string().nullable(),
  version: z.number().int().nullable(),
  /** For a check: every rule it read, as "LV-NOTICE-PL v1". */
  uses: z.array(z.string()),
  rulesetHash: z.string(),
  /** "yes", "no", "value" (a lookup that isn't yes or no), "none" (no rule covers it), "cant-say" (a fact isn't known) or "error". */
  outcome: z.enum(["yes", "no", "value", "none", "cant-say", "error"]),
  /** The names of the facts that weren't known. */
  needs: z.array(z.string()).default([]),
});
export type PolicyDecisionRecord = z.infer<typeof PolicyDecisionRecord>;
export const PolicyDecisionList = z.object({ decisions: z.array(PolicyDecisionRecord) });
export type PolicyDecisionList = z.infer<typeof PolicyDecisionList>;

/** Compare the engine with what the system of record did, without serving the engine's answer. */
export const PolicyShadowRequest = z.object({
  subject: PolicySubject,
  asOf: IsoDate,
  question: PolicyQuestion,
  /** What the system of record gave: the whole value, or for an object just the parts to compare ({ ok: true }). */
  actual: z.unknown(),
});
export type PolicyShadowRequest = z.infer<typeof PolicyShadowRequest>;
export const PolicyShadowResult = z.object({ match: z.boolean(), answer: PolicyAnswer });
export type PolicyShadowResult = z.infer<typeof PolicyShadowResult>;
/** Shadow results so far, a line per question, deciding rule and rule set. A mismatch is something for the rule's owner to explain. */
export const PolicyShadowSummary = z.object({
  lines: z.array(z.object({ q: z.string(), ruleId: z.string().nullable(), version: z.number().int().nullable(), rulesetHash: z.string(), matched: z.number().int(), mismatched: z.number().int(), lastAt: z.string() })),
});
export type PolicyShadowSummary = z.infer<typeof PolicyShadowSummary>;

// ---- Changing rules: draft, check, dry run, approve, release (Policy studio) ----

/** Who is acting. The caller (Studio's BFF) has signed them in; the engine checks what they may do. */
export const PolicyActor = z.object({
  /** A staff ID, never a name. */
  id: z.string().min(1).max(40),
  can: z.array(z.enum(["draft", "approve", "release"])),
  /** Rule owners they act for ("Leave policy, HR"); "*" for all. An approver must act for every owner a change touches. */
  owners: z.array(z.string()).default([]),
});
export type PolicyActor = z.infer<typeof PolicyActor>;

/** Rules as a change proposes them: each the whole rule, new versions included. Checked when asked, so half-written drafts can be saved. */
const DraftRule = z.record(z.string(), z.unknown());
export const PolicyChangeState = z.enum(["draft", "in-review", "approved", "released", "withdrawn"]);
export type PolicyChangeState = z.infer<typeof PolicyChangeState>;

export const PolicyChange = z.object({
  id: z.string(),
  title: z.string(),
  why: z.string(),
  state: PolicyChangeState,
  rules: z.array(DraftRule),
  /** Topics and words these rules need that the engine doesn't have yet. */
  additions: PolicyAdditions.default({ topics: [], words: {} }),
  /** Everyone who edited it. None of them may approve it. */
  makers: z.array(z.string()),
  approvedBy: z.string().nullable(),
  releaseId: z.number().int().nullable(),
  updatedAt: z.string(),
  history: z.array(z.object({ at: z.string(), by: z.string(), what: z.string(), note: z.string().nullable() })),
});
export type PolicyChange = z.infer<typeof PolicyChange>;
export const PolicyChangeList = z.object({ changes: z.array(PolicyChange) });
export type PolicyChangeList = z.infer<typeof PolicyChangeList>;

export const PolicyChangeSave = z.object({
  actor: PolicyActor,
  title: z.string().trim().min(3).max(120),
  /** Why the rules change, for whoever approves it. */
  why: z.string().trim().min(3).max(1000),
  rules: z.array(DraftRule).min(1).max(300),
  additions: PolicyAdditions.default({ topics: [], words: {} }),
});
export type PolicyChangeSave = z.infer<typeof PolicyChangeSave>;

export const PolicyChangeAction = z.object({
  actor: PolicyActor,
  action: z.enum(["submit", "approve", "return", "withdraw", "release"]),
  note: z.string().trim().max(1000).optional(),
});
export type PolicyChangeAction = z.infer<typeof PolicyChangeAction>;

/** Problems stop a change; warnings are for the approver to weigh. */
export const PolicyChangeCheck = z.object({ problems: z.array(z.string()), warnings: z.array(z.string()) });
export type PolicyChangeCheck = z.infer<typeof PolicyChangeCheck>;

/** Who would this change affect? The caller sends counts of people by attributes, never people. Nothing is stored. */
export const PolicyDryRunRequest = z.object({
  population: z.array(z.object({ attributes: PolicySubject.shape.attributes, people: z.number().int().positive() })).min(1).max(20_000),
  /** The days to compare; by default, each day a changed version starts, or stops. */
  dates: z.array(IsoDate).min(1).max(12).optional(),
});
export type PolicyDryRunRequest = z.infer<typeof PolicyDryRunRequest>;
export const PolicyDryRun = z.object({
  effects: z.array(z.object({
    q: z.string(),
    context: z.record(z.string(), PolicyFact),
    asOf: IsoDate,
    before: z.unknown(), after: z.unknown(),
    ruleBefore: z.string().nullable(), ruleAfter: z.string().nullable(),
    /** How many people; null when it is 1 to 4, shown as "fewer than 5". */
    people: z.number().int().nullable(),
  })),
});
export type PolicyDryRun = z.infer<typeof PolicyDryRun>;

/** Try someone: the same request (DecideRequest) answered by the live rules and by the change. Not logged. */
export const PolicyTry = z.object({ before: DecideResponse, after: DecideResponse });
export type PolicyTry = z.infer<typeof PolicyTry>;

/** A rule set that was made live. Never edited; going back makes a new one. */
export const PolicyRelease = z.object({
  id: z.number().int(),
  kind: z.enum(["import", "change", "rollback"]),
  at: z.string(),
  by: z.string(),
  rulesetHash: z.string(),
  /** The change it came from, or the release it went back to. */
  changeId: z.string().nullable(),
  rolledBackTo: z.number().int().nullable(),
  /** Why, for a rollback. */
  note: z.string().nullable().default(null),
  live: z.boolean(),
});
export type PolicyRelease = z.infer<typeof PolicyRelease>;
export const PolicyReleaseList = z.object({ releases: z.array(PolicyRelease) });
export type PolicyReleaseList = z.infer<typeof PolicyReleaseList>;
export const PolicyRollbackRequest = z.object({ actor: PolicyActor, to: z.number().int().positive(), note: z.string().trim().min(3).max(1000) });
export type PolicyRollbackRequest = z.infer<typeof PolicyRollbackRequest>;

/** The Policy Engine's own API (apps/policy). Only the BFF's policy adapter calls it. */
export const policyRoutes = {
  decide: "/v1/decide",
  rules: "/v1/rules",
  pages: "/v1/pages",
  overview: "/v1/overview",
  access: "/v1/access",
  health: "/healthz",
  shadow: "/v1/shadow",
  /** From here on, only with the admin key. */
  decisions: "/v1/decisions",
  changes: "/v1/changes",
  releases: "/v1/releases",
  rollback: "/v1/releases/rollback",
} as const;
/** Header that carries the shared key when the engine is set to need one. */
export const POLICY_KEY_HEADER = "x-policy-key";
