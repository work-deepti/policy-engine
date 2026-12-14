// Who is in an audience (docs/studio/PLAN.md, 4.6, phase 6). The resolver asks
// one decider, whatever kind of reference a placement carries:
// - "audience": a Studio audience on people attributes, decided here;
// - "policy": a yes/no question of the Policy Engine (eligibility.extraHours),
//   asked through PolicyPort in one batch per request (screens.ts, decision 66);
// - "cohort": an Orbit X cohort.
// Cohorts answer "unavailable" until that service exists, and a placement
// aimed at one stays hidden; so does a policy placement when the engine
// doesn't answer. Studio stores only the question's or cohort's ID.
import { compileMatch, tenureBand, type AudienceMatch, type AudienceRef, type Predicate, type Viewer } from "@one/blocks";
import type { Employee } from "@one/contract";

export type Decision = "yes" | "no" | "unavailable";

/** A service that decides its own kind of reference. Synchronous on the hot path: a remote one is asked in a batch before the screen resolves. */
export type ExternalDecider = (viewer: Viewer, ref: AudienceRef) => Decision;

export interface AudienceDecider {
  decide(viewer: Viewer, ref: AudienceRef): Decision;
  /** Shorthand for the resolver: only a "yes" shows a placement. */
  matches(viewer: Viewer, ref: AudienceRef): boolean;
}

export function createDecider(audiences: Record<string, AudienceMatch>, external: { policy?: ExternalDecider; cohort?: ExternalDecider } = {}): AudienceDecider {
  const predicates = new Map<string, Predicate>(Object.entries(audiences).map(([id, m]) => [id, compileMatch(m)]));
  const decide = (viewer: Viewer, ref: AudienceRef): Decision => {
    switch (ref.kind) {
      case "audience": {
        const p = predicates.get(ref.id);
        return p ? (p(viewer) ? "yes" : "no") : "unavailable";
      }
      case "policy": return external.policy?.(viewer, ref) ?? "unavailable";
      case "cohort": return external.cohort?.(viewer, ref) ?? "unavailable";
    }
  };
  return { decide, matches: (viewer, ref) => decide(viewer, ref) === "yes" };
}

/** What an audience can ask about someone, as of a date (YYYY-MM-DD in Indian time). Never a name or an ID. */
export const viewerOf = (e: Employee, today: string): Viewer => ({
  persona: e.persona, locationId: e.location.id, locationKind: e.location.kind, department: e.department,
  grade: e.grade, shiftCode: e.shift?.code ?? null, language: e.language, tenure: tenureBand(e.joinedOn, today),
});
