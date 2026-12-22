# Playground, alive: what shipped (Dec 22, 2026)

The record of the round planned in `plan.md`. Four packets: A (live typing and scrubbing), C (share and keep, feel instant) and B (your data) were built first, C and B in parallel; D integrated them, fixed what broke where they met, ran the gates and rebuilt `demo/dist`. Nothing is pushed or deployed. The contracts are in `demo/README.md` and the headers of `demo/src/js/*.js` and `demo/src/sw.js`; this file is history.

## What shipped, per move

1. Live as you type. Once Python is live the chart redraws 350 ms after the last keystroke with a cross-fade and no layout shift; a half-typed edit keeps the last good chart, shows "…" and shows its error and line after 1.2 s without an edit, or at once on Run.
2. Scrub the code. Numbers drag sideways (Shift 10x, Alt 0.1x, Escape restores), colour strings get a swatch that opens the native picker, the skill's palettes open a popover of swatch rows, True/False toggle; Alt+Up/Down and Alt+Enter do the same from the keyboard. Frames skip the checker; the release runs it once; one Ctrl+Z undoes a drag.
3. Your data. Drop a CSV anywhere, pick one with "+ csv", or paste one into the data tab. A mapper row appears only where a field has a choice; the your-data block at the top of skill.py is the mapping, in pandas; charts that cannot draw the file are dimmed and the page moves to the best fit; Reset returns the sample. Nothing is uploaded. Each entry's `roles:` in `demo/catalog.yaml` says what its template needs.
4. Share and keep. "link" copies a URL whose hash holds the chart, the edited code and, when it fits under 8,000 characters, the data; opening it restores the state without starting Python. A reload keeps each chart's edits (sessionStorage).
5. Feel instant. Python starts on intent (pointer resting on the code, or focus in it, desktop only); the Run button is the loader (a lamp bar and a seconds count); a service worker caches Pyodide and the page for return visits and offline; strip thumbnails cross-fade and arrow keys move along the strip.

## What D changed

- Integration fixes (app.js, owndata.js, share.js): a quiet run of a script not on view (plain.py beside skill.py) no longer touches `#run-state` (a failure left it at "running", a success after a failed first draw turned "error" into "ready"); typing while a newly opened chart loads is no longer kept under that chart's name; plain.py is drawn only while its tab is shown, so a chart opened under your data does not run a plain.py bound to fail; `Playground.selectEntry(id, { autoRun: false })`, `Playground.originals(id)` and `Playground.eager()` were added and owndata.js and share.js use them; a link or a reload that brings your file brings back its state (strip, mapper with the choices read from the code, Reset), marks only the your-data lines and dims the sample pre-render until Run (only while that chart is open); a link that brings sample data ends the file in use instead of leaving its mapper over the sample; several charts restored with one file share one table; a kept file from an earlier visit no longer replaces the file in use; session keep restores all of a chart's files or none, up to 2.3 M characters a file.
- Share link under your data: the data rides along when it fits; the confirmation says "copied, with your data" or "copied, code only", and the button's accessible name says the data goes in the link when it fits. A chart that cannot draw the file shows its sample, and its link says plain "copied".
- Big CSV in the editor: over 200,000 characters the data text is shown by the textarea itself, unhighlighted (`.code.raw`), and the gutter is rebuilt only when the line count changes.
- Copy and accents: the install line's "Skill at commit X. Build Y." became "Skill X, build Y." (two words of headroom); the "+ csv" button under your data turns brighter ink, not lamp (an opened link with your data showed six lamp accents; the mapper's file dot keeps the one for the file).
- Tests: the three specs run as one G5 (`playwright.config.mjs`), share.spec's second server moved from port 8815 to DEMO_PORT + 1, the two browser.spec tests that expected "edit"/"scrub" starts now assert the "intent" start the page really makes, and owndata.spec gained seven "together" tests (see Gates); share.spec's offline test now also draws a dropped file from the service worker's cache.

## Deviations from plan.md

- Warm start stayed about 6 s, not about 2 s. With Pyodide's files in the HTTP cache or the service worker, a return visit still spends its time starting Python and importing matplotlib, pandas and seaborn in WebAssembly; the download was never the cost. The service worker still earns its place offline.
- The Pyodide cache is named by Pyodide version only (`mpl-demo-py-314.0.8`), not by build, so a new build of the page keeps it; the page cache is per build (`mpl-demo-page-<build id>`).
- The your-data button is "+ csv": one visible word, the plus drawn in CSS, its name and title saying the rest.
- A dropped or picked file starts Python on phones too (`data-py-start="owndata"`): a file is a request to see it drawn. Intent and keystrokes still never start Python on phones.
- "Phones" for intent and keystrokes now includes touch-only screens of any width (`hover: none` and `pointer: coarse`), so a phone in landscape does not preload either; plan.md and Packet C only excluded narrow screens.
- The link embeds your own data when it fits (decided for this round: sharing the chart of your data is the point); a URL hash never reaches a server.
- The big-file editor shows the text in the textarea rather than as one plain span in the highlight layer (one plain span still cost a second 2 MB layout per keystroke).
- No test asserts an "edit" or "scrub" start any more: on desktop intent always comes first (focus precedes typing, the hand rests before a drag), and off desktop neither starts Python. The code paths remain as fallbacks.

