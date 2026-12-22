// The most specific rule wins (P5): company, business unit, site, level, in
// the order the company sets.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkRules, createEngine, FactList, moreSpecific, type Condition, type Rule } from "../src/index.ts";

const names = ["businessUnit", "division", "locationId", "level", "serviceYears"];
const list = (order: string[]) => FactList.parse({ coversFrom: "2026-01-01", order, facts: Object.fromEntries(names.map((n) => [n, { label: n, ...(n === "serviceYears" ? { kind: "number" } : {}) }])) });
const ORDER = ["businessUnit", "division", "locationId", "level"];
const inn = (fact: string, ...values: string[]): Condition => ({ fact, op: "in", values });
const not = (fact: string, ...values: string[]): Condition => ({ fact, op: "notIn", values });
const rule = (id: string, when: Condition[], maxPerDay: number, usual = false): Rule => ({
  id, question: "extraHours.limits", title: id, owner: "Test", priority: 0, tests: [],
  versions: [{ version: 1, from: "2026-01-01", until: null, when, reason: "Because a test says so.", approvedBy: "Tester", ...(usual ? { gives: { quarterCap: 50, nearCapFrom: 40, maxPerDay } } : { changes: { set: { maxPerDay } } }) }],
});
const rules = [rule("WIDE", [], 16, true), rule("UNIT", [inn("businessUnit", "B1")], 12), rule("SITE", [inn("locationId", "S1")], 10), rule("LEVEL", [inn("level", "M")], 8), rule("BOTH", [inn("locationId", "S1"), inn("level", "D")], 6)];
const ask = (order: string[], attributes: Record<string, string | null>, set = rules) => createEngine(set, { facts: list(order) })
  .decide({ subject: { attributes: { businessUnit: "B9", division: "X", locationId: "S9", level: "L", serviceYears: null, ...attributes } }, asOf: "2026-02-01", questions: [{ q: "extraHours.limits", context: {} }] }).answers[0]!;
const max = (order: string[], a: Record<string, string | null>, set = rules) => (ask(order, a, set).value as { maxPerDay: number }).maxPerDay;

describe("the most specific rule wins", () => {
  test("company, then business unit, then site, then level, then both together", () => {
    assert.equal(max(ORDER, {}), 16);
    assert.equal(max(ORDER, { businessUnit: "B1" }), 12);
    assert.equal(max(ORDER, { businessUnit: "B1", locationId: "S1" }), 10);
    assert.equal(max(ORDER, { businessUnit: "B1", locationId: "S1", level: "M" }), 8);
    assert.equal(max(ORDER, { businessUnit: "B1", locationId: "S1", level: "D" }), 6);
    assert.equal(ask(ORDER, { businessUnit: "B1", locationId: "S1", level: "M" }).rule?.id, "LEVEL");
  });
  test("the order is the company's: put level first and the site wins", () => {
    assert.equal(max(["level", "businessUnit", "locationId"], { businessUnit: "B1", locationId: "S1", level: "M" }), 10);
  });
  test("the order of the files never matters", () => {
    for (const a of [{ businessUnit: "B1", locationId: "S1", level: "M" }, { locationId: "S1", level: "D" }] as Record<string, string>[]) assert.equal(max(ORDER, a, [...rules].reverse()), max(ORDER, a));
  });
  test("without an order, rules on different facts are still refused", () => {
    assert.ok(checkRules(rules, list([])).some((p) => /UNIT v1 and SITE v1 can both cover/.test(p)));
    assert.deepEqual(checkRules(rules, list(ORDER)), []);
  });
  test("the order never guesses: the same facts, other facts and \"not in\" lists are refused", () => {
    const clash = (a: Condition[], b: Condition[]) => checkRules([rules[0]!, rule("ONE", a, 5), rule("TWO", b, 4)], list(ORDER)).length;
    assert.equal(clash([inn("level", "M", "D")], [inn("level", "M", "L")]), 1, "two lists of levels that share one");
    assert.equal(clash([inn("locationId", "S1")], [{ fact: "serviceYears", op: "range", min: 10 }]), 1, "a fact outside the order");
    assert.equal(clash([inn("locationId", "S1")], [not("level", "L")]), 1, "everyone but one level");
    assert.equal(clash([inn("level", "M")], [inn("level", "M", "D")]), 0, "one level inside a list");
  });
  test("never both ways, and an order has to use known facts", () => {
    const sets = rules.map((r) => r.versions[0]!.when);
    for (const a of sets) for (const b of sets) assert.ok(!(moreSpecific(a, b, ORDER) && moreSpecific(b, a, ORDER)));
    assert.match(checkRules(rules, list([...ORDER, "colour"]))[0]!, /"order" names "colour"/);
  });
  test("the order is part of the rule set's hash; having none changes nothing", () => {
    const hash = (order: string[]) => createEngine([rules[0]!], { facts: list(order) }).rulesetHash;
    assert.notEqual(hash(ORDER), hash(["level", "locationId"]));
    assert.equal(hash([]), createEngine([rules[0]!]).rulesetHash);
  });
});
