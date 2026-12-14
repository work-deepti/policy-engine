// The Policy Engine in-process: the same engine as the service (apps/policy),
// on the same rule files. Used when POLICY_URL isn't set.
import { loadEngine, type Engine } from "@one/policy";
import type { PolicyPort } from "../../ports.ts";

export function embeddedPolicy(source: string | Engine): PolicyPort {
  const engine = typeof source === "string" ? loadEngine(source) : source;
  return {
    async decide(subject, asOf, questions) {
      return engine.decide({ subject, asOf, questions }).answers;
    },
    async catalogue() {
      return engine.catalogue();
    },
  };
}
