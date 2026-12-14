// The rule store, phase 1: versioned rule files, one folder per tenant
// (config/policy/<tenant>/*.json, each file a list of rules). They load only
// if every rule is well formed and every rule's tests pass; otherwise nothing
// loads and every problem is named, so a bad rule never reaches anyone.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { z } from "zod";
import { createEngine, RuleSetError, type Engine } from "./engine.ts";
import { Rule } from "./rule.ts";

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? files(join(dir, d.name)) : d.name.endsWith(".json") ? [join(dir, d.name)] : []).sort();
}

export function readRules(dir: string): Rule[] {
  const problems: string[] = [];
  const rules: Rule[] = [];
  for (const file of files(dir)) {
    const where = relative(dir, file);
    let raw: unknown;
    try { raw = JSON.parse(readFileSync(file, "utf8")); } catch (e) { problems.push(`${where}: not JSON (${(e as Error).message}).`); continue; }
    const parsed = z.array(Rule).safeParse(raw);
    if (!parsed.success) { for (const i of parsed.error.issues.slice(0, 5)) problems.push(`${where} ${i.path.join(".")}: ${i.message}`); continue; }
    rules.push(...parsed.data);
  }
  if (problems.length) throw new RuleSetError(problems);
  return rules;
}

/** The engine for a tenant's rules, once every rule's tests pass. */
export function loadEngine(dir: string): Engine {
  const engine = createEngine(readRules(dir));
  const failures = engine.runTests();
  if (failures.length) throw new RuleSetError(failures);
  return engine;
}
