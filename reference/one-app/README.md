# One App's side of the seam (reference only)

Copies of the One App files that call the Policy Engine, taken from the One App
repo (`ex-oneapp`, private) at commit `131036d`, 14 Dec 2026.
They don't compile here and aren't kept in step: they show how the engine is
used, so a change to the contract or the catalogue can be checked against its
callers. Read them; change the real ones in One App.

| File | What it shows |
|---|---|
| `apps/bff/src/ports.policy-excerpt.ts` | `PolicyPort`: `decide(subject, asOf, questions)` and `catalogue()`. |
| `apps/bff/src/adapters/policy/embedded.ts` | The same core in-process (used on Render). |
| `apps/bff/src/adapters/policy/http.ts` | The HTTP client for `apps/policy` when `POLICY_URL` is set: 2 s timeout, 503 on failure. |
| `apps/bff/src/experience/audience.ts` | Studio's audience decider; `policy` audiences are batch-decided per request and fail closed. |
| `apps/bff/src/experience/askhr.ts` | `createRuleValues`: lists every lookup field and fills `{{question:field:context}}` tokens for the person asking. |
| `apps/bff/src/experience/policy-words.ts` | Puts conditions, values and checks into words for Studio's Rules page. |
| `packages/blocks/src/answers.ts` | Ask HR word matching and the rule-value token grammar. |
| `packages/contract/src/studio-admin.ts` | `StudioRule`, `StudioRuleList`, `StudioRuleValue`: what Studio's Rules page and Ask HR editor receive. |
