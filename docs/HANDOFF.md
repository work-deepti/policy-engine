# Policy Engine: handoff

- **Last updated:** 2026-12-25 · Claude Code
- **Git:** branch `claude/gallant-ptolemy-1vwc9e`, pushed. One App (`ex-oneapp`) still carries the engine from commit `131036d`; nothing from 22 Dec is there yet. **For One App:** the contract gained `additions` on changes, `/v1/overview`, `/v1/access` with its shapes, `remove` in changes, and `type`, `unit`, `choices` on value fields, all with defaults.
- **Verification (22 Dec):** typecheck passes; `npm test`: engine 121/121 (the 630-case golden unchanged), builder 7/7, console 7/7, service 17/17. Rule set still `f88c2e4b24833072`. The builder was also driven in a browser: mouse, touch, 400 to 1440 px. The upload page was driven with PDF, Word, Excel, a scanned PDF and a photo, at 390 to 1360 px, with Claude's reply played back from a file; a live reading from inside the page hasn't been tried.

## Just completed
- **The film (25 Dec):** a 9-minute narrated film of the engine, for the owner to show. Source in `docs/policy/film`; the film itself went to the owner. It recommends leave answers in Ask HR first, then leave end to end: the owner approved the script, which isn't yet a decision to build in that order.
- **Access preview:** its cards no longer squash on short windows (repo only; the private artifact still has the old styles).
- **Console (P11):** `apps/console`, a React app (Vite): the rule book with versions and a view as of any date, a change with include and exclude conditions, the engine's checks, maker and checker roles, the impact (people, and what each app would say before and after), and releases. `npm run dev -w @one/policy-console`. Driven in a browser at 390 to 1440 px. Not an artifact: the owner wants it in the repo. A workflow puts the built site on `gh-pages` for GitHub Pages, at `https://work-deepti.github.io/policy-engine/`. The owner chose to show the real company names there (`src/company.msil.ts`) and will make the repo private; the Pages site stays open to anyone with the link.
- **Access (P10):** `/v1/access` says what someone may see or do with each kind of someone's data, and why. Access rules are ordinary rules; `remove` is new. `apps/builder/access` and the private artifact "Access preview" show one One App screen as five people, with rules you can change. Driven in a browser at 390 to 1360 px.
- **Policy upload (P9):** `apps/builder/upload`, also a private artifact, "Policy upload". Claude turns a document into rules; code checks every quote and number; a person confirms. New kinds of policy are data (`additions`), and `/v1/overview` lets an app show policies it has never heard of. Service side tested end to end in `apps/policy/test/upload.test.ts`.
- **Real shape of the company (P7):** business unit, vertical, division, department, then site and level. The builder has all of them; drafts saved before still open. A private artifact, "Policy Engine, simply", explains the engine in plain words.
- **Policy builder (P6):** `apps/builder`, also a private artifact, "Policy builder". Orbit design. Runs the real engine; copies a rules file, saves nothing to the service.
- **Most specific wins (P5):** `order` in `_facts.json`. New questions `travel.limits`, `workday.pattern`: One App reads questions from the catalogue, so its contract doesn't change.
- **Trust:** checks no longer say yes when a rule is missing or a fact is unusable; ties, gaps, unknown facts and edited released versions stop the rules loading; versions can cite a source.
- **Evidence:** decision log without personal data; shadow runs (`/v1/shadow`).
- **Changing rules:** draft, check, dry run, two-person approval, release, rollback, export (`apps/policy/src/studio.ts`, `store.ts`).
- P1 taken as accepted; P2 records the choices.
- **Policy pages (P3, accepted and built):** a question's rules read as one page: the usual answer, exceptions with only their `changes` (`set`, `add`, `atMost`, `atLeast`), number ranges. Every combination is worked out when rules load. `page.ts` answers, `describe.ts` puts it in words. The study's 38 cases, seven changes and four mistakes are in `pages.test.ts`.
- **"Can't say" (P4):** a missing fact that matters gives `null` and `needs`.
- **For Studio:** `GET /v1/pages`, `POST /v1/changes/:id/try`, and a warning when a limit cuts a line short. `npm run rules -- pages` prints the pages.
- **Ready, with no rules yet:** `calendar.holidays`, `approvals.steps`, and the facts `state`, `businessUnit`, `function`, `level`, `employment`, `serviceYears`.

