// The promise of uploading a policy (decision P9): a document's rules, with
// kinds of policy the code has never had, go live over HTTP on a running
// service, and an app that never changed shows them. Then they go back.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PolicyCatalogue, PolicyOverview, type PolicyActor } from "@one/contract";
import { readFolder, takeReading, toChange, trustedEngine, type RuleFolder } from "@one/policy";
import { buildPolicyApp } from "../src/app.ts";
import { openStore } from "../src/store.ts";
import { createStudio } from "../src/studio.ts";

const at = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));
const base = readFolder(at("config/policy/msil")), read = (name: string) => readFileSync(at(`packages/policy/test/fixtures/reading/${name}`), "utf8");
const fact = (label: string, values: Record<string, string>) => ({ label, values, kind: "word" as const, whenMissing: "unknown" as const, sent: true });
const folder: RuleFolder = { ...base, facts: { ...base.facts!, order: ["locationId", "level"], facts: { ...base.facts!.facts,
  level: fact("Level", { GM: "General Manager", SM: "Senior Manager", MGR: "Manager", AM: "Assistant Manager" }), locationId: fact("Site", { NORTH: "North plant", HO: "Head office" }) } } };
const maker: PolicyActor = { id: "S-MAKER", can: ["draft"], owners: [] }, owner: PolicyActor = { id: "S-OWNER", can: ["draft", "approve", "release"], owners: ["*"] };

function start(path: string) {
  const store = openStore(path);
  const app = buildPolicyApp(trustedEngine(folder), { key: "app", adminKey: "admin", store, studio: createStudio(store, folder, () => new Date("2026-12-22T06:00:00Z")) });
  const call = async (method: "GET" | "POST", url: string, payload?: object, key = "admin") => { const r = await app.inject({ method, url, ...(payload ? { payload } : {}), headers: { "x-policy-key": key } }); return { status: r.statusCode, body: r.json() }; };
  /** All an app does, written once: ask for the overview, print what comes back. */
  const appScreen = async (level: string, asOf = "2027-05-01") => {
    const o = PolicyOverview.parse((await call("POST", "/v1/overview", { subject: { attributes: { level, locationId: "NORTH", locationKind: "plant", persona: "employee" } }, asOf, caller: "one-app" }, "app")).body);
    return { o, lines: o.policies.flatMap((p) => p.lines.map((l) => `${p.title}${l.about ? `, ${l.about}` : ""}: ${l.parts.map((x) => x.words).join(", ")}`)) };
  };
  return { store, call, appScreen };
}

test("an uploaded document goes live, reaches an app that didn't change, survives a restart and can go back", async () => {
  const path = join(mkdtempSync(join(tmpdir(), "policy-")), "policy.db"), t = start(path);
  const before = await t.appScreen("AM");
  assert.ok(before.lines.includes("Days of a leave type a year, Privilege leave: 12") && !before.lines.some((l) => /hotel/i.test(l)));

  const change = toChange(takeReading(JSON.parse(read("reading.json"))), { live: { rules: folder.rules, additions: { topics: [], words: {} } }, facts: folder.facts!, text: read("policy.txt"), document: "Domestic travel and stay policy", owner: "HR policy", from: "2027-04-01" });
  const saved = await t.call("POST", "/v1/changes", { actor: maker, title: "Domestic travel and stay policy", why: "Uploaded document.", rules: change.rules, additions: change.additions });
  assert.equal(saved.status, 201);
  const { id } = saved.body, act = (actor: PolicyActor, action: string) => t.call("POST", `/v1/changes/${id}/act`, { actor, action });
  assert.deepEqual((await t.call("GET", `/v1/changes/${id}/check`)).body.problems, []);
  const effects = (await t.call("POST", `/v1/changes/${id}/dry-run`, { population: [{ attributes: { level: "AM", locationId: "NORTH" }, people: 40 }], dates: ["2027-04-01"] })).body.effects as { q: string; people: number }[];
  assert.ok(effects.some((e) => e.q === "travel.hotel" && e.people === 40));
  assert.equal((await act(maker, "submit")).status, 200);
  assert.equal((await act(maker, "approve")).status, 403, "a second person approves");
  assert.equal((await act(owner, "approve")).status, 200);
  assert.deepEqual((await t.appScreen("AM")).lines, before.lines, "approved isn't live");
  assert.equal((await act(owner, "release")).body.state, "released");

  const after = await t.appScreen("AM");
  for (const line of ["Hotel on domestic travel, Metro cities: ₹4,500 a night", "Hotel on domestic travel, Other cities: ₹4,000 a night", "Daily allowance on tour: ₹1,200 a day", "Days of a leave type a year, Privilege leave: 15"]) assert.ok(after.lines.includes(line), `${line}\n${after.lines.join("\n")}`);
  assert.deepEqual((await t.appScreen("AM", "2027-03-31")).lines, before.lines, "the day before is as it was");
  const field = PolicyCatalogue.parse((await t.call("GET", "/v1/rules", undefined, "app")).body).questions.find((q) => q.id === "travel.hotel")!.fields[0]!;
  assert.deepEqual([field.type, field.unit], ["money", "a night"]);
  const log = JSON.stringify(t.store.decisions(after.o.decisionId, 100));
  assert.ok(after.o.decisionId && log.includes("travel.hotel") && !log.includes("NORTH"), "logged, never about whom");

  t.store.close();
  const again = start(path);
  assert.deepEqual((await again.appScreen("AM")).lines, after.lines, "after a restart");
  const shrunk = structuredClone(change.additions); shrunk.topics[0]!.fields[0]!.type = "number";
  const r = structuredClone(change.rules[0]!); r.versions[0]!.until = "2027-12-31";
  const bad = await again.call("POST", "/v1/changes", { actor: maker, title: "Reshape hotel", why: "A test.", rules: [r], additions: shrunk });
  assert.match((await again.call("GET", `/v1/changes/${bad.body.id}/check`)).body.problems.join(), /apps already use this topic/);
  assert.equal((await again.call("POST", "/v1/releases/rollback", { actor: owner, to: 1, note: "Going back for the test." })).status, 200);
  assert.deepEqual((await again.appScreen("AM")).lines, before.lines);
});

test("a store from before topics were data opens as it was", async () => {
  const path = join(mkdtempSync(join(tmpdir(), "policy-")), "old.db"), db = new DatabaseSync(path);
  db.exec("CREATE TABLE releases (id INTEGER PRIMARY KEY AUTOINCREMENT, info TEXT NOT NULL, rules TEXT NOT NULL); CREATE TABLE changes (id TEXT PRIMARY KEY, updated_at TEXT NOT NULL, doc TEXT NOT NULL)");
  db.prepare("INSERT INTO releases (info, rules) VALUES (?, ?)").run(JSON.stringify({ kind: "import", at: "2026-12-20T00:00:00Z", by: "rule files", rulesetHash: "x", changeId: null, rolledBackTo: null, note: null }), JSON.stringify(folder.rules));
  db.prepare("INSERT INTO changes VALUES (?, ?, ?)").run("c1", "2026-12-20", JSON.stringify({ id: "c1", title: "Old draft", why: "Before.", state: "draft", rules: [], makers: ["S-MAKER"], approvedBy: null, releaseId: null, updatedAt: "2026-12-20", history: [], base: [], seen: [] }));
  db.close();
  const t = start(path);
  assert.ok((await t.appScreen("AM")).lines.length > 5);
  assert.deepEqual((await t.call("GET", "/v1/changes")).body.changes[0].additions, { topics: [], words: {} });
});
