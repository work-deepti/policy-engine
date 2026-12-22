// The console's own rules: what a draft becomes, who it reaches, and who may
// do what to it. The engine's behaviour is tested in packages/policy.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { COMPANY } from "../src/company.example.ts";
import { covers, measure, missing, pick, startDraft, told, work, type Draft } from "../src/logic.ts";
import { reduce, START, type State } from "../src/store.ts";
import { makeWorld } from "../src/world.ts";

const w = makeWorld(COMPANY), live = w.seeds.at(-1)!.live, NOW = "2026-12-22", AT = "2026-12-22T10:00:00.000Z";
const line = (q: string, has: string) => w.engine(live).pages(NOW).pages.find((p) => p.question === q)!.lines.find((l) => l.who.includes(has) && l.state === "now")!;
const draft = (q: string, has: string, exception: boolean, more: Partial<Draft>): Draft => ({ ...startDraft(w, pick(w, live, line(q, has))!, line(q, has), exception, AT, NOW), why: "Agreed in the policy review.", ...more });

describe("a change in the console", () => {
  test("the rule book opens with two releases, and the sample travel policy loads", () => {
    assert.equal(w.seeds.length, 2);
    assert.ok(w.engine(live).pages(NOW).pages.some((p) => p.question === "travel.hotel"));
  });
  test("a new value becomes a new dated version, and everyone it covers is counted", () => {
    const d = draft("leave.entitlement", "Privilege", false, { values: { annualDays: 15 }, from: "2027-04-01" }), r = work(w, live, d, NOW);
    assert.deepEqual([r.problems, r.card?.state, missing(d, NOW)], [[], "changed", []]);
    const rule = r.after!.rules.find((x) => x.id === "LV-ENT-PL")!;
    assert.deepEqual(rule.versions.map((v) => [v.version, v.from, v.until]), [[1, "2026-01-01", "2027-03-31"], [2, "2027-04-01", null]]);
    const i = measure(w, live, d, r.after!);
    assert.equal(i.people, w.everyone);
    assert.deepEqual([told(i.q, i.first!).was, told(i.q, i.first!).now], ["12 days a year", "15 days a year"]);
  });
  test("an exception reaches the people it includes, less the ones it excludes", () => {
    const [unit] = Object.keys(COMPANY.facts.businessUnit!.values), who = [{ fact: "businessUnit", mode: "in" as const, values: [unit!] }, { fact: "level", mode: "notIn" as const, values: ["GM", "DGM"] }];
    const d = draft("leave.maxDays", "Casual", true, { who, values: { days: 2 } }), r = work(w, live, d, NOW);
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.after!.rules.at(-1)!.versions[0]!.when.map((c) => [c.fact, c.op]), [["businessUnit", "in"], ["leaveType", "in"], ["level", "notIn"]]);
    const i = measure(w, live, d, r.after!), expected = w.groups.filter((g) => g.attributes.businessUnit === unit && !["GM", "DGM"].includes(g.level)).reduce((n, g) => n + g.people, 0);
    assert.ok(expected > 0);
    assert.deepEqual([i.people, covers(w, who)], [expected, expected]);
  });
  test("what is missing is said in words, and a clash is the engine's to refuse", () => {
    assert.deepEqual(missing(draft("leave.entitlement", "Privilege", false, { why: "" }), NOW), ["Change a value.", "Say why, in a sentence."]);
    const [unit] = Object.keys(COMPANY.facts.businessUnit!.values);
    const r = work(w, live, draft("eligibility.extraHours", "Everyone", true, { who: [{ fact: "businessUnit", mode: "in", values: [unit!] }], values: { value: true } }), NOW);
    assert.match(r.problems.join(), /nothing says which wins/);
  });
});

describe("maker and checker", () => {
  const d = draft("leave.entitlement", "Privilege", false, { values: { annualDays: 15 } });
  const release = { title: "t", was: "12", now: "15", from: d.from, why: d.why, live };
  const drafted = reduce(START, { type: "start", draft: d }), sent = reduce(drafted, { type: "send", at: AT });
  const as = (s: State, role: State["role"]) => reduce(s, { type: "role", role });
  test("the maker can't approve their own change, and it can't be edited while it waits", () => {
    assert.equal(sent.draft!.state, "review");
    assert.equal(reduce(sent, { type: "approve", release, at: AT }), sent);
    assert.equal(reduce(sent, { type: "edit", change: (x) => ({ ...x, why: "Something else entirely." }) }), sent);
  });
  test("the checker approves or sends back with a note, and never writes", () => {
    const checker = as(sent, "checker");
    assert.equal(reduce(checker, { type: "back", note: "no", at: AT }), checker);
    assert.equal(reduce(checker, { type: "back", note: "Use 14, not 15.", at: AT }).draft!.state, "back");
    const done = reduce(checker, { type: "approve", release, at: AT });
    assert.deepEqual([done.draft, done.releases.length, done.releases[0]!.trail.map((t) => t.who)], [null, 1, ["maker", "maker", "checker"]]);
    assert.equal(reduce(as(START, "checker"), { type: "start", draft: d }).draft, null);
  });
  test("only the checker rolls back, and it makes a new release", () => {
    const done = reduce(as(sent, "checker"), { type: "approve", release, at: AT }), roll = { type: "roll" as const, before: live, day: NOW, at: AT };
    assert.equal(reduce(as(done, "maker"), roll).releases.length, 1);
    assert.deepEqual(reduce(done, roll).releases.map((r) => r.title), ["t", "Rolled back: t"]);
  });
});
