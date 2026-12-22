# Policy Engine: full context

Everything needed to work on the Policy Engine from this repo alone. For the
current state and what to do next, read `docs/HANDOFF.md` first; this file is
the background behind it.

## 1. What this is, and where it came from

The Policy Engine answers policy questions about a person on a date (how many
days of privilege leave, how much notice, may they claim extra hours) and says
**why**: every answer carries the rule, its version, the dates it is in force
and a reason in plain words.

It was built inside **One App**, a prototype employee-experience app with
Maruti Suzuki India (MSIL) as the demo tenant. All people and data there are
synthetic. One App's repo is `ex-oneapp` (private). This repo was
cut from it on 14 Dec 2026 at commit `131036d`, after Policy Engine phase 1
and two early pieces of phase 3. **From now on this repo is where the engine
is developed.** One App keeps a copy at the same paths and takes changes from
here (section 11).

## 2. The platform around it

One App has four parts, one job each, and one view of people:

| Part | Job | Notes |
|---|---|---|
| One App | Shows it | Desktop-first web app, React Native phone app, later kiosk and WhatsApp. Front ends call only the Experience API (a Fastify BFF). |
| Policy Engine | Decides it, with the reason | This repo. |
| Studio | Composes it | Content tool for HR and admins: announcements, Home layouts, services, audiences, Ask HR answers, with review and releases. |
| Orbit X | Learns from it | Cohorts, nudges and loops. Separate repo (`orbit-x`). |

The BFF talks only to **ports**; adapters talk to systems of record (HR system,
time and attendance, payroll, canteen and transport vendors), one synthetic
database per system. Business rules belong in adapters or in this engine,
never in the BFF or a front end.

## 3. What the engine does

### 3.1 Questions, not rules
Callers ask from a fixed catalogue (`packages/policy/src/questions.ts`). They
never see how rules are arranged.

| Question | Kind | Context | Answer |
|---|---|---|---|
| `leave.entitlement` | lookup | `leaveType` | `{ annualDays }` |
| `leave.reasons` | lookup | `leaveType` | reasons list (at most one needs details) |
| `leave.maxDays` | lookup | `leaveType` | `{ days \| null }` |
| `leave.notice` | lookup | `leaveType` | `{ fromDays, hours }` |
| `leave.year` | lookup | | `{ startsOn: "MM-DD", backdateWithinYear }` |
| `leave.carryForward` | lookup | `leaveType` | `{ days }` |
| `extraHours.limits` | lookup | | `{ quarterCap, nearCapFrom, maxPerDay }` |
| `leave.check` | check | `leaveType, leaveLabel, from, days, hoursUntilStart, today` | `{ ok, blockers: [{ message, ruleId }] }` |
| `extraHours.check` | check | `usedHours, hours` | `{ within, nearCap, capHours, leftHours, leftAfter, overDay }` |
| `eligibility.extraHours` | lookup, yes/no | | `true` or `false` |

A **lookup** is answered by one rule. A **check** applies several lookups to
facts the caller sends, so what a rule means is worked out once, here, for
every app. **Yes/no** questions are the ones Studio can aim content at. Every
lookup names its fields (`fields`), so Studio can list them and Ask HR can
quote them.

### 3.2 How one answer is chosen
1. **Subject facts.** The caller sends the person's attributes, with the same names as Studio audiences: `persona`, `locationId`, `locationKind`, `department`, `grade`, `shiftCode`, `language`, `tenure`. Plus `asOf`, a date.
2. **Context** facts (`leaveType`) are added.
3. **Covering rules.** A rule covers the question when its version in force on `asOf` has `when` conditions that all hold. A null fact is never "in" a list.
4. **One winner.** A rule that `overrides` another, then the highest `priority`, then the narrower rule. Rules this wouldn't settle don't load.
5. **The answer** carries the rule, its version and dates, and the reason. A check lists every rule it used. If nothing covers the question the value is `null` and the reason says so. `unknown-question` and `bad-context` fail that answer only, never the batch.

### 3.3 Safety
- **Refuses bad rules.** It won't load if a rule is malformed, an answer has the wrong shape, two versions of one rule are in force on the same day, two rules tie, someone is left without an answer, a released version was edited, or any rule's own test fails. The service won't start; One App's BFF won't start in embedded mode.
- **Fails closed.** Nothing is checked against a guess. In One App: without an answer, a leave preview or application returns 503 `unavailable` and balances can't be read; extra hours still list in the Inbox but can't be approved; a Studio placement aimed at a policy question stays hidden; an Ask HR answer quoting a rule says it can't answer.
- **Holds no personal data.** Callers send attributes; `employeeId` is optional and only for the caller's audit. Rules never read it.

