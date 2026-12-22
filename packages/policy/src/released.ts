// Released versions don't change (docs/policy/PLAN.md, 1.4). Once a version
// has answered someone, editing it would make that answer impossible to
// explain. config/policy/<tenant>/_released.json holds a fingerprint of every
// released version; rules that disagree with it don't load.
//
// Two things may still be added to a released version, once: the day it ends
// (when a new version takes over) and its source.
import { z } from "zod";
import { canon, digest, type Rule, type RuleVersion } from "./rule.ts";

export const Released = z.record(z.string(), z.record(z.string(), z.object({ hash: z.string(), until: z.string().nullable(), source: z.string().nullable() })));
export type Released = z.infer<typeof Released>;

const fingerprint = (r: Rule, v: RuleVersion) => digest({
  question: r.question, priority: r.priority, version: v.version, from: v.from, when: v.when,
  gives: v.gives ?? null, changes: v.changes, reason: v.reason, approvedBy: v.approvedBy, overrides: v.overrides ?? [],
});
const sourceOf = (v: RuleVersion) => (v.source ? canon(v.source) : null);

/** Released versions these rules change or drop. */
export function changedReleased(rules: readonly Rule[], released: Released): string[] {
  const out: string[] = [];
  const byId = new Map(rules.map((r) => [r.id, r]));
  for (const [id, versions] of Object.entries(released)) {
    const rule = byId.get(id);
    if (!rule) { out.push(`${id}: a released rule can't be removed. End its last version instead.`); continue; }
    for (const [n, was] of Object.entries(versions)) {
      const v = rule.versions.find((x) => x.version === Number(n));
      if (!v) out.push(`${id} v${n}: a released version can't be removed.`);
      else if (fingerprint(rule, v) !== was.hash) out.push(`${id} v${n}: a released version can't be changed. Add a new version with its own dates.`);
      else if (was.until !== null && v.until !== was.until) out.push(`${id} v${n}: its last day was released as ${was.until} and can't change.`);
      else if (was.source !== null && sourceOf(v) !== was.source) out.push(`${id} v${n}: its source was released and can't change.`);
    }
  }
  return out;
}

/** Version numbers these rules reuse for something else: a version that was released, then rolled back, keeps its number. */
export const reusedVersions = (rules: readonly Rule[], ever: Released): string[] =>
  rules.flatMap((r) => r.versions.filter((v) => { const was = ever[r.id]?.[v.version]; return was && was.hash !== fingerprint(r, v); })
    .map((v) => `${r.id} v${v.version}: that version number was released before with something else in it. Use the next number.`));

/** The record once these rules are released: everything released before, plus every version here. */
export function recordReleased(rules: readonly Rule[], before: Released = {}): Released {
  const out: Released = structuredClone(before);
  for (const r of rules) for (const v of r.versions) (out[r.id] ??= {})[v.version] = { hash: fingerprint(r, v), until: v.until, source: sourceOf(v) };
  return out;
}
/** Versions in these rules that haven't been released yet. */
export const unreleased = (rules: readonly Rule[], released: Released): { rule: Rule; version: RuleVersion }[] =>
  rules.flatMap((rule) => rule.versions.filter((v) => !released[rule.id]?.[v.version]).map((version) => ({ rule, version })));
