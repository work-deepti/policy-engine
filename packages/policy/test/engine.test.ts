// The engine on its own (docs/policy/PLAN.md, phase 1): every tenant rule
// loads and passes its own tests; the evaluator picks rules the same way every
// time; and the leave checks give exactly what the code gave before the rules
// moved here (a golden file taken from the old leave-rules.ts).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createEngine, loadEngine, readRules, RuleSetError, type Rule } from "../src/index.ts";

const MSIL = fileURLToPath(new URL("../../../config/policy/msil", import.meta.url));
const engine = loadEngine(MSIL);
const ask = (q: string, context: Record<string, string | number | boolean | null> = {}, attributes: Record<string, string | null> = {}, asOf = "2026-12-07") =>
  engine.decide({ subject: { attributes }, asOf, questions: [{ q, context }] }).answers[0]!;

describe("MSIL rules", () => {
  test("load, and every rule's own tests pass", () => {
    const rules = readRules(MSIL);
    assert.ok(rules.length >= 15, `${rules.length} rules`);
    assert.deepEqual(engine.runTests(), []);
    assert.ok(rules.every((r) => r.tests.length > 0), "every rule has a test");
  });

  test("leave checks give what the code gave before, case by case", () => {
    type Case = { leaveType: string; leaveLabel: string; from: string; days: number; hoursUntilStart: number; today: string; blockers: string[] };
    const cases = JSON.parse(readFileSync(new URL("./fixtures/leave-check-before.json", import.meta.url), "utf8")) as Case[];
    assert.equal(cases.length, 630);
    for (const c of cases) {
      const { blockers, ...context } = c;
      const a = ask("leave.check", context);
      assert.equal(a.error, null);
      const got = (a.value as { blockers: { message: string; ruleId: string | null }[] }).blockers;
      assert.deepEqual(got.map((b) => b.message), blockers, JSON.stringify(context));
      assert.ok(got.every((b) => b.ruleId), "each blocker names its rule");
    }
  });

  test("answers carry their rule, version, dates and reason", () => {
    const a = ask("leave.entitlement", { leaveType: "PL" });
    assert.deepEqual(a.value, { annualDays: 12 });
    assert.equal(a.rule?.id, "LV-ENT-PL");
    assert.equal(a.rule?.version, 1);
    assert.equal(a.rule?.from, "2026-01-01");
    assert.match(a.reason ?? "", /12 days a year/);
  });

  test("extra hours: the cap, near the cap, past it, and too many in a day", () => {
    const check = (usedHours: number, hours: number) => ask("extraHours.check", { usedHours, hours }).value as { within: boolean; nearCap: boolean; leftHours: number; leftAfter: number; overDay: boolean };
    assert.deepEqual(check(12, 4), { within: true, nearCap: false, capHours: 50, leftHours: 38, leftAfter: 34, overDay: false });
    assert.equal(check(44, 4).nearCap, true);
    assert.equal(check(46, 6).within, false);
    assert.equal(check(46, 4).within, true, "exactly 50 is within");
    assert.equal(check(0, 17).overDay, true);
    assert.deepEqual(ask("extraHours.check", { usedHours: 46, hours: 6 }).uses.map((u) => u.id), ["EXH-CAP-01"]);
  });

  test("eligibility is yes or no, by site and persona", () => {
    assert.equal(ask("eligibility.extraHours", {}, { locationKind: "office", persona: "office" }).value, false);
    assert.equal(ask("eligibility.extraHours", {}, { locationKind: "plant", persona: "employee" }).value, true);
    assert.equal(ask("eligibility.extraHours", {}, { locationKind: null, persona: "office" }).value, false, "the site doesn't matter for office work");
    const a = ask("eligibility.extraHours", {}, { locationKind: null, persona: "employee" });
    assert.deepEqual([a.value, a.rule, a.needs], [null, null, ["locationKind"]], "an unknown site isn't a no");
    assert.match(a.reason!, /^Can't say: site kind isn't known/);
    assert.equal(ask("eligibility.extraHours", {}, { locationKind: "plant", persona: "shopfloor" }).value, true);
  });

  test("an unknown question, or a check without its facts, is answered as such; the rest still stand", () => {
    const res = engine.decide({ subject: { attributes: {} }, asOf: "2026-12-07", questions: [{ q: "leave.unknown", context: {} }, { q: "leave.check", context: {} }, { q: "leave.year", context: {} }] });
    assert.deepEqual(res.answers.map((a) => a.error), ["unknown-question", "bad-context", null]);
  });
});

