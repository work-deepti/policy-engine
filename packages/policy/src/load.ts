// The rule files: one folder per tenant (config/policy/<tenant>/*.json, each
// file a list of rules). They load only if every rule is well formed, nothing
// ties or is left uncovered, no released version was edited and every test
// passes; otherwise nothing loads and every problem is named, so a bad rule
// never reaches anyone. Files that start with _ are about the rules:
// _facts.json (words and values), _additions.json (topics and words added
// as data), _checks.json (cases for checks),
// _released.json (fingerprints of released versions, written by the CLI).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { PolicyAdditions } from "@one/contract";
import { z } from "zod";
import { FactList } from "./analysis.ts";
import { CheckCase, createEngine, RuleSetError, type Engine } from "./engine.ts";
import { changedReleased, Released } from "./released.ts";
import { Rule } from "./rule.ts";

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? files(join(dir, d.name)) : d.name.endsWith(".json") && !d.name.startsWith("_") ? [join(dir, d.name)] : []).sort();
}

function read<T>(dir: string, file: string, schema: z.ZodType<T>, problems: string[]): T | null {
  const where = relative(dir, file);
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(file, "utf8")); } catch (e) { problems.push(`${where}: not JSON (${(e as Error).message}).`); return null; }
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  for (const i of parsed.error.issues.slice(0, 5)) problems.push(`${where} ${i.path.join(".")}: ${i.message}`);
  return null;
}

/** Everything a tenant's folder holds. `released` null: nothing recorded yet. */
export type RuleFolder = { rules: Rule[]; facts: FactList | null; checks: CheckCase[]; released: Released | null; additions?: PolicyAdditions };

export function readFolder(dir: string): RuleFolder {
  const problems: string[] = [];
  const extra = <T>(name: string, schema: z.ZodType<T>): T | null => (existsSync(join(dir, name)) ? read(dir, join(dir, name), schema, problems) : null);
  const out: RuleFolder = {
    rules: files(dir).flatMap((f) => read(dir, f, z.array(Rule), problems) ?? []),
    facts: extra("_facts.json", FactList),
    checks: extra("_checks.json", z.array(CheckCase)) ?? [],
    released: extra("_released.json", Released),
    additions: extra<PolicyAdditions>("_additions.json", PolicyAdditions) ?? { topics: [], words: {} },
  };
  if (problems.length) throw new RuleSetError(problems);
  return out;
}
export const readRules = (dir: string): Rule[] => readFolder(dir).rules;

/** An engine that has passed everything: shape, ties, gaps, words, released versions and tests. Throws RuleSetError with every problem. */
export function trustedEngine({ rules, facts, checks, released, additions }: RuleFolder): Engine {
  const edited = released ? changedReleased(rules, released) : [];
  if (edited.length) throw new RuleSetError(edited);
  const untested = rules.filter((r) => !r.tests.length).map((r) => `${r.id}: it needs at least one test.`);
  if (untested.length) throw new RuleSetError(untested);
  const engine = createEngine(rules, { facts, checks, additions });
  const failures = engine.runTests();
  if (failures.length) throw new RuleSetError(failures);
  return engine;
}

/** The engine for a tenant's rules, once everything passes. */
export const loadEngine = (dir: string): Engine => trustedEngine(readFolder(dir));
