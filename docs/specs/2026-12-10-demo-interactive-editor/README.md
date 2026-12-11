# Demo: from a before/after wipe to a live code playground (Dec 10, 2026)

Tim's ask: the Pyodide demo rendered, but showed nothing worthwhile. Show the code, let visitors change it and re-run it, so the page shows off the skill. A Fable review (`fable-review.md`) set the plan; this pass built its "build first" list plus the pattern picker and downloads from its second pass.

## What was built

- Code editor beside the output (`src/editor.js`): a transparent `<textarea>` over a highlighted `<pre>`, line numbers, Tab indents, Escape then Tab leaves. No library, so the CSP stays `style-src 'self'`.
- Three files per pattern: `skill.py` (the template, verbatim plus `# demo:` lines), `plain.py` (matplotlib defaults), `data.csv`. All editable; Run on `data.csv` redraws the last script with the edited data.
- Four patterns: P1 ranked bars (FEMTO), P3 time series (global temperature), P5 lollipop (classifier AUC), P7 heatmap (penguin correlations). P6 and P9 read `.npz` files, which cannot ship in the text-only `dist/`.
- Checker panel shown on every run; skill vs. plain thumbnails with their issue counts.
- Presets in `catalog.yaml`: exact-count edits validated at build, rendered natively, their checker counts recorded in the manifest and compared live (G3 in Pyodide, G5 in the browser).
- Errors: `runtime.render()` returns `{ok: False, error: {type, message, line, traceback}}`; the page names the line, marks it, and dims the last good chart. A script with no figure says so.
- Watchdog: a run over 20 s terminates the worker and starts a fresh one (about 4 s from the HTTP cache on Marlin, R7).
- Downloads: PNG (the live render), SVG (re-rendered on request), a standalone script with imports and a PEP 723 header, and the data.

## Gates (all on Marlin)

- G1 `tests/test_patterns.py`: 15 passed; `skills/` unchanged.
- G2 `demo/tests` under Pyodide's pins: 18 passed.
- G3 `headless.mjs`: PASS, including every preset and an error case. Raster threshold moved from 3 % to 6 % of pixels differing, with 1-px size slack: P3's 146 thin bars reach 4.5 % and P5's plain chart rounds 1 px narrower in Pyodide. SVGs stay byte-identical.
- G4 static checks: PASS (og:image and check-dist rules still SKIP).
- G5 Playwright: 6 passed (desktop flow with edit, error, presets, data edit, all patterns, CSP probe; watchdog; phone; CDN failure; no-JS; axe).

## Open for Tim

- Wording of the headline, lede and "What you're looking at".
- Whether P5 should show prettified classifier names (the template reads `data.csv` directly, so that means editing the shipped data).
- Ship to tvhahn.com: not done; needs the site-side step and Tim's go-ahead.