describe("the evaluator", () => {
  const v = (from: string, until: string | null, gives: unknown, when: Rule["versions"][number]["when"] = [], version = 1) =>
    ({ version, from, until, when, gives, reason: "Because a test says so.", approvedBy: "Tester" });
  const r = (id: string, versions: Rule["versions"], priority = 0): Rule => ({ id, question: "leave.carryForward", title: "Carry", owner: "Test", priority, versions, tests: [] });
  const e = createEngine([
    r("C-ANY", [v("2026-01-01", null, { days: 0 })]),
    r("C-PL", [v("2026-01-01", "2026-12-31", { days: 10 }, [{ fact: "leaveType", op: "in", values: ["PL"] }]), v("2027-01-01", null, { days: 15 }, [{ fact: "leaveType", op: "in", values: ["PL"] }], 2)]),
    r("C-KKD", [v("2027-01-01", "2027-03-31", { days: 20 }, [{ fact: "leaveType", op: "in", values: ["PL"] }, { fact: "locationId", op: "in", values: ["KKD-PLANT"] }])]),
    r("C-OVERRIDE", [v("2027-06-01", "2027-06-30", { days: 1 })], 5),
  ]);
  const days = (asOf: string, leaveType: string, locationId = "NOIDA") => {
    const a = e.decide({ subject: { attributes: { locationId } }, asOf, questions: [{ q: "leave.carryForward", context: { leaveType } }] }).answers[0]!;
    return `${a.rule?.id} v${a.rule?.version}: ${(a.value as { days: number }).days}`;
  };
  test("the more specific rule wins; versions take over on their dates", () => {
    assert.equal(days("2026-12-31", "PL"), "C-PL v1: 10");
    assert.equal(days("2027-01-01", "PL"), "C-PL v2: 15");
    assert.equal(days("2027-01-01", "CL"), "C-ANY v1: 0");
    assert.equal(days("2027-02-01", "PL", "KKD-PLANT"), "C-KKD v1: 20", "two conditions beat one");
    assert.equal(days("2027-04-01", "PL", "KKD-PLANT"), "C-PL v2: 15", "its dates are over");
    assert.equal(days("2027-06-15", "PL", "KKD-PLANT"), "C-OVERRIDE v1: 1", "priority beats specificity");
  });
  test("nothing covers a day before any rule", () => {
    const a = e.decide({ subject: { attributes: {} }, asOf: "2025-06-01", questions: [{ q: "leave.carryForward", context: { leaveType: "PL" } }] }).answers[0]!;
    assert.equal(a.rule, null);
    assert.equal(a.value, null);
  });
  test("a rule set with problems doesn't load, and every problem is named", () => {
    assert.throws(() => createEngine([
      r("BAD-SHAPE", [v("2026-01-01", null, { days: "ten" })]),
      r("BAD-DATES", [v("2026-01-01", null, { days: 1 }), v("2026-06-01", null, { days: 2 }, [], 2)]),
      { ...r("BAD-Q", [v("2026-01-01", null, true)]), question: "leave.check" },
    ]), (err: unknown) => err instanceof RuleSetError && err.problems.length === 3 && err.problems.some((p) => p.includes("both in force")));
  });
  test("a failing rule test stops the rules loading", () => {
    const bad = createEngine([{ ...r("T-1", [v("2026-01-01", null, { days: 1 })]), tests: [{ name: "wrong on purpose", asOf: "2026-12-07", facts: {}, expect: { days: 2 } }] }]);
    assert.equal(bad.runTests().length, 1);
  });
});
