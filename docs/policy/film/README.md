# The film

A narrated film about the policy engine: why, how it was built, how the logic works, an assessment, and what could come next.

- `script.json` is the script: 8 chapters, 32 scenes, with what is on screen and what is said. The owner signed it off on 25 Dec 2026. `local.json` (ignored by git) replaces scenes whose words shouldn't be in a public repo.
- `scenes.js` holds every scene; `film.js` and `film.css` are what they share. `film.html` can show any moment of the film.
- `say.py` records the narration, with the few words whose sound had to be corrected. `render.mjs` draws the scenes one by one (`film`), pictures of them to check (`stills`), and puts the film together (`join`). To change one scene, record and draw only that scene, then join again. If its length changes, draw the later scenes again too, because of the progress bar.
- The real screens in the film are pictures of the console, the upload page and the access preview, in the work folder. Films, sound and pictures are not kept in the repo.

Every number in the script comes from this repo: 17 rules, 630 matched cases and 4 approaches (`docs/policy/PLAN.md`, `docs/decisions.md`), 5 formats and 38 cases (`FORMAT-OPTIONS.md`), 152 tests (`npm test`, 25 Dec 2026). The speed, more than 100,000 leave checks a second, was measured on 25 Dec 2026 on one cloud machine, inside the engine and without a network.
