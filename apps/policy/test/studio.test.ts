// Changing rules end to end over HTTP: a real MSIL rule goes from draft to
// live and back, and every shortcut around the second person is refused.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { DecideResponse, PolicyChange, PolicyChangeCheck, PolicyDecisionList, PolicyDryRun, PolicyPageList, PolicyRelease, PolicyReleaseList, PolicyShadowSummary, PolicyTry, type PolicyActor } from "@one/contract";
import { readFolder, trustedEngine, type Rule } from "@one/policy";
import { buildPolicyApp } from "../src/app.ts";
import { openStore } from "../src/store.ts";
import { createStudio } from "../src/studio.ts";

const folder = readFolder(fileURLToPath(new URL("../../../config/policy/msil", import.meta.url)));
const maker: PolicyActor = { id: "S-MAKER", can: ["draft"], owners: [] };
const owner: PolicyActor = { id: "S-OWNER", can: ["draft", "approve", "release"], owners: ["Leave policy, HR"] };
const other: PolicyActor = { id: "S-OTHER", can: ["approve", "release"], owners: ["Time and attendance, HR"] };

function setup(path = join(mkdtempSync(join(tmpdir(), "policy-")), "policy.db")) {
  let clock = new Date("2026-12-22T06:00:00Z");
  const store = openStore(path);
  const app = buildPolicyApp(trustedEngine(folder), { key: "app", adminKey: "admin", store, studio: createStudio(store, folder, () => clock) });
  const call = async (method: "GET" | "POST" | "PUT", url: string, payload?: object, key = "admin") => {
    const res = await app.inject({ method, url, ...(payload ? { payload } : {}), headers: { "x-policy-key": key } });
    return { status: res.statusCode, body: res.json() };
  };
  const act = (id: string, actor: PolicyActor, action: string) => call("POST", `/v1/changes/${id}/act`, { actor, action });
  const carry = async (asOf: string) => {
    const res = DecideResponse.parse((await call("POST", "/v1/decide", { subject: { attributes: { locationKind: "plant" } }, asOf, caller: "one-app", questions: [{ q: "leave.carryForward", context: { leaveType: "PL" } }] }, "app")).body);
    return { ...res, days: (res.answers[0]!.value as { days: number }).days };
  };
  return { path, store, call, act, carry, setClock: (iso: string) => { clock = new Date(iso); } };
}
/** LV-CARRY-PL as it would be with 15 days from 2027. */
function carry15(from = "2027-01-01", until = "2026-12-31", days = 15): Rule {
  const r = structuredClone(folder.rules.find((x) => x.id === "LV-CARRY-PL")!);
  r.versions[0]!.until = until;
  r.versions.push({ ...r.versions[0]!, version: 2, from, until: null, gives: { days }, reason: `Up to ${days} days of privilege leave carry into the next year.`, note: "A test change." });
  r.tests.push({ name: "From the new date", asOf: from, facts: { leaveType: "PL" }, expect: { days } });
  return r;
}
const save = (rules: Rule[], actor = maker) => ({ actor, title: "Carry more privilege leave", why: "Agreed for a test.", rules });

