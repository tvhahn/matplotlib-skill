# Playground on skill v3: what shipped

The record of the rebuild planned in `plan.md`, packet by packet. The contracts are in `demo/README.md` (section "Plate entries") and the headers of `demo/buildlib/plates.py`, `demo/src/runtime.py`, `demo/src/js/app.js`, `demo/src/js/worker.js` and `demo/src/sw.js`; this file is history. Nothing is pushed or deployed.

## Foundation (Packet A)

Source: skill v3 at 3d1e827 (merged into `demo/pyodide` as 1766f10, on top of bc28f2e): 29 plates, two more than the plan's 27 (relief-before-after and ship-tracks, both .npz and scipy). They needed no page change: plates are discovered from the tree.

### What was built

- **Every plate is an entry.** `buildlib/plates.py` discovers `skills/matplotlib/atlas/*.py` at build time, reads the docstring as `scripts/build_atlas.py` does (form, claim, use when, avoid when, technique, adapt) and gives each entry `kind: "plate"`, a strip label (the form name shortened, or `plates.<slug>.strip`) and the manifest fields listed in `demo/README.md`. Plates come first in the manifest and the strip; the page opens on climate-poster (`catalog.yaml first_entry`).
- **Run as written.** The editor holds the plate file byte for byte (asserted by the build, G2, G3 and G5). `runtime.render_plate` runs it as `__main__` with `__file__` in a mirror of the repo (`/repo` in the browser), returns the PNG the script saved (its own size, dpi and ground), skips the PDF save (by patching `Figure.savefig` for the run) and keeps the structured error path. Edited code that saves no PNG but leaves a figure open shows that figure.
- **Data.** Read from each plate's source (paths from `ROOT`, names bound to them, f-strings as globs) and checked by running the plate natively in a mirror holding only those files under an audit hook. Shipped once under `data/raw/...` (or where identical bytes already ship), listed per entry, fetched only when the plate draws or its data tab opens. The data tab: the plate's main file when it is text and at most 300 KB (editable; an edit is written over the file before the next draw), a read-only listing for .npz, hidden otherwise.
- **Fonts.** The skill's eleven TTFs and two OFL licences ship under `fonts/skill/`; the worker fetches them while Pyodide loads and writes them into `/repo/skills/matplotlib/fonts` before the warm-up. The service worker precaches them.
- **scipy** loads on demand from the Pyodide CDN before the first draw of a plate that imports it (four plates), in its own call with a 180 s timeout.
- **Live policy** per plate from its draw time in headless Chromium (`demo/tests/plate_times.mjs`): "type" (16 plates), "pause" (9: redraw 1.2 s after the last key, without the checker), "run" (4: phase-field, relief-map, relief-before-after, ship-tracks; only Run or a preset draws them; an edit waiting for Run lights the Run border). Watchdogs 20 s, 30 s, and 90 to 180 s for "run".
- **Static first view.** The skill's own `atlas/<slug>.jpg` is the static picture; strip thumbnails are 176x112 JPEGs made from it. The first 14 thumbnails load with the page, the rest lazily.
- **Checker.** Plates are held to the free look, as `proof.py` is by default: inspected just before the first PNG save (as `check_figure.py` does), STYLE findings and the classic dimgrey rule dropped. Patterns keep the classic look. The WARNs the atlas ships with are shown and counted (10 of 29 plates have some).
- **What v3 broke in the build, fixed.** The palette list now comes from the `# maps:` line of the Colour section of the rewritten `style-reference.md` (Blues_d, rocket, RdBu_r, inferno). scipy 1.18.0 and Pillow 12.2.0 are pinned in the build and G2 from Pyodide 314.0.8's `pyodide-lock.json`.
- **Copy** (asked by the coordinator with the 3d1e827 merge): the install band carries the README's commands (the agents' folder and Claude Code's), and the line under the title says "for coding agents" (same word count).

### Per plate

