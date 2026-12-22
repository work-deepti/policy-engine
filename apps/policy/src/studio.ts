// Changing rules (docs/policy/PLAN.md, phase 3): someone drafts, the engine
// checks and shows who it affects, someone else who acts for the rules' owner
// approves, and a release makes it live. A rule still starts on its own
// `from` date; releasing only makes the engine know about it. Going back is a
// new release of older rules.
import { randomUUID } from "node:crypto";
import type { DecideRequest, PolicyActor, PolicyAdditions, PolicyChange, PolicyChangeAction, PolicyChangeCheck, PolicyChangeSave, PolicyDryRun, PolicyDryRunRequest, PolicyRollbackRequest, PolicyTry } from "@one/contract";
import { canon, changedReleased, changedTopics, dryRun, factsWith, mergeAdditions, NO_ADDITIONS, questionsWith, recordReleased, reusedVersions, Rule, RuleSetError, trustedEngine, unreleased, workOutAll, type Engine, type RuleFolder, type Released } from "@one/policy";
import type { Store, StoredChange } from "./store.ts";

export class Refused extends Error {
  constructor(readonly status: 403 | 404 | 409, readonly code: string, message: string, readonly problems: string[] = []) { super(message); }
}
export type Studio = ReturnType<typeof createStudio>;
/** The day it is in India. */
export const istDay = (at: Date) => new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);

