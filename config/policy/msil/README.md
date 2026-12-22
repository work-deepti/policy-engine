# Policy rules: Maruti Suzuki India

The Policy Engine's rules for this tenant (docs/policy/PLAN.md). Each file is a
list of rules; each rule answers one question from the engine's catalogue
(`packages/policy/src/questions.ts`) for the people its conditions cover, keeps
every version with the dates it was in force, and carries its own tests.

The engine refuses to load if any rule is malformed or any test fails, so a
change here is checked by `npm test -w @one/policy` before it reaches anyone.
Files that start with `_` are about the rules: `_facts.json` (the facts callers
send, and the day from which everyone must have an answer), `_checks.json`
(cases for checks) and `_released.json` (fingerprints of released versions;
written by `npm run rules -- release`, never by hand).
In phase 1 these files are edited by a developer with the rule's owner; the
Policy studio (phase 3) gives owners drafts, simulation and maker-checker.

## Writing an exception
A question's rules read as one page: `npm run rules -- pages`. Give the usual
answer once (`gives`); an exception says only what it `changes`. A made-up one:

```json
{ "version": 1, "from": "2027-01-01", "until": "2027-03-31",
  "when": [{ "fact": "locationId", "op": "in", "values": ["NORTH"] }],
  "changes": { "set": { "quarterCap": 60, "nearCapFrom": 52 } },
  "reason": "North plant is ramping up.", "approvedBy": "…" }
```

`add` puts items on a list; `atMost` and `atLeast` always hold. For numbers use
`{ "fact": "serviceYears", "op": "range", "min": 5 }`. A fact marked
`"sent": false` in `_facts.json` can't be used until callers send it.