## Next up
0. **System design (P12):** `docs/policy/SYSTEM-DESIGN.md` is draft 1, and `policy-platform-design.html` and `.pdf` beside it are the same design as a 22-page deck (the PDF is printed from the HTML with Chromium at 1600 by 900). Refine it with the owner's answers to its section 15, then start its foundation step: employee facts by ID, and the engine behind MuleSoft.
0. **Access for real:** the company's roles, kinds of data and first access rules (owner to confirm the preview's rules), then lists and the gateway (`PLAN.md` 4).
0. **A real policy** through the upload page, then the page on `/v1/changes` (needs levels and structure in msil's `_facts.json`, sent by callers: until then the service refuses rules that name them).
0. **Owner's answers from the builder:** does a level rule beat a place rule (then set `order` for msil), and the real levels, business units and values. Then: approver names from reporting lines, approval-only access for cross-reporting managers, and the builder saving to `/v1/changes`. The practice page is parked.
1. **One App wiring:** `docs/policy/ONE-APP-WIRING.md`, in order. Needs access to `ex-oneapp`, still refused on 22 Dec. Take in the peer session's `leave.shutdown`, `pay.*`, `tax.*` first.
2. **Policy studio pages** in One App's Studio, on `/v1/changes`.
3. **HR and IR inputs** (`docs/CONTEXT.md` §10): above all a source for each of the 17 rules, and each site's state.
4. **More domains** in the order in `docs/policy/PLAN.md` 2C.

## Gotchas
- **Don't use work from home** in samples or explanations: the company doesn't have it (P8).
- **Before the builder sends to `/v1/changes`:** its rules file pins every rule's tests to the change's start date, so the live rules' own tests fail as soon as one value moves. Date live rules' tests on a day before the change (tried on the service, 22 Dec: with that, a change went draft to release and back).
- **Reading tests use invented text.** Real policies stay out of this public repo; so do the builder's `page/scenario.js`, `upload/company.js` and `access/people.js` (each has an example beside it). The console's company is in the repo.
- **An older engine refuses a rule with `remove`.** Sync the engine to One App before the first access rule goes live there.
- **The builder's company (`page/scenario.js`) isn't in this public repo.** It is in the private artifact; `scenario.example.js` is a neutral stand-in.
- **One App's old contract copy refuses ranges.** Sync the contract before the first rule with a `range` or `changes` goes live (`ONE-APP-WIRING.md`, step 0).
- **A new version in the files** needs `npm run rules -- release` after its owner approves, or a test fails.
- **Raise a check's `revision`** whenever what it says changes, and `EVALUATOR` in `engine.ts` when the same rules would answer differently.
- **Rule titles aren't versioned.** Keep values out of new titles: "Privilege leave carries forward up to 10 days" is wrong the day it becomes 15.
- **With `POLICY_STORE`, the store wins over the files** after the first start; the service warns if they differ. One service instance per store.
- **The admin key is trusted to say who is acting.** Only the BFF may hold it.
- **`_facts.json` lists leave types PL, CL and SL**, the ones that have rules. Add a new type there with its rules. Facts marked `"sent": false` can't be used in rules until callers send them.
- **The decks and the report describe phase 1**, before 22 Dec.
- **`packages/contract/src/policy.ts` is shared** with One App byte for byte; `common.ts` here holds only `IsoDate`.
- **The golden file is the old behaviour.** Regenerate it only on purpose, and say why in the commit.
