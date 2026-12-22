// The builder writes rules the service accepts, and shows what the service
// will answer: the page's bundled engine against the engine itself.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { FactList, Rule, trustedEngine } from "@one/policy";

const root = fileURLToPath(new URL("..", import.meta.url));
const DAY = "2027-01-01";
let S: any, M: any;
before(() => {
  execFileSync("npm", ["run", "build", "--silent"], { cwd: root });
  const page: any = vm.createContext({ structuredClone, console });
  page.window = page.self = page;
  for (const f of ["engine.js", "model.js", "scenario.example.js"]) vm.runInContext(readFileSync(`${root}page/${f}`, "utf8"), page);
  S = page.SCENARIO; M = page.PolicyModel(page.PolicyEngine, S);
});
const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const people = () => S.people.map((p: any) => ({ ...p, name: `Person ${p.id}` }));
const load = (draft: any) => {
  const f = plain(M.rulesFile(S.live, draft, DAY, S.order, people()));
  return trustedEngine({ rules: f["rules.json"].map((r: unknown) => Rule.parse(r)), facts: FactList.parse(f["_facts.json"]), checks: [], released: null });
};
const who = (x = {}) => ({ businessUnit: [], vertical: [], division: [], department: [], locationId: [], level: [], ...x });
const card = (id: string, w: object, set: object) => ({ id, topic: "travel", who: who(w), set, reason: "" });

describe("the builder", () => {
  test("every answer on the board is the engine's, before and after the change", () => {
    const engine = load(S.draft);
    let n = 0;
    for (const [day, cards] of [["2026-12-31", S.live], [DAY, S.draft]]) for (const t of S.topics) for (const c of M.cells) {
      const rules = M.compile(S.live, S.draft, DAY), shown = plain(M.answers(t.id, rules, cards, c, day, S.order));
      for (const s of t.settings) {
        const a = engine.decide({ subject: { attributes: M.factsOf(c) }, asOf: day, questions: [{ q: s.q, context: s.ctx ?? {} }] } as any).answers[0]!;
        const v: any = s.part ? (a.value as any)[s.part] : (a.value as any[]).map((x) => x.role);
        assert.deepEqual(shown[s.id].value, v, `${t.id} ${s.id} ${c.place} ${c.level} ${day}`);
        n++;
      }
    }
    assert.equal(n, 2 * M.cells.length * 12);
  });
  test("a changed rule becomes a new version; the old one ends the day before", () => {
    const draft = plain(S.draft);
    draft.find((c: any) => c.id === "TR-3").set.hotel.value = 5500;
    const r = M.compile(S.live, draft, DAY).find((x: any) => x.id === "TR-3");
    assert.deepEqual(plain(r.versions.map((v: any) => [v.version, v.from, v.until])), [[1, "2026-01-01", "2026-12-31"], [2, DAY, null]]);
    load(draft);
  });
  test("a removed rule ends, and its people fall back to the next one", () => {
    const draft = plain(S.draft).filter((c: any) => c.id !== "TR-3");
    const rules = M.compile(S.live, draft, DAY);
    assert.equal(M.answers("travel", rules, draft, S.people[1], DAY, S.order).hotel.value, 5500);
    load(draft);
  });
  test("a limit holds whatever set the value", () => {
    const draft = [...plain(S.draft), card("TR-9", { vertical: ["DE"] }, { hotel: { how: "atMost", value: 4800 } })];
    const a = M.answers("travel", M.compile(S.live, draft, DAY), draft, S.people[1], DAY, S.order).hotel;
    assert.deepEqual(plain(a), { value: 4800, card: "TR-9", held: true });
    load(draft);
  });
  test("a clash is named, stops the file loading, and is settled by choosing", () => {
    const draft = [...plain(S.draft), card("TR-9", { level: ["DM", "AM"] }, { hotel: { how: "set", value: 4500 } }), card("TR-10", { level: ["DM", "EX"] }, { hotel: { how: "set", value: 4200 } })];
    const clash = () => M.clashes(M.compile(S.live, draft, DAY), draft, S.order, DAY);
    assert.deepEqual(plain(clash().map((k: any) => [k.a, k.b, k.over, k.people.length])), [["TR-9", "TR-10", ["hotel"], S.places.length]]);
    assert.ok(M.problems(M.compile(S.live, draft, DAY), S.order).length);
    (draft.at(-1) as any).beats = ["TR-9"];
    assert.equal(clash().length, 0);
    load(draft);
  });
  test("a department beats its division, which beats its vertical", () => {
    const at = { place: "APPS4", level: "AM" }, rules = (d: any) => M.compile(S.live, d, DAY);
    const get = (d: any) => { const a = M.answers("travel", rules(d), d, at, DAY, S.order).daily; return [a.value, a.card]; };
    const mid = { id: "TR-9", topic: "travel", who: who({ division: ["APPS"] }), set: { daily: { how: "set", value: 1600 } }, reason: "" };
    const draft = [...plain(S.draft), mid] as any[];
    assert.deepEqual(get(draft), [1700, "TR-21"]);
    assert.deepEqual(get(draft.filter((c) => c.id !== "TR-21")), [1600, "TR-9"]);
    assert.deepEqual(get(draft.filter((c) => c.id !== "TR-21" && c.id !== "TR-9")), [1500, "TR-5"]);
    load(draft);
  });
  test("groups read as sentences", () => {
    assert.equal(M.whoWords(who({ level: ["GM", "DGM", "SM", "MGR"] })), "Managers and above");
    assert.equal(M.whoWords(who({ level: ["MGR"], locationId: ["NORTH"] })), "Managers at North plant");
    assert.equal(M.whoWords(who({ vertical: ["DE"] })), "Everyone in Digital");
    assert.equal(M.whoWords(who({ level: ["DM"], department: ["APPS4"] })), "Deputy Managers in Apps 4");
  });
});
