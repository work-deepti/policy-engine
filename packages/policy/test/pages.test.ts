// Policy pages on the real engine: the 38 cases, seven changes and four
// careless mistakes the format was chosen on (docs/policy/FORMAT-OPTIONS.md),
// for a made-up company. The cases are in fixtures/page-cases.ts.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { PolicyChanges } from "@one/contract";
import { canon, changedReleased, checkRules, createEngine, FactList, recordReleased, Rule as RuleShape, workOutAll, type Condition, type Rule, type RuleVersion } from "../src/index.ts";
import { at, CASES, CHANGES, type Facts, type Value } from "./fixtures/page-cases.ts";

const JAN = "2027-01-01", D31 = "2026-12-31";
const facts = FactList.parse({ coversFrom: "2026-01-01", facts: {
  leaveType: { label: "Leave type", values: { PL: "Privilege leave", CL: "Casual leave" } },
  site: { label: "Site" }, state: { label: "State" }, employment: { label: "Employment type" },
  serviceYears: { label: "Years of service", kind: "number" }, amountInr: { label: "Amount in ₹", kind: "number" },
} });

const is = (fact: string, ...values: string[]): Condition => ({ fact, op: "in", values });
const from = (fact: string, min: number): Condition => ({ fact, op: "range", min });
const PL = is("leaveType", "PL"), CL = is("leaveType", "CL"), SOUTH = is("site", "South"), NORTH = is("site", "North"), A = is("state", "A"), TRAINEE = is("employment", "trainee");
type Line = { when?: Condition[]; from?: string; until?: string; beats?: string[]; gives?: unknown } & PolicyChanges;
const ver = ({ when = [], from: f = "2026-01-01", until, beats, gives, ...changes }: Line, version = 1): RuleVersion =>
  ({ version, from: f, until: until ?? null, when, ...(gives === undefined ? { changes } : { gives }), reason: "Because a test says so.", approvedBy: "Tester", ...(beats ? { overrides: beats } : {}) });
const rule = (question: string, id: string, ...lines: Line[]): Rule => ({ id, question, title: id, owner: "Test", priority: 0, versions: lines.map((l, i) => ver(l, i + 1)), tests: [] });
const hours = (quarterCap: number, nearCapFrom: number, maxPerDay = 16) => ({ quarterCap, nearCapFrom, maxPerDay });
const part = (quarterCap: number, nearCapFrom: number) => ({ quarterCap, nearCapFrom });
const reason = (label: string) => ({ code: label.toUpperCase().replace(/\W/g, "").slice(0, 8), label, needsDetails: false });
const step = (label: string) => ({ role: label.toLowerCase().replace(" ", "-"), label });
const DATES: Record<string, string> = { "26 Jan": "2027-01-26", "15 Aug": "2027-08-15", "2 Oct": "2027-10-02", "14 Jan": "2027-01-14" };
const holiday = (name: string) => ({ date: DATES[name]!, name });
const REASONS = ["Personal", "Family", "Festival", "Bank"].map(reason);

const COMPANY: Rule[] = [
  rule("extraHours.limits", "EXH", { gives: hours(50, 42) }),
  rule("extraHours.limits", "EXH-TRAINEE", { when: [TRAINEE], set: hours(24, 20, 10), beats: ["EXH-NORTH"] }),
  rule("extraHours.limits", "EXH-NORTH", { when: [NORTH], from: JAN, until: "2027-03-31", set: part(60, 52) }),
  rule("extraHours.limits", "EXH-LAW-A", { when: [A], from: "2027-02-01", atMost: part(48, 40) }),
  rule("leave.entitlement", "PL", { when: [PL], gives: { annualDays: 12 } }),
  rule("leave.entitlement", "PL-5", { when: [PL, from("serviceYears", 5)], set: { annualDays: 15 } }),
  rule("leave.entitlement", "PL-10", { when: [PL, from("serviceYears", 10)], set: { annualDays: 18 } }),
  rule("leave.entitlement", "PL-SOUTH", { when: [PL, SOUTH, is("employment", "workman")], until: "2027-12-31", atLeast: { annualDays: 14 } }),
  rule("leave.entitlement", "CL", { when: [CL], gives: { annualDays: 6 } }),
  rule("leave.notice", "NOT-PL", { when: [PL], gives: { fromDays: 3, hours: 48 } }),
  rule("leave.notice", "NOT-SOUTH", { when: [PL, SOUTH], set: { hours: 72 } }),
  rule("leave.notice", "NOT-CL", { when: [CL], gives: { fromDays: null, hours: null } }),
  rule("leave.reasons", "RSN", { gives: REASONS }),
  rule("leave.reasons", "RSN-NORTH", { when: [CL, NORTH], add: [reason("Shift change")] }),
  rule("approvals.steps", "TRV-1", { gives: [step("Manager")] }),
  rule("approvals.steps", "TRV-2", { when: [from("amountInr", 25_000)], add: [step("Function head")] }),
  rule("approvals.steps", "TRV-3", { when: [from("amountInr", 100_000)], add: [step("Finance")] }),
  rule("calendar.holidays", "HOL", { gives: ["26 Jan", "15 Aug", "2 Oct"].map(holiday) }),
  rule("calendar.holidays", "HOL-SOUTH", { when: [SOUTH], add: [holiday("14 Jan")] }),
];

