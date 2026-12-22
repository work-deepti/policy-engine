// A question's rules, read as one policy page (docs/policy/PLAN.md, 1.3): the
// usual answer, exceptions that say only what they change, and limits that
// always hold. For one person on one day:
// 1. each value comes from the line that wins among those that set it;
// 2. lists get every line's additions, less what any line removes;
// 3. a "most" or "least" holds whatever set the value.
// A fact that isn't known is tried as everything the rules tell apart: if the
// answer would change, the engine can't say, and names the fact.
import { z } from "zod";
import type { FactList } from "./analysis.ts";
import type { Lookup } from "./questions.ts";
import { canon, covering, holds, nameOf, versionOn, winner, type Condition, type Facts, type Picked, type Rule, type RuleVersion } from "./rule.ts";

/** The parts of an answer rules can set one by one; null when it is a single thing (a list, yes or no). */
export const partsOf = (q: Lookup): Record<string, z.ZodType> | null => (q.value instanceof z.ZodObject ? (q.value.shape as Record<string, z.ZodType>) : null);
const WHOLE = "*";
/** Whether a version says what this part of the answer is. */
export const sets = (v: RuleVersion, part: string) => !v.changes || (v.changes.set !== undefined && (part === WHOLE || Object.hasOwn(v.changes.set, part)));

export type Held = { part: string; value: number; to: number; line: Picked; by: Picked };
export type Worked = {
  value: unknown;
  /** The line that had the last word: a limit that held, else the exception, else the usual answer. */
  lead: Picked;
  /** Every line in the answer. */
  used: Picked[];
  reason: string;
  /** Values a limit changed. */
  held: Held[];
  /** What was taken out of a list, and by which line. */
  removed: { value: unknown; by: Picked }[];
  /** The line behind each part of the answer: the limit that held it, else the line that set it. */
  by: Record<string, Picked>;
};

/** The answer for facts that are all known. Null: some part of it has no rule. A string: these rules contradict each other (they then don't load). */
export function workOut(q: Lookup, rules: readonly Rule[], facts: Facts, asOf: string, order: readonly string[] = []): Worked | string | null {
  const lines = covering(rules, facts, asOf);
  const parts = partsOf(q), value: Record<string, unknown> = {}, from: Picked[] = [], limits: Picked[] = [], held: Held[] = [], by: Record<string, Picked> = {};
  for (const part of parts ? Object.keys(parts) : [WHOLE]) {
    const line = winner(lines.filter((l) => sets(l.version, part)), order);
    if (!line) return null;
    from.push(line);
    by[part] = line;
    value[part] = parts ? (line.version.changes ? line.version.changes.set! : (line.version.gives as Record<string, unknown>))[part] : line.version.gives;
    const bound = (side: "atMost" | "atLeast") => {
      const all = lines.filter((l) => l.version.changes?.[side]?.[part] !== undefined).map((by) => ({ by, to: by.version.changes![side]![part]! }));
      return all.sort((a, b) => (side === "atMost" ? a.to - b.to : b.to - a.to) || (a.by.rule.id < b.by.rule.id ? -1 : 1))[0];
    };
    const most = bound("atMost"), least = bound("atLeast"), now = value[part];
    if (!most && !least) continue;
    if (most && least && least.to > most.to) return `${nameOf(least.by)} and ${nameOf(most.by)}: the least "${part}" can be (${least.to}) is more than the most (${most.to})`;
    if (typeof now !== "number") return `${nameOf((most ?? least)!.by)} limits "${part}", but ${nameOf(line)} gives it no number`;
    const limit = most && now > most.to ? most : least && now < least.to ? least : null;
    if (limit) { value[part] = limit.to; by[part] = limit.by; limits.push(limit.by); held.push({ part, value: now, to: limit.to, line, by: limit.by }); }
  }
  let whole: unknown = parts ? value : value[WHOLE];
  const adds = lines.filter((l) => l.version.changes?.add).sort((a, b) => b.rule.priority - a.rule.priority || (a.rule.id < b.rule.id ? -1 : 1));
  if (adds.length) whole = [...(whole as unknown[]), ...adds.flatMap((l) => l.version.changes!.add!)];
  const removed: Worked["removed"] = [];
  for (const by of lines.filter((l) => l.version.changes?.remove).sort((a, b) => (a.rule.id < b.rule.id ? -1 : 1))) {
    const gone = new Set(by.version.changes!.remove!.map(canon)), list = whole as unknown[];
    const kept = list.filter((x) => !gone.has(canon(x)));
    if (kept.length === list.length) continue;
    removed.push(...[...new Set(list.map(canon))].filter((x) => gone.has(x)).map((x) => ({ value: JSON.parse(x) as unknown, by })));
    whole = kept; limits.push(by);
  }
  const used = [...new Set([...from, ...adds, ...limits])];
  // The exceptions explain themselves; the usual answer only needs to when nothing changed it.
  const said = used.filter((l) => l.version.changes);
  return { value: whole, lead: said.at(-1) ?? from[0]!, used, held, removed, by, reason: said.length ? said.map((l) => l.version.reason).join(" ") : from[0]!.version.reason };
}

