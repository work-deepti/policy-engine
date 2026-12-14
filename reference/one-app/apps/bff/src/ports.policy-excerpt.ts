// Excerpt from One App's apps/bff/src/ports.ts (commit 131036d): the BFF's
// only way to reach the engine. Reference only; it doesn't compile here.
import type { PolicyAnswer, PolicyCatalogue, PolicyQuestion, PolicySubject } from "@one/contract";

// The shared Policy Engine (docs/policy/PLAN.md). Adapters and screens that
// apply a policy (leave, extra hours) ask it instead of holding the rule. It
// throws HttpError 503 when the engine can't be reached: callers fail closed.
export interface PolicyPort {
  decide(subject: PolicySubject, asOf: string, questions: PolicyQuestion[]): Promise<PolicyAnswer[]>;
  catalogue(): Promise<PolicyCatalogue>;
}
