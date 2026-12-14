import { resolve } from "node:path";
import { loadEngine, RuleSetError } from "@one/policy";
import { buildPolicyApp } from "./app.ts";

const env = process.env;
const repoRoot = resolve(import.meta.dirname, "../../..");
const dir = resolve(repoRoot, env.POLICY_RULES_DIR ?? `config/policy/${env.TENANT ?? "msil"}`);

let engine;
try {
  engine = loadEngine(dir);
} catch (error) {
  // Refuse to start on rules that are malformed or fail their own tests.
  if (error instanceof RuleSetError) {
    console.error(`Policy rules in ${dir} can't be used:\n- ${error.problems.join("\n- ")}`);
    process.exit(1);
  }
  throw error;
}

const app = buildPolicyApp(engine, { key: env.POLICY_KEY ?? null, logger: true });
await app.listen({ port: Number(env.POLICY_PORT ?? 4100), host: "0.0.0.0" });
app.log.info(`Policy rules ${engine.rulesetHash} from ${dir}`);
