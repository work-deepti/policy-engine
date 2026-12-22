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
| Service | `apps/policy` (`@one/policy-engine`, :4100) | `POST /v1/decide`, `GET /v1/rules`, `GET /v1/pages` (the same rules in words), `GET /healthz`. Optional shared key in `x-policy-key` (`POLICY_KEY`). |
| Contract | `packages/contract/src/policy.ts` | `DecideRequest`, `DecideResponse`, `PolicyAnswer`, `RuleRef`, `PolicyCatalogue`, `PolicyWhy`. |
| Client | `apps/bff/src/adapters/policy/` | `PolicyPort`. `http.ts` when `POLICY_URL` is set (2 s timeout, 503 on failure); otherwise `embedded.ts`, the same core in-process. |

Render runs the BFF alone, so it uses the embedded engine on the same rule files. Locally, `npm run dev` starts the service and points the BFF at it. The e2e suite does the same.

### 1.2 Questions
A **lookup** is answered by its question's rules, read as one page (1.3). A **check** applies several lookups to facts the caller sends, so what a rule means is worked out once, in the engine, for every app that asks.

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
| `calendar.holidays` | lookup | | list of `{ date, name }`; no rules yet |
| `approvals.steps` | lookup | `request, amountInr` | list of `{ role, label }`, in order; no rules yet |
| `eligibility.extraHours` | lookup, yes/no | | `true` or `false` |

Yes/no questions are the ones Studio can aim a placement at.

### 1.3 How an answer is chosen
1. **Subject facts.** The caller sends the person's attributes. They use the same names as Studio audiences: `persona`, `locationId`, `locationKind`, `department`, `grade`, `shiftCode`, `language`, `tenure`. The caller also sends `asOf`, a date.
2. **Context.** Context facts (`leaveType`) are added to the subject facts.
3. **Covering rules.** A rule covers the question when its version in force on `asOf` has `when` conditions that all hold. Conditions are lists (`in`, `notIn`) or, for numbers, a `range` from `min` up to, not including, `below`.
4. **Reading the page.** The usual answer `gives` a whole answer. An exception can give one too, or have `changes`, only what it changes:

| `changes` | Means | Example |
|---|---|---|
| `set` | These values, the rest as they were | `{ "quarterCap": 60, "nearCapFrom": 52 }` |
| `add` | More items for a list | one more holiday |
| `atMost` | Never more, whatever sets it (a law) | `{ "quarterCap": 48 }` |
| `atLeast` | Never less (a settlement) | `{ "annualDays": 14 }` |

5. **Who wins.** For each value, among the rules that set it: one that `overrides` another beats it; then the highest `priority`; then the narrower rule ("10 years or more" before "5 years or more"). Rules that this wouldn't settle don't load. Then additions, then limits.
6. **Unknown facts.** If a fact isn't known and could change the answer, the value is `null`, `needs` names the fact and the reason says "Can't say: …". If it couldn't, the answer stands.
7. **The answer.** It carries the rule that had the last word, its version, dates and the reasons in words; `uses` lists every rule in it when there is more than one. If no rule covers the question, the value is `null` and the reason says so. An unknown question gives `unknown-question`; missing context gives `bad-context`. Neither stops the other answers in the batch.

### 1.4 Safety
- **Refuses bad rules.** The engine won't load if any rule is malformed, any version's answer has the wrong shape, two versions of one rule are in force on the same day, two rules tie, a question leaves someone without an answer, exceptions and limits together make an answer that doesn't fit (every combination is worked out), a released version was edited, or any test fails. The service won't start, and the BFF won't start in embedded mode.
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

## 2. How it all fits together

| Part | Asks or gives | Through |
|---|---|---|
| HR system, time and attendance, payroll | Keep balances, requests and approvals; their outcomes check the engine | One App's adapters; `POST /v1/shadow` |
| One App (web, phone, later kiosk and WhatsApp) | Asks before showing or accepting anything a policy decides; shows "Why?" | `PolicyPort` to `POST /v1/decide` |
| Ask HR | Quotes rule values, never typed numbers | `{{question:field:context}}` tokens |
| Studio | Aims content at yes/no questions; its Policy pages change rules | `GET /v1/rules`, `/v1/changes`, `/v1/releases` |
| Orbit X | Asks the same yes/no questions for cohorts | `POST /v1/decide`, its own `caller` |
| HR, IR | Own the rules: values, dates, sources, approval | Policy studio; until then, the rule files with a developer |

Everything follows one loop: **a rule is drafted, checked, dry-run, approved by its owner and released; apps ask; answers are logged; shadow runs show where reality differs; the owner fixes the rule.**

## 3. Phases
The end state these phases lead to is in `SYSTEM-DESIGN.md`: policy services on MuleSoft over the engine, with access control and analytics (decision P12).