## Gates (final `demo/dist`)

Build `b63d8ec-671ca1352a` (skill at commit b63d8ec; `skills/` untouched). Every gate passed on its first run on the final build; no test flaked, so no reruns.

- G1 skill tests (`pytest tests/`): 46 passed.
- G2 native parity under Pyodide's versions (`pytest demo/tests`, FutureWarning as error): 119 passed.
- G3 real Pyodide in Node (`node tests/headless.mjs`): PASS, 56 entry scripts, 14 presets and the error case.
- G4 static checks: 35 PASS, 1 SKIP (R1 check-dist rules, waiting on the Marlin recon answer, as before), 0 FAIL. The CSP is byte-identical to the plan's.
- G5 (`DEMO_PORT=8821 npx playwright test`): 50 passed in 6.4 min (browser.spec 11, owndata.spec 29, share.spec 10).
- `uv run demo/build.py --check`: byte-identical, 199 shipped files.
- axe at 1440 and 390, no serious or critical violations, in the default state, with the mapper, with the palette popover open and on an opened link (the link carrying your data); zero console errors in every state visited, and no sideways scroll at 390.
- Visible words in `<main>`: 70 static at 1440 and at 390; 68 live; 67 with your data; 68 on an opened link (limit: under 75).

Before D, the first combined G5 run (on a build of the then HEAD) failed one test (the scrub test expecting a "scrub" start, which saw "intent") and the rest of browser.spec did not run (9 tests); share.spec and owndata.spec passed.

## Measured timings

All on one machine (headless Chromium from Playwright 1.66, a local `python3 -m http.server`, Pyodide from jsDelivr), Dec 22, 2026; the start times are from the final G5 run.

- Cold start to live (Run pressed in a fresh browser context, Pyodide over the network): 5.9 s in share.spec's service-worker test; 8.0 s for browser.spec's first live start. First paint 65 ms.
- Warm start (reload, Run to live): 5.4 s from the HTTP cache alone, 5.4 s through the service worker, 5.4 s offline through the service worker (earlier runs the same day: 5.4 to 6.4 s). The Run button's loader recorded 5.0 s from start to live. A fresh worker from the HTTP cache (R7): 4.5 s.
- Your 1.95 MB CSV (47,560 rows of 8 columns), page static (CDN stalled) unless noted:

| | before D | after D |
|---|---|---|
| drop to mapped code (`OwnData.useText`) | 0.45 to 0.68 s | 0.47 to 0.61 s |
| open the data tab | 3.8 to 4.4 s | 0.77 to 0.87 s |
| one keystroke, key to next frame (median) | 3.6 to 3.75 s | 41 to 46 ms (39 ms live) |
| a 10-key burst then 3 s: main-thread blocking | 35.7 s | 0.17 s (0.16 s live) |

The keystroke cost after D is the textarea's own, and grows with line count: G5's big-file test (1.9 MB of 4 columns, about 95,000 lines) records 130 to 220 ms a key; a bare textarea of 64,000 lines costs about 70 ms an insert on its own. After a burst, one task of about 170 ms remains (re-parse, keep, live run). The before/after probe was a Playwright script in a scratch folder, not kept.

## Known rough edges

- A link whose data did not fit ("copied, code only") opened elsewhere carries code written for your columns over the sample data: Run errors (checked: `KeyError: 'country'` for gapminder.csv) until the visitor drops their file again. The confirmation says "code only" so the sender knows; G5 holds the error named.
- A downloaded `.py` under your data ends its your-data block with `df.to_csv("data.csv")`: run next to your file named data.csv, its first run rewrites that file with the mapped columns, and a second run then fails. Documented in demo/README.md; not changed.
- Session keep stores your file once per chart it was applied to; with a 1.9 MB file, sessionStorage held two charts (about 2 M characters each, checked) and the next two kept nothing (they get the file applied afresh when opened, so nothing breaks, but their code edits are not kept across a reload).
- A link opened while another file is already in use replaces it (the link is the newer ask; a link without data ends it); a kept text from an earlier visit does not.
- Typing in the moment a newly clicked chart's code is loading is lost (the new chart's code replaces it); it is no longer kept under the new chart's name.
- After a 2 MB file's last keystroke there is still one main-thread task of about 170 ms (owndata re-parses the text, share.js writes the keep, the live run posts the text to the worker).
- Scrubbing on touch screens is off by design (touch scrolls); phones use the chips and the keyboard.

## Screens

`screens/final-<state>-<width>.png` at 1440x900 and 390x844 (deviceScaleFactor 2): first-view, live-after-scrub, palette-popover, owndata-mapper, owndata-result, opened-link. The earlier per-packet screens are beside them.
