// What makes a rule set safe to use: it answers only what it can, nothing
// ties or is left uncovered, and what was released stays as it was.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { changedReleased, checkRules, createEngine, dryRun, FactList, readFolder, recordReleased, trustedEngine, unreleased, type Condition, type Rule, type RuleVersion } from "../src/index.ts";

const MSIL = readFolder(fileURLToPath(new URL("../../../config/policy/msil", import.meta.url)));
const inn = (fact: string, ...values: string[]): Condition => ({ fact, op: "in", values });
const not = (fact: string, ...values: string[]): Condition => ({ fact, op: "notIn", values });
const v = (when: Condition[], days = 1, more: Partial<RuleVersion> = {}): RuleVersion => ({ version: 1, from: "2026-01-01", until: null, when, gives: { days }, reason: "Because a test says so.", approvedBy: "Tester", ...more });
const rule = (id: string, versions: RuleVersion[], priority = 0): Rule => ({ id, question: "leave.carryForward", title: "Carry", owner: "Test", priority, versions, tests: [] });
const PL = inn("leaveType", "PL");

describe("checks fail closed", () => {
  const base = { leaveType: "PL", leaveLabel: "Privilege leave", from: "2026-12-08", days: 5, hoursUntilStart: 3, today: "2026-12-07" };
  const ask = (rules: Rule[], q: string, context: Record<string, string | number | null>, asOf = "2026-12-07") =>
    createEngine(rules).decide({ subject: { attributes: {} }, asOf, questions: [{ q, context }] }).answers[0]!;
  test("a missing rule means no answer, not a yes", () => {
    for (const gone of ["LV-NOTICE", "LV-MAX", "LV-YEAR"]) {
      const a = ask(MSIL.rules.filter((r) => !r.id.startsWith(gone)), "leave.check", base);
      assert.equal(a.value, null, gone);
      assert.match(a.reason ?? "", /^No rule covers/);
    }
    assert.equal(ask(MSIL.rules, "leave.check", base, "2025-12-31").value, null, "before any rule");
  });
  test("facts of the wrong kind are refused and named", () => {
    for (const bad of [{ days: "5" }, { days: -1 }, { hoursUntilStart: "soon" }, { from: "8 Dec" }, { today: "2026-13-45" }, { days: null }]) {
      const a = ask(MSIL.rules, "leave.check", { ...base, ...bad });
      assert.equal(a.error, "bad-context", JSON.stringify(bad));
      assert.match(a.reason ?? "", new RegExp(Object.keys(bad)[0]!));
    }
    assert.equal(ask(MSIL.rules, "extraHours.check", { usedHours: "10", hours: 2 }).error, "bad-context");
  });
  test("a lookup about a leave type needs the leave type", () => {
    assert.equal(ask(MSIL.rules, "leave.notice", {}).error, "bad-context");
    assert.equal(ask(MSIL.rules, "leave.notice", { leaveType: null }).error, "bad-context");
  });
});

