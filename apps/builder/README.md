# Policy builder

A page for writing policy by hand: a board of levels against places, two people whose answers stay in view, and the rules as cards. It runs the real evaluator in the browser, so what it shows is what the service will answer (`test/builder.test.ts` compares the two for every cell, setting and day).

- `src/engine.ts` is what the page takes from `@one/policy`; `npm run build -w @one/policy-builder` bundles it to `page/engine.js`.
- `page/model.js` turns cards into dated rules and back into answers. No page code.
- `page/builder.js`, `builder.css`, `index.html`: the page, in the Orbit design system (Night, Indigo, Manrope over Inter; Marigold only in the logo dot).
- `page/scenario.js` is the company it opens with. It isn't in this public repository: copy `scenario.example.js` to it, or take it from the private "Policy builder" artifact.

To try it: build, copy the example, then `npx serve apps/builder/page` or any static server.

"Copy rules file" gives `_facts.json` and the rules with tests for the two people. Nothing goes live from the page: it isn't connected to `/v1/changes` yet.
