import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { DecideResponse, PolicyAccess, PolicyCatalogue } from "@one/contract";
import { loadEngine } from "@one/policy";
import { buildPolicyApp } from "../src/app.ts";

const engine = loadEngine(fileURLToPath(new URL("../../../config/policy/msil", import.meta.url)));
const decideBody = { subject: { attributes: { locationKind: "office", persona: "office" } }, asOf: "2026-12-07", questions: [{ q: "leave.entitlement", context: { leaveType: "CL" } }, { q: "eligibility.extraHours", context: {} }] };

describe("Policy Engine service", () => {
  test("decides, and names the rule behind each answer", async () => {
    const app = buildPolicyApp(engine);
    const res = await app.inject({ method: "POST", url: "/v1/decide", payload: decideBody });
    assert.equal(res.statusCode, 200);
    const body = DecideResponse.parse(res.json());
    assert.deepEqual(body.answers.map((a) => [a.rule?.id, a.value]), [["LV-ENT-CL", { annualDays: 6 }], ["ELG-EXH-NO", false]]);
    assert.equal(body.rulesetHash, engine.rulesetHash);
  });

  test("lists its questions and rules", async () => {
    const app = buildPolicyApp(engine);
    const cat = PolicyCatalogue.parse((await app.inject({ url: "/v1/rules" })).json());
    assert.ok(cat.questions.some((q) => q.id === "eligibility.extraHours" && q.yesNo));
    assert.ok(cat.rules.some((r) => r.id === "EXH-CAP-01"));
  });

  test("answers an access question; with no access rules, everything is closed", async () => {
    const res = await buildPolicyApp(engine).inject({ method: "POST", url: "/v1/access", payload: { actor: { roles: ["manager"] }, target: { attributes: { locationKind: "office" } }, reports: true, data: ["leave"], asOf: "2026-12-07" } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(PolicyAccess.parse(res.json()).rights.map((r) => [r.data, r.can]), [["leave", []]]);
  });

  test("refuses a malformed request", async () => {
    const app = buildPolicyApp(engine);
    const res = await app.inject({ method: "POST", url: "/v1/decide", payload: { subject: {}, asOf: "7 Dec", questions: [] } });
    assert.equal(res.statusCode, 400);
  });

  test("needs the key when one is set; the health check doesn't", async () => {
    const app = buildPolicyApp(engine, { key: "k-123" });
    assert.equal((await app.inject({ method: "POST", url: "/v1/decide", payload: decideBody })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/v1/decide", payload: decideBody, headers: { "x-policy-key": "wrong" } })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/v1/decide", payload: decideBody, headers: { "x-policy-key": "k-123" } })).statusCode, 200);
    assert.equal((await app.inject({ url: "/healthz" })).statusCode, 200);
  });
});
