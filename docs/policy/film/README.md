# The film

A narrated film about the policy engine: why, how it was built, how the logic works, an assessment, and what could come next.

- `script.json` is the script: 8 chapters, 32 scenes, with what is on screen and what is said. **It waits for the owner's sign-off.** `local.json` (ignored by git) replaces scenes whose words shouldn't be in a public repo.
- `film.html`, `film.js`, `film.css` draw any moment of the film. Three scenes exist, for the preview: `question`, `example`, `change`.
- `say.py` records the narration and `render.mjs` draws the frames. Films and sound are not kept in the repo.

Every number in the script comes from this repo: 17 rules, 630 matched cases and 4 approaches (`docs/policy/PLAN.md`, `docs/decisions.md`), 5 formats and 38 cases (`FORMAT-OPTIONS.md`), 152 tests (`npm test`, 25 Dec 2026). The speed, more than 100,000 leave checks a second, was measured on 25 Dec 2026 on one cloud machine, inside the engine and without a network. Check them again before the full film.
