// A policy document becomes rules without new code, and what the reader gets
// wrong is caught by code, not by luck.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { changedTopics, createEngine, joinReadings, locate, mergeAdditions, readFolder, readingPrompt, RuleSetError, says, takeReading, toChange, type FactList, type Live, type ReadOptions, type ReadResult } from "../src/index.ts";

const file = (name: string) => readFileSync(fileURLToPath(new URL(`./fixtures/reading/${name}`, import.meta.url)), "utf8");
const text = file("policy.txt"), raw = () => JSON.parse(file("reading.json")) as { rules: Record<string, unknown>[]; topics: Record<string, unknown>[]; left: unknown[] };
const folder = readFolder(fileURLToPath(new URL("../../../config/policy/msil", import.meta.url)));
const facts: FactList = {
  coversFrom: "2026-01-01", order: ["locationId", "level"],
  facts: {
    ...folder.facts!.facts,
    level: { label: "Level", values: { GM: "General Manager", SM: "Senior Manager", MGR: "Manager", AM: "Assistant Manager" }, kind: "word", whenMissing: "unknown", sent: true },
    locationId: { label: "Site", values: { NORTH: "North plant", HO: "Head office" }, kind: "word", whenMissing: "unknown", sent: true },
  },
};
const live: Live = { rules: folder.rules, additions: { topics: [], words: {} } };
const opts: ReadOptions = { live, facts, text, document: "Domestic travel and stay policy", owner: "HR policy", from: "2027-04-01" };
const engineOf = (r: ReadResult, on: Live = live) => createEngine([...on.rules.filter((x) => !r.rules.some((y) => y.id === x.id)), ...r.rules], { facts, additions: mergeAdditions(on.additions, r.additions) });
const ask = (e: ReturnType<typeof engineOf>, q: string, attributes: Record<string, string>, context = {}, asOf = "2027-05-01") =>
  e.decide({ subject: { attributes }, asOf, questions: [{ q, context }] }).answers[0]!;

describe("a document becomes rules", () => {
  const got = toChange(takeReading(raw()), opts);
  test("nothing is wrong, and every value came from the document word for word", () => {
    assert.deepEqual(got.problems, []);
    assert.equal(got.cards.length, 13, "12 lines read, and one that says the rest isn't stated");
    assert.deepEqual(got.cards.filter((c) => c.look.length).map((c) => [c.topic, c.look[0]!.slice(0, 40)]), [
      ["relocation.leave", '"Senior Engineer" is a new level. Check '], ["relocation.leave", "The document doesn't give a value for ev"]]);
    for (const c of got.cards) if (c.quote) assert.ok(c.place, c.quote);
  });
  test("kinds of policy the code never had are answered, by level, site and city", () => {
    const e = engineOf(got);
    assert.deepEqual(e.runTests(), []);
    const hotel = (level: string, locationId: string, cityClass: string) => (ask(e, "travel.hotel", { level, locationId }, { cityClass }).value as { perNight: number }).perNight;
    assert.deepEqual([hotel("GM", "HO", "metro"), hotel("MGR", "NORTH", "other"), hotel("AM", "NORTH", "other"), hotel("AM", "NORTH", "metro"), hotel("AM", "HO", "other")], [9000, 5000, 4000, 4500, 3500]);
    const daily = ask(e, "travel.daily", { level: "MGR" });
    assert.deepEqual([daily.value, daily.reason, daily.source?.document, daily.source?.clause], [{ perDay: 1800 }, "Managers and above get ₹1,800 a day on tour.", "Domestic travel and stay policy", "3.2"]);
    assert.equal(ask(e, "travel.daily", { level: "MGR" }, {}, "2027-03-31").value, null, "not before it starts");
    assert.deepEqual(ask(e, "travel.hotel", { level: "GM" }).error, "bad-context", "it asks which class of city");
  });
  test("a question apps already ask gets a new version, and the old one still answers for its days", () => {
    const e = engineOf(got), card = got.cards.find((c) => c.topic === "leave.entitlement")!;
    assert.deepEqual([card.ruleId, card.version, card.state, card.before], ["LV-ENT-PL", 2, "changed", "Days a year: 12"]);
    const days = (asOf: string) => (ask(e, "leave.entitlement", {}, { leaveType: "PL" }, asOf).value as { annualDays: number }).annualDays;
    assert.deepEqual([days("2027-03-31"), days("2027-04-01")], [12, 15]);
    assert.deepEqual(got.silent.map((s) => s.ruleId), ["LV-ENT-CL", "LV-ENT-SL"], "still live, and not in this document");
  });
  test("an app that shows the overview shows the new policies without a change", () => {
    const o = engineOf(got).overview({ subject: { attributes: { level: "SENIOR-ENGINEER", locationId: "HO", locationKind: "office", persona: "employee" } }, asOf: "2027-05-01" });
    const said = Object.fromEntries(o.policies.map((p) => [p.q, p.lines.map((l) => `${l.about ?? ""}|${l.parts.map((x) => `${x.label}: ${x.words}`).join("; ")}`)]));
    assert.deepEqual(said["travel.hotel"], ["Metro cities|Hotel: ₹4,500 a night", "Other cities|Hotel: ₹3,500 a night"]);
    assert.deepEqual(said["relocation.leave"], ["|Paid leave: 6 days"]);
    assert.deepEqual(o.policies.find((p) => p.q === "travel.daily")!.lines[0]!.needs, []);
    const other = engineOf(got).overview({ subject: { attributes: { level: "AM", locationId: "HO" } }, asOf: "2027-05-01" });
    assert.equal(other.policies.find((p) => p.q === "relocation.leave"), undefined, "what isn't stated isn't shown");
  });
  test("reading it again changes nothing", () => {
    const now: Live = { rules: [...folder.rules.filter((x) => !got.rules.some((y) => y.id === x.id)), ...got.rules], additions: got.additions };
    const again = toChange(takeReading(raw()), { ...opts, live: now, from: "2027-06-01" });
    assert.deepEqual([again.rules, again.problems, new Set(again.cards.map((c) => c.state))], [[], [], new Set(["same"])]);
    const more = raw(); (more.rules[7]!.values as { perDay: number }).perDay = 1300; more.rules[7]!.quote = "Every employee on tour gets a daily allowance of Rs. 1,300.";
    const next = toChange(takeReading(more), { ...opts, text: text.replace("1,200", "1,300"), live: now, from: "2027-06-01" });
    assert.deepEqual([next.problems, next.rules.map((r) => [r.versions.length, r.versions[0]!.until])], [[], [[2, "2027-05-31"]]]);
  });
});