describe("changing a rule", () => {
  test("draft, check, dry run, approve, release, roll back", async () => {
    const t = setup();
    assert.equal((await t.carry("2027-01-01")).days, 10);
    const created = await t.call("POST", "/v1/changes", save([carry15()]));
    assert.equal(created.status, 201);
    const { id } = PolicyChange.parse(created.body);

    const check = PolicyChangeCheck.parse((await t.call("GET", `/v1/changes/${id}/check`)).body);
    assert.deepEqual(check.problems, []);
    assert.equal(check.warnings.length, 1);
    assert.match(check.warnings[0]!, /doesn't say which law/);

    const { effects } = PolicyDryRun.parse((await t.call("POST", `/v1/changes/${id}/dry-run`, { population: [{ attributes: { locationKind: "plant" }, people: 120 }, { attributes: { locationKind: "office" }, people: 30 }] })).body);
    assert.deepEqual(effects.map((e) => [e.asOf, e.context.leaveType, e.before, e.after, e.people]), [["2027-01-01", "PL", { days: 10 }, { days: 15 }, 150]]);

    assert.equal((await t.act(id, owner, "approve")).status, 409, "not sent for approval yet");
    assert.equal((await t.act(id, maker, "submit")).body.state, "in-review");
    assert.equal((await t.call("PUT", `/v1/changes/${id}`, save([carry15()]))).status, 409, "locked while in review");
    assert.equal((await t.act(id, maker, "approve")).body.error.code, "forbidden");
    assert.equal((await t.act(id, other, "approve")).body.error.code, "not_owner");
    assert.equal((await t.act(id, owner, "release")).status, 409, "not approved yet");
    assert.equal((await t.act(id, owner, "approve")).body.state, "approved");
    assert.equal((await t.carry("2027-01-01")).days, 10, "approved isn't live");
    assert.equal((await t.act(id, maker, "release")).body.error.code, "forbidden");
    assert.equal((await t.act(id, owner, "release")).body.state, "released");

    assert.equal((await t.carry("2026-12-31")).days, 10, "today's answer stays");
    assert.equal((await t.carry("2027-01-01")).days, 15);

    // The release is still there after a restart, whatever the files say.
    t.store.close();
    const again = setup(t.path);
    assert.equal((await again.carry("2027-01-01")).days, 15);

    assert.equal((await again.call("POST", "/v1/releases/rollback", { actor: other, to: 1, note: "Not agreed after all." })).body.error.code, "not_owner");
    const back = PolicyRelease.parse((await again.call("POST", "/v1/releases/rollback", { actor: owner, to: 1, note: "Not agreed after all." })).body);
    assert.deepEqual([back.kind, back.rolledBackTo, back.live, back.note], ["rollback", 1, true, "Not agreed after all."]);
    assert.equal((await again.carry("2027-01-01")).days, 10);
    assert.deepEqual(PolicyReleaseList.parse((await again.call("GET", "/v1/releases")).body).releases.map((r) => r.kind), ["rollback", "change", "import"]);
    assert.equal(((await again.call("GET", "/v1/releases/2/rules")).body.rules as Rule[]).find((r) => r.id === "LV-CARRY-PL")!.versions.length, 2, "what it was stays readable");

    // The rolled-back v2 keeps its number: something else can't use it.
    const reuse = await again.call("POST", "/v1/changes", save([carry15("2027-01-01", "2026-12-31", 20)]));
    assert.match((await again.call("GET", `/v1/changes/${reuse.body.id}/check`)).body.problems[0], /that version number was released before/);
  });

  test("whoever worked on a change can't approve it", async () => {
    const t = setup();
    const { id } = (await t.call("POST", "/v1/changes", save([carry15()]))).body;
    await t.call("PUT", `/v1/changes/${id}`, save([carry15()], owner));
    await t.act(id, maker, "submit");
    assert.equal((await t.act(id, owner, "approve")).body.error.code, "own_work");
  });

  test("a change that edits the past, ties, or fails its test can't be sent", async () => {
    const t = setup();
    const edited = carry15(); (edited.versions[0]!.gives as { days: number }).days = 11;
    const tie: Rule = { ...carry15(), id: "LV-CARRY-NEW" };
    const failing = carry15(); failing.tests.at(-1)!.expect = { days: 99 };
    for (const [rule, why] of [[edited, /can't be changed/], [tie, /nothing says which wins/], [failing, /expected \{"days":99\}/], [{ id: "LV-X" }, /LV-X/]] as const) {
      const { id } = (await t.call("POST", "/v1/changes", save([rule as Rule]))).body;
      const res = await t.act(id, maker, "submit");
      assert.equal(res.status, 409);
      assert.ok((res.body.error.problems as string[]).some((p) => why.test(p)), JSON.stringify(res.body));
    }
  });

  test("a change goes stale when its rule is released again, or its date passes", async () => {
    const t = setup();
    const ready = async (rule: Rule) => { const { id } = (await t.call("POST", "/v1/changes", save([rule]))).body; await t.act(id, maker, "submit"); await t.act(id, owner, "approve"); return id as string; };
    const a = await ready(carry15()), b = await ready(carry15("2027-02-01", "2027-01-31"));
    assert.equal((await t.act(a, owner, "release")).status, 200);
    const stale = await t.act(b, owner, "release");
    assert.equal(stale.status, 409);
    assert.match(stale.body.error.problems[0], /released again since it was drafted/);

    const late = setup();
    const { id } = (await late.call("POST", "/v1/changes", save([carry15()]))).body;
    await late.act(id, maker, "submit"); await late.act(id, owner, "approve");
    late.setClock("2027-01-05T06:00:00Z");
    assert.equal((await late.act(id, owner, "release")).body.error.code, "approve_again");
  });
});

describe("evidence", () => {
  test("the log says what was decided, never about whom", async () => {
    const t = setup();
    const { decisionId } = DecideResponse.parse((await t.call("POST", "/v1/decide", {
      subject: { employeeId: "MS-SECRET-1", attributes: { department: "SECRET-DEPT", locationKind: "plant", persona: "shopfloor" } }, asOf: "2026-12-22", caller: "one-app",
      questions: [{ q: "eligibility.extraHours" }, { q: "extraHours.check", context: { usedHours: 46, hours: 6 } }, { q: "leave.nope" }],
    }, "app")).body);
    assert.ok(decisionId);
    const raw = (await t.call("GET", `/v1/decisions?id=${decisionId}`)).body;
    assert.deepEqual(PolicyDecisionList.parse(raw).decisions.map((d) => [d.q, d.ruleId, d.uses, d.outcome]),
      [["eligibility.extraHours", "ELG-EXH-PLANT", [], "yes"], ["extraHours.check", null, ["EXH-CAP-01 v1"], "no"], ["leave.nope", null, [], "error"]]);
    assert.doesNotMatch(JSON.stringify(raw), /SECRET|plant|shopfloor/);
    for (const d of raw.decisions) assert.deepEqual(Object.keys(d).sort(), ["asOf", "at", "caller", "decisionId", "needs", "outcome", "q", "ruleId", "rulesetHash", "uses", "version"], "no field for facts or amounts");
  });

  test("shadow runs count matches and mismatches by rule", async () => {
    const t = setup();
    const shadow = (actual: unknown) => t.call("POST", "/v1/shadow", { subject: { attributes: {} }, asOf: "2026-12-22", question: { q: "leave.entitlement", context: { leaveType: "PL" } }, actual }, "app");
    assert.equal((await shadow({ annualDays: 12 })).body.match, true);
    assert.equal((await shadow({ annualDays: 15 })).body.match, false);
    assert.equal((await shadow({})).status, 400, "nothing to compare isn't a match");
    const { lines } = PolicyShadowSummary.parse((await t.call("GET", "/v1/shadow", undefined, "app")).body);
    assert.deepEqual(lines.map((l) => [l.ruleId, l.matched, l.mismatched]), [["LV-ENT-PL", 1, 1]]);
  });

  test("apps can ask but not read the log or change rules; without an admin key nobody can", async () => {
    const t = setup();
    for (const url of ["/v1/decisions", "/v1/changes", "/v1/releases"]) assert.equal((await t.call("GET", url, undefined, "app")).status, 401, url);
    const store = openStore(":memory:");
    const open = buildPolicyApp(trustedEngine(folder), { store, studio: createStudio(store, folder) });
    assert.equal((await open.inject({ url: "/v1/changes" })).statusCode, 404);
  });
});

describe("policy pages", () => {
  /** An exception that says only what it changes: Kakinada carries 20 days. */
  const kkd = (days = 20): Rule => ({
    id: "LV-CARRY-KKD", question: "leave.carryForward", title: "Carry forward at Kakinada", owner: "Leave policy, HR", priority: 0,
    versions: [{ version: 1, from: "2027-01-01", until: null, when: [{ fact: "leaveType", op: "in", values: ["PL"] }, { fact: "locationId", op: "in", values: ["KKD-PLANT"] }], changes: { set: { days } }, reason: `Up to ${days} days carry forward at Kakinada.`, approvedBy: "Leave policy, HR", note: "A test change." }],
    tests: [{ name: "At Kakinada", asOf: "2027-01-01", facts: { leaveType: "PL", locationId: "KKD-PLANT" }, expect: { days } }],
  });
  const about = (locationId: string | null, asOf = "2027-02-01") => ({ subject: { attributes: { locationId } }, asOf, questions: [{ q: "leave.carryForward", context: { leaveType: "PL" } }] });

  test("an exception goes from draft to live, and a page shows it", async () => {
    const t = setup();
    const { id } = PolicyChange.parse((await t.call("POST", "/v1/changes", save([kkd()]))).body);
    const tried = PolicyTry.parse((await t.call("POST", `/v1/changes/${id}/try`, about("KKD-PLANT"))).body);
    assert.deepEqual([tried.before.answers[0]!.value, tried.after.answers[0]!.value], [{ days: 10 }, { days: 20 }]);
    assert.deepEqual(tried.after.answers[0]!.uses, [], "it sets the whole answer, so nothing else is in it");
    assert.equal(PolicyDecisionList.parse((await t.call("GET", "/v1/decisions")).body).decisions.length, 0, "trying isn't logged");

    for (const [who, action] of [[maker, "submit"], [owner, "approve"], [owner, "release"]] as const) { const r = await t.act(id, who, action); assert.equal(r.status, 200, JSON.stringify(r.body)); }
    const { pages } = PolicyPageList.parse((await t.call("GET", "/v1/pages?asOf=2027-02-01", undefined, "app")).body);
    const lines = pages.find((p) => p.question === "leave.carryForward")!.lines;
    assert.deepEqual(lines.map((l) => [l.kind, l.ruleId]), [["usual", "LV-CARRY-ANY"], ["usual", "LV-CARRY-PL"], ["exception", "LV-CARRY-KKD"]]);

    const live = async (site: string | null) => DecideResponse.parse((await t.call("POST", "/v1/decide", { ...about(site), caller: "one-app" }, "app")).body).answers[0]!;
    assert.deepEqual((await live("KKD-PLANT")).value, { days: 20 });
    assert.deepEqual((await live("NOIDA")).value, { days: 10 });
    const unknown = await live(null);
    assert.deepEqual([unknown.value, unknown.needs, unknown.reason], [null, ["locationId"], "Can't say: site isn't known for this person."]);
    const log = PolicyDecisionList.parse((await t.call("GET", "/v1/decisions")).body).decisions;
    assert.deepEqual(log.filter((d) => d.outcome === "cant-say").map((d) => d.needs), [["locationId"]]);
  });
  test("a limit that cuts a line short is allowed, and both sides are warned", async () => {
    const t = setup();
    const law: Rule = { ...kkd(), id: "LV-CARRY-MOST", versions: [{ ...kkd().versions[0]!, when: [], changes: { atMost: { days: 8 } }, reason: "No more than 8 days may carry forward." }], tests: [{ name: "Held", asOf: "2027-01-01", facts: { leaveType: "PL" }, expect: { days: 8 } }] };
    const { id } = PolicyChange.parse((await t.call("POST", "/v1/changes", save([law]))).body);
    const check = PolicyChangeCheck.parse((await t.call("GET", `/v1/changes/${id}/check`)).body);
    assert.deepEqual(check.problems, []);
    assert.ok(check.warnings.includes('LV-CARRY-PL v1 says 10 for "days", but LV-CARRY-MOST v1 holds it to 8 for some people.'), check.warnings.join("\n"));
  });
  test("trying someone needs a person in Studio's key, and a bad day is refused", async () => {
    const t = setup();
    assert.equal((await t.call("GET", "/v1/pages?asOf=soon", undefined, "app")).status, 400);
    const { id } = PolicyChange.parse((await t.call("POST", "/v1/changes", save([kkd()]))).body);
    assert.equal((await t.call("POST", `/v1/changes/${id}/try`, about("NOIDA"), "app")).status, 401);
  });
});
