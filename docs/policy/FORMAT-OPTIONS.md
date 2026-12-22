# How rules are written: five formats compared

22 Dec 2026. A proposal (P3 in `docs/decisions.md`), not yet decided. Everything here can be rerun: `npx tsx spikes/format-options/run.ts`. The policies and sites in the tests are made up.

## Recommendation
**Policy pages.** One page per question: the usual answer first, then exceptions. An exception says who it is for, from when, why, and **only what it changes**. It can do one of three things:

| An exception can | Example |
|---|---|
| Set a value | North plant, 1 Jan to 31 Mar 2027: 60 hours a quarter, warn from 52 |
| Add to a list | North plant also has "Shift change" as a reason |
| Put a limit nobody may pass, or a guarantee | State A law: never more than 48. South settlement: at least 14 days |

It grows out of today's rule cards, so versions, owners, sources, tests, approval and releases stay as they are.

## The five
| Format | How it decides | Known from |
|---|---|---|
| 1. Rule cards (today) | Each card is a whole answer; the narrower card wins, or one names the other | Our engine |
| 2. Decision tables | Read from the top; the first row that fits answers | Spreadsheets, DMN "first" |
| 3. Layers | Company, site, state, service, employment; each changes some values and the later layer wins | Settings in software |
| 4. Plans | People are sorted into groups that never overlap; each group has a complete plan | HR systems |
| 5. Policy pages | A usual answer plus exceptions that change only some values; clashes must be settled | How policies are written on paper |

Left out: a rule language or code (needs engineers for every change), flowcharts (many questions, few paths each) and an LLM reading the policy (never the decider, P1).

## What happened
All five got the same help: dates, number ranges, and "can't say" for unknown facts.

| | Cards | Tables | Layers | Plans | Pages |
|---|---|---|---|---|---|
| Test cases right, of 38 | 38 | 38 | 38 | 38 | 38 |
| Values typed for the whole policy | 45 | 45 | 32 | 56 | 32 |
| Lines touched by seven changes | 15 | 14 | 10 | 27 | 11 |
| Changes that gave a wrong answer unnoticed | 0 | 0 | 1 | 0 | 0 |
| Main value changed, copies forgotten | Wrong | Wrong | Right | Wrong | Right |
| New exception, trainees forgotten | Refused | Wrong | Right | Refused | Refused |
| New exception above the legal maximum | Refused | Wrong | Right | Refused | Held at the maximum |
| Lines sorted by name | Right | Wrong | Right | Right | Right |

- **Tables look the most familiar and fail most quietly:** the order carries meaning that nobody sees. All four mistakes put out a wrong answer unnoticed.
- **Layers came close.** They failed the seventh change: a site at 40 hours was raised to the law's 48, because a layer can only overwrite. One fixed order for every question also needed a new layer for "trainees at North". That change was added after the first run, when layers and pages were level.
- **Plans** need the most typing, and the number of groups multiplies.
- **Cards are safe but repeat themselves:** a card that changes one value restates the rest, and the copies drift.

## What is wrong with pages
| Weakness | Answer |
|---|---|
| An answer can be put together from lines nobody read together | Check every combination of people and days when rules load; the reason names every line used; the dry run shows the result |
| A line above a legal limit is quietly held to it | Warn the author: "the law holds this to 48" |
| A guarantee above a maximum contradicts it | Refuse to load |
| Counting days, or amounts of money, doesn't fit | Checks stay in code and read the pages |
| Many exceptions make a long page | Show the same lines as a table |
| "Intuitive" is untested | Try it with three to five rule owners before building the screens |

## Needed whichever format wins
**The engine guesses when a fact is missing.** If a rule depends on business unit and the person's unit isn't known, the engine before 22 Dec gave the company-wide answer. It should answer "can't say: business unit isn't known", but only when that fact would change the answer (cases 33 to 37).

## Plan
| Step | What | Done when |
|---|---|---|
| 1. Try it on people | Three to five rule owners make four of the seven changes on a mock page and read back what it means | Most get them right without help; otherwise revisit |
| 2. Engine | "Can't say", number ranges, exceptions that set only some values, limits and guarantees, list additions, checks over every combination | The 38 cases, seven changes and four mistakes pass in the real engine |
| 3. Today's rules | The 17 rules become 8 pages. A whole answer is still a valid line, so no released version changes | The 630 old leave cases still match |
| 4. Screens | Studio shows pages read-only, then drafts through the approval workflow already built | An owner changes a value without a developer |
| 5. New policies | Business unit, site calendars, days of leave, approvers by amount | Each has its cases, and a shadow run against the HR system |

**22 Dec: the owner chose pages. Steps 2 and 3 are done.** The cases, changes and mistakes run on the real engine in `packages/policy/test/pages.test.ts`. The 17 rules needed no edits: they already read as 8 pages (`npm run rules -- pages`). Step 1 hasn't happened and should come before the screens in step 4, which need One App.

**The practice page for step 1** is in `spikes/format-options/practice`. Three questions about an extra hours page, then four changes: the daily limit, trainees at North, Hill's lower cap, the law. A change is right if everyone ends up with the right answer on every day, however it was written. The format passes if at most one person misses any change; otherwise fix what they missed first. It doesn't test guarantees or adding to a list. `check.ts` there compares its answers with the real engine.
