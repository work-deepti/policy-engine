# Policy Engine: handoff

- **Last updated:** 2026-12-14 · Claude Code (repo cut from One App)
- **Origin:** One App repo `ex-oneapp` (private), commit `131036d`. From here on, the engine is developed in this repo; One App takes changes with `scripts/sync-one-app.sh` (`docs/CONTEXT.md` §11).
- **Verification (14 Dec, in this repo):**
  - `npm run typecheck`: pass (contract, policy, service).
  - `npm test`: engine 10/10 (every rule's tests, the 630-case leave golden, the evaluator); service 4/4.
  - Service smoke test: `POST /v1/decide` gives `leave.notice` = 3 days / 48 hours by `LV-NOTICE-PL` and `eligibility.extraHours` = true by `ELG-EXH-PLANT`; ruleset hash `a2a83766acb43938`, the same as One App's.

## Where things stand
- **Phase 1 done** (decision 66): leave and extra-hours rules out of One App's code, 17 rules with 19 checks, 10 typed questions, embedded or as a service, fails closed, "Why?" on balances.
- **Early phase 3 done in One App:** Ask HR answers quote rule values (decision 68); Studio's read-only Rules page (decision 69).
- **Options research done:** four approaches compared; proposal P1 in `docs/decisions.md` (own service as the spine, borrow from the others). Story deck: `docs/policy/policy-engine-story.html` and `Policy-Engine-Story.pdf`. Full report: `docs/policy/reports/Policy engine approaches for HR.md` (its three gaps are in `docs/CONTEXT.md` §7). Deep dive: `docs/policy/policy-engine-deep-dive.html`.

## Next up
1. **Owner:** accept, change or reject P1, then record it as a decision here and in One App.
2. **Bring over the peer session's work** once it is committed in One App: `leave.shutdown`, `pay.*`, `tax.*` questions and rules (`docs/CONTEXT.md` §8).
3. **Phase 2:** calendars per site; leave types and encashment; step-up threshold, claim limits, shift swap; rules by state; MSIL's real lists from HR.
4. **Hardening from the research:** load errors for ties between rules and for gaps (overlaps within a rule already fail); a source citation on every value; a decision log (no names); shadow mode against the HR system; a second golden file from real outcomes when HR shares them.
5. **Phase 3:** the Policy studio (drafts, dry run, maker-checker, dated releases, rollback, a rule store).
6. **Ask HR, IR and IT** for the inputs in `docs/CONTEXT.md` §10.

## Gotchas
- **Never edit a released version.** Add a new version with dates and keep the old one, or past answers can't be explained.
- **A failing rule test stops everything:** the service won't start, and One App's BFF won't start in embedded mode. Run `npm test` before every commit.
- **The golden file is the old behaviour.** If `leave.check` must change on purpose, regenerate the golden on purpose and say why in the commit.
- **`packages/contract/src/policy.ts` is shared** with One App byte for byte. `common.ts` here holds only `IsoDate`; don't copy it over One App's.
- **Same paths in both repos.** Sync copies never delete; remove deleted files on the other side by hand.
- **No personal data.** Callers send attributes; rules never read `employeeId`.
- **Reasons are user-facing text:** sentence case, plain words, Indian formats, no emojis.
- **npm 11 may hold back esbuild's install script.** tsx still runs; if it ever complains, run `npm install-scripts approve esbuild`.
