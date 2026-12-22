// Writes the store's live rules back to the rule files, so apps that run the
// engine in-process (One App on Render) carry the same rules:
//   POLICY_STORE=var/policy.db npm run export-rules
// A rule stays in the file it is in; a new one goes to its question's file.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { addsNothing, loadEngine, recordReleased, type Rule } from "@one/policy";
import { openStore } from "./store.ts";

const env = process.env;
const root = resolve(import.meta.dirname, "../../..");
const dir = resolve(root, env.POLICY_RULES_DIR ?? `config/policy/${env.TENANT ?? "msil"}`);
const path = env.POLICY_STORE ? resolve(root, env.POLICY_STORE) : null;
if (!path || !existsSync(path)) { console.error("Set POLICY_STORE to the engine's store."); process.exit(1); }

const store = openStore(path);
const live = store.releases()[0];
if (!live) { console.error("The store has no release yet."); process.exit(1); }
const rules = new Map(store.rulesOf(live.id)!.map((r) => [r.id, r]));
const write = (name: string, value: unknown) => writeFileSync(join(dir, name), `${JSON.stringify(value, null, 2)}\n`);
const all = [...rules.values()];
for (const name of readdirSync(dir).filter((n) => n.endsWith(".json") && !n.startsWith("_"))) {
  const kept = (JSON.parse(readFileSync(join(dir, name), "utf8")) as Rule[]).flatMap((r) => { const now = rules.get(r.id); rules.delete(r.id); return now ? [now] : []; });
  write(name, kept);
}
for (const q of new Set([...rules.values()].map((r) => r.question))) {
  const name = `${q.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}.json`;
  const already = existsSync(join(dir, name)) ? (JSON.parse(readFileSync(join(dir, name), "utf8")) as Rule[]) : [];
  write(name, [...already, ...[...rules.values()].filter((r) => r.question === q)]);
}
const additions = store.additionsOf(live.id)!;
if (!addsNothing(additions) || existsSync(join(dir, "_additions.json"))) write("_additions.json", additions);
write("_released.json", recordReleased(all));
store.close();
console.log(`Release ${live.id} written to ${dir}: ${all.length} rules, rule set ${loadEngine(dir).rulesetHash}.`);
