// The Policy Engine as a service (docs/policy/PLAN.md). It answers questions
// about policy ("how many days of privilege leave a year?", "can this person
// claim extra hours?") from versioned rules, and says which rule answered.
// It holds no data about people: callers send the facts the rules need.
// With a store it also logs what it decided (never about whom), counts shadow
// runs, and lets rules change through draft, check, approval and release.
import { randomUUID, timingSafeEqual } from "node:crypto";
import Fastify from "fastify";
import {
  DecideRequest, IsoDate, PolicyAccessRequest, PolicyChangeAction, PolicyChangeSave, PolicyDryRunRequest, PolicyOverviewRequest, PolicyRollbackRequest, PolicyShadowRequest,
  POLICY_KEY_HEADER, policyRoutes, type DecideResponse, type PolicyAccess, type PolicyAnswer, type PolicyOverview, type PolicyDecisionRecord,
} from "@one/contract";
import { canon, type Engine } from "@one/policy";
import type { z } from "zod";
import type { Store } from "./store.ts";
import { istDay, Refused, type Studio } from "./studio.ts";

export interface PolicyAppOptions {
  /** When set, every call except the health check must carry this key. */
  key?: string | null;
  /** Needed to read the log and to change rules. Without it those routes are off. */
  adminKey?: string | null;
  store?: Store | null;
  studio?: Studio | null;
  logger?: boolean;
}

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

class Invalid extends Error {}
function read<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new Invalid(parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  return parsed.data;
}

/** An answer without its value: enough to audit, nothing about the person. */
function outcomeOf(a: PolicyAnswer): PolicyDecisionRecord["outcome"] {
  if (a.error) return "error";
  if (a.needs.length) return "cant-say";
  if (a.value === null || a.value === undefined) return "none";
  const v = typeof a.value === "object" ? (a.value as { ok?: unknown; within?: unknown }).ok ?? (a.value as { within?: unknown }).within : a.value;
  return v === true ? "yes" : v === false ? "no" : "value";
}

/** The parts of the engine's value that `actual` names, against `actual`. */
function agrees(actual: unknown, value: unknown): boolean {
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  if (isObj(actual) && isObj(value)) return Object.entries(actual).every(([k, v]) => Object.hasOwn(value, k) && canon(v) === canon(value[k]));
  return canon(actual) === canon(value);
}

