import { resolve } from "node:path";
import { readFolder, RuleSetError, trustedEngine } from "@one/policy";
import { buildPolicyApp } from "./app.ts";
import { openStore, type Store } from "./store.ts";
import { createStudio, type Studio } from "./studio.ts";

const env = process.env;
const repoRoot = resolve(import.meta.dirname, "../../..");
const dir = resolve(repoRoot, env.POLICY_RULES_DIR ?? `config/policy/${env.TENANT ?? "msil"}`);

let engine, store: Store | null = null, studio: Studio | null = null;
try {
  const folder = readFolder(dir);
  engine = trustedEngine(folder);
  // With a store, the rules live there after the first start; the files are
  // how they come in and go out (npm run export-rules).
  if (env.POLICY_STORE) {
    store = openStore(resolve(repoRoot, env.POLICY_STORE));
    studio = createStudio(store, folder);
  }
} catch (error) {
  // Refuse to start on rules that are malformed or fail their own tests.
  if (error instanceof RuleSetError) {
    console.error(`Policy rules in ${dir} can't be used:\n- ${error.problems.join("\n- ")}`);
    process.exit(1);
  }
  throw error;
}

const app = buildPolicyApp(engine, { key: env.POLICY_KEY ?? null, adminKey: env.POLICY_ADMIN_KEY ?? null, store, studio, logger: true });
await app.listen({ port: Number(env.POLICY_PORT ?? 4100), host: "0.0.0.0" });
const live = studio?.engine() ?? engine;
app.log.info(`Policy rules ${live.rulesetHash} from ${studio ? `the store ${env.POLICY_STORE}` : dir}`);
if (live.rulesetHash !== engine.rulesetHash) app.log.warn(`The rule files (${engine.rulesetHash}) differ from the live release (${live.rulesetHash}). The live release is used; export it to bring the files in step.`);
if (store && !env.POLICY_ADMIN_KEY) app.log.warn("POLICY_ADMIN_KEY isn't set, so rules can't be changed and the decision log can't be read here.");