// The cases are in the study's words; the engine's catalogue has its own.
const QUESTION: Record<string, string> = { extraHours: "extraHours.limits", entitlement: "leave.entitlement", notice: "leave.notice", reasons: "leave.reasons", approvers: "approvals.steps", holidays: "calendar.holidays" };
function asked(rules: readonly Rule[], q: string, asOf: string, f: Facts) {
  const { service, amount, leaveType, ...rest } = f;
  const context = { ...(leaveType === undefined ? {} : { leaveType }), ...(q === "approvers" ? { request: "travel", amountInr: amount! } : {}) };
  return createEngine(rules, { facts }).decide({ subject: { attributes: { ...rest, serviceYears: service ?? null } }, asOf, questions: [{ q: QUESTION[q]!, context }] }).answers[0]!;
}
function inEngineWords(q: string, v: Value | null): unknown {
  if (!v) return null;
  if (q === "extraHours") return hours(v.cap as number, v.warn as number, v.maxDay as number);
  if (q === "entitlement") return { annualDays: v.days };
  if ("list" in v) return (v.list as string[]).map((x) => (q === "reasons" ? reason(x) : q === "approvers" ? step(x) : holiday(x)));
  return v;
}
const same = (rules: readonly Rule[], q: string, asOf: string, f: Facts, v: Value | null, message?: string) => {
  const got = asked(rules, q, asOf, f);
  assert.equal(got.error, null, got.reason ?? "");
  assert.equal(canon(got.value), canon(inEngineWords(q, v)), message);
  return got;
};
/** A copy with some rules replaced or added. */
const edited = (...rules: Rule[]) => [...COMPANY.filter((r) => !rules.some((x) => x.id === r.id)), ...rules];

test("the made-up company's pages load", () => assert.deepEqual(checkRules(COMPANY, facts), []));

describe("the 38 cases", () => {
  for (const c of CASES) test(`${c.n}. ${c.group}: ${c.name}`, () => {
    const got = same(COMPANY, c.q, c.asOf, c.facts, c.expect);
    assert.deepEqual(got.needs, c.needs ? [c.needs === "service" ? "serviceYears" : c.needs] : []);
    if (got.value !== null) assert.ok(got.rule && got.reason, "every answer names its rule and says why");
    else assert.equal(got.rule, null);
  });
});

describe("the seven changes", () => {
  const usual = (maxPerDay: number) => rule("extraHours.limits", "EXH", { gives: hours(50, 42), until: D31 }, { gives: hours(50, 42, maxPerDay), from: JAN });
  const EDITS: Record<string, Rule[]> = {
    daily: [usual(12)],
    reason: [rule("leave.reasons", "RSN", { gives: REASONS, until: D31 }, { gives: [...REASONS, reason("Wedding")], from: JAN })],
    both: [rule("extraHours.limits", "EXH-TRAINEE-NORTH", { when: [TRAINEE, NORTH], from: "2027-04-01", set: part(30, 26) })],
    law: [rule("extraHours.limits", "EXH-LAW-A", { when: [A], from: "2027-02-01", until: "2027-06-30", atMost: part(48, 40) }, { when: [A], from: "2027-07-01", atMost: part(45, 37) })],
    site: [rule("leave.notice", "NOT-EAST", { when: [PL, is("site", "East")], from: JAN, set: { hours: 24 } })],
    below: [rule("extraHours.limits", "EXH-HILL", { when: [is("site", "Hill"), { fact: "employment", op: "notIn", values: ["trainee"] }], from: JAN, set: part(40, 34) })],
    extend: [rule("leave.entitlement", "PL-SOUTH", { when: [PL, SOUTH, is("employment", "workman")], until: "2028-12-31", atLeast: { annualDays: 14 } })],
  };
  for (const change of CHANGES) test(change.name, () => {
    const rules = edited(...EDITS[change.id]!);
    assert.deepEqual(checkRules(rules, facts), []);
    for (const [q, asOf, f, v] of change.expect) same(rules, q, asOf, f, v, `${asOf} ${JSON.stringify(f)}`);
  });
});

