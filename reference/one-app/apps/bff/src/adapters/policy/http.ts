// The Policy Engine as a service (apps/policy). A slow or failed answer is an
// error, never a guess: leave can't be checked without its rules.
import { DecideResponse, PolicyCatalogue, POLICY_KEY_HEADER, policyRoutes, type PolicyCatalogue as Catalogue } from "@one/contract";
import { unavailable } from "../../errors.ts";
import type { PolicyPort } from "../../ports.ts";

const DOWN = "Policy rules can't be checked right now. Try again in a minute.";

export function httpPolicy(url: string, key: string | null, timeoutMs = 2000): PolicyPort {
  const headers: Record<string, string> = { "Content-Type": "application/json", ...(key ? { [POLICY_KEY_HEADER]: key } : {}) };
  async function call(path: string, body?: unknown): Promise<unknown> {
    let res: Response;
    try {
      res = await fetch(`${url}${path}`, {
        method: body === undefined ? "GET" : "POST", headers, signal: AbortSignal.timeout(timeoutMs),
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      throw unavailable(DOWN);
    }
    if (!res.ok) throw unavailable(DOWN);
    return res.json();
  }
  // The catalogue changes only when the rules do; keep it for a minute.
  let cached: { at: number; value: Catalogue } | null = null;
  return {
    async decide(subject, asOf, questions) {
      const parsed = DecideResponse.safeParse(await call(policyRoutes.decide, { subject, asOf, questions }));
      if (!parsed.success || parsed.data.answers.length !== questions.length) throw unavailable(DOWN);
      return parsed.data.answers;
    },
    async catalogue() {
      if (cached && Date.now() - cached.at < 60_000) return cached.value;
      const parsed = PolicyCatalogue.safeParse(await call(policyRoutes.rules));
      if (!parsed.success) throw unavailable(DOWN);
      cached = { at: Date.now(), value: parsed.data };
      return parsed.data;
    },
  };
}
