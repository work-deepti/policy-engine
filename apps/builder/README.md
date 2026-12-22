# Policy builder

A page for writing policy by hand: a board of levels against places, two people whose answers stay in view, and the rules as cards. It runs the real evaluator in the browser, so what it shows is what the service will answer (`test/builder.test.ts` compares the two for every cell, setting and day).

- `src/engine.ts` is what the page takes from `@one/policy`; `npm run build -w @one/policy-builder` bundles it to `page/engine.js`.
- `page/model.js` turns cards into dated rules and back into answers. No page code.
- `page/builder.js`, `builder.css`, `index.html`: the page, in the Orbit design system (Night, Indigo, Manrope over Inter; Marigold only in the logo dot).
- `page/scenario.js` is the company it opens with. It isn't in this public repository: copy `scenario.example.js` to it, or take it from the private "Policy builder" artifact.

To try it: build, copy the example, then `npx serve apps/builder/page` or any static server.

"Copy rules file" gives `_facts.json` and the rules with tests for the two people. Nothing goes live from the page: it isn't connected to `/v1/changes` yet.

## Policy upload

`upload/` is a second page: give it a policy document and it comes back as rules to confirm, each beside the sentence it came from, then shows what an app would say.

- `src/files.ts` gets the words out of PDF, Word, Excel, text and web pages in the browser; scans become pictures. Bundled to `upload/files.js`.
- `src/upload.ts` is the reader's checks and the engine, with msil's rules as the ones already live. Bundled to `upload/engine.js`.
- `upload/upload.js` is the page. Reading a new file uses Claude through `window.claude`, which exists only when the page is opened as an artifact; "Try the sample policy" works anywhere.
- `upload/company.js` is the company it opens with, and isn't public: copy `company.example.js`.

## Access preview

`access/` shows one employee's page in One App as five different people, with the reason for everything open or hidden, and access rules you can change.

- `access/access.js` turns the rules on the page into engine rules for `access.rights` and asks the real engine (`src/access.ts`, bundled to `access/engine.js`).
- `access/people.js` is the company it opens with, and isn't public: copy `people.example.js`.

## Policy engine console

`console/` is the whole story on one page: the rule book of every policy, a change to one of them, and the impact before it is released.

- `console/console.js` is the page: the views, its own dropdown and date picker (one floating layer, keyboard and screen-reader roles included), and the maker and checker roles.
- It uses the upload page's bundle (`console/engine.js` is a copy), so a change goes through the same `toChange` as an uploaded policy.
- `console/company.js` is the upload page's company plus made-up headcounts, and isn't public: copy `company.example.js`.