describe("ties", () => {
  const ties = (...rules: Rule[]) => checkRules(rules);
  test("two rules that can meet with nothing to settle them are refused", () => {
    assert.match(ties(rule("A-1", [v([PL])]), rule("B-1", [v([PL], 2)]))[0]!, /A-1 v1 and B-1 v1 can both cover/);
    assert.equal(ties(rule("A-1", [v([PL])]), rule("B-1", [v([inn("grade", "E1")], 2)])).length, 1, "different facts can meet in one person");
    assert.equal(ties(rule("A-1", [v([PL, inn("grade", "E1")])]), rule("B-1", [v([inn("locationId", "KKD")], 2)])).length, 1, "more conditions isn't narrower");
  });
  test("narrower, apart, other days, priority and overrides are all fine", () => {
    assert.deepEqual(ties(rule("A-1", [v([])]), rule("B-1", [v([PL])]), rule("C-1", [v([PL, inn("grade", "E1")])])), []);
    assert.deepEqual(ties(rule("A-1", [v([PL])]), rule("B-1", [v([inn("leaveType", "CL")])])), []);
    assert.deepEqual(ties(rule("A-1", [v([PL])]), rule("B-1", [v([not("leaveType", "PL")])])), []);
    assert.deepEqual(ties(rule("A-1", [v([PL], 1, { until: "2026-06-30" })]), rule("B-1", [v([PL], 2, { from: "2026-07-01" })])), []);
    assert.deepEqual(ties(rule("A-1", [v([PL])]), rule("B-1", [v([inn("grade", "E1")])], 1)), []);
    const over = [rule("A-1", [v([PL], 1)]), rule("B-1", [v([inn("grade", "E1")], 2, { overrides: ["A-1"] })])];
    assert.deepEqual(ties(...over), []);
    const got = createEngine(over).decide({ subject: { attributes: { grade: "E1" } }, asOf: "2026-02-01", questions: [{ q: "leave.carryForward", context: { leaveType: "PL" } }] }).answers[0]!;
    assert.equal(got.rule?.id, "B-1");
  });
  test("overrides that go nowhere or in a ring, and conditions nobody meets, are refused", () => {
    const g = (x: string) => [inn("grade", x)];
    assert.match(ties(rule("A-1", [v([PL], 1, { overrides: ["NOPE"] })]))[0]!, /isn't another rule/);
    assert.match(ties(rule("A-1", [v([PL], 1, { overrides: ["B-1"] })]), rule("B-1", [v(g("E1"), 1, { overrides: ["A-1"] })]))[0]!, /override each other/);
    const ring = ties(rule("A-1", [v([PL], 1, { overrides: ["B-1"] })]), rule("B-1", [v(g("E1"), 1, { overrides: ["C-1"] })]), rule("C-1", [v([inn("locationId", "X")], 1, { overrides: ["A-1"] })]));
    assert.ok(ring.some((p) => /lead back to itself/.test(p)));
    assert.match(ties(rule("A-1", [v([PL, not("leaveType", "PL")])]))[0]!, /never all hold/);
  });
});

describe("gaps and words", () => {
  const facts = FactList.parse({ coversFrom: "2026-01-01", facts: { leaveType: { label: "Leave type", values: { PL: "Privilege", CL: "Casual" } }, locationKind: { label: "Site kind" } } });
  test("someone, or some day, without an answer is a problem", () => {
    assert.match(checkRules([rule("A-1", [v([PL])])], facts)[0]!, /no rule answers from 2026-01-01 for Leave type: CL/);
    assert.match(checkRules([rule("A-1", [v([], 1, { until: "2026-06-30" }), v([], 2, { version: 2, from: "2026-07-02" })])], facts)[0]!, /from 2026-07-01 for anyone/);
    assert.match(checkRules([rule("A-1", [v([inn("locationKind", "plant")])])], facts)[0]!, /no rule answers/);
    assert.deepEqual(checkRules([rule("A-1", [v([PL])]), rule("B-1", [v([inn("leaveType", "CL")])])], facts), []);
  });
  test("a misspelt fact or value is a problem", () => {
    assert.match(checkRules([rule("A-1", [v([])]), rule("B-1", [v([inn("locatonKind", "plant")])])], facts)[0]!, /isn't a fact callers send/);
    assert.match(checkRules([rule("A-1", [v([])]), rule("B-1", [v([inn("leaveType", "PLL")])])], facts)[0]!, /"PLL" isn't a leave type/);
  });
});

test("a rule with no tests doesn't load", () => {
  assert.throws(() => trustedEngine({ rules: [rule("A-1", [v([])])], facts: null, checks: [], released: null }), /A-1: it needs at least one test/);
});

describe("released versions", () => {
  test("every MSIL version is recorded as released (npm run rules -- release)", () => {
    assert.ok(MSIL.released);
    assert.deepEqual(unreleased(MSIL.rules, MSIL.released).map((x) => x.rule.id), []);
  });
  test("can't be edited or removed; can be ended, and given a source, once", () => {
    const first = [rule("A-1", [v([])])], released = recordReleased(first);
    const with_ = (more: Partial<RuleVersion>) => [rule("A-1", [v([], 1, more)])];
    assert.match(changedReleased([rule("A-1", [v([], 2)])], released)[0]!, /can't be changed/);
    assert.match(changedReleased([rule("A-1", [v([])], 3)], released)[0]!, /can't be changed/, "priority would change past answers too");
    assert.match(changedReleased([], released)[0]!, /can't be removed/);
    assert.deepEqual(changedReleased(with_({ until: "2027-03-31" }), released), []);
    const source = { kind: "law" as const, document: "An Act", clause: null, state: null };
    assert.deepEqual(changedReleased(with_({ source }), released), []);
    const again = recordReleased(with_({ until: "2027-03-31", source }), released);
    assert.equal(changedReleased(with_({ until: "2027-06-30", source }), again).length, 1);
    assert.equal(changedReleased(with_({ until: "2027-03-31" }), again).length, 1);
  });
  test("a folder with an edited version doesn't load", () => {
    const edited = structuredClone(MSIL);
    (edited.rules.find((r) => r.id === "LV-ENT-PL")!.versions[0]!.gives as { annualDays: number }).annualDays = 13;
    assert.throws(() => trustedEngine(edited), /LV-ENT-PL v1: a released version can't be changed/);
  });
});

test("a dry run counts who is affected, and hides groups of 1 to 4", () => {
  const before = [rule("A-1", [v([], 0)])];
  const after = [...before, rule("B-1", [v([PL, inn("locationKind", "plant")], 5, { from: "2027-01-01" }), v([PL, inn("locationKind", "plant")], 6, { version: 2, from: "2028-01-01" })])];
  after[1]!.versions[0]!.until = "2027-12-31";
  const run = (plant: number) => dryRun(before, after, null, { dates: ["2026-12-31", "2027-01-01"], population: [{ attributes: { locationKind: "plant" }, people: plant }, { attributes: { locationKind: "office" }, people: 90 }] }).effects;
  assert.deepEqual(run(40), [{ q: "leave.carryForward", context: { leaveType: "PL" }, asOf: "2027-01-01", before: { days: 0 }, after: { days: 5 }, ruleBefore: "A-1", ruleAfter: "B-1", people: 40 }]);
  assert.equal(run(4)[0]!.people, null);
});