export function buildPolicyApp(fixed: Engine, opts: PolicyAppOptions = {}) {
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 256 * 1024 });
  const key = opts.key || null, adminKey = opts.adminKey || null;
  const { store = null, studio = null } = opts;
  const engine = () => studio?.engine() ?? fixed;
  const carries = (given: unknown, wanted: string | null) => wanted !== null && typeof given === "string" && same(given, wanted);

  app.addHook("onRequest", async (req, reply) => {
    if (!key || req.url === policyRoutes.health) return;
    const given = req.headers[POLICY_KEY_HEADER];
    if (!carries(given, key) && !carries(given, adminKey)) return reply.code(401).send({ error: { code: "unauthorized", message: "Policy key missing or wrong." } });
  });
  app.setErrorHandler((error: Error & { statusCode?: number }, req, reply) => {
    if (error instanceof Invalid) return reply.code(400).send({ error: { code: "invalid_request", message: error.message } });
    if (error instanceof Refused) return reply.code(error.status).send({ error: { code: error.code, message: error.message, problems: error.problems } });
    if (error.statusCode && error.statusCode < 500) return reply.code(error.statusCode).send({ error: { code: "invalid_request", message: error.message } });
    req.log.error(error);
    return reply.code(500).send({ error: { code: "internal", message: "Something went wrong in the Policy Engine." } });
  });

  app.get(policyRoutes.health, async () => ({ ok: true, rulesetHash: engine().rulesetHash }));

  app.get(policyRoutes.rules, async () => engine().catalogue());

  app.get<{ Querystring: { asOf?: string } }>(policyRoutes.pages, async (req) => engine().pages(read(IsoDate, req.query.asOf ?? istDay(new Date()))));

  /** The log entry's ID; null when there is no log, or it couldn't be written. */
  const logged = (caller: string | undefined, res: Pick<DecideResponse, "asOf" | "rulesetHash" | "answers">, onError: (e: unknown) => void): string | null => {
    if (!store || !res.answers.length) return null;
    const decisionId = randomUUID(), at = new Date().toISOString();
    try {
      store.log(res.answers.map((a) => ({
        decisionId, at, caller: caller ?? null, q: a.q, asOf: res.asOf, ruleId: a.rule?.id ?? null, version: a.rule?.version ?? null,
        uses: a.uses.map((u) => `${u.id} v${u.version}`), rulesetHash: res.rulesetHash, outcome: outcomeOf(a), needs: a.needs,
      })));
    } catch (e) {
      // The answer is right whether or not it was logged; no ID says it wasn't.
      onError(e);
      return null;
    }
    return decisionId;
  };
  app.post(policyRoutes.decide, async (req): Promise<DecideResponse> => {
    const body = read(DecideRequest, req.body), res = engine().decide(body);
    return { ...res, decisionId: logged(body.caller, res, (e) => req.log.error(e, "decision not logged")) };
  });
  app.post(policyRoutes.overview, async (req): Promise<PolicyOverview> => {
    const body = read(PolicyOverviewRequest, req.body), { answers, ...res } = engine().overview(body);
    return { ...res, decisionId: logged(body.caller, { ...res, answers }, (e) => req.log.error(e, "decision not logged")) };
  });
  app.post(policyRoutes.access, async (req): Promise<PolicyAccess> => {
    const body = read(PolicyAccessRequest, req.body), { answers, ...res } = engine().access(body);
    return { ...res, decisionId: logged(body.caller, { ...res, answers }, (e) => req.log.error(e, "decision not logged")) };
  });

  if (store) {
    app.post(policyRoutes.shadow, async (req) => {
      const body = read(PolicyShadowRequest, req.body);
      if (body.actual === undefined || canon(body.actual) === "{}") throw new Invalid("actual: say what the system of record gave.");
      const res = engine().decide({ subject: body.subject, asOf: body.asOf, questions: [body.question] });
      const answer = res.answers[0]!;
      if (answer.error) throw new Invalid(`question: ${answer.error}. ${answer.reason ?? ""}`.trim());
      const match = agrees(body.actual, answer.value);
      store.shadow({ q: answer.q, ruleId: answer.rule?.id ?? null, version: answer.rule?.version ?? null, rulesetHash: res.rulesetHash, match, at: new Date().toISOString() });
      return { match, answer };
    });
    app.get(policyRoutes.shadow, async () => store.shadowSummary());
  }

  if (store && studio && adminKey) app.register(async (admin) => {
    admin.addHook("onRequest", async (req, reply) => {
      if (!carries(req.headers[POLICY_KEY_HEADER], adminKey)) return reply.code(401).send({ error: { code: "unauthorized", message: "This needs the Policy Engine's admin key." } });
    });
    type Id = { Params: { id: string } };
    admin.get<{ Querystring: { id?: string; limit?: string } }>(policyRoutes.decisions, async (req) =>
      ({ decisions: store.decisions(req.query.id ?? null, Math.min(500, Math.max(1, Math.trunc(Number(req.query.limit)) || 100))) }));

    admin.get(policyRoutes.changes, async () => ({ changes: studio.changes() }));
    admin.post(policyRoutes.changes, { bodyLimit: 2 * 1024 * 1024 }, async (req, reply) => { const c = studio.save(null, read(PolicyChangeSave, req.body)); return reply.code(201).send(c); });
    admin.get<Id>(`${policyRoutes.changes}/:id`, async (req) => studio.change(req.params.id));
    admin.put<Id>(`${policyRoutes.changes}/:id`, { bodyLimit: 2 * 1024 * 1024 }, async (req) => studio.save(req.params.id, read(PolicyChangeSave, req.body)));
    admin.get<Id>(`${policyRoutes.changes}/:id/check`, async (req) => studio.check(req.params.id));
    admin.post<Id>(`${policyRoutes.changes}/:id/dry-run`, { bodyLimit: 8 * 1024 * 1024 }, async (req) => studio.dryRun(req.params.id, read(PolicyDryRunRequest, req.body)));
    admin.post<Id>(`${policyRoutes.changes}/:id/try`, async (req) => studio.tryOut(req.params.id, read(DecideRequest, req.body)));
    admin.post<Id>(`${policyRoutes.changes}/:id/act`, async (req) => studio.act(req.params.id, read(PolicyChangeAction, req.body)));

    admin.get(policyRoutes.releases, async () => ({ releases: studio.releases() }));
    admin.get<Id>(`${policyRoutes.releases}/:id/rules`, async (req) => ({ rules: studio.rulesOf(Number(req.params.id)), additions: studio.additionsOf(Number(req.params.id)) }));
    admin.post(policyRoutes.rollback, async (req) => studio.rollback(read(PolicyRollbackRequest, req.body)));
  });

  return app;
}