### 3.4 A rule
Rules live in `config/policy/<tenant>/*.json`, one array per file, each rule
with its own tests:

```json
{ "id": "LV-NOTICE-PL", "question": "leave.notice",
  "title": "Privilege leave of 3 or more days needs 48 hours' notice",
  "owner": "Leave policy, HR",
  "versions": [ {
    "version": 1, "from": "2026-01-01", "until": null,
    "when": [ { "fact": "leaveType", "op": "in", "values": ["PL"] } ],
    "gives": { "fromDays": 3, "hours": 48 },
    "reason": "Privilege leave of 3 or more days needs 48 hours' notice, so shift handover can be confirmed.",
    "approvedBy": "Head of HR operations",
    "note": "Moved out of the One App code; as the HR system applies it today." } ],
  "tests": [ { "name": "Privilege leave", "asOf": "2026-12-07",
    "facts": { "leaveType": "PL" }, "expect": { "fromDays": 3, "hours": 48 } } ] }
```

To change a rule, **add a dated version** rather than editing an old one, so
past answers stay explainable; update its tests; run `npm test`. Today: 17
rules with 19 checks in 5 files (entitlement, reasons, limits, extra hours,
eligibility), plus a golden file of 630 leave cases captured from the old code
(`packages/policy/test/fixtures/leave-check-before.json`) that `leave.check`
must match message for message.

## 4. This repo

| Path | What |
|---|---|
| `packages/policy` (`@one/policy`) | Rule schema (`rule.ts`), catalogue (`questions.ts`), evaluator (`engine.ts`), loader (`load.ts`). Pure TypeScript, no I/O beyond reading rule files. |
| `apps/policy` (`@one/policy-engine`) | Fastify service: `POST /v1/decide`, `GET /v1/rules`, `GET /healthz`. Port `POLICY_PORT` (4100); rules from `POLICY_RULES_DIR` or `config/policy/$TENANT` (msil); optional shared key `POLICY_KEY` in header `x-policy-key`. |
| `packages/contract` (`@one/contract`) | The policy slice of One App's contract. `src/policy.ts` is the same file as One App's; `common.ts` holds only `IsoDate`. |
| `config/policy/msil` | MSIL's rules and their tests. |
| `docs/policy` | `PLAN.md` (phases), the deep-dive deck (technical reference, 33 pages), the story deck (38 pages, for architects and engineers), screenshots, the research notes behind the story deck, and the report written from them (`docs/policy/reports`). Decks are HTML with PDFs beside them; fonts in `docs/vision/fonts`. |
| `docs/decisions.md` | Decisions 57, 62, 65, 66, 68, 69 from One App, word for word, and proposals made here (P1). |
| `reference/one-app` | Read-only copies of the One App files that call the engine (section 5). |
| `scripts/sync-one-app.sh` | Compare or copy the shared paths to and from a One App checkout. |

## 5. How One App uses it (the seam)

**The contract** (`packages/contract/src/policy.ts`): `DecideRequest`
(`subject.attributes`, `asOf`, 1–50 `questions` of `{ q, context }`),
`DecideResponse` (`asOf`, `answers`, `rulesetHash`), `PolicyAnswer` (`q`,
`value`, `rule`, `reason`, `uses`, `error`, `needs`), `RuleRef`, `PolicyCatalogue`
(questions, rule summaries, `rulesetHash`), `PolicyRuleSummary` (versions with
`when`, `gives` or `changes`, `note`; `priority`; `cases`; new fields have defaults so older
callers still parse), `PolicyWhy`, `policyRoutes`, `POLICY_KEY_HEADER`.
**Change the contract first, then the engine, then One App.**

**PolicyPort** (One App `apps/bff/src/ports.ts`): `decide(subject, asOf,
questions)` and `catalogue()`. Two adapters (`apps/bff/src/adapters/policy`):
`http.ts` when `POLICY_URL` is set (2 s timeout, 503 on failure), otherwise
`embedded.ts`, the same core in-process. Render runs the BFF alone, so the live
demo uses the embedded engine on the same rule files. Locally, One App's
`npm run dev` starts this service and points the BFF at it; its e2e suite runs
it on :4611.

