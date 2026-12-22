# Wiring One App to the engine

What One App changes to use what was built here on 22 Dec 2026. Written from the copies in `reference/one-app` (commit `131036d`); One App's repo couldn't be opened from the session that wrote it, so check each step against the real files.

## 0. Take the new engine (do this first)
1. If the peer session's `leave.shutdown`, `pay.*` and `tax.*` work is in One App, bring it here **first** (`scripts/sync-one-app.sh <one-app> --from-one-app`, then merge by hand: it touches `questions.ts`, which changed here too). New checks need `revision` and `input`; new rules must pass the tie and gap checks; new facts go in `_facts.json`.
2. `scripts/sync-one-app.sh <one-app> --to-one-app --apply`, then One App's typecheck and tests.
3. The service now needs Node 22.13 or later (`node:sqlite`). Embedded mode doesn't.

**Answers that change on purpose.** Each was a "yes" or a value that should never have been given:

| Before | Now | Check in One App |
|---|---|---|
| `leave.check` said `ok: true` when a rule it reads was missing | `value: null`, reason "No rule covers …" | The HR adapter treats a null value as 503 `unavailable`, for a check as for a lookup |
| `leave.check` and `extraHours.check` accepted text or missing numbers | `error: "bad-context"`, naming the fact | The adapter sends numbers and `YYYY-MM-DD` dates, and treats `error` as unavailable |
| An unknown fact was ignored: site kind unknown gave `eligibility.extraHours: false` | `value: null`, `needs: ["locationKind"]`, reason "Can't say: …" | A null value stays unavailable or hidden. Show `needs` to HR, not to the employee |
| A lookup about a leave type, asked without one, gave the catch-all's answer | `error: "bad-context"` | Every `leave.*` lookup except `leave.year` sends `leaveType` |

**New shapes, once a rule uses them.** Nothing live does yet; take these before the first one.
- Contract: conditions can have `op: "range"` with `min` and `below`; a version can have `changes` and `gives: null`; answers have `needs`; attributes can be numbers. An older copy of the contract refuses a catalogue with a range in it.
- `policy-words.ts` reads anything but `in` as "is not", and would show a blank for `gives: null`. Use `GET /v1/pages` (or `engine.pages(asOf)` embedded) for the words instead.
- `viewerOf`: send `state`, `businessUnit`, `function`, `level`, `employment`, `serviceYears` (a number) when the HR system gives them, then drop `"sent": false` in `_facts.json`.

## 1. Keep the evidence
- `http.ts`: send `caller: "one-app"`; return `decisionId` and `rulesetHash` with the answers.
- Leave applications and extra-hours approvals: store `rulesetHash`, `decisionId` (null in embedded mode), rule ID and version with the record.

## 2. Shadow the HR system
After the HR system accepts or refuses a leave or extra-hours request, send its outcome to `POST /v1/shadow` without waiting for the reply: `{ subject, asOf, question, actual: { ok: true } }`. `GET /v1/shadow` gives matches and mismatches by rule. Leave out refusals for reasons the engine doesn't hold (balance, overlaps).

## 3. Policy studio pages (Studio › Policy › Rules)
The BFF signs the person in, works out their `actor`, and calls the engine with the admin key. The browser never holds the key.

| Screen | Call |
|---|---|
| Rules list and rule page (exists) | `GET /v1/rules`; now also `source` and `overrides` |
| A policy as one page: usual answer, exceptions, limits, in words | `GET /v1/pages?asOf=` |
| "Try someone" on a draft: the answer now and after | `POST /v1/changes/:id/try` with a `DecideRequest` |
| Changes list, one change | `GET /v1/changes`, `GET /v1/changes/:id` |
| "Change this rule": copy the live rule, end its last version, add the next | `POST /v1/changes`, `PUT /v1/changes/:id` |
| Problems and warnings beside the draft | `GET /v1/changes/:id/check` |
| "Who this affects" | `POST /v1/changes/:id/dry-run` with counts of people by attributes from `PeoplePort` |
| Send, approve, send back, withdraw, release | `POST /v1/changes/:id/act` |
| Releases, and going back to one | `GET /v1/releases`, `POST /v1/releases/rollback` |

`actor` is `{ id: staff ID, can: ["draft" | "approve" | "release"], owners: ["Leave policy, HR"] }`. A rule's `owner` text must match an owner here exactly. The live rule's full form, tests included, is in `GET /v1/releases/:id/rules`.

## 4. Render
Render runs the engine in-process from the rule files. After a release: `POLICY_STORE=… npm run export-rules` here, commit, sync. Running the service there instead needs a disk for `POLICY_STORE`.
