# Policy Engine: plan

The Policy Engine answers questions about policy and names the rule behind each answer, for example:
- "How many days of privilege leave a year?"
- "Can this person claim extra hours?"
- "Can this leave be applied for?"

It is a **separate, shared service**. One App, Orbit X, the HR apps and Studio all ask the same engine, so they all get the same answer. One App reaches it only through `PolicyPort` in the BFF. Decision 66 records why.

## 1. What it is (phase 1, done 14 Dec 2026)

### 1.1 Pieces
| Piece | Where | What it does |
|---|---|---|
| Rules | `config/policy/<tenant>/*.json` | Versioned rules, one array per file, each with its own tests. |
| Core | `packages/policy` (`@one/policy`) | Rule schema, question catalogue, evaluator, loader. No I/O beyond reading the rule files. |
| Service | `apps/policy` (`@one/policy-engine`, :4100) | `POST /v1/decide`, `GET /v1/rules`, `GET /healthz`. Optional shared key in `x-policy-key` (`POLICY_KEY`). |
| Contract | `packages/contract/src/policy.ts` | `DecideRequest`, `DecideResponse`, `PolicyAnswer`, `RuleRef`, `PolicyCatalogue`, `PolicyWhy`. |
| Client | `apps/bff/src/adapters/policy/` | `PolicyPort`. `http.ts` when `POLICY_URL` is set (2 s timeout, 503 on failure); otherwise `embedded.ts`, the same core in-process. |

Render runs the BFF alone, so it uses the embedded engine on the same rule files. Locally, `npm run dev` starts the service and points the BFF at it. The e2e suite does the same.

### 1.2 Questions
A **lookup** is answered by one rule. A **check** applies several lookups to facts the caller sends, so what a rule means is worked out once, in the engine, for every app that asks.

| Question | Kind | Context | Answer |
|---|---|---|---|
| `leave.entitlement` | lookup | `leaveType` | `{ annualDays }` |
| `leave.reasons` | lookup | `leaveType` | reasons list (at most one needs details) |
| `leave.maxDays` | lookup | `leaveType` | `{ days \| null }` |
| `leave.notice` | lookup | `leaveType` | `{ fromDays, hours }` |
| `leave.year` | lookup | | `{ startsOn: "MM-DD", backdateWithinYear }` |
| `leave.carryForward` | lookup | `leaveType` | `{ days }` |
| `leave.check` | check | `leaveType, leaveLabel, from, days, hoursUntilStart, today` | `{ ok, blockers: [{ message, ruleId }] }` |
| `extraHours.limits` | lookup | | `{ quarterCap, nearCapFrom, maxPerDay }` |
| `extraHours.check` | check | `usedHours, hours` | `{ within, nearCap, capHours, leftHours, leftAfter, overDay }` |
| `eligibility.extraHours` | lookup, yes/no | | `true` or `false` |

Yes/no questions are the ones Studio can aim a placement at.

### 1.3 How an answer is chosen
1. **Subject facts.** The caller sends the person's attributes. They use the same names as Studio audiences: `persona`, `locationId`, `locationKind`, `department`, `grade`, `shiftCode`, `language`, `tenure`. The caller also sends `asOf`, a date.
2. **Context.** Context facts (`leaveType`) are added to the subject facts.
3. **Covering rules.** A rule covers the question when its version in force on `asOf` has `when` conditions that all hold. A null fact is never "in" a list.
4. **Picking one.** Highest `priority` wins, then the most conditions (the more specific rule), then the lowest ID. The result is the same every time.
5. **The answer.** It carries the rule, its version, the version's dates and the version's reason in words; a check lists every rule it used. If no rule covers the question, the value is `null` and the reason says so. An unknown question gives `unknown-question`; missing context gives `bad-context`. Neither stops the other answers in the batch.

### 1.4 Safety
- **Refuses bad rules.** The engine won't load if any rule is malformed, any version's answer has the wrong shape, two versions of one rule are in force on the same day, or any rule's own test fails. The service won't start, and the BFF won't start in embedded mode.
- **Fails closed.** Nothing is ever checked against a guess:
  - Without an answer, a leave preview or application stops with 503 `unavailable`, and leave balances can't be read.
  - Extra hours still list in the Inbox, but can't be approved.
  - A Studio placement aimed at a policy question stays hidden.