/** Values for a fact, one for each group these conditions tell apart. */
export function valuesOf(fact: string, conditions: readonly Condition[], list: FactList | null): unknown[] {
  const on = conditions.filter((c) => c.fact === fact);
  const edges = on.flatMap((c) => (c.op === "range" ? [c.min ?? 0, ...(c.below === undefined ? [] : [c.below])] : []));
  const closed = list?.facts[fact]?.values;
  const all = edges.length ? [0, ...edges] : closed ? Object.keys(closed) : [...on.flatMap((c) => (c.op === "range" ? [] : c.values)), "(any other)"];
  return [...new Map(all.map((v) => [on.map((c) => (holds(c, { [fact]: v }) ? 1 : 0)).join(""), v])).values()];
}

const none = (list: FactList | null, fact: string) => list?.facts[fact]?.whenMissing === "none";
const TRIES = 5000;
export type Looked = Worked | { needs: string[] } | null;
/**
 * A lookup for someone whose facts may not all be known. `omitted` says what a
 * fact that wasn't sent at all means: "unknown" for callers, "other" (someone
 * no exception names) for a rule's own tests.
 */
export function look(q: Lookup, rules: readonly Rule[], facts: Facts, asOf: string, list: FactList | null, omitted: "unknown" | "other" = "unknown"): Looked {
  const conditions = rules.flatMap((r) => versionOn(r, asOf)?.when ?? []);
  const unknown = [...new Set(conditions.map((c) => c.fact))].filter((fact) => {
    const v = facts[fact];
    if (v === undefined) return omitted === "unknown";
    if (v === null) return !none(list, fact);
    return conditions.some((c) => c.fact === fact && c.op === "range") && !(typeof v === "number" && v >= 0);
  });
  const settled = (f: Facts) => { const w = workOut(q, rules, f, asOf, list?.order); return typeof w === "string" ? null : w; };
  if (!unknown.length) return settled(facts);

  let tries: Facts[] = [facts];
  for (const fact of unknown) {
    const values = [...valuesOf(fact, conditions, list), ...(none(list, fact) ? [null] : [])];
    tries = tries.flatMap((f) => values.map((v) => ({ ...f, [fact]: v })));
    if (tries.length > TRIES) return { needs: unknown };
  }
  // The same value for another reason is still a different answer: "Why?" would be a guess.
  const got = tries.map((f) => { const w = settled(f); return { f, w, key: w ? canon([w.value, w.used.map(nameOf)]) : "" }; });
  if (got.every((g) => g.key === got[0]!.key)) return got[0]!.w;
  const matters = unknown.filter((fact) => {
    const seen = new Map<string, string>();
    return got.some(({ f, key }) => { const rest = canon({ ...f, [fact]: null }); const was = seen.get(rest); seen.set(rest, key); return was !== undefined && was !== key; });
  });
  return { needs: matters };
}