/** `folder` brings the first rules, and the words and check cases that stay in files. */
export function createStudio(store: Store, folder: RuleFolder, now: () => Date = () => new Date()) {
  const engineOf = (rules: Rule[], additions: PolicyAdditions): Engine => trustedEngine({ rules, additions, facts: folder.facts, checks: folder.checks, released: null });
  const stamp = () => now().toISOString();

  if (!store.releases().length) {
    const engine = trustedEngine(folder);
    store.release({ kind: "import", at: stamp(), by: "rule files", rulesetHash: engine.rulesetHash, changeId: null, rolledBackTo: null, note: null, rules: folder.rules, additions: folder.additions ?? NO_ADDITIONS });
  }
  let live = (() => { const { id } = store.releases()[0]!, rules = store.rulesOf(id)!, additions = store.additionsOf(id)!; return { rules, additions, engine: engineOf(rules, additions) }; })();
  /** Every version ever released, those rolled back included. */
  const ever = (): Released => store.releases().reduceRight<Released>((seen, r) => recordReleased(store.rulesOf(r.id)!, seen), folder.released ?? {});

  const touched = (ids: string[]) => live.rules.filter((r) => ids.includes(r.id));
  const idsOf = (rules: readonly Record<string, unknown>[]) => rules.map((r) => String(r.id ?? ""));

  /** The rule set as it would be with this change in it, and what is wrong with it. */
  function proposed(c: Pick<StoredChange, "rules" | "base" | "additions">): PolicyChangeCheck & { rules: Rule[] | null; additions: PolicyAdditions } {
    const problems: string[] = [], warnings: string[] = [], mine: Rule[] = [], additions = mergeAdditions(live.additions, c.additions);
    problems.push(...changedTopics(live.additions, additions));
    for (const raw of c.rules) {
      const parsed = Rule.safeParse(raw);
      if (parsed.success) mine.push(parsed.data);
      else for (const i of parsed.error.issues.slice(0, 5)) problems.push(`${String(raw.id ?? "A rule without an ID")} ${i.path.join(".")}: ${i.message}`);
    }
    if (problems.length) return { problems, warnings, rules: null, additions };
    const ids = idsOf(c.rules);
    if (new Set(ids).size !== ids.length) return { problems: ["The same rule is in this change twice."], warnings, rules: null, additions };
    const current = new Map(live.rules.map((r) => [r.id, r]));
    if (canon(touched(ids)) !== canon(c.base)) problems.push("A rule in this change was released again since it was drafted. Send it back, start from the live rule and save.");
    const rules = [...live.rules.filter((r) => !ids.includes(r.id)), ...mine];
    problems.push(...changedReleased(rules, recordReleased(live.rules)), ...reusedVersions(mine, ever()));
    for (const r of mine) {
      if (canon(r) === canon(current.get(r.id))) problems.push(`${r.id}: nothing in it changes.`);
      if (!r.tests.length) problems.push(`${r.id}: it needs at least one test.`);
    }
    if (!problems.length) try { engineOf(rules, additions); } catch (e) { if (!(e instanceof RuleSetError)) throw e; problems.push(...e.problems); }

    // A limit that cuts a line short is allowed, but whoever writes or approves either should know.
    if (!problems.length) {
      const fresh = new Set(unreleased(mine, recordReleased(live.rules)).map(({ rule, version }) => `${rule.id} v${version.version}`));
      warnings.push(...workOutAll(rules, factsWith(folder.facts, additions), questionsWith(additions)).held.filter((h) => fresh.has(h.line) || fresh.has(h.by)).map((h) => h.words));
    }
    const today = istDay(now());
    for (const { rule, version: v } of unreleased(mine, recordReleased(live.rules))) {
      if (v.from < today) warnings.push(`${rule.id} v${v.version} starts on ${v.from}, before today, so answers for past days change.`);
      if (!v.source) warnings.push(`${rule.id} v${v.version} doesn't say which law, settlement or policy it comes from.`);
      if (!rule.tests.some((t) => t.asOf >= v.from && (v.until === null || t.asOf <= v.until))) warnings.push(`${rule.id} v${v.version} has no test on a day it is in force.`);
    }
    for (const r of mine) for (const v of r.versions) {
      const was = current.get(r.id)?.versions.find((x) => x.version === v.version);
      if (was && was.until === null && v.until && v.until < today) warnings.push(`${r.id} v${v.version} now ends on ${v.until}, before today, so answers for past days change.`);
    }
    return { problems, warnings, rules, additions };
  }

  const need = (actor: PolicyActor, what: PolicyActor["can"][number]) => {
    if (!actor.can.includes(what)) throw new Refused(403, "forbidden", `This needs someone who can ${what} rules.`);
  };
  const actsFor = (actor: PolicyActor, rules: readonly Rule[]) => {
    const without = actor.owners.includes("*") ? [] : [...new Set(rules.map((r) => r.owner))].filter((o) => !actor.owners.includes(o));
    if (without.length) throw new Refused(403, "not_owner", `This needs someone who acts for ${without.join(" and ")}.`);
  };
  const find = (id: string): StoredChange => {
    const c = store.change(id);
    if (!c) throw new Refused(404, "not_found", "There is no such change.");
    return c;
  };
  const inState = (c: StoredChange, ...states: PolicyChange["state"][]) => {
    if (!states.includes(c.state)) throw new Refused(409, "wrong_state", `This change is ${c.state.replace("-", " ")}, so that can't be done.`);
  };
  const note = (c: StoredChange, by: string, what: string, text: string | null = null) => { c.updatedAt = stamp(); c.history.push({ at: c.updatedAt, by, what, note: text }); };
  const shown = ({ base: _base, seen: _seen, ...c }: StoredChange): PolicyChange => c;
  const clean = (c: StoredChange) => {
    const p = proposed(c);
    if (p.problems.length || !p.rules) throw new Refused(409, "problems", "This change has problems to fix first.", p.problems);
    return { rules: p.rules, warnings: p.warnings, additions: p.additions };
  };
  const goLive = (rules: Rule[], additions: PolicyAdditions, info: { kind: "change" | "rollback"; by: string; changeId: string | null; rolledBackTo: number | null; note: string | null }, also: (id: number) => void = () => {}) => {
    const engine = engineOf(rules, additions);
    store.together(() => also(store.release({ ...info, at: stamp(), rulesetHash: engine.rulesetHash, rules, additions })));
    live = { rules, additions, engine };
  };

  return {
    engine: () => live.engine,
    changes: () => store.changes().map(shown),
    change: (id: string) => shown(find(id)),
    releases: () => store.releases(),
    additionsOf: (id: number) => store.additionsOf(id),
    rulesOf(id: number): Rule[] {
      const rules = store.rulesOf(id);
      if (!rules) throw new Refused(404, "not_found", "There is no such release.");
      return rules;
    },

    save(id: string | null, { actor, title, why, rules, additions }: PolicyChangeSave): PolicyChange {
      need(actor, "draft");
      const c: StoredChange = id ? find(id)
        : { id: randomUUID(), title, why, state: "draft", rules, additions, makers: [], approvedBy: null, releaseId: null, updatedAt: stamp(), history: [], base: [], seen: [] };
      inState(c, "draft");
      Object.assign(c, { title, why, rules, additions, base: touched(idsOf(rules)) });
      if (!c.makers.includes(actor.id)) c.makers.push(actor.id);
      note(c, actor.id, id ? "edited" : "drafted");
      store.saveChange(c);
      return shown(c);
    },

    check(id: string): PolicyChangeCheck {
      const { problems, warnings } = proposed(find(id));
      return { problems, warnings };
    },

    dryRun(id: string, req: PolicyDryRunRequest): PolicyDryRun {
      const { rules, additions } = clean(find(id));
      return dryRun(live.rules, rules, factsWith(folder.facts, additions), req, questionsWith(additions));
    },

    tryOut(id: string, req: DecideRequest): PolicyTry {
      const { rules, additions } = clean(find(id));
      return { before: live.engine.decide(req), after: engineOf(rules, additions).decide(req) };
    },

    act(id: string, { actor, action, note: text }: PolicyChangeAction): PolicyChange {
      const c = find(id);
      switch (action) {
        case "submit": {
          need(actor, "draft"); inState(c, "draft"); clean(c);
          c.state = "in-review"; note(c, actor.id, "sent for approval", text); break;
        }
        case "approve": {
          need(actor, "approve"); inState(c, "in-review");
          if (c.makers.includes(actor.id)) throw new Refused(403, "own_work", "You worked on this change, so someone else has to approve it.");
          const { rules, warnings } = clean(c);
          const ids = idsOf(c.rules);
          actsFor(actor, [...c.base, ...rules.filter((r) => ids.includes(r.id))]);
          c.state = "approved"; c.approvedBy = actor.id; c.seen = warnings; note(c, actor.id, "approved", text); break;
        }
        case "return": {
          if (!actor.can.includes("approve") && !actor.can.includes("release")) need(actor, "approve");
          inState(c, "in-review", "approved");
          c.state = "draft"; c.approvedBy = null; c.seen = []; note(c, actor.id, "sent back", text); break;
        }
        case "withdraw": {
          need(actor, "draft"); inState(c, "draft", "in-review", "approved");
          c.state = "withdrawn"; note(c, actor.id, "withdrawn", text); break;
        }
        case "release": {
          need(actor, "release"); inState(c, "approved");
          const { rules, warnings, additions } = clean(c);
          // Waiting can turn a future date into a past one; the approver has to have seen that.
          const unseen = warnings.filter((w) => !c.seen.includes(w));
          if (unseen.length) throw new Refused(409, "approve_again", "Something changed since this was approved. Send it back to be approved again.", unseen);
          goLive(rules, additions, { kind: "change", by: actor.id, changeId: c.id, rolledBackTo: null, note: text ?? null }, (releaseId) => {
            c.state = "released"; c.releaseId = releaseId; note(c, actor.id, "released", text); store.saveChange(c);
          });
          return shown(c);
        }
      }
      store.saveChange(c);
      return shown(c);
    },

    rollback({ actor, to, note: text }: PolicyRollbackRequest) {
      need(actor, "release");
      const [current] = store.releases();
      if (current!.id === to) throw new Refused(409, "already_live", "That release is already live.");
      const rules = this.rulesOf(to);
      const differ = (a: readonly Rule[], b: readonly Rule[]) => a.filter((r) => canon(r) !== canon(b.find((x) => x.id === r.id)));
      actsFor(actor, [...differ(rules, live.rules), ...differ(live.rules, rules)]);
      goLive(rules, store.additionsOf(to)!, { kind: "rollback", by: actor.id, changeId: null, rolledBackTo: to, note: text });
      return store.releases()[0]!;
    },
  };
}
