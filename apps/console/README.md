# Policy engine console

A React app that shows the rule engine the way HR would run it, on the real engine:

- **Rule book:** every policy, each rule with who it is for, what it says, its version and its history. The toolbar can show the rule book as of any date.
- **Changes:** a new value, or an exception that includes some people and excludes others, with a start date and a reason. The engine checks it as it is written. A maker sends it; a checker approves it or sends it back.
- **Impact:** before release, how many people get a different answer, and what One App, Ask HR, WhatsApp, the plant kiosk and a form's check would say before and after.
- **Releases:** every version of the rule book, who wrote and approved it, and roll back.

```bash
npm install
npm run dev -w @one/policy-console       # opens on http://localhost:5173
npm run build -w @one/policy-console     # a static site in apps/console/dist
npm test -w @one/policy-console
```

## On GitHub Pages
`.github/workflows/console-pages.yml` tests and builds the console on every push that touches it, and puts the built site on the `gh-pages` branch. GitHub Pages serves that branch (Settings, Pages, Deploy from a branch, `gh-pages`, root) at `https://work-deepti.github.io/policy-engine/`. The site is public, and shows the real company names.

## How it is put together
- `src/world.ts` builds what the console starts with: the company's shape, the facts, groups of people to count, and the first releases.
- `src/logic.ts` has no screen in it: a draft becomes an engine change through the same `toChange` an uploaded policy uses, and the impact is the engine asked twice.
- `src/store.ts` is the state and the maker and checker rules. `test/logic.test.ts` covers both.
- `src/ui.tsx` holds the console's own dropdown, date picker, switch and number field. `App.tsx`, `RuleBook.tsx`, `Change.tsx` and `Releases.tsx` are the screens; `console.css` is the Orbit styling.
- The engine is imported from `packages/policy/src`. `vite.config.ts` swaps `node:crypto` for `src/crypto.ts` in the browser.

## The company
`src/company.msil.ts` is the company the console opens with: the real business units, verticals, sites and levels, in the repo by the owner's decision (22 Dec 2026). No people are named, and the headcounts are made up. `src/company.example.ts` is a neutral stand-in that the tests use; a `src/company.local.ts`, which git ignores, wins over both.

## What is not real yet
No app is connected, so the app screens are previews of what each would say. The policy values are samples and the headcounts are made up. Releases are kept in the browser; the service already has the real workflow at `/v1/changes`.