| Phase | Status |
|---|---|
| 1. Rules out of code | Done 14 Dec |
| 2A. Trust: checks fail closed, no ties, no gaps, released versions frozen, sources | Done 22 Dec, here |
| 3. Policy pages: exceptions, limits, ranges, "can't say" (P3, P4) | Done 22 Dec, here |
| 2B. Evidence: decision log, shadow runs | Engine side done 22 Dec; One App wiring to do |
| 3A. Changing rules: draft, check, dry run, approval, release, rollback | Engine side done 22 Dec; Studio pages to do |
| 2C. More domains, real rules | Waits for HR's inputs and One App's current values |
| 3B. Policy builder: most specific wins (P5), the board (P6) | First version 22 Dec, `apps/builder`; not connected to `/v1/changes` yet |
| 4. Access decisions | Later |

### 2A. Trust (done)
- **Checks fail closed.** No answer unless every rule they read answers. Each check states what its facts must be (`input`).
- **Ties are load errors.** Two rules that can cover the same person on the same day must be settled: one is strictly narrower, has a higher `priority`, names the other in `overrides`, or names a more specific fact in the company's `order` (P5).
- **Gaps are load errors.** `_facts.json` lists the facts callers send and `coversFrom`. A question with rules must answer for everyone from that day on. A misspelt fact or value is refused too.
- **Released versions are frozen.** `_released.json` holds a fingerprint of each. Only an end date and a source can be added, once each.
- **Sources.** A version can cite its law, standing order, settlement or policy, and answers carry it. None of the 17 rules cites one yet: `npm run rules -- report`.
- **The rule set hash covers how checks work** (`revision`), not only the rule files.

### 2B. Evidence
- **Decision log** (`POLICY_STORE`): decision ID, app, question, day, rule, version, hash and yes/no/value/none/cant-say/error (with the names of missing facts). No attributes, context, amounts or staff IDs. Kept 365 days.
- **Shadow runs** compare the HR system's outcome with the engine's and count matches by rule. A domain is ready at a site when its mismatches are all explained.

### 3A. Changing rules
- **States:** draft, in review, approved, released; or withdrawn. Only a draft can be edited.
- **Two people.** Nobody who edited a change can approve it, and the approver must act for the owner of every rule in it.
- **Checked four times** the same way: on demand, when sent, when approved, when released. A change whose rule was released again meanwhile, or whose start date passed, goes back.
- **Try someone** (`/v1/changes/:id/try`): one person's answer now and with the change. Not logged. **Warnings** name any line a limit cuts short.
- **Dry run:** counts of people whose answer changes, by day; 1 to 4 people are hidden; nothing is stored.
- **Releases never change.** Rolling back makes a new one. A rolled-back version keeps its number.
- **Store and files.** With `POLICY_STORE`, files bring in the first release and the store holds the rules after that. `npm run export-rules` writes them back. New questions, facts and check cases stay in code and files. One service instance per store.

### 3C. The console
`apps/console`, a React app, shows the rule book, a change and its impact on the real engine (decision P11). It is the model for Studio's policy pages: next, the same three steps on `/v1/pages`, `/v1/changes` and the dry run, with real headcounts from the HR system.

### 3B. Uploading a policy
- **Steps:** upload, check each line against the document, add. The page is `apps/builder/upload`; the logic is `packages/policy/src/reading.ts` and `topics.ts` (decision P9).
- **Files:** PDF, Word, Excel, text and web pages are read in the browser. Scans and photos go to Claude as pictures.
- **Still to do:** send the change to `/v1/changes` from Studio instead of copying it; put the company's levels and structure in msil's `_facts.json` and have callers send them; keep the uploaded file with the change.

### 2C. More domains
Same recipe each time: a topic, or a question in the catalogue when something must be worked out; today's values as rules, with a golden file from the old code; shadow; switch; delete the old code.

| Order | Domain | Needs |
|---|---|---|
| 1 | Take in `leave.shutdown`, `pay.*`, `tax.*` | The peer session's commit in One App |
| 2 | Step-up threshold (₹25,000) | From One App: whether it means "from" or "above", and for which approvals |
| 3 | Weekly offs and holidays per site | The HR adapter's current values |
| 4 | Leave types, encashment, rules by state | HR and IR: policies, settlements, each site's state |
| 5 | Claim limits, shift swap, PF withdrawal purposes | HR's rules |

### 4. Access decisions
- **Built (P10):** `/v1/access`, the question `access.rights`, `remove` for rules that always hold, and links worked out in `packages/policy/src/access.ts`. A preview of one One App screen seen by five people is in `apps/builder/access`.
- **Next:** the company's roles and kinds of data in msil's `_facts.json` with its first access rules; "who can this person see?" for lists; the gateway asking on every call; Studio's scopes moved over, first computed beside today's checks. Orbit X's cohorts ask the engine's questions.

## 4. Running it
```bash
npm test -w @one/policy                 # every rule's tests, the leave golden, the evaluator
npm run rules -- check                  # what would stop these rules loading; also pages, release, report
npm run start -w @one/policy-engine     # :4100; POLICY_RULES_DIR, POLICY_KEY, POLICY_PORT
POLICY_STORE=var/policy.db POLICY_ADMIN_KEY=… npm start   # with the log and rule changes (mkdir var first)
POLICY_URL=http://127.0.0.1:4100 npm run dev -w @one/bff
```
To change a rule in the files, change its file and its tests, run `npm test -w @one/policy`, then `npm run rules -- release` once its owner has approved it. Add a new version with dates rather than editing an old one, so past answers stay explainable.
