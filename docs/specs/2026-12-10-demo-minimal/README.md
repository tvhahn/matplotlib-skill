# The minimal playground (Dec 10, 2026)

Tim's verdict on the 10x page (`docs/specs/2026-12-10-demo-10x/`): "It's way too busy. I want a much more minimalist. Way less text. But a very intuitive and quick way for people to see what it is. A playground for matplotlib." This folder records the redesign that answered it, on branch `demo/pyodide`. Screenshots are in `screens/`.

## What the page is now

Top to bottom, and nothing else: the blog header (unchanged); the intro (`#top`), an H1 "A playground for matplotlib." and one line, "Pick a chart, change the code, press Run. Every chart starts from my matplotlib skill for Claude Code." with a quiet "Get the skill" link to `#install`; the playground (`#playground`); the install band (`#install`); the blog footer (unchanged).

The playground is a strip of 14 thumbnail buttons, one per pattern group (the group's first entry, labelled Ranked bars, Columns, Time series, Violins, Lollipop, Boundary, Heatmap, Multiples, PR and ROC, Slope, Stacked, Bands, Confusion, Other charts), which scrolls sideways where it overflows; the selected one has the lamp outline. Beside it, a small dataset select with no visible label, shown only when the group has more than one dataset. Then the bench: the code block (skill.py, plain.py, data tabs; Reset; Run) on the left, the chart on the paper matte on the right. Under the code: a quiet run-state line and one row of preset chips after the word "Try". Under the chart, on one row: a "With the skill / Plain matplotlib" switch (hidden for an entry with no plain script), the checker badge ("✓ clean", or the non-zero counts such as "2 style · 3 warn"), and four mono download links (png, svg, py, the data file). The checker's issues are listed below that row only when there are any. Then a quiet mono line, "live · 83 ms" after a run and empty before. The loader is a small card (Loading Python, seconds, a bar) at the top right on a desktop and at the bottom on a phone. Phones and Save-Data get "Start Python · 30 MB" above the code.

The install band is one line, "Install the skill", two quiet links ("GitHub", "How it was built", the essay), the three shell commands in one code block with a Copy button, and one tiny mono line: "Runs in your browser. Nothing you type leaves the page. Skill at commit {short}. Build {id}."

## What was cut, and why

The hero's before/after pairs, the step ladder, the checker cases, the gallery and the story section are gone from the page. Each explained something; the brief asked for a page that shows instead of explains. The switch under the chart now carries the before/after (on the same data, live), and the checker badge carries the checker. The gallery became the strip.

Inside the playground: the eyebrow, H2 and intro; the "pg-about" paragraphs; the checker's explanatory note and its framed box; the two "versus" thumbnails (the switch replaces them); the presets' heading sentence and the preset hint line (the hint is now the chip's tooltip); the long timing sentence (its detail is now the tooltip of the timing line); the line counter and the Ctrl + Enter hint in the code strip (Run's tooltip says it); the loader's stage list and note; the Start button's note; the "Data: source (licence)" line (see below).

From the build: `MODULES` is now `entries, playground`. The evidence, steps, critic and gallery modules, their yaml files, their partials, `gallery.js`, `steps.js`, `steps.css`, `checker.css` and `gallery.css` stay in the source tree but neither run nor ship (`CSS_UNUSED`, `JS_UNUSED` in build.py), and the hero rules are gone from `sections.css`. The 43 per-entry gallery tiles no longer ship; entries whose SVG is too big now ship their 100-DPI PNG pre-render under `img/prerender/`. Nothing in the playground read `manifest.gallery` or `manifest.steps`; the only thing it needed from them, group names and short labels, now comes from `strip_labels` in catalog.yaml. app.js lost the `.vs` thumbnails, the step loader and the `[data-run]` link handler (no link on the page uses it any more).

## What stayed

All 43 catalog entries, selectable and live, the `.npz` ones included (their data tab is a read-only listing; the download is the real file). Every playground id the tests use (`#pg-pattern` with `data-group`, `#pg-entry`, `#tab-skill`, `#tab-before`, `#tab-data`, `#check-count`, `#issues`, `#timing`, `#live-chip`, `#run-state`, ...). Python starting at load on a desktop (the observer fires at once, since the playground is now at the top), the manifest still fetched after first paint, the Start button on phones and Save-Data, the 20 s watchdog, the CSP, the visually hidden `#status` live region (it now also announces each run's checker result, since the visible run-state line stays empty after a run), the blog theme (theme.css, base.css, header, footer untouched), og:image (now made from the first chart: the title over the inlet ground and the chart on the matte, 62 KB).

## New in the build and the tests

- Strip thumbnails: `buildlib/playground.py` fits each group lead's native PNG into 240x150 and ships a palette PNG under `img/thumbs/` (3 to 8 KB each, eager, in the first view).
- Data credit: each shipped script's header now names its data's source and licence (`# Data: ... (licence: ...)`), so the credit travels with the code and the download, and the page needs no attribution line. G2 checks every script.
- `#run-state[data-state]` (loading, ready, running, ok, error, restarted, failed): G5 reads the state, never the wording, so the copy can stay short.
- The bench is a two-row grid: row 1 the code block and the 4:3 matte (the same height), row 2 their footers. The chart image sits out of flow inside the matte, so a tall or wide chart is letterboxed and a list of checker issues never stretches the code.
- G4: total budget 6 MB (was 8); the first view now counts the chart and the 14 thumbnails; two new checks, "every shipped .js is a script of the page or fetched by app.js" and "every #id in a site.css selector is an element of the page".
- G5, rewritten for the page (9 tests): the desktop run (live at load, edit, error, reset, every preset, data edit, the switch, every entry through the strip and the select, the `.npz` data tab and download, CSP and the worker probe); the watchdog; the phone Start button; CDN failure; a static layout test (the strip selects all 14 groups, the select shows only for groups with more than one entry, the switch works before Python and is hidden for entries without a plain script, copy to clipboard, the word count, and the 1440x900 geometry for the first entry, the tallest and the widest); the word count after Python is live; no JavaScript; axe at 1440 (live, with the issues list on screen) and at 390x844 with the phone geometry and no sideways scroll.
- `demo/tests/screens.mjs`: the eight review screenshots (1440x900 and 390x844; viewport and full page; static with the CDN stalled, and live). Not a gate.

## The word count rule

G5 counts the words a visitor sees in `<main>`, between the blog's header and footer (both unchanged blog chrome). A word holds a letter; bare numbers are not words. Not counted: code (the editor and the install commands), the dataset `<option>`s, the strip's thumbnail labels, the preset chips (option labels too) and visually hidden text. The limit is under 70. Measured: 68 at 1440 before Python, 68 live, 69 at 390 (the Start button adds three). With the header's 7 words it would be 75: the brief's own required copy (intro, switch labels, tabs, downloads, install band, the tiny line) is about 66 words, so counting the header could not get under 70 without cutting copy the brief asked for.

## Shipped size

5.57 MB (5,570,114 bytes, 5.31 MiB, 175 files), from 8.05 MB (7.68 MiB). Of it: pre-renders 3.35 MB, seaborn's wheel bundle 1.09 MB, data 0.52 MB, Python scripts 0.17 MB, fonts 0.10 MB, strip thumbnails 0.09 MB. First view 328 KB (page, CSS, scripts, fonts, the chart and the thumbnails).

## Gate results (build b63d8ec-b85823b0a5)

- Build: `uv run demo/build.py` then `--check`: byte-identical, 175 shipped files.
- G1 `pytest tests/`: 46 passed; `skills/` unchanged (pinned commit b63d8ec).
- G2 `pytest demo/tests` under Python 3.14 with Pyodide's versions, `-W error::FutureWarning`: 162 passed (the step-ladder and checker-case tests went with their sections; a data-credit test per entry came in).
- G3 `node tests/headless.mjs`: G3 PASS (every entry and variant, every preset, the error case).
- G4 `static_checks.py`: G4 PASS (one SKIP, the R1 check-dist rules, unchanged).
- G5 `DEMO_PORT=8791 npx playwright test`: 9 passed; axe: no violations at 1440 live or at 390. Cold start to live 5.4 s on marlin, worker restart from cache 4.2 s, watchdog recovery 24.4 s.

## Open points for Tim

- The data credit moved from the page into each script's header. Several datasets are CC-BY; if a visible credit is wanted on the page, it is one quiet line under the chart.
- Strip labels are mine (catalog.yaml `strip_labels`); "Boundary", "Multiples" and "Other charts" are the ones I am least sure of.
- At 1440 the strip shows about 10 of 14 thumbnails beside the dataset select; the rest scroll sideways behind a fade.
- The word limit counts `<main>` only (see above).
- The 10x sections' modules, partials, CSS and JS are still in `demo/` as source. Deleting them is a separate, easy commit if the cut is final.

## Follow-up, same day: Python on demand, licence lines out

Tim asked what Pyodide adds and whether it is worth it. Answer given: it is what makes Run, edits, "Try" and the live checker work, but most visitors only look, so it should not download for everyone. Changes: Python (about 30 MB on a first visit) now starts only on the first Run or "Try" click, or on the first keystroke in the editor on desktop; on phones, Save-Data and reduced-data typing alone does not start it. The "Start Python" button is gone; the status line under the code reads "Run loads Python · 30 MB" until then. Picking a chart and the skill/plain switch never load Python. Tim also asked for the data licence lines to go (the disclaimers are on GitHub): the `# Data: ... (licence: ...)` header line is removed from every shipped script, with its G2 test. This supersedes the "Data credit" notes above. Gates on build `b63d8ec-2cd755746e`: G2 119 passed, G3 PASS, G4 PASS, G5 10 passed, `--check` byte-identical.