**Callers in One App:**
- **Leave and extra hours.** The synthetic HR adapters build the subject from the HR record (`subjectOf`) and ask `leave.*` and `extraHours.*`. What stayed in the HR adapter: the system of record's own checks (dates, balance, overlaps, counting working days), the leave types it offers and their labels, and weekly offs (phase 2).
- **"Why?"** `LeaveBalance.why` carries the entitlement rule and reason. Web shows "Why?" on each balance card; the phone shows "Why these days?".
- **Studio audiences** (decision 65). A placement, Home layout or service can be aimed at `{ kind: "policy", ruleId: "<question>" }`. The resolver collects a release's policy questions and asks them in one batch per request, keeps answers a minute per set of attributes and day, and adds them to the cache signature. `GET /v1/studio/policy-questions` lists yes/no questions; lint warns about a question the engine doesn't ask.
- **Ask HR answers** (decision 68). Answers are Studio content and quote rules as `{{question:field:context}}`, e.g. `{{leave.notice:hours:PL}}`. `createRuleValues` in `askhr.ts` lists every lookup field and fills tokens for the person asking; no value means no answer. Parity: 47 questions × 3 askers matched the answers before the move.
- **Rules page** (decision 69). Studio › Policy › Rules, read-only: each rule in words (`policy-words.ts`), its versions, checks, who it covers (counts only, small groups hidden) and where Studio uses it (`policyUses` in `@one/blocks`). `GET /v1/studio/rules` returns `StudioRuleList`.

Copies of these files are in `reference/one-app`.

## 6. History

| Date | What | Where |
|---|---|---|
| 13 Dec 2026 | Studio plan: the policy engine is a separate, shared service, not part of Studio | decision 57 |
| 14 Dec | Studio governance keeps its own members list until the engine gives access scopes | decision 62 |
| 14 Dec | Audiences; the engine seam goes live in Studio | decision 65 |
| 14 Dec | **Phase 1: rules out of code** (One App `b0b7ddf`) | decision 66 |
| 14 Dec | Deep-dive deck (`3678738`) | `docs/policy/policy-engine-deep-dive.html` |
| 14 Dec | Ask HR answers quote rule values (`5149bfe`) | decision 68 |
| 14 Dec | Read-only Rules page in Studio (`827ca6f`) | decision 69 |
| 14 Dec | Options research and story deck (`131036d`) | P1, `docs/policy/policy-engine-story.html` |