Draw times are headless Chromium (Playwright 1.66) on marlin, Dec 22, 2026: "checked" is a warm Run (render, checker, transfer), "fast" a warm draw without the checker (a "pause" redraw or a scrub frame), "first" the first draw after opening (data fetched; for the first scipy plate, scipy fetched from jsDelivr and loaded: phase-field's first draw is 35.6 s against 31.9 s warm). In G5, ship-tracks' Run in a fresh page, scipy included, took 13.4 to 15.0 s against 7.1 s warm. PNG is the script's own. Checker counts are the free look; native (pinned versions) and Pyodide (G3) give the same findings, message for message, for every plate, and so does `check_figure.py --json` run on the plate in the repo and filtered the same way.

| plate | live | watchdog | draw, Chromium (checked / fast / first) | PNG (px, KB) | data (files, KB) | data tab | svg | checker native = Pyodide |
|---|---|---|---|---|---|---|---|---|
| alluvial | pause | 30 s | 1.9 / 0.9 / 2.0 s | 1800x1410, 325 | 1, 55 | edit | yes | clean, yes |
| arc-histogram | type | 20 s | 0.4 / 0.3 / 0.4 s | 1350x1500, 347 | 1, 91 | edit | yes | clean, yes |
| beeswarm | type | 20 s | 0.7 / 0.5 / 0.7 s | 1800x1350, 835 | 1, 216 | edit | yes | clean, yes |
| birth-wheel | type | 20 s | 0.7 / 0.6 / 0.7 s | 1785x1935, 1462 | 1, 150 | edit | yes | clean, yes |
| bump | type | 20 s | 0.4 / 0.3 / 0.6 s | 1380x1440, 284 | 1, 47 | edit | yes | clean, yes |
| calendar-tiles | type | 20 s | 0.4 / 0.3 / 0.4 s | 1592x1476, 343 | 1, 47 | edit | yes | clean, yes |
| climate-poster | type | 20 s | 0.7 / 0.2 / 0.7 s | 1260x1680, 154 | 1, 21 | edit | yes | clean, yes |
| connected-path | type | 20 s | 0.7 / 0.2 / 0.7 s | 1620x1350, 246 | 1, 7 | edit | yes | clean, yes |
| cycle-plot | type | 20 s | 0.8 / 0.4 / 0.8 s | 1800x1260, 335 | 1, 1 | edit | yes | 1 warn, yes |
| daylight-carpet | pause | 30 s | 2.2 / 1.7 / 2.2 s | 2175x1560, 959 | 0, 0 | none | yes | 2 warn, yes |
| elegant-scatter | type | 20 s | 0.4 / 0.3 / 0.4 s | 1260x1410, 414 | 1, 28 | edit | yes | 3 warn, yes |
| forest | type | 20 s | 0.9 / 0.3 / 0.9 s | 1830x1380, 332 | 1, 0.7 | edit | yes | 3 warn, yes |
| horizon | pause | 30 s | 1.9 / 1.0 / 2.0 s | 1500x2280, 883 | 1, 254 | edit | no | 1 warn, yes |
| marimekko | type | 20 s | 0.7 / 0.3 / 0.6 s | 2100x1350, 223 | 1, 13 | edit | yes | clean, yes |
| paper-composite | pause | 30 s | 1.1 / 0.7 / 1.2 s | 2161x1429, 365 | 4, 3478 | listing | yes | 1 warn, yes |
| phase-field | run | 180 s | 31.9 / 29.4 / 35.6 s | 2250x966, 1387 | 0, 0 | none | no | 1 warn, yes |
| pulsar-ridges | type | 20 s | 0.8 / 0.6 / 0.9 s | 1200x1710, 718 | 1, 127 | edit | yes | clean, yes |
| quake-globe | pause | 30 s | 1.9 / 1.4 / 1.9 s | 2100x1440, 810 | 2, 1165 | none | no | 10 warn, yes |
| raincloud | type | 20 s | 0.4 / 0.3 / 0.4 s | 1500x1590, 239 | 1, 16 | edit | yes | clean, yes |
| relief-before-after | run | 120 s | 15.9 / 14.7 / 15.5 s | 2400x1617, 2414 | 1, 622 | listing | no | clean, yes |
| relief-map | run | 120 s | 15.0 / 13.3 / 14.9 s | 1950x1936, 2935 | 2, 407 | listing | no | clean, yes |
| ridgeline | type | 20 s | 0.7 / 0.4 / 0.7 s | 1200x1560, 423 | 1, 154 | edit | yes | clean, yes |
| ship-tracks | run | 90 s | 7.1 / 5.9 / 8.1 s | 2700x1313, 4077 | 1, 667 | listing | no | clean, yes |
| spark-table | pause | 30 s | 1.7 / 0.5 / 1.7 s | 1590x2242, 389 | 1, 43 | edit | yes | 1 warn, yes |
| spotlight-stack | type | 20 s | 0.4 / 0.3 / 0.4 s | 1800x1140, 303 | 1, 2 | edit | yes | clean, yes |
| state-tiles | pause | 30 s | 2.0 / 1.3 / 2.0 s | 1950x1710, 547 | 1, 125 | edit | yes | clean, yes |
| streamgraph | pause | 30 s | 1.1 / 1.1 / 1.0 s | 2100x1350, 444 | 1, 34 | edit | yes | clean, yes |
| unit-chart | type | 20 s | 0.7 / 0.5 / 0.5 s | 1800x1297, 200 | 1, 55 | edit | yes | clean, yes |
| winter-sky | pause | 30 s | 5.7 / 4.0 / 5.0 s | 2250x1710, 900 | 3, 291 | edit | no | 1 warn, yes |

In Pyodide under Node (G3) the scipy plates are slower than in Chromium: phase-field 54 s, relief-before-after 27 s, relief-map 24 s, ship-tracks 15 s; G3's raster rule holds for all 29 at the default threshold (mean difference at most 0.18 of 255, at most 1.1 % of pixels), with the same font files natively and in Pyodide (Source Sans or Serif in every plate; paper-composite asks for Arial, Liberation Sans, then Source Sans 3, and draws with Source Sans 3 in both).

### Starts

Headless Chromium, a local server, Pyodide from jsDelivr, measured back to back at the same hour (the machine was busier than earlier in the day): cold start to live 9.4 s with plates (climate-poster drawn), 8.9 s for the build before plates (P1 and its plain.py drawn); warm (reload, HTTP cache) 9.4 s and 8.9 s. Stages with plates: runtime 1.7 s, packages 1.0 s, seaborn 0.07 s, code and imports 4.7 s, fonts 0.1 s (writing the TTFs and the warm-up; their fetch overlaps Pyodide's). Earlier the same day, quieter: 6.3 s cold with P1 first. Fonts at the start against fonts with the first plate: the first draw is a plate (the page opens on one), so loading them at the first plate would only move their 3.5 MB fetch from under Pyodide's 30 MB download to in front of the first draw; on the local server both cost under 0.2 s, so the choice rests on that overlap, not on a measured network difference.

### Budgets, before and after

| | before plates | after |
|---|---|---|
| first view | 460 KB (P1's SVG, 14 pattern thumbnails) | 574 KB (climate-poster.jpg 187 KB, 14 plate thumbnails of 2 to 7 KB); budget 600 KB, unchanged |
| total shipped | 5.7 MB, 199 files | 21.4 MB, 327 files; budget 6 MB raised to 24 MB |
| per plate, lazy (picture and data) | | at most 1.5 MB; paper-composite 3.5 MB (budget 4 MB) |
| data file | 200 KB | 200 KB for pattern data; 1.7 MB for plate data |
| fonts (shared, with Python) | | 3.4 MB of TTFs |

### Gates (final `demo/dist`)

Build `24d5cf8-1ff790e452` (skill at 24d5cf8, the last commit under `skills/`; `skills/` and `data/` untouched, `git diff origin/skill/v3 -- skills/ data/` empty).

- G1 skill tests (`pytest tests/`, with scipy and pillow): 107 passed.
- G2 native parity under Pyodide's versions (`pytest demo/tests`, FutureWarning as error, scipy 1.18.0 and Pillow 12.2.0 added): 212 passed (119 before; the new ones: every plate is an entry, plates first, each plate's script byte for byte, its data files, its native render equal to the manifest, the error path, the PDF skip, the free-look filter, the data-path reader and the palettes).
- G3 real Pyodide in Node: PASS, 56 pattern scripts, 14 presets, 29 plates, the error case. Every plate: script byte for byte, findings equal to native message for message, PNG size equal, same font files, raster rule at the default threshold (worst plate: mean 0.18 of 255, 1.1 % of pixels), and for the 22 with the SVG download an SVG within 2 % of the native size. scipy loads in 1.4 to 2.2 s from the npm package's local wheels.
- G4 static checks: 38 PASS, 1 SKIP (R1 check-dist rules, waiting on the Marlin recon answer, as before), 0 FAIL. The CSP is byte-identical.
- G5 (`DEMO_PORT=8831 npx playwright test`): 51 passed in 11.9 min on the final build (browser.spec 12, owndata.spec 29, share.spec 10). The plate test covers the default plate live and byte for byte, a data edit reaching its run, the plate download, a "pause" plate, ship-tracks waiting for Run and drawing with scipy (14.5 s in a fresh page), and a Run pressed while Python loads drawing a "run" plate. On the way: share.spec's "data rides along" test failed one run in four (its wait for an opened entry read `Playground.text()`, which gives the editor's text while the entry loads, and app.js loaded an entry's texts twice when asked twice at once; both fixed in 5c079f1, then 24 of 24 repeats passed), and Playwright's `fill` of the 1,765-line CSV took 231 s (a direct input event costs 92 ms in the page), so the test sets the text as a paste does.
- `uv run demo/build.py --check`: byte-identical, 327 shipped files.
- Visible words in `<main>` (G5): 63 static at 1440, 61 live, 63 at 390 (70 before, with P1 and its switch on the bench); limit under 75.
- Screens at 1440 (static, live, a "run" plate before Run, winter-sky live) and 390 (static, live) were looked at; no console errors. `demo/tests/screens.mjs` is stale (it waits for a live start without pressing Run) and was not fixed.

### Deviations

- Data files are found by reading the source and confirmed by an audit hook on a native run (the plan said reading the source): winter-sky builds its paths from a name (`DATA / "..."`) and paper-composite from an f-string, and the hook makes a miss fail the build.
- The native build cuts matplotlib's font list to the fonts matplotlib ships, as Pyodide has them. Without it paper-composite drew with the machine's Arial natively and Source Sans 3 in the browser.
- The native mirror path stays the same for every plate in a process. Plates register the skill's fonts on every run; with a fresh temporary folder per plate, the next plate found fonts from a deleted folder, matplotlib rebuilt its font list and the plate fell back to DejaVu (with different checker findings). In the browser `/repo` never moves.
- matplotlib's font list is deduplicated after every plate run (`runtime.dedupe_fonts`): `addfont` appends without checking, and the plates add the eleven fonts on every run. Measured in Pyodide, 150 runs of climate-poster: without it the list grew from 61 to 1,700 entries and a draw from 338 to 483 ms; with it the list stays at 50 and the draw at about 350 ms.
- A Run pressed while Python loads (after the code's focus started it) now draws a "run" plate at the live start; it was held, because the live start only looked at who started Python.
- Live policies: four "run" plates, not two (relief-before-after and ship-tracks are new and import scipy).
- The palette popover lost `Greys_r` (no longer named in the style reference); P11's `"Greys_r"` gets no palette chip.
- The pattern tests in G5 open the pattern hero from the strip first, since the page now opens on a plate.
- The install band and the line under the title follow the v3 README (coordinator's request with the 3d1e827 merge); the plan had copy in Packet B.

### Open problems

- An in-flight draw cannot be cancelled: opening another chart while phase-field draws (30 s or more) waits for it. Terminating the worker would cost a Python restart.
- SVG for plates is offered for 22 of 29: not for the four "run" plates (a second long draw) and not where the native SVG is over 4 MB (horizon 20 MB, quake-globe 13 MB, winter-sky 4.8 MB, and the "run" ones). The SVG download draws the plate a second time.
- Browser parity beyond G5's three plates: `plate_times.mjs` drew all 29 in Chromium with checker counts equal to native and no console errors (`demo/.cache/plate-times.json`, not a gate).
- A paste into a plate's data tab with a new header becomes "your data" (owndata.js), which plates cannot draw, so the page moves to a pattern; a paste or edit that keeps the header stays the plate's data. Not tested with a real clipboard paste.
- winter-sky draws in 5.7 s, redraws on a pause and on opening, with a 30 s watchdog: a thin margin on a slow device.
- The first view is 574 of 600 KB: 26 KB left for the next packets.
- `Playground.text("data")` is null for a plate until its data loads (the tab, a draw, or `Playground.originals(id)`); later packets that read a plate's data must load it first.
- The intro still says "change the code, press Run" and the strip is one row of 43 thumbnails; the Atlas/Everyday switch is Packet B's.
- The plates have no presets yet (Packet C), and no proof control.
- Warm start is no faster than cold, as before plates: the time is Python starting and importing, not downloading.
