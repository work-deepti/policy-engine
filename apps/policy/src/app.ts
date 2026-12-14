// The Policy Engine as a service (docs/policy/PLAN.md). It answers questions
// about policy ("how many days of privilege leave a year?", "can this person
// work flexi shifts?") from versioned rules, and says which rule answered.
// It holds no data about people: callers send the facts the rules need.
import { timingSafeEqual } from "node:crypto";
import Fastify from "fastify";
import { DecideRequest, POLICY_KEY_HEADER, policyRoutes } from "@one/contract";
import type { Engine } from "@one/policy";

export interface PolicyAppOptions {
  /** When set, every call except the health check must carry this key. */
  key?: string | null;
  logger?: boolean;
}

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function buildPolicyApp(engine: Engine, opts: PolicyAppOptions = {}) {
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 256 * 1024 });
  const key = opts.key || null;

  app.addHook("onRequest", async (req, reply) => {
    if (!key || req.url === policyRoutes.health) return;
    const given = req.headers[POLICY_KEY_HEADER];
    if (typeof given !== "string" || !same(given, key)) return reply.code(401).send({ error: { code: "unauthorized", message: "Policy key missing or wrong." } });
  });

  app.get(policyRoutes.health, async () => ({ ok: true, rulesetHash: engine.rulesetHash }));

  app.get(policyRoutes.rules, async () => engine.catalogue());

  app.post(policyRoutes.decide, async (req, reply) => {
    const parsed = DecideRequest.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: "invalid_request", message: parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ") } });
    return engine.decide(parsed.data);
  });

  return app;
}