describe("careless mistakes", () => {
  test("changing only the usual answer reaches everyone whose exception doesn't say otherwise", () => {
    const rules = edited(rule("extraHours.limits", "EXH", { gives: hours(50, 42), until: D31 }, { gives: hours(50, 42, 12), from: JAN }));
    for (const site of ["North", "Hill", "South", "West"]) for (const day of [JAN, "2027-02-01", "2027-05-01"]) for (const [who, most] of [["permanent", 12], ["trainee", 10]] as const)
      assert.equal((asked(rules, "extraHours", day, at(site, who)).value as { maxPerDay: number }).maxPerDay, most, `${site} ${who} ${day}`);
  });
  test("an exception that forgets trainees is refused, naming both", () => {
    assert.match(checkRules(edited(rule("extraHours.limits", "EXH-SOUTH", { when: [SOUTH], from: JAN, set: part(55, 47) })), facts)[0]!, /EXH-TRAINEE v1 and EXH-SOUTH v1 can both cover/);
  });
  test("70 hours at North is held to the law's 48, and the author is told", () => {
    const rules = edited(rule("extraHours.limits", "EXH-SUMMER", { when: [NORTH, { fact: "employment", op: "notIn", values: ["trainee"] }], from: "2027-05-01", until: "2027-06-30", set: part(70, 62) }));
    assert.deepEqual(checkRules(rules, facts), []);
    const got = same(rules, "extraHours", "2027-05-10", at("North"), { cap: 48, warn: 40, maxDay: 16 });
    assert.equal(got.rule?.id, "EXH-LAW-A", "the law had the last word");
    assert.deepEqual(got.uses.map((u) => u.id).sort(), ["EXH", "EXH-LAW-A", "EXH-SUMMER"]);
    assert.ok(workOutAll(rules, facts).held.some((h) => h.words === 'EXH-SUMMER v1 says 70 for "quarterCap", but EXH-LAW-A v1 holds it to 48 for some people.'));
  });
  test("the order of the lines never matters", () => {
    for (const order of [[...COMPANY].reverse(), [...COMPANY].sort((a, b) => (a.id < b.id ? -1 : 1))]) for (const c of CASES) same(order, c.q, c.asOf, c.facts, c.expect);
  });
});