Before phase 1, the rules were constants in `apps/bff/src/adapters/synthetic/leave-rules.ts`
(`LEAVE_TYPES` with PL 12 days and notice from 3 days, CL 6 days and at most 3
at a time, SL 4 days; `RULES.earnedNoticeHours: 48`) and `extra-hours.ts`
(`quarterCap: 50, nearCapFrom: 42, maxPerDay: 16`), with copies in the tenant
config and in hand-typed Ask HR text that had already drifted (it said all
earned leave needed 48 hours' notice; the code asked only from 3 days).

## 7. The research and the direction (proposal P1)

Five researchers compared four ways teams build this; the story deck's act 02
presents it. The notes are in `docs/policy/research_notes`, and the full report
(about 8,400 words, sources linked) is
`docs/policy/reports/Policy engine approaches for HR.md`.

| Option | Who can change a rule | How far it scales | Verdict |
|---|---|---|---|
| A. Keep rules in the HR system (Workday, SuccessFactors, SAP HCM, Keka, greytHR, Zoho People) | HR admins, consultants | Low: no API returns reasons; other channels copy | Keep it as the record of balances and transactions, not the place every channel asks "why" |
| B. Buy a rules engine (DMN, Drools, Camunda, IBM ODM, GoRules Zen) | Analysts in theory, developers in practice | High | Borrow the decision-table view and overlap discipline; don't buy a suite |
| C. Policy as code (OPA, Cedar, Cerbos, OpenFGA) | Engineers | Very high | Adopt its architecture; Cedar-style permit and forbid for phase 4 access |
| D. Own a small decision service (OpenFisca, Catala, Uber, DoorDash; our phase 1) | Engineers now, owners with the Policy studio | High | Keep as the spine and harden it |

LLMs: never the decider (liability, accuracy, repeatability, regulation); fine
for drafting rules and tests and explaining answers behind the same checks.
Facts worth remembering: SAP HCM mainstream maintenance ends 31 Dec 2027
(extended to 2030); India's labour codes took effect 21 Nov 2025 and states are
changing overtime caps, so rules must vary by state; DMN has no valid-from or
valid-to; Cedar decides in microseconds but only allows or denies.

The report found three gaps in phase 1. On 22 Dec ties were closed, sources got a place on every version (still to be filled in), and shadow runs were added to compare with real outcomes (`docs/policy/PLAN.md` 3):
- **Ties are settled silently.** The engine picks the highest priority, then the
  most conditions, then the lowest rule id (`packages/policy/src/engine.ts`); the
  loader rejects overlaps only between versions of one rule. Because `when` is
  set membership only, ties between rules can be found at load time and refused.
- **Parity is against old code.** The 630-case golden proves the engine matches
  One App's old code, not that either matches policy or real outcomes.
- **Values don't cite a source.** Nothing links a value to the statute, standing
  order or settlement clause it comes from.
Smaller ones: decisions don't record the ruleset hash, terms like "quarter" have
no defined meaning, version immutability is a convention, and there is no
coverage report.

## 8. Roadmap

Current status is in `docs/policy/PLAN.md` 3; this table is the scope as first set on 14 Dec.

| Phase | Status | Scope |
|---|---|---|
| 1. Rules out of code | Done 14 Dec | Leave and extra hours as 17 dated rules; "Why?"; Studio aims at yes/no questions; Ask HR quotes values; read-only Rules page (early phase 3) |
| 2. More domains, real rules | Next | Holidays and weekly offs per site; leave types and encashment; step-up threshold (`stepUpAmountInr`, ₹25,000, still in One App's tenant config), claim limits, shift swap, PF withdrawal purposes; MSIL's real leave types and reasons. From research: rules by state; shadow mode against the HR system; a decision log without names |
| 3. Policy studio | Then | Owners draft dated versions; check (tests, overlaps, ties, gaps); dry run in counts that hide small groups; maker-checker; optional shadow; dated release; rollback; rules move from files to a store (files stay as import and export). From research: a decision-table view |
| 4. Access decisions | Later | Studio scopes, "can this person approve this?", Orbit X cohorts ask the same questions. From research: permit and forbid, deny by default |

**Work in flight elsewhere:** on 14 Dec a peer session in the One App repo
("One App feature ideas") had **uncommitted** engine changes: new questions
`leave.shutdown`, `pay.carLease`, `pay.flexi`, `tax.slabs`,
`tax.carPerquisite`, two new checks (carry-forward for a plan of leave; a
month's take-home for a set of pay choices) and rule files `leave-shutdown.json`,
`pay.json`, `tax.json`. They are **not** in this repo. Once they are committed
in One App, bring them here with `scripts/sync-one-app.sh <one-app> --from-one-app`.

## 9. Open questions for architects
1. Where rules live after files: a versioned table in the engine's store, or Git with a UI. Lean: store, files as import and export.
2. How much a condition can say. Lean: typed comparisons and decision tables, never scripts.
3. Embedded everywhere or one service. Lean: one core, shipped as signed rulesets to both.
4. What the decision log keeps, how long, who reads it. Lean: question, rule, version, ruleset hash, date; no names; 1 year; audit role only.
5. Who wins when the HR system disagrees. Lean: the HR system at run time; the mismatch is logged and owned.
6. How the catalogue is versioned. Lean: add-only, a version per question.
7. One engine for policy and access. Lean: one service, two rule sets.
8. Who may change a statutory rule. Lean: a source field (law, company policy, wage settlement) with its own approvers.

## 10. Inputs to ask HR, IR and IT for
Counts and attribute lists only; never names or employee IDs.
- **Must have:** the policies with their dates and approvers, per kind of employee (including standing orders and wage settlements for plants); how people are classified (categories, grades, sites and their states, departments, shifts, settlement cover, probation) with counts; who approves what (reporting line, delegation of authority); which system holds which rule today, how to read it and which wins; IT guardrails (hosting, identity groups, security, data residency, audit retention).
- **Good to have:** two or three years of policy changes; how exceptions work and how many; top helpdesk "why" questions in counts; whether each rule comes from law, policy or a settlement, by state; rules or workflow products already licensed; headcount with contract staff, shift-change peaks, the HR system's roadmap.
- **Cherry on top:** a year of anonymised past decisions (a golden file from reality); a test HR system with API access (shadow runs); an hour each with a policy owner, a plant HR manager and IR; past audit findings; wording standards for reasons, including Hindi.

## 11. Keeping One App in step
- The shared paths are identical in both repos: `packages/policy`, `apps/policy`, `config/policy`, `packages/contract/src/policy.ts`, `docs/policy`.
- `scripts/sync-one-app.sh <one-app-dir>` shows what differs; add `--to-one-app --apply` to copy this repo's files into One App, or `--from-one-app --apply` the other way. It never deletes.
- After copying into One App, run One App's checks there: `npm run typecheck`, `npm run test -w @one/bff` (leave, extra hours, Ask HR parity 47×3, Rules page), and its e2e suite if screens changed.
- A contract change touches One App's BFF, `@one/client` and Studio: change `policy.ts` here, then in One App follow its order (contract, BFF, clients).
- One App's rules for agents still apply to what it receives: telemetry only through `@one/telemetry`, never names, emails, free text or money amounts in events; design tokens; sentence case; Indian formats (`7 Dec 2026`, `9:41 am`, `₹4,860`).
