# Policy Engine: handoff

- **Last updated:** 2026-12-22 · Claude Code
- **Git:** branch `claude/gallant-ptolemy-1vwc9e`. One App (`ex-oneapp`) still carries the engine from commit `131036d`; nothing from 22 Dec is there yet.
- **Verification (22 Dec):** typecheck passes; `npm test`: engine 22/22 (the 630-case golden unchanged), service 11/11. Also run by hand on a live server: a rule change from draft to release, then exported to files. Rule set `bc9507b1de9a4387`.

## Just completed
- **Trust:** checks no longer say yes when a rule is missing or a fact is unusable; ties, gaps, unknown facts and edited released versions stop the rules loading; versions can cite a source.
- **Evidence:** decision log without personal data; shadow runs (`/v1/shadow`).
- **Changing rules:** draft, check, dry run, two-person approval, release, rollback, export (`apps/policy/src/studio.ts`, `store.ts`).
- P1 taken as accepted; P2 records the choices.

- **Format study (P3, proposed):** five ways to write rules, run through the same tests; policy pages recommended. `docs/policy/FORMAT-OPTIONS.md`.

## Next up
0. **Owner:** decide P3 before adding new kinds of rules. Then step 2 of its plan. Either way, make the engine say "can't say" when an unknown fact would change the answer: today it gives the wider rule's answer.
1. **One App wiring:** `docs/policy/ONE-APP-WIRING.md`, in order. Needs access to `ex-oneapp`, still refused on 22 Dec. Take in the peer session's `leave.shutdown`, `pay.*`, `tax.*` first.
2. **Policy studio pages** in One App's Studio, on `/v1/changes`.
3. **HR and IR inputs** (`docs/CONTEXT.md` §10): above all a source for each of the 17 rules, and each site's state.
4. **More domains** in the order in `docs/policy/PLAN.md` 2C.

## Gotchas
- **A new version in the files** needs `npm run rules -- release` after its owner approves, or a test fails.
- **Raise a check's `revision`** whenever what it says changes.
- **Rule titles aren't versioned.** Keep values out of new titles: "Privilege leave carries forward up to 10 days" is wrong the day it becomes 15.
- **With `POLICY_STORE`, the store wins over the files** after the first start; the service warns if they differ. One service instance per store.
- **The admin key is trusted to say who is acting.** Only the BFF may hold it.
- **`_facts.json` lists leave types PL, CL and SL**, the ones that have rules. Add a new type there with its rules. `state` is listed but no caller sends it yet.
- **The decks and the report describe phase 1**, before 22 Dec.
- **`packages/contract/src/policy.ts` is shared** with One App byte for byte; `common.ts` here holds only `IsoDate`.
- **The golden file is the old behaviour.** Regenerate it only on purpose, and say why in the commit.
