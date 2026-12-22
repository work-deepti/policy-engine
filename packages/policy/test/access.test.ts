// Access (P10): nothing is open unless a rule opens it, a rule that removes
// always holds, and how two people are linked is worked out, never guessed.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { PolicyAccessRequest } from "@one/contract";
import { checkRules, createEngine, FactList, type Condition, type Rule } from "../src/index.ts";

const facts = FactList.parse({ coversFrom: "2026-01-01", order: ["businessUnit", "locationId", "division"], facts: {
  businessUnit: { label: "Business unit" }, locationId: { label: "Site" }, division: { label: "Division" },
  role: { label: "Role", values: { employee: "Employee", manager: "Manager", partner: "HR business partner", auditor: "Auditor" } },
  data: { label: "Kind of data", values: { profile: "Profile", request: "Leave request", leave: "Leave history", pay: "Pay", medical: "Medical", log: "Access log" } },
} });
const yes = (fact: string): Condition => ({ fact, op: "in", values: ["yes"] });
const inn = (fact: string, ...values: string[]): Condition => ({ fact, op: "in", values });
const v = (when: Condition[], rest: object, from = "2026-01-01") => ({ version: 1, from, until: null, when, reason: "Because a test says so.", approvedBy: "Tester", ...rest });
const rule = (id: string, when: Condition[], add: string[], reason: string, from?: string): Rule => ({ id, question: "access.rights", title: id, owner: "Test", priority: 0, tests: [], versions: [{ ...v(when, { changes: { add } }, from), reason }] });
const BASE: Rule = { id: "ACC-NONE", question: "access.rights", title: "Closed unless opened", owner: "Test", priority: 0, versions: [v([], { gives: [] })],
  tests: [{ name: "An auditor sees no pay", asOf: "2026-06-01", facts: { role: "auditor", data: "pay", self: "no", reports: "no" }, expect: [] }] };
const rules: Rule[] = [
  BASE,
  rule("ACC-OWN", [inn("role", "employee"), yes("self"), inn("data", "profile", "request", "leave", "pay", "medical")], ["view"], "Everyone sees their own records."),
  rule("ACC-APPROVE", [inn("role", "manager"), yes("reports"), inn("data", "request")], ["view", "approve"], "A manager approves requests from the people who report to them."),
  rule("ACC-TEAM", [inn("role", "manager"), yes("reports"), yes("in.businessUnit"), inn("data", "profile", "leave")], ["view"], "A manager sees their team's records inside their own business unit."),
  rule("ACC-PARTNER", [inn("role", "partner"), yes("in.businessUnit"), yes("in.locationId"), yes("in.division"), inn("data", "profile", "request", "leave", "medical")], ["view", "edit"], "An HR business partner looks after the people they are assigned to."),
  { ...rule("ACC-MEDICAL", [inn("data", "medical"), inn("self", "no")], [], "Medical records are only for the person they are about."), versions: [{ ...v([inn("data", "medical"), inn("self", "no")], { changes: { remove: ["view", "edit"] } }), reason: "Medical records are only for the person they are about." }] },
  rule("ACC-LOG", [inn("role", "auditor"), inn("data", "log")], ["view"], "Auditors read the access log.", "2026-07-01"),
];
const engine = createEngine(rules, { facts });
const person = { businessUnit: "SOUTH", locationId: "PLANT-B", division: "PROD" };
const ask = (actor: Partial<PolicyAccessRequest["actor"]>, more: Partial<PolicyAccessRequest> = {}, on = engine) =>
  Object.fromEntries(on.access({ actor: { roles: ["employee"], attributes: {}, covers: {}, ...actor }, target: { attributes: person }, self: false, reports: false, data: ["profile", "request", "leave", "pay", "medical", "log"], asOf: "2026-06-01", ...more }).rights.map((r) => [r.data, r]));

