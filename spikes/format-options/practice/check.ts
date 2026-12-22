// Does the practice page answer exactly as the real engine does?
//   npx tsx spikes/format-options/practice/check.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkRules, createEngine, FactList, type Condition, type Rule } from "../../../packages/policy/src/index.ts";

const P = new Function(`${readFileSync(new URL("./logic.js", import.meta.url), "utf8")}; return Practice;`)();
type Line = { id: string; v: number; kind: string; where: string; type: string; from: string; until: string | null; vals: Record<string, number>; beats: string[] };
const facts = FactList.parse({ coversFrom: "2026-01-01", facts: { site: { label: "Site" }, state: { label: "State" }, employment: { label: "Employment", values: P.TYPES } } });
const NAMES: Record<string, string> = { cap: "quarterCap", warn: "nearCapFrom", day: "maxPerDay" };
const named = (v: Record<string, number>) => Object.fromEntries(Object.entries(v).map(([k, x]) => [NAMES[k]!, x]));
function when(l: Line): Condition[] {
  const out: Condition[] = [];
  if (l.where === "A") out.push({ fact: "state", op: "in", values: ["A"] }); else if (l.where !== "every") out.push({ fact: "site", op: "in", values: [l.where] });
  if (l.type === "nt") out.push({ fact: "employment", op: "notIn", values: ["trainee"] }); else if (l.type !== "everyone") out.push({ fact: "employment", op: "in", values: [l.type] });
  return out;
}
const rulesOf = (lines: Line[]): Rule[] => [...new Set(lines.map((l) => l.id))].map((id) => ({
  id: `EXH-${id.toUpperCase()}`, question: "extraHours.limits", title: id.padEnd(3), owner: "Test", priority: 0, tests: [],
  versions: lines.filter((l) => l.id === id).map((l) => ({
    version: l.v, from: l.from, until: l.until, when: when(l), reason: "Because a test says so.", approvedBy: "Test", overrides: l.beats.map((b) => `EXH-${b.toUpperCase()}`),
    ...(l.kind === "usual" ? { gives: named(l.vals) } : { changes: l.kind === "limit" ? { atMost: named(l.vals) } : { set: named(l.vals) } }),
  })),
}));

let answers = 0, refused = 0, sets = 0;
function same(lines: Line[], what: string) {
  sets++;
  const problems = checkRules(rulesOf(lines), facts), mock = P.clash(lines) || P.warnsLate(lines);
  if (mock) { assert.ok(problems.length, `${what}: only the page refuses it`); refused++; return; }
  assert.deepEqual(problems, [], what);
  const e = createEngine(rulesOf(lines), { facts });
  for (const p of P.PEOPLE) for (const asOf of P.daysOf(lines)) {
    const got = e.decide({ subject: { attributes: { site: p.site, state: ["North", "Hill"].includes(p.site) ? "A" : "B", employment: p.type } }, asOf, questions: [{ q: "extraHours.limits", context: {} }] }).answers[0]!;
    assert.deepEqual(got.value, named(P.answer(lines, p, asOf).vals), `${what}: ${p.site} ${p.type} ${asOf}`); answers++;
  }
}
same(P.START, "start");
for (const t of P.TASKS) { const right = t.right(P.START); same(right, t.id); assert.deepEqual(P.judge(right, t), []); assert.ok(P.judge(P.START, t).length, `${t.id}: doing nothing must be wrong`); }
for (const r of P.READS) assert.ok(r.how.startsWith(`${P.answer(P.START, r.p, r.d).vals[r.part]}.`) && r.options.includes(P.answer(P.START, r.p, r.d).vals[r.part]), r.id);
// Every line someone could add, and either answer to "who wins?".
for (const kind of ["exception", "limit"]) for (const where of Object.keys(P.WHERE)) for (const type of Object.keys(P.TYPE)) for (const from of ["2027-01-01", "2027-02-15", "2027-04-01"]) for (const vals of [{ cap: 40, warn: 34 }, { cap: 70, warn: 62 }, { day: 8 }, { cap: 30 }]) {
  const lines = P.add(P.START, { id: "x", kind, name: "X", where, type, from, until: null, vals });
  same(lines, JSON.stringify({ kind, where, type, from, vals }));
  for (const mine of [true, false]) {
    let l = lines;
    for (let c = P.clash(l), n = 0; c && n < 5; c = P.clash(l), n++) { const other = c.a.id === "x" ? c.b.id : c.a.id; l = mine ? P.settle(l, "x", other) : P.settle(l, other, "x"); }
    if (l !== lines) same(l, `settled ${mine} ${JSON.stringify({ kind, where, type, from, vals })}`);
  }
}
// Every line someone could change.
for (const id of ["usual", "trainees", "north", "law"]) for (const from of ["2027-03-01", "2027-07-01"]) for (const vals of [{ cap: 45, warn: 37, day: 12 }, { cap: 20, warn: 15, day: 9 }]) if (id !== "north" || from < "2027-03-31") same(P.change(P.START, id, { from, vals }), `change ${id} ${from}`);
// Other ways to be right.
const add = (l: object) => P.add(P.START, { id: "x", name: "X", until: null, ...l });
const [daily, , hill, law] = P.TASKS;
assert.deepEqual(P.judge(add({ kind: "limit", where: "every", type: "everyone", from: "2027-01-01", vals: { day: 12 } }), daily), []);
assert.deepEqual(P.judge(P.settle(add({ kind: "exception", where: "Hill", type: "everyone", from: "2027-01-01", vals: { cap: 40, warn: 34 } }), "trainees", "x"), hill), []);
assert.deepEqual(P.judge(add({ kind: "limit", where: "A", type: "everyone", from: "2027-07-01", vals: { cap: 45, warn: 37 } }), law), []);
assert.ok(P.judge(P.settle(add({ kind: "exception", where: "Hill", type: "everyone", from: "2027-01-01", vals: { cap: 40, warn: 34 } }), "x", "trainees"), hill).length);
console.log(`${sets} versions of the page, ${answers} answers the same as the engine, ${refused} refused by both.`);