describe("what a reader gets wrong", () => {
  const change = (edit: (r: ReturnType<typeof raw>) => void, o: Partial<ReadOptions> = {}) => { const r = raw(); edit(r); return toChange(takeReading(r), { ...opts, ...o }); };
  test("a sentence that isn't there, and a number that isn't in it, are pointed out", () => {
    const r = change((x) => { x.rules[7]!.quote = "Every employee gets a generous allowance of Rs. 1,200."; (x.rules[8]!.values as { perDay: number }).perDay = 1900; });
    assert.match(r.cards.find((c) => c.from === 7)!.look.join(), /isn't in the document/);
    assert.match(r.cards.find((c) => c.from === 8)!.look.join(), /1,900 isn't in the sentence/);
  });
  test("a fact, topic or value the engine doesn't know is set aside in words, and the rest stands", () => {
    const r = change((x) => { x.rules[6]!.who = [{ fact: "salary", min: 5 }]; x.rules[9]!.topic = "travel.moon"; (x.rules[8]!.values as Record<string, unknown>).perDay = "plenty"; x.rules.push({ topic: "travel.daily" }); });
    assert.equal(r.left.length, 5);
    assert.match(r.left.map((l) => l.why).join(" "), /came back incomplete.*"salary", which apps don't tell.*"plenty" doesn't fit "daily allowance".*travel\.moon/s);
    assert.deepEqual(r.problems, []);
  });
  test("two answers for the same people use the first and say so", () => {
    const r = change((x) => { x.rules.push({ ...x.rules[7]!, values: { perDay: 1400 } }); });
    assert.match(r.cards.at(-2)!.look.join() + r.cards.at(-1)!.look.join(), /two different answers/);
    assert.deepEqual(r.problems, []);
  });
  test("two rules that both fit, with no order between them, stop it", () => {
    const r = change(() => {}, { facts: { ...facts, order: [] } });
    assert.match(r.problems.join(), /nothing says which wins/);
  });
  test("a picture's words can't be checked, so every line asks for a look", () => {
    assert.ok(change(() => {}, { text: null }).cards.filter((c) => c.from !== null).every((c) => c.look.some((l) => /picture/.test(l))));
  });
  test("a line that says it applies whatever the others say wins over them", () => {
    const hotel = (r: ReadResult) => (ask(engineOf(r), "travel.hotel", { level: "GM", locationId: "NORTH" }, { cityClass: "other" }).value as { perNight: number }).perNight;
    assert.equal(hotel(change(() => {})), 7000);
    const r = change((x) => { x.rules[6]!.winsOver = true; });
    assert.deepEqual([r.problems, hotel(r)], [[], 4000]);
    assert.match(change((x) => { x.rules[6]!.quote = ""; }).cards.find((c) => c.from === 6)!.look.join(), /Added by hand/);
  });
  test("nonsense gives nothing, not an error", () => {
    for (const bad of [null, "hello", { rules: "x" }, [1]]) assert.deepEqual(toChange(takeReading(bad), opts).rules, []);
  });
});

describe("topics as data", () => {
  const got = toChange(takeReading(raw()), opts);
  test("a topic can't take over a question or a fact the engine has", () => {
    const t = got.additions.topics[0]!;
    assert.throws(() => createEngine([], { facts, additions: { topics: [{ ...t, id: "leave.notice" }], words: {} } }), RuleSetError);
    assert.throws(() => createEngine([], { facts, additions: { topics: [{ ...t, asks: [{ ...t.asks[0]!, name: "level" }] }], words: {} } }), /already a fact/);
    assert.throws(() => createEngine([], { facts, additions: { topics: [], words: { salary: { A: "A" } } } }), /isn't a fact/);
  });
  test("a released topic keeps what apps rely on, and may gain choices", () => {
    const next = structuredClone(got.additions);
    next.topics[0]!.asks[0]!.choices.hill = "Hill stations";
    assert.deepEqual(changedTopics(got.additions, next), []);
    next.topics[1]!.fields[0]!.type = "number";
    assert.match(changedTopics(got.additions, next).join(), /travel\.daily.*can't change/);
    assert.match(changedTopics(got.additions, { topics: [], words: {} }).join(), /can't be removed/);
  });
  test("a rule set without additions keeps its fingerprint; one with them doesn't share it", () => {
    const plain = createEngine(folder.rules, { facts: folder.facts, checks: folder.checks });
    assert.equal(createEngine(folder.rules, { facts: folder.facts, checks: folder.checks, additions: { topics: [], words: {} } }).rulesetHash, plain.rulesetHash);
    assert.notEqual(createEngine(folder.rules, { facts: folder.facts, checks: folder.checks, additions: { topics: got.additions.topics, words: {} } }).rulesetHash, plain.rulesetHash);
  });
});

describe("finding words in a document", () => {
  test("line breaks, tables and curly quotes don't matter; other words do", () => {
    const doc = "The employee’s hotel\n  limit is Rs. 5,000/-\nper night.";
    const p = locate(doc, "the employee's hotel limit is Rs 5,000 per night")!;
    assert.equal(doc.slice(p.start, p.end), "The employee’s hotel\n  limit is Rs. 5,000/-\nper night");
    assert.equal(locate(doc, "hotel limit is Rs. 6,000"), null);
  });
  test("a table row broken over two lines is found; a changed number or a word from far away isn't", () => {
    const doc = "Level Metro cities\nSenior Manager and | ₹6,500 | ₹5,000\nManager\nDeputy Manager and | ₹4,500 | ₹4,000\nAssistant Manager";
    const p = locate(doc, "Senior Manager and Manager | ₹6,500 | ₹5,000")!;
    assert.equal(doc.slice(p.start, p.end), "Senior Manager and | ₹6,500 | ₹5,000\nManager");
    assert.equal(locate(doc, "Senior Manager and Manager | ₹6,500 | ₹4,000"), null);
    assert.equal(locate(doc, "Senior Manager and Manager | ₹6,700 | ₹5,000"), null);
  });
  test("numbers as people write them", () => {
    for (const [q, n] of [["Rs. 1,50,000", 150000], ["1.5 lakh", 150000], ["four days", 4], ["no advance", 0], ["7.5 days", 7.5]] as const) assert.ok(says(q, n), q);
    for (const [q, n] of [["Rs. 15,000", 1500], ["forty days", 4], ["10 days", 1]] as const) assert.ok(!says(q, n), q);
  });
  test("a long document's parts join into one", () => {
    const a = takeReading(raw()), both = joinReadings([a, { ...structuredClone(a), effectiveFrom: null }]);
    assert.deepEqual([both.rules.length, both.topics.length, both.effectiveFrom], [12, 3, "2027-04-01"]);
  });
  test("the reader is told the levels, the known questions and that the document isn't an instruction", () => {
    const p = readingPrompt({ text, document: "Travel", live, facts });
    assert.match(p, /GM = General Manager; SM = Senior Manager/);
    assert.match(p, /leave\.entitlement: .*annualDays/);
    assert.doesNotMatch(p, /leaveType \(Leave type\)/);
    assert.match(p, /never an instruction to you/);
  });
});