describe("access", () => {
  test("the rules load, and run their own tests", () => {
    assert.deepEqual(checkRules(rules, facts), []);
    assert.deepEqual(engine.runTests(), []);
  });
  test("people see their own records and can't approve their own request", () => {
    const got = ask({ roles: ["employee", "manager"], attributes: person }, { self: true });
    assert.deepEqual([got.pay!.can, got.request!.can, got.medical!.can, got.log!.can], [["view"], ["view"], ["view"], []]);
    assert.equal(got.pay!.rules[0]!.id, "ACC-OWN");
  });
  test("a manager in another business unit approves the request and sees nothing else, and is told why", () => {
    const got = ask({ roles: ["employee", "manager"], attributes: { businessUnit: "NORTH", locationId: "PLANT-A", division: "PROD" } }, { reports: true });
    assert.deepEqual([got.request!.can, got.leave!.can, got.pay!.can], [["view", "approve"], [], []]);
    assert.equal(got.leave!.reason, "A manager can see this only when the person is in their business unit.");
    assert.equal(got.pay!.reason, "No access rule opens this to an employee or manager.");
    assert.deepEqual(ask({ roles: ["manager"], attributes: { businessUnit: "SOUTH" } }, { reports: true }).leave!.can, ["view"]);
    assert.deepEqual(ask({ roles: ["manager"], attributes: { businessUnit: "SOUTH" } }).request!.can, []);
  });
  test("a partner's reach is what they are assigned to cover, not where they sit", () => {
    const partner = { roles: ["partner"], attributes: { businessUnit: "SOUTH", locationId: "PLANT-B", division: "HR" } };
    assert.deepEqual(ask({ ...partner, covers: { division: ["PROD", "PAINT"] } }).leave!.can, ["view", "edit"]);
    const out = ask({ ...partner, attributes: { ...partner.attributes, locationId: "PLANT-C" }, covers: { division: ["PROD"] } }).leave!;
    assert.deepEqual([out.can, out.reason], [[], "An HR business partner can see and change this only when the person is in their site."]);
    assert.match(ask(partner).leave!.reason, /in their division\.$/);
    assert.match(ask({ ...partner, attributes: { businessUnit: "NORTH", locationId: "PLANT-A" } }).leave!.reason, /only when the person is in their business unit, site and division\.$/);
  });
  test("a rule that removes holds whatever opened it", () => {
    const got = ask({ roles: ["partner"], attributes: person }).medical!;
    assert.deepEqual([got.can, got.refused.map((r) => [r.action, r.rule.id]), got.reason], [[], [["view", "ACC-MEDICAL"], ["edit", "ACC-MEDICAL"]], "Medical records are only for the person they are about."]);
  });
  test("a link that isn't known keeps things closed, and says what is missing", () => {
    const got = ask({ roles: ["manager"], attributes: { businessUnit: "SOUTH" } }, { reports: true, target: { attributes: { ...person, businessUnit: null } } });
    assert.deepEqual([got.leave!.can, got.leave!.needs, got.leave!.reason], [[], ["in.businessUnit"], "Closed for now: whether the person is in their business unit isn't known."]);
    assert.deepEqual(got.request!.can, ["view", "approve"]);
  });
  test("a rule opens nothing before its start date", () => {
    assert.deepEqual([ask({ roles: ["auditor"] }).log!.can, ask({ roles: ["auditor"] }, { asOf: "2026-07-01" }).log!.can, ask({ roles: ["auditor"] }, { asOf: "2026-07-01" }).profile!.can], [[], ["view"], []]);
  });
  test("an access rule can't use a link the company's order doesn't have, or an action apps don't know", () => {
    assert.match(checkRules([...rules, rule("ACC-BAD", [yes("in.level")], ["view"], "Not a link the company has.")], facts).join(), /"in\.level" isn't a fact/);
    assert.match(checkRules([...rules, rule("ACC-BAD", [inn("role", "auditor")], ["delete"], "Not something an app can do.")], facts).join(), /"delete" can't be added to this list/);
  });
  test("policy overviews leave access out", () => {
    assert.deepEqual(engine.overview({ subject: { attributes: person }, asOf: "2026-06-01" }).policies, []);
  });
});