- **Holds no personal data.** The engine keeps nothing about people. Callers send the facts; `employeeId` is only for the caller's audit.

### 1.5 What moved out of code
| Was | Now |
|---|---|
| `LEAVE_TYPES[].annual`, `maxDays`, `noticeFromDays`, `backdate` | `LV-ENT-*`, `LV-MAX-*`, `LV-NOTICE-*`, `LV-YEAR-01` |
| `RULES.earnedNoticeHours`, `leaveYearStart` | `LV-NOTICE-PL`, `LV-YEAR-01` |
| `LEAVE_REASONS`, `reasonsFor` | `LV-RSN-*` |
| `blockersFor` (policy part) | `leave.check` |
| `EXTRA_HOURS` (50 / 42 / 16) | `EXH-CAP-01`, `extraHours.check` |
| `tenant.policies.earnedLeave*` | `LV-CARRY-*`, `LV-NOTICE-PL` ("Good to know", the Ask HR answer) |

The HR adapter keeps the system of record's own checks: the leave types it offers and their labels, the dates themselves (end before start, half a day on one date, nothing but holidays), the balance, overlaps, and counting working days. `leave-rules.ts` is now `leave-calendar.ts`.

**Parity.** A golden file of 630 cases, taken from `blockersFor` before the move, must equal `leave.check` message for message (`packages/policy/test/engine.test.ts`). The BFF's leave and extra-hours tests passed unchanged after the move.

### 1.6 "Why?"
- `LeaveBalance.why` carries the entitlement rule and its reason.
- The web Leave screen has "Why?" on each balance card. The phone has "Why these days?" under the balances.
- Each shows the reason, the rule ID, its version and the date it took effect.

### 1.7 Studio
- Placements, layouts and services can be aimed at `{ kind: "policy", ruleId: "<question>" }`.
- The resolver collects the release's policy questions once and asks them in one batch per request. It keeps the answers for a minute per set of attributes and day, and adds them to the cache signature.
- The "Only for" and "Who gets this Home" lists offer the engine's yes/no questions (`GET /v1/studio/policy-questions`).
- Lint warns about a question the engine doesn't ask. The cohort warning stays until Orbit X answers.

## 2. Next

### Phase 2: calendars and more domains
- Weekly offs and holidays per site become calendar rules, so `weeklyOffs` leaves the HR adapter.
- Leave types become rules: which types a person can hold, and encashment.
- More domains: shift-swap eligibility, step-up thresholds (`stepUpAmountInr`), claim limits, PF withdrawal purposes.
- MSIL's real leave type and reason lists from HR replace the stand-ins (decisions 48 and 54).

### Phase 3: Policy studio
Started early, read-only (14 Dec, decision 69): Studio's Policy › Rules lists every rule in words, with its versions, its checks, who it covers (counts only) and where Studio quotes or aims at it. Phase 3 adds editing to the same pages.

Rule owners edit rules themselves:
- drafts with the same tests;
- **simulation**: "who would this change affect, and how", using counts that hide small groups as Studio's do;
- maker-checker review by the rule's owner;
- dated releases and rollback.

Rules move from files to the engine's own store. Files stay as the import and export format.

### Phase 4: access decisions
- Studio's area scopes and the HR apps' access checks are asked of the engine: "can this person approve this?".
- Orbit X asks the same eligibility questions for its cohorts.

## 3. Running it
```bash
npm test -w @one/policy                 # every rule's tests, the leave golden, the evaluator
npm run start -w @one/policy-engine     # :4100; POLICY_RULES_DIR, POLICY_KEY, POLICY_PORT
POLICY_URL=http://127.0.0.1:4100 npm run dev -w @one/bff
```
To change a rule, change its file and its tests, then run `npm test -w @one/policy`. Add a new version with dates rather than editing an old one, so past answers stay explainable.