describe("what a page may say", () => {
  const problems = (r: Rule) => checkRules(edited(r), facts).join("\n");
  const X = "extraHours.limits";
  test("changes that don't fit the answer are refused", () => {
    assert.match(problems(rule(X, "X", { when: [SOUTH], set: { cap: 5 } })), /"cap" isn't part of this answer \(quarterCap, nearCapFrom, maxPerDay\)/);
    assert.match(problems(rule(X, "X", { when: [SOUTH], set: { quarterCap: "lots" } })), /"lots" can't be the value of "quarterCap"/);
    assert.match(problems(rule(X, "X", { when: [SOUTH], atMost: { maxPerDay: 40 } })), /40 can't be the limit of "maxPerDay"/);
    assert.match(problems(rule(X, "X", { when: [SOUTH], add: ["more"] })), /"add" is for answers that are a list/);
    assert.match(problems(rule("leave.reasons", "X", { when: [SOUTH], add: [{ code: "x" }] })), /can't be added to this list/);
    assert.match(problems(rule("leave.reasons", "X", { when: [SOUTH], set: { list: [] } })), /give the whole answer instead/);
  });
  test("a misspelt change, both kinds of answer, or neither, isn't a rule", () => {
    const parses = (v: object) => { const r = rule(X, "EXH-X", { set: { maxPerDay: 9 } }); return RuleShape.safeParse({ ...r, versions: [{ ...r.versions[0], ...v }] }).success; };
    assert.equal(parses({}), true);
    assert.equal(parses({ changes: { set: { maxPerDay: 9 }, atmost: { quarterCap: 40 } } }), false);
    assert.equal(parses({ gives: hours(50, 42) }), false);
    assert.equal(parses({ changes: {} }), false);
    assert.equal(parses({ changes: undefined }), false);
    assert.equal(parses({ when: [{ fact: "serviceYears", op: "range", min: 10, below: 5 }] }), false);
  });
  test("a released exception can't be edited", () => {
    const released = recordReleased(COMPANY);
    assert.deepEqual(changedReleased(COMPANY, released), []);
    assert.match(changedReleased(edited(rule(X, "EXH-LAW-A", { when: [A], from: "2027-02-01", atMost: part(52, 40) })), released)[0]!, /can't be changed/);
  });
  test("lines that make no sense together are refused", () => {
    assert.match(problems(rule(X, "X", { when: [SOUTH, { fact: "employment", op: "notIn", values: ["trainee"] }], set: { quarterCap: 30 } })), /together don't make a usable answer.*It warns after the cap/s);
    assert.match(problems(rule(X, "X", { when: [NORTH], from: "2027-02-01", atLeast: { quarterCap: 55 } })), /the least "quarterCap" can be \(55\) is more than the most \(48\)/);
    assert.match(problems(rule("leave.reasons", "X", { when: [SOUTH], add: [reason("Bank")] })), /A reason is in the list twice/);
  });
  test("a limit on a value that can be blank is refused", () => {
    assert.match(problems(rule("leave.notice", "X", { when: [SOUTH], atMost: { hours: 60 } })), /limits "hours", but NOT-CL v1 gives it no number/);
  });
  test("an exception with no usual answer under it leaves a gap", () => {
    assert.match(checkRules([rule(X, "X", { set: part(30, 26) })], facts)[0]!, /no rule answers from 2026-01-01/);
  });
  test("numbers need ranges, words need lists, and a fact must be sent", () => {
    assert.match(problems(rule(X, "X", { when: [{ fact: "serviceYears", op: "in", values: [5] }], set: { maxPerDay: 9 } })), /"serviceYears" is a number, so it needs a range/);
    assert.match(problems(rule(X, "X", { when: [from("site", 5)], set: { maxPerDay: 9 } })), /"site" is not a number, so it needs a list/);
    const unsent = FactList.parse({ ...facts, facts: { ...facts.facts, state: { label: "State", sent: false } } });
    assert.match(checkRules(COMPANY, unsent).join("\n"), /EXH-LAW-A v1: callers don't send "state" yet/);
  });
});

describe("a fact that isn't known", () => {
  test("one that wasn't sent is the same as one that isn't known, and is named in words", () => {
    const got = createEngine(COMPANY, { facts }).decide({ subject: { attributes: { employment: "permanent" } }, asOf: "2027-02-01", questions: [{ q: "extraHours.limits", context: {} }] }).answers[0]!;
    assert.deepEqual(got.needs.sort(), ["site", "state"]);
    assert.match(got.reason!, /^Can't say: (site and state|state and site) aren't known for this person\.$/);
  });
  test("a number of the wrong kind isn't a known fact", () => {
    for (const service of ["6", -1, Number.NaN]) assert.deepEqual(asked(COMPANY, "entitlement", "2026-12-22", { ...at("West"), leaveType: "PL", service }).needs, ["serviceYears"], String(service));
  });
  test("for a fact where nothing is an answer, null is known", () => {
    const list = FactList.parse({ coversFrom: "2026-01-01", facts: { shiftCode: { label: "Shift", whenMissing: "none" } } });
    const e = createEngine([rule("extraHours.limits", "E", { gives: hours(50, 42) }), rule("extraHours.limits", "E-NIGHT", { when: [is("shiftCode", "N")], set: { maxPerDay: 8 } })], { facts: list });
    const ask = (attributes: Record<string, string | null>) => e.decide({ subject: { attributes }, asOf: JAN, questions: [{ q: "extraHours.limits", context: {} }] }).answers[0]!;
    assert.equal((ask({ shiftCode: null }).value as { maxPerDay: number }).maxPerDay, 16);
    assert.deepEqual(ask({}).needs, ["shiftCode"], "not sent at all");
  });
  test("a check that reads an unknown can't say either", () => {
    const got = createEngine(COMPANY, { facts }).decide({ subject: { attributes: { ...at(null) as Record<string, string | null>, serviceYears: 2 } }, asOf: JAN, questions: [{ q: "extraHours.check", context: { usedHours: 55, hours: 2 } }] }).answers[0]!;
    assert.equal(got.value, null);
    assert.deepEqual(got.needs, ["site"]);
  });
});

test("a page reads as the usual answer, the exceptions, then the limits", () => {
  const page = createEngine(COMPANY, { facts }).pages("2027-01-15").pages.find((p) => p.question === "extraHours.limits")!;
  assert.deepEqual(page.lines.map((l) => [l.kind, l.who, l.state]), [
    ["usual", "Everyone", "now"], ["exception", "Site is North", "now"], ["exception", "Employment type is trainee", "now"], ["limit", "State is A", "next"]]);
  assert.match(page.lines[3]!.does, /never more than 48/);
  const pl = createEngine(COMPANY, { facts }).pages("2027-01-15").pages.find((p) => p.question === "leave.entitlement")!;
  assert.ok(pl.lines.some((l) => l.who === "Leave type is Privilege leave, and years of service is 5 or more"));
});
