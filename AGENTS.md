# Policy Engine: guide for AI agents

## Session start
1. Read `docs/HANDOFF.md` (state and next steps), then `docs/CONTEXT.md` for anything beyond a small change.
2. Run `git status` and `git log --oneline -n 5`, and check they match the handoff.
3. For anything structural, read `docs/decisions.md` and `docs/policy/PLAN.md` first.

## What this is
The Policy Engine for One App: typed questions, rules as dated data with owners, reasons and tests, served embedded in One App's BFF or as this service. One App (separate, private repo) consumes it through `PolicyPort`; see `docs/CONTEXT.md` §5.

## Rules that must not break
- **Questions, not rules.** Callers ask from the catalogue. A check that works something out is code (`packages/policy/src/questions.ts`), reviewed like code. A plain lookup can be data: a topic (`additions`, P9), approved and released like a rule. Released topics keep their shape. Values and conditions are data.
- **Contract first.** Every request and response shape is in `packages/contract/src/policy.ts`, shared byte for byte with One App. Change it first, then the engine, then One App. New fields get defaults so older callers still parse.
- **Every answer explains itself:** value, rule id, version, dates and a reason in words. Never return a value without its rule, and never invent a default in code: `null` with "no rule covers this".
- **Dated versions.** Never edit a released version; add one with `from` and `until`. Versions of one rule must not overlap, and two rules must not tie. Never edit `_released.json` by hand.
- **One page per question.** The usual answer `gives` everything once; an exception has `changes`, only what it changes. A law is `atMost`, a settlement `atLeast`, never a copied value.
- **Unknown is not no.** A fact that isn't known and matters gives "can't say" with `needs`. Same rules, different answers? Raise `EVALUATOR` in `engine.ts`.
- **Tests live in the rule.** Every rule carries cases; the engine refuses to load if any fails. The 630-case golden in `packages/policy/test/fixtures` is the old leave behaviour.
- **Changed what a check says?** Raise its `revision`, or callers keep cached answers.
- **Claude reads, code checks, people decide.** A rule read from a document keeps its quote; `reading.ts` checks the quote and the numbers against the text, and nothing goes live without two people.
- **Access is closed unless a rule opens it.** Access rules are rules for `access.rights` (P10): they add what is open, and one that removes always holds. How two people are linked is worked out in `access.ts`, never sent as a guess.
- **Fail closed.** No guessing when a rule is missing or the engine is down.
- **Attributes in, never names.** Rules read attributes (site, kind of work, grade, shift, tenure). Never personal data in rules, logs or tests.
- **Conditions stay small:** typed comparisons, not a scripting language.
- **Reasons are user-facing:** sentence case, plain words, Indian formats (`7 Dec 2026`, `9:41 am`, `₹4,860`), no emojis.
- **The company is config:** tenant rules live in `config/policy/<tenant>`, never in code.

## Commands
```bash
npm install
npm test             # rules, golden, evaluator, service
npm run typecheck
npm run rules -- check    # ties, gaps, edited versions; `pages` prints them in words, `release` records new versions, `report` lists missing sources
npm start            # :4100
npm run dev -w @one/policy-console    # the console (React), on :5173
```

## Definition of done
1. `npm run typecheck` passes.
2. `npm test` passes.
3. If the contract or catalogue changed: checked against `reference/one-app` callers, and noted in the handoff for One App.
4. `docs/decisions.md`, `docs/policy/PLAN.md` and `docs/HANDOFF.md` updated if choices, scope or state changed.

## One App
Shared paths are identical in both repos. Use `scripts/sync-one-app.sh` to compare or copy; then run One App's own checks there. Don't edit One App from this repo's sessions unless the owner asks.

## Handoff
Before ending a stretch of work, overwrite `docs/HANDOFF.md` (30–50 lines): last updated (date, tool), git state, verification, just completed, next up, gotchas. Leave work committed.
