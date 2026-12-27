# Playground on skill v3: what shipped

The record of the rebuild planned in `plan.md`, packet by packet. The contracts are in `demo/README.md` (sections "Plate entries" and "The bench") and the headers of `demo/buildlib/plates.py`, `demo/src/runtime.py`, `demo/src/js/app.js`, `demo/src/js/worker.js` and `demo/src/sw.js`; this file is history. Nothing is pushed or deployed.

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

As the Foundation left them; Packets B to D closed the cancel, `screens.mjs`, first-view headroom, intro, shelf, presets and proof items (see Integration below).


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

## The bench (Packet B, 156cfd7)

- **Shelves.** A two-word radio switch, Atlas (default) and Everyday, splits the strip: the 29 plates on one shelf, the 14 pattern groups on the other, shown by CSS so the strip works without JS. A shelf remembers its last open chart; a link, a kept session or your CSV that opens a chart on the other shelf moves the shelf with it, which glows once.
- **Plate-aware panel.** The panel takes the figure's own ground (`ground` per plate, read from the plate's jpg by `plates.ground_of`; a live draw is sampled the same way), holds one box so a tall or wide page never moves the code, and names the form under it. The strip's ends fade and get arrows on pointer screens.
- **Full-size view.** A modal on the figure's ground: fit, or the picture at its own pixels around the clicked point; drag or scroll pans.
- **Draw progress.** A lamp line along the panel's foot for draws of 1.5 s or more; a "run" plate counts seconds in Run's label and shows its expected time beside Run.
- **Phone order.** One column under 900 px: chart, its row, code, the code's foot.
- **Copy.** The install band and the line under the title follow the v3 README (done in Packet A at the coordinator's request).

## Try and proof (Packet C, 1f0f45c and 968edfe)

- **66 plate presets**, two or three per plate, each an exact-count edit applied, rendered natively and checked by the build; a chip on a "run" plate draws it as Run does.
- **Scrubbing on plates**: a queued checked run stays checked when a typing run replaces it; the colour picker keeps an 8-digit hex's alpha.
- **Proof.** A `proof` control runs the skill's own `scripts/proof.py` (shipped byte for byte) in the worker on the figure the last draw kept, and shows the sheet with the list of printed numbers, saved size, smallest text and the checker lines. Pillow comes with matplotlib in Pyodide, so it costs no extra download; a sheet takes 0.7 to 1 s. The dialog's styles go in through the CSSOM (no injected `<style>`).

B and C were written in parallel in one tree and committed without being built or tested together; Packet D did that.

## Integration (Packet D)

### What changed, by the items of the brief

1. **A pause plate's test read the old picture.** It was a real ordering bug, not the test: a run set `window.__demo.last` and emitted "result" while `setImage` still waited for the ghost of the old picture to decode, so anything that heard of a result found the old `src` in `#out-img` (the full-size view and the ground sampler follow the `src` itself, so they were unaffected). `setImage` now resolves once `#out-img` holds the new `src`; the fade finishes on its own; `runOnce` awaits the swap before it announces. The test is unchanged and passes. (65154e3)
2. **First view 599 to 548 KB** (budget 600). The build ships site.css without comments (64 to 51 KB) and the tagged scripts without whole-line `//` comments (each opens with a line naming its commented source; the build fails if a literal spans lines): app.js 52 to 40 KB, owndata.js 52 to 42 KB, share.js 23 to 18 KB, scrub.js 22 to 17 KB, atlas.js 16 to 13 KB, editor.js 15 to 13 KB; 58 KB less in all, with this packet's own additions on top. Not done: the dead selectors of the 10x page in theme.css and base.css (about 3.5 KB, used only by unshipped partials) stay: the target was met without them, and they sit in rules the 10x page's partials still use as source; index.html (37 KB, mostly the plate's code and the strip markup) and the thumbnails (14 x 2 to 4 KB) are unchanged; atlas.js was not split, since the part that could wait (the full view, 3.6 KB without comments) is not worth a second request. (310d388)
3. **Presets true as printed.** state-tiles "Fossil fuels in colour" rewrites the key ("Coal is brown, oil orange, gas red"); relief-before-after "Without the orange" names its one ramp in the key; spotlight-stack "Spotlight from 2015" retitles to "22% ... in nine years" (coal was 22.4% in 2015, 29.7% in 2014, 0.67% in 2024), moves the start note to "down from 30% in 2014" and shrinks the Coal label to fit its layer; paper-composite "Cut-off at 0.1" became "Cut-off at 0.15", where both titles in panels d and e still hold (at 0.1 "MSE gains most" holds under one reading and not the other). Every render was looked at and its printed numbers recomputed from the data; every plate keeps two or three presets. (c5f0b15)
4. **A long draw can be stopped.** While a "run" plate draws, opening another chart or pressing Run (which reads "■ 12 s" and is named "Stop, ■ 12 s"; a press in the draw's first 600 ms is ignored, so a double click is not a Stop) terminates the worker and starts a fresh one. Checked by hand once: the first-visit path (phase-field opened statically, Run starts Python and its draw, then another plate is opened) ends live on the new plate with no error. The queue is dropped, the old worker can post nothing, the fresh worker's Pyodide, fonts and scipy come from the service worker's caches (G5 asserts every one of those responses came from it), the open chart is drawn as opening it would, and a Stop leaves the chart as it was (`stopped`). The fresh worker keeps no figure, so a proof of a chart drawn before redraws it first. Restart after leaving phase-field: 10.7 s to the next plate drawn live. (4edff6d)
5. **Honest progress.** The draw bar reaches 80 % at the expected time and keeps moving, ever slower (1 - 0.2 est/t), for as long as the draw runs; the seconds keep counting. (4edff6d)
6. **Phone code strip.** At 390 px a plate's two file tabs did not fit beside Reset and Run, so the data tab ran under the fade as "CLIMATE-PO". Under 600 px the data tab shows its extension only (".CSV"); the stem is visually hidden, so its name and title stay the whole file name. (cec7b78)
7. **screens.mjs** now presses Run and shoots each review state at 1440 and 390, deviceScaleFactor 2. (801650a)
8. **Build cache.** Native renders of the 29 plates and 66 presets are cached in `demo/.cache/renders/` by a sha256 of everything that decides them; `--check` implies the new `--no-cache`, so it still compares against renders made in that run. Build 5 min 29 s cold, 37 s warm; `--check` 5 min 56 s. og.png now has its own look instead of the last render's leftovers (a cached build skips those renders). (b4fb96b)
9. **Crossings**, each now a G5 test: a link to an edited plate with a preset applied, and to a run plate, opens on Atlas with the code and Run draws it (it failed once in the test itself: the clipboard still held the first link; the test now clears it); session keep holds a 260 KB data tab (horizon) and the code across a reload; your CSV dropped on Atlas moves to Everyday and dims the plates; proof on a pattern's plain.py (Packet C's test) and after a preset (the preset's own figure, no redraw); the proof and full-size dialogs never open together (each now declines while the other is open, 0cb628c); the full view after a live draw shows the live PNG at its own pixels; reduced motion (no cross-fade, no shelf glow); a keyboard-only pass from the shelves through the strip, editor, Run, proof and full size. **Offline** was broken for a first visit: the first Python worker starts before the service worker exists, so its fetches passed it by and even the opening plate could not draw offline, nor scipy load. The page now posts what each plate draw used and the service worker caches what it lacks; a plate drawn on a first visit draws offline, scipy too. A plate never opened online fails offline quietly: its picture is hidden rather than shown broken, and the run line says its files are not on the device yet. Decided against precaching the plates: the 29 pictures and their data are 12.9 MB (4.7 and 8.3). (17ab84d)
10. **Every chart live.** G5 draws all 29 plates and the first entry of all 14 pattern groups in Chromium: counts equal the manifest's native counts, no console error, a picture whose pixels vary (luminance spread 10.9 to 86.5 of 255). Draw walls under load: phase-field 57.8 s, relief-before-after 26.1 s, relief-map 25.8 s, ship-tracks 11.6 s, winter-sky 6.3 s, every other plate under 4 s, every pattern under 1.6 s.
11. **Install.** The page's install band carries the README's two install commands byte for byte (the agents' folder and Claude Code's), and "Get the skill" goes to it; the README's plugin route is not on the page (one band, few words).

Found on the way and fixed: axe reported a serious label-content-name mismatch on Run while Python loaded (its aria-label "Run: loading Python" hid "▶ 7 s"), and the same would have held for Stop; a visually hidden prefix now carries the state (f98ec47). On a pattern's plain.py the checker count shrank to a 6 px dot and its words ran over the downloads: the edited dot's `.dirty` rule also matched `.count.dirty` (from an earlier round); the dot's rules now name the strip (de56223).

### Deviations from plan.md

- **The word limit with a dialog open is counted on the dialog alone** (without the proof's quoted lists), not on all of `<main>`: under the plain rule full size is 80 words at 1440 and proof 152 at both widths, over the limit of 75. See Gates.
- Plates got two or three presets each (66), not "one or two"; the build caps them at three.
- The proof sheet is in, built in the browser: Pillow comes with matplotlib in Pyodide, so the plan's fallback (leave it out) was not needed.
- The first-view budget stays 600 KB; the headroom came from shipping CSS and the tagged scripts without comments, not from trimming the first screen.
- The build caches native plate renders (not in the plan), with `--check` uncached.
- A long draw can be stopped (not in the plan; it was the Foundation's open problem).

### Gates (final `demo/dist`, build `24d5cf8-c177b34e48`)

- G1 skill tests: 107 passed (3 min 7 s).
- G2 native parity under Pyodide's versions: 274 passed (8 min 40 s), its byte-identical rebuild included.
- G3 real Pyodide in Node: PASS (7 min 8 s): 56 pattern scripts, 29 plates, 71 presets (14 pattern, 57 plate), the proof sheet (1500x1608 px, 14 numbers, 0.7 s) and the error case. G3 skips the 9 presets of the four "run" plates: they are drawn natively by the build (no checker ERROR) and only ship-tracks' is drawn in the browser (G5), so relief-before-after's reworked "Without the orange" has never been drawn in Pyodide.
- G4 static checks: 38 PASS, 1 SKIP (R1 check-dist rules, as before), 0 FAIL; CSP byte-identical; first view 548 KB; total 21,984 KB in 331 files.
- G5 (`DEMO_PORT=8851 npx playwright test`, browser, share, owndata and plates specs): 69 tests. There was no full run with all 69 passing. On build fb9dd5f3f5: 68 passed, 1 failed (21.8 min); the failure was the new long-draw test's own expectation (after a Stop, Run's name is "▶ Run 15 s", the expected time included; it asked for "▶ Run"). The double-click guard (3a50d3b) then made build c177b34e48, where the full run again gave 68 passed and 1 failed (23.4 min): the same test pressed Stop within 600 ms of the draw, which the guard now ignores. With the test corrected (it now checks that such an early press does nothing, then presses Stop after a second), the test passed 3 of 3 runs on the final build (restart 9.8, 10.6, 10.4 s). Earlier in this packet two new tests failed on test races and were fixed in the tests: the link test read a clipboard that still held the previous link, and the session test expected a chart that Reset had forgotten.
- `uv run demo/build.py --check`: byte-identical, 331 shipped files (about 6 min, no cache).
- axe: no serious or critical violation at 1440 and 390 in Atlas, Everyday, the mapper, a run plate drawing, full size and proof (G5 "every state"), and in browser.spec's live and phone tests.
- Visible words in `<main>` (G5 "every state"), 1440 / 390: Atlas 64 / 64, Everyday 69 / 65, mapper 64 / 64, run plate drawing 63 / 63, full size 17 / 3 and proof 27 / 27 (dialog words; 63 behind it). **Under the plain rule (every visible word in `<main>`, the page behind a dialog and the proof's lists included) two states fail: full size 80 / 66 and proof 152 / 152.** The dialog rule is this packet's decision and the coordinator's call to keep or reverse; it is also uneven, since the page's count includes the checker's lines under the chart while the dialog's count leaves out the proof's checker list.
- `git diff origin/skill/v3 -- skills/ data/`: empty.
- Screens: `screens/final-<state>-<width>.png`, 12 states at 1440 and 390, deviceScaleFactor 2, no console error in any; looked at, and the Everyday one led to de56223.

### Timings (headless Chromium, local server, Pyodide from jsDelivr, Dec 22 evening)

- Cold start to the first plate drawn live (climate-poster): 9.95 s (runtime 2.0, packages 1.1, code and imports 4.8, fonts 0.1). Warm (reload, HTTP cache): 9.91 s.
- Restart after leaving a long draw, to the next plate drawn live: 9.8 to 10.7 s.
- Build: 5 min 29 s cold (no cache), 37 s warm; `--check` 5 min 56 s.

### Rough edges left

- Phone: under a pattern with svg and a long data name the "link" button wraps alone onto the row's second line.
- The offline message for a plate never opened online is honest but blunt: the panel is empty on the plate's ground until the visitor goes online.
- Warm start is still no faster than cold: the time is Python starting and importing.
- Proof after a restart redraws the chart first; for a "run" plate that is its full draw time again.
- The render cache is never pruned (`rm -r demo/.cache/renders`): a build writes 95 entries (about 31 MB), and after this packet's changes to plates.py it held 190 (62 MB).
- theme.css and base.css still carry about 3.5 KB of the 10x page's rules.
- Not pushed, not deployed; the marlin preview (8772/8447) serves whatever demo/pyodide holds on GitHub, which is behind.

## Review and fixes (Packet E)

An independent review of build `24d5cf8-c177b34e48` (screenshots and repro scripts in the session scratchpad) found one security hole and fourteen problems of correctness and honesty. Each was reproduced first, as each item says (on that build, kept as a control dist, or in the reviewer's screenshots, or read in code), fixed, and covered by a test; the security tests and review.spec were also run against the old build, where they fail (security.spec's tests (a), (b) and (c) each, review.spec 7 of 7; the link-over-link test fails on this session's build before its fix).

### S1. A share link planted a script on the origin

Reproduced: a link whose code called `js.caches.open("mpl-demo-page-<build>").then(lambda c: c.put(".../app.js", js.Response.new("document.title='POISONED-MARKER';", ...)))` ran when the pointer rested on the code (intent started Python and the live start drew the link's code), and every later visit loaded the planted app.js from the service worker (title "POISONED-MARKER", no `window.Playground`). Three layers now stand in the way, each proven with the other two in place (security.spec.mjs; on the old build each of its three tests fails):

- **(a) A link's code waits for Run.** share.js marks the chart (`Playground.distrust`) before any of its text is set; app.js `callRender`, the one road to the worker, refuses an untrusted chart and checks again after its awaits, just before posting; `run()` holds it quietly: `#run-state` `held` ("Code from a link: Run draws it.", in place of the resting line, so no net new words), Run's lamp border, the edited dot's lamp ring. Python may still preload on intent. Intent, the live start, typing, a scrub (Alt+Up), a chip, the svg download, leaving the chart and coming back, and a reload (the kept copy carries `link: true`) draw nothing; Run (the button or Ctrl+Enter) trusts the chart for the visit. Test: every message the page posts to its worker is recorded from before any page script runs; none carries the link's marker until Run is pressed, after which it draws and typing redraws. A second test opens a link over another link at once (before the kept copy is written) and brings the first back with "your edits": it stays held (on the build before this fix it came back trusted).
- **(b) The worker has no storage to write.** worker.js locks its global before Pyodide or anything else runs: `caches`, `indexedDB`, `navigator.storage`, `BroadcastChannel`, `Worker` (a nested blob: worker had pristine `caches`: probed, it did), `SharedWorker` and their constructors become a non-configurable `undefined` on the global and on every prototype that held them (Chromium keeps `caches` and `indexedDB` as getters on `WorkerGlobalScope.prototype`); `importScripts` takes only the pinned Pyodide folder (URL parsed, so `../` cannot leave it); init fails closed if the lock does not hold. `eval` and `Function("return this")` were already blocked by the CSP. Pyodide's start, scipy on demand, proof, Stop and restart all run under the lock (G5). Test: the visitor presses Run on a probe that tries 26 routes (`js.caches`, `js.self`, `js.globalThis`, `Reflect.get`, the prototype's getter, delete then read, defining it back on the global and on the prototype, `indexedDB` and its getter, `navigator.storage` and its prototype getter, `navigator.serviceWorker`, `BroadcastChannel`, a nested Worker, `SharedWorker`, `CacheStorage`, `Function`, `eval`, `importScripts` of another origin, another jsDelivr path, a `../` escape and a blob:, `pyodide_js`, and the exploit itself): every one is blocked; on the old build 15 of them reached their target (`caches` by six routes and defined back on the global and the prototype, `indexedDB` and its getter, `navigator.storage` and its getter, `BroadcastChannel`, `CacheStorage`, a nested Worker); the rest were closed by the CSP or absent in Chromium already, or followed a route that had already redefined `caches`.
- **(c) The service worker serves only verified bytes.** sw.js serves or stores an own file only when it hashes to the manifest's sha256, Pyodide's core files to pins in catalog.yaml (`pyodide_files`, equal to the npm package's, checked by G3) and wheels to the pinned lock's sha256; a mismatch is evicted and the network answers. The manifest itself is believed only when it hashes to the digest in the worker's own URL (`h`, from `<meta name="files-digest">`, computed by build.py before it writes index.html), which no page script can rewrite; so a planted manifest that vouches for a planted app.js is refused too, online and offline. Own requests with a query string or for unlisted paths go to the network unstored; "keep" takes only the manifest's lazy files. Test (with the HTTP cache cleared before every offline step, so it cannot answer for the service worker): from the page's own realm (as if (b) had a hole) an app.js, a manifest vouching for it and a pyodide.js are planted; a fresh service worker (a persistent profile closed and opened again, so it keeps no trust in memory) serves the real page and Python online, evicts the plants (`evicted` > 0), refuses "keep" of a query URL, a path above the folder and an unlisted file, and offline loads the verified page without running the planted app.js; with the fake manifest planted too, offline, nothing planted runs; and a planted page carrying this build's digest, with a manifest changed only in the page's hash, is refused (the manifest's bytes no longer hash to the digest). An intermediate design of this session hashed only the file table and left index.html out of it: that plant won there (test (c) fails on that build, w6), which is why the digest is now the manifest's whole bytes and the page is held to its blank form.
- The page's handlers of worker messages were audited: results, errors, stdout, alt text, versions and progress land as `textContent`, attributes or a PNG blob in an `<img>`; the svg download is a blob with the `download` attribute. None writes storage or markup.

### S2. Other sinks

Read share.js, owndata.js, proof-sheet.js and atlas.js (and app.js, proof.js, scrub.js, editor.js) for `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, `on*` attributes and URL-derived `href`/`src`: none; every text from a link, a file or the worker becomes `textContent` or editor text. URL-derived values reach code only as editor text, now held by (a). owndata.js writes a visitor's column and file names into generated Python: rerunning the review's injection audit (280 generated scripts with quotes, backslashes, braces, `%`, `$`, newlines and `\u2028` in names) found one fault: a raw carriage return in a file name went into a title string unescaped (a SyntaxError, not code: the string never closed). The escape now replaces every control character (`\x00`-`\x1f`, `\x7f`, `\x85`, `\u2028`, `\u2029`) with a space, in strings and in the "your data" comment; after the fix all 280 parse with the sample's AST shape, except a `%` that switches a label to a percent format, as intended.

### The other findings

1. **The figure changed when Python went live.** Reproduced (unit-chart, spotlight-stack: the title's lines closed up). Cause, measured: the skill's atlas jpgs were drawn by `scripts/build_atlas.py` with unpinned dependencies, which resolved to matplotlib 3.11.2 on Dec 22 (re-rendering the plates that way gave the shipped jpgs byte for byte for 28 of 29). matplotlib 3.11 changed text layout: a numeric `linespacing` now multiplies the font's own line height (sTypoAscender minus sTypoDescender: 1.371 em for Source Serif 4, 1.326 em for Source Sans 3) for every line, and the default became `'normal'`; 3.10.8 multiplied only the ink height of "lp" and added the descent unscaled. unit-chart's title (Source Serif 4 semibold, 31 pt, linespacing 0.9, 150 dpi) steps 57.9 px a line in 3.10.8 and 79.7 px in 3.11.2. **Note for the skill's owner:** the shipped jpgs show 3.11's layout, Pyodide's 3.10.8 draws the other one, and the plates' headers do not pin a version; which one the skill targets is yours to decide. Fixed: each plate's static picture, thumbnail and ground now come from the build's own native PNG (Pyodide's versions; G3 already held it equal to Pyodide's draw), as WebP q85 at most 1100 px wide (thumbnails WebP q80): the 29 pictures are 2.8 MB (the jpgs were 4.6 MB) and the first view fell from 548 KB to about 435 KB. Tests: G3 holds every plate's static picture to its Pyodide draw (mean difference at most 3.5 of 255, at most 1.5 % of pixels off by more than 32; worst plate 2.6 and 0.84 %), records that the skill's jpgs fail that rule (unit-chart 8.65 and 5.6 %, spotlight-stack 8.1 and 6.0 %), and G2 holds the picture to the native PNG.
2. **The opening plate raised its own assertion.** Reproduced: climate-poster's first constant `FIRST` raised "the title is no longer true" at 144 of 147 years. Chosen by test (1,626 native renders: originals, every chip, and sweeps of the first scrub handles of spotlight-stack, streamgraph, marimekko, bump, ridgeline, cycle-plot, connected-path, raincloud, arc-histogram, beeswarm, calendar-tiles and unit-chart, then looked at in the panel at 1440 and 390): **cycle-plot**. It is landscape and fills the desktop panel, draws in 0.8 s checked (0.4 s a scrub frame; over the 0.6 s aim, the price of the rest), and it is the only candidate where none of about 360 sweeps of its number handles after `ROOT` (`SPAN`, `Y0`, `Y1`, the plane's outline) raised, changed a word on the figure or the checker's counts; both chips hold. Its handles still have edges a visitor can reach: `SPAN[0]` from -0.2 clips the scale's labels, `SPAN[1]` under 11.8 cuts December and from 13.5 pushes "How to read" into the title, `Y0` from 12 and `Y1` under 820 make labels collide (the checker misses the last); these show as a changed picture, not a false word. The sky's colour strings were not swept. The others failed a criterion: spotlight-stack's `WINDOW` and calendar-tiles' `EDGES` leave a false title or key silently (and spotlight-stack adds checker ERRORs), connected-path's `MARK` raises for 22 of 51 years, marimekko's `axis=1` raises, unit-chart's `PER_ROW` breaks the layout, streamgraph is a "pause" plate, the rest are portrait. Its cost: the plate ships with one WARN (the yellow averages' contrast), shown as "1 warn" (item 4). The editor now opens at the first adaptable line on every plate (`adapt_line`: the earliest module-level constant the docstring's "Adapt:" names, in backticks or in capitals, else the first assignment after the docstring that does not find the repo from `__file__`), the text unchanged, without focusing the code (that would start Python). `ROOT`'s `parents[3]` is the first number in every plate and raises at any other value; the editor opens below it. Tests: G2 holds `adapt_line` for eight plates against their files and the rule on all; browser.spec's phone test checks the editor's first line and that the code is not focused.
3. **Errors appeared below the fold.** Seen in the reviewer's screenshot (the run line said only "Error in climate-poster.py."; the message was under the row, below 900 px). Now the error is one line in the run line under the editor and on the chart panel (`#out-msg`, over the dimmed last good chart), the traceback stays under the row, and the badge is blank. A plate's own `AssertionError` reads as the check it is: "The plate checks its claims: the title is no longer true (line 67)." in the run line, "Claim check: the title is no longer true." on the panel. Test: plates.spec "every state" adds an error state at 1440 and 390 (the panel line, the run line, the blank badge, axe, words).
4. **"✓ clean · 10 warn".** Read in code (`countsText` and `badge_text` put the tick beside any warnings; quake-globe ships ten). The badge ticks only with no finding at all; otherwise it is the counts ("10 warn" in amber, errors in red), in the build's `badge_text` and app.js alike. A plate's shipped warnings wait behind the badge: the count is on view, their lines show while the badge is pointed at or focused (it takes focus then), and the proof sheet lists them too; an error or a style finding shows its lines at once. This is a contract change (it keeps the opening plate's resting words in budget, item 12). The form name is hidden once the code is neither the plate's own nor one of its chips applied to it (`#playground.code-own`): it names what the code is, and is never beside a tick for code that is not that form. Tests: review.spec (the opening plate's "1 warn", its hidden list, shown on focus; the form name through chips and an edit), browser.spec's badge text.
5. **Endless loops and long draws.** Reproduced in the reviewer's run (`while True: pass` on a "type" plate held Run for 20 s with no word; leaving the chart then showed the old chart's watchdog error over the new one; the missing entry check read in code). Any draw on view now counts in the run line after 2 s ("Running cycle-plot.py… 4 s") and Run becomes Stop ("■ 4 s", named "Stop, ■ 4 s"), as a "run" plate's does from its start; opening another chart during it stops it and draws the new one. The watchdog's result is dropped when its chart is no longer open, and the open chart is drawn after the restart. Test: review.spec item 5.
6. **"Run loads Python · 30 MB" was untrue on desktop.** Reproduced with the S1 exploit run: resting the pointer on the code started Python (`data-py-start` "intent"). Measured from Run to live with a cold cache: 23.2 MB from jsDelivr plus 5.0 MB of the page's own (the skill's fonts 3.4 MB, seaborn 1.1 MB) on the local server, 28 MB (the reviewer's 23.3 MB was jsDelivr's part). A scipy plate adds more; it was not measured apart here (the run that tried mixed in the service worker's precache), and the review measured 37 MB in all with scipy. The line now says "Pointing at the code loads Python · 28 MB" on desktop and "Run loads Python · 28 MB" where intent is off (phones, Save-Data). Tests: browser.spec first paint (desktop) and phone.
7. **"Loading scipy…" for the whole draw; a Stop left code, chart and chips disagreeing.** Seen in the reviewer's screenshots (slow-*.png). The run line says "Loading scipy… n s" only while the package loads, then "Running ship-tracks.py… n s". After a Stop the chip whose edit the code holds stays lit (lit state is read off the text), the edited dot shows and the chart is marked stale when it is not the code's. Test: review.spec item 7.
8. **Your CSV dimmed the whole Atlas.** Reproduced by the own-data subagent (29 plates dimmed; the 125,000-value column threw "Maximum call stack size exceeded" in Node). Plates keep their sample data and stay bright; an open plate says "sample data" beside its name while a file is in use; "×" beside the file's name in the mapper (named "Stop using my.csv") ends its use. Also fixed: a column of about 125,000 distinct values overflowed the call stack in profiling (`Math.max(...set)`), and a parse that throws now says "Could not read that file." Tests: owndata.spec (five new: Atlas at 1440 and 390 with axe and words, the × button live, the 130,000-row core and a real drop), review.spec item 8.
9. **Phone order.** Seen in the reviewer's phone screenshots (chips under the code, off the first screen). At 390 the order is the chart, its use and its row, then the chips with the run line under them, then the code; the checker's list, timing, traceback and printed output follow the code. A draw someone asked for (Run, a chip, Reset, opening a chart) scrolls the whole chart into view when it is not; typing and scrubbing never move the page. Test: review.spec item 9 (order, the chips in the first screen, a chip tap from the code brings the chart back).
10. **Chip hints and state.** Seen in the reviewer's run and read in code (hints only as titles; two chips stacked their edits; the third chip clipped). The pressed chip's hint is the run line's sentence until the next edit or chip; one chip is lit at a time; a second takes the first one's edit back out (the visitor's other edits stay; when they touched what the chip edits it starts from the original and says "From the original code: …"); a lit chip pressed again undoes it; chips wrap. Test: review.spec item 10.
11. **Chips that left a false statement.** All 66 were rendered natively, their figure text diffed against the original's, numbers recomputed from the data where a string states one, and the risky ones looked at. Fixed: unit-chart "Boys under 15" (title now "Most boys under 15 survived the Titanic.", 21 of 39), birth-wheel "Average by date" and "Baseline at 50%", calendar-tiles "Equal bins" (key "under 12, 12–24, …"), climate-poster "Without the warm months", connected-path (three chips), cycle-plot "Log scale" (now named on the figure), phase-field "Without the steps", ridgeline "Every country equal" (a count of countries and a new title), ship-tracks "Positions only", spark-table "Carbon on one scale" and "Falls of 2 years", paper-composite "Cut-off at 0.3", bump "Without easing", winter-sky "City sky", spotlight-stack's two-sentence hint. The audit, chip by chip, is under "Chip audit" below; G2 renders every chip of the non-"run" plates against the manifest's counts.
12. **v3 on show.** The open plate's `use_when` is a one-line caption under the panel (ellipsis at 1440; two lines on a phone; all of it as its title, on focus and in the full view); `proof` is a small bordered button beside the badge; the row (with the compare switch on Everyday) is one line at 1440 on every chart (gaps and the switch's padding tightened: 585 of 593 px at the widest); thumbnail labels show whole on hover. The G5 word limit rose from 75 to 100 for the caption only (the reason is in each spec's comment), and "every state" also holds each state under 75 without it. Tests: review.spec item 12, plates.spec "every state".
13. **Robustness.** A link over kept edits of that chart: read in code (share.js wrote the link's texts over them); the edits now move to `mpl-demo:prior:<id>` and "your edits" beside the run line brings them back. A failed Python start: read in code (`livePromise` stayed resolved, so Run did nothing after); `livePromise` is cleared on failure, the message says "Run tries again", and Run does. Two overlapping restarts: read in code and reachable (a watchdog firing during a Stop's restart); `restartPython` now joins one in flight. A 125,000-value column: item 8. Plain-http copy: read in code (a reload reopened the address bar's link over later edits); the tab marks that hash as its own, a reload keeps the kept edits, and the next edit drops it. Tests: review.spec item 13 (the prior edits, the retry, the address bar); the restart join has no test of its own.
14. **The sticky header over a pale figure.** Checked in Chromium 160 on marlin, headed and headless: the header's `backdrop-filter: blur(8px)` did not render (text behind stayed sharp even at alpha 0.5), and at the blog's 0.8 a pale figure and the code's tab labels read through behind the site name. The bar is now 0.94 opaque: the same look, readable either way. Test: review.spec item 12 checks the alpha. The blog's own header has the same 0.8.

### Chip audit (item 11)

Each plate and chip rendered natively under Pyodide's pins (`render_plate` in the build's mirror, `bundled_fonts_only`); every visible text (`findobj(Text)` and the visible tick labels) diffed, chip against original; numbers an unchanged string states recomputed from the data (titanic, flights, spark-table, gapminder, the IMS and PRONOSTIA pass rates, ship-tracks); the pictures looked at where the diff or the change suggested a risk, and every changed chip rendered and looked at again.

| plate | chip | checked | verdict |
|---|---|---|---|
| alluvial | Start in the dark, Flat colour | counts and shares are data, unchanged | true |
| arc-histogram | Wedges instead of bars; Inset cut at noon | texts unchanged; the inset's labels and note are edited with it | true |
| beeswarm | Pack in sorted order, Named packed first | counts unchanged | true |
| birth-wheel | Baseline at 50% | "its length is births as a share" no longer held | fixed: "its tip marks births as a share" |
| birth-wheel | Average by date | the footnote said the dark bar is the holiday itself | fixed: "the dark bar and the number average those dates" (−4 / +1 / −9 %) |
| bump | Without the casing | | true |
| bump | Without easing | "Swaps between ranks are eased" | fixed: "barely eased" |
| calendar-tiles | Equal bins | the key ran together ("under 12 12 to 24") | fixed: "under 12, 12–24, 24–36, 36–48, 48+ mm" |
| calendar-tiles | No class for zero | the key is edited; "48 days without rain" still true | true |
| climate-poster | Start in 2014 | computed and held by the plate's own assert | true |
| climate-poster | Without the warm months | "each small tick is a month warmer than its year", with no ticks drawn | fixed: the clause removed |
| connected-path | Linear spending axis | added a WARN (the 2019 label on the pandemic tail) | fixed: the label above-left of its dot, WARN gone |
| connected-path | Compare in 2005 | "Lines thicken toward the present" | fixed: "Lines thicken up to {MARK}" |
| connected-path | Even line width | "Lines thicken toward the present" | fixed: "Gaps are years without a figure" |
| cycle-plot | Log scale | nothing named the log axis | fixed: "Log scale." in the subtitle; July still has the largest gain (+474) and ratio (4.2x) |
| cycle-plot | Translucent trails | | true |
| daylight-carpet | Graded twilight; Move to Prince George | the twilight names still mark their zones; the place's numbers are computed | true |
| elegant-scatter | both | texts unchanged | true |
| forest | Order by year; Fixed effect model | the subtitle and footnote are edited or computed | true |
| horizon | Bands of 2 and 6; Cold from the floor | the band texts are computed, the key edited | true |
| marimekko | Compare with India; Without the fuel split | computed; the fuel key removed with the split | true |
| paper-composite | Cut-off at 0.3 | "IMS: no gain" doubtful (RMSLE 15 % to 19 %) | fixed: "IMS: little gain; Weibull only fails" |
| paper-composite | Cut-off at 0.15; Linear colour scale | both titles hold (+20; IMS 68/68/0) | true |
| phase-field | Without the steps | "Each step in the shading is a doubling of \|ζ\|" | fixed: "No shading marks the size of \|ζ\|." |
| phase-field | Steps every tenfold | footnote edited | true |
| pulsar-ridges | all three | | true |
| quake-globe | all three | the 6 % share is in equal-area cells (independent of the projection); one dot size now true of the key | true |
| raincloud, ridgeline | bandwidth chips | the bandwidth in the footnote is computed | true |
| relief-before-after, relief-map | all | key and counts computed or edited | true |
| ridgeline | Every country equal | "7% still below 50" is a population share; the title fails on the second hump | fixed: "13% of countries still below 50, nearly all in Africa" (19 of 142), title "Two worlds in 1952. Not yet one in 2007." |
| ship-tracks | Linear brightness | | true |
| ship-tracks | Positions only | "joined day by day" false | fixed: "a dot a day, not joined"; footnote names what is drawn |
| spark-table | Carbon on one scale | "Each of these lines has its own height" | fixed: "These lines share one height, and the bars share one scale." |
| spark-table | Falls of 2 years | six new 2021 marks not in the cause list; labels ran into the dots | fixed: "the pandemic in 2021"; late years' labels left of the dot |
| spark-table | Linear income scale | scale label and ticks edited | true |
| spotlight-stack | Spotlight from 2015; Without the spotlight | title and labels edited (gas 100 TWh in 2015) | true; the hint cut to one sentence |
| state-tiles | both | the key and frames follow coal's brown | true |
| streamgraph | both | moved labels edited | true |
| unit-chart | Boys under 15 | the title said "under 10" | fixed: "Most boys under 15 survived the Titanic." (21 of 39) |
| unit-chart | Women at the waterline | | true |
| winter-sky | Without the Milky Way | the credit stays as a true statement of the data's source | true |
| winter-sky | City sky | "Stars to magnitude 6.5" | fixed: "magnitude 4" |

### Gates (final `demo/dist`, build `24d5cf8-3bca6c3ca1`)

- G1 skill tests: 107 passed. `git diff origin/skill/v3 -- skills/ data/`: empty.
- G2 native parity: 313 passed (its cold `--check` included). One assertion changed with the contract: `test_manifest_hashes_match_shipped_files` hashes index.html in its blank form (the page carries the manifest's digest).
- G3 real Pyodide: PASS: 56 pattern scripts, 29 plates (each static picture within the rule of its Pyodide draw: worst mean 2.63 of 255, 0.84 % of pixels; the skill's jpgs would fail it at 8.1 and 8.7 for the two controls), 71 presets, the proof sheet, the error case, the five Pyodide pins.
- G4 static checks: 38 PASS, 1 SKIP (R1, as before), 0 FAIL; first view 428 KB; total 20,243 KB in 331 files; the CSP byte-identical.
- G5: 85 passed, 0 failed, in one full run (15.8 min): browser 13, owndata 34, plates 16, review 7, security 4, share 11. On the way, earlier full runs failed where the tests still held the old contracts (the resting line, 75 words, a WARN list at rest, a flipped build whose manifest did not match its files), each changed in the test with its reason in a comment; the every-state words once read 100 in the error state at 1440 against a limit of under 100, and the panel's line was shortened ("Claim check: ...") rather than the limit moved; the every-state test had counted the plate's caption on Everyday a moment too early and now waits for that chart's chrome.
- `uv run demo/build.py --check`: byte-identical.
- axe: no serious or critical violation in every state at 1440 and 390 (Atlas, Everyday, mapper, a run plate drawing, full size, proof, and now an error), in own data on the Atlas at both widths (owndata.spec), live at 1440 and at 390 (browser.spec).
- Words (visible in `<main>`, the caption counted as drawn), 1440 / 390: Atlas 82 / 80 (caption 15 / 17), Everyday 72 / 68, mapper 67 / 63, a run plate drawing 78 / 77, an error 97 / 99, full size 17 / 3 and proof 27 / 27 (dialog words). Without the caption every resting state is under 75.
- Screens (taken on build `24d5cf8-165f4defd1`, which differs from the final only in share.js's flag for a link opened over a link and the phone position of the checker's list, hidden at rest): `screens/fix-<state>-<width>.png` at 1440x900 and 390x844, deviceScaleFactor 2: first view, a chip pressed with its hint, a plate's failed claim check, a warning badge (quake-globe), own data on the Atlas, proof enabled, and a phone after a chip tap. Looked at; they led to the one-line row (a long form name now gives way), the shorter panel line, the hidden caption on phones for patterns and the header's opacity.

### Not done, or only in part

- The lockdown was run in Chromium only. The Firefox and WebKit builds under `~/.cache/ms-playwright` do not match this Playwright and were not downloaded; the lock fails closed, so a browser where a name cannot be redefined would not start Python rather than run unlocked.
- On a phone at 390x844 the chips start at the bottom edge of the first screen (about 830 px down), under the chart, its two-line caption and a row that wraps to two lines; they are the next thing below, not wholly in view.
- The restart join (item 13) has no test of its own; it is read in code.
- The blog's own header has the same 0.8 bar whose blur did not render here; the page's copy is now 0.94.
- Python may still preload on intent with a link open (the link's code waits); the brief allowed it.

## Second review

A second independent review of build `24d5cf8-3bca6c3ca1` (its evidence in the session scratchpad: `review2/findings.txt`, `sec1.js`, `d3.js`, screenshots) found two ways around the link rule, a worker lock that left storage names in place, and eight faults of the bench. Each was reproduced first (on that build, served from `demo/dist` before this round, or in the reviewer's scripts), fixed, and covered by a test; every new security test (but the undo one, below) and every second.spec test was run against the old build, where each fails at its own assertion (the link's plain.py posted, the link's code still on view as "ok" after "×", a link's data posted on another chart, 13 removed names reached, the row's proof button restyled, proof disabled, the link's picture not dimmed, Reset not moving the editor).

### 1. Link texts swapped under a trusted id

Reproduced, both: (i) after a link carrying `s` and `b` on an Everyday chart, "your edits" restored only the files the visitor had changed and trusted the chart, so the link's `plain.py` was posted at the live start without Run; (ii) a link held on an Everyday chart, a CSV dropped, Run pressed on the generated code, then "×" put the link's code back with `run: true` and it was posted. A third path, suspected while the fix was reviewed, was real too: a link carrying only data with a new header is adopted as "your file", and opening another chart that can draw it wrote that data and its code there and drew them.

Redesign: the rule is about the text, never the chart's id. Per file kind (`skill`, `before`, `data`) a text is *cleared* when it is shipped, when it was on the bench (every file of the open entry) at a press of Run (the button or Ctrl+Enter, and nothing else), when the visitor made it from a cleared text (a keystroke, a paste, a scrub, a chip whose base was cleared, Reset), or when it is the visitor's own file or the code written for it. A link's texts, a kept copy of them, a stash put back ("×", "your edits") and `setText` with no `origin` clear nothing. Every road that puts text on the bench goes through `put()` in app.js, which records that; `callRender` checks the exact code and data strings it is about to post, in the tick it posts them, so no ordering of setText, selectEntry and the live start can slip a text through. Session keep and "your edits" store `held`, the files whose text was not cleared; "your edits" now brings back every file (the ones the visitor had not changed as shipped). A text the browser restores into the textarea on reload is of unknown origin and is not cleared. Written down in `demo/README.md` (the share link contract) and in app.js ("Cleared texts").

Undo and redo were checked too: a keystroke clears a text made from a cleared one, so an undo after Reset that brought back a link's text would have cleared it. It did not reproduce in Chromium 160 (a programmatic value clears the textarea's history), but an undo or redo now clears nothing (`inputType` `historyUndo`/`historyRedo`; the text is cleared only if it already was).

Tests (security.spec): undo and redo after typing on a link's code and Reset (nothing of the link's posted); "your edits" after a link with `s` and `b` on P1-femto (the visitor's code draws on intent, nothing of the link's, the compare switch included); a link held on P1-femto, a CSV dropped, Run, "×" (the link's code comes back held and is posted only after Run); a link's data adopted as a file and another chart opened (nothing posted before Run). The spy now records `data_text` too. The first test's chip, svg and now proof steps are unconditional (the opener has chips and the svg download). Test (c)'s last two offline cases (a planted manifest; a planted page with a manifest vouching for it) now assert the outcome positively: the navigation fails (the worker vouches for nothing it cannot verify, so the page is refused, not served), the service worker itself (read through Playwright's handle on it) evicted the planted manifest and the cached page, counted a failure and served nothing from its cache, and the same profile online again serves the real page. Before, they asserted only that the title was not "POISONED", which a page that never loaded also passes.

### 2. The worker lock

Reproduced by the reviewer's probe and read: the lock was a short denylist. Chromium 160's dedicated-worker scope, enumerated in a secure context (324 global names, 34 on `navigator`), still offered `webkitRequestFileSystem(Sync)`, `webkitResolveLocalFileSystem(Sync)URL`, `navigator.storageBuckets` and `StorageBucket(Manager)`, `FileSystemObserver`, `navigator.locks` and `LockManager`, `Notification`, the push, sync and background-fetch managers, `IdleDetector`, and `navigator.usb`, `hid`, `serial`. All are now removed the same way (non-configurable `undefined` on the global or `navigator` and on every prototype that held them). `PERSISTENT` and `TEMPORARY` stay: they are non-configurable number constants, and redefining them failed the lock closed (found on the first run). worker.js's header now says what is removed and why each kept group stays (the network, bound by `connect-src`; `postMessage` to a page that takes no ports; what computes in the worker only; read-only facts), and the record's "no storage to write" wording is replaced by that list. Test (security.spec (b)): the probe has 39 routes (13 new), and it enumerates every name on the global's and `navigator`'s chains: each one that still resolves must match the test's keep-list (a name a newer Chromium adds fails until judged), and each denied name must be gone. On the old build all 13 new routes reach their target. The lock itself is still a list of names to remove, applied at start; the keep-list that makes it complete lives in the test, so a Chromium that adds a name fails G5 rather than the worker failing closed.

### 3. The proof dialog restyled the row

Reproduced (the reviewer's k2.js: the row's proof button took Inter 16 px after the first proof, and the Everyday row grew from 32 to 52 px and wrapped). Cause: the dialog's rules, inserted through the CSSOM, named `#playground .proof-btn`, which is also the row button's class. Every rule is now scoped to `.proof-dlg`. Test (second.spec, at 1440 and 390): the row's height, the proof button's font and width on Everyday, then the Atlas, are the same after a proof as before.

### 4. Phone, a cold chip tap

Reproduced (the run line at 902 px, the hint not shown while Python loaded). The pressed chip's hint now stands under the chips while Python loads (`.chip-note`, aria-hidden: the chip's title carries it), the panel's foot bar shows Run's loading progress, a chip press brings the chart, the lit chip, the hint and the run line into one screen, and a tall picture stops at 42svh (spark-table's chips moved from 1077 to 944 px). Test: phone.spec (cold chip at 390 with Python's files held: the note, its aria-hidden, "Loading Python…", the bar, all in one screen; a portrait plate capped and in one screen after a chip; no note at 1440).

### 5. Proof before Python

Reproduced (disabled, presses dropped). The button is always enabled: when the picture on view is not a live draw of the code on view, a press does what Run would (`Playground.prepareProof`: start Python with `data-py-start` "proof", draw the code; a held bench still waits for Run and the run line says so), the button counting "proof 7 s" with `aria-busy`, then the sheet opens. Tests (second.spec): proof pressed cold starts Python, counts, draws and opens the sheet; after an edit a press draws first; on a link's code it draws nothing and starts nothing. plates.spec's proof test now expects the button enabled before Python.

### 6. A picture beside code that did not draw it

Reproduced in code and in the reviewer's screenshots (a reload with kept edits, a link and a Stop left the shipped or last picture at full brightness with its badge and "live · n ms"). `syncStale` in app.js: when the code on view is not what drew the picture (or, before a live draw, not the shipped code), the picture is dimmed (`#out.behind`) and the badge, its list and the timing are blank until that code is drawn; not while a draw of it is on its way, so live typing never flickers. On the way: a plate's data text loads during its first draw, so the drawn key is now the texts actually posted (`callRender` returns it). Tests: second.spec (a link: dimmed, badge blank, timing hidden, restored after Run; a reload with kept edits, the same; typing live never dims; on the old build it fails at the link's first check); review.spec items 5 and 7 now expect `behind` and a blank badge after a Stop (they expected `stale` with the badge kept).

### 7. Your CSV on the Atlas

Reproduced: my.csv (city, visitors, rating) dropped on the Atlas landed on a stacked bar with visitors as its category. Cold and live never chose differently; what decided was the chart it was dropped on (from a plate, `bestEntry` took the chart using the most columns, and P11 used three by taking an all-distinct whole-number column as a category). A whole-number column with a different value in every row is now a measure, never a category, and loses the "code" penalty; a year needs a year-like name or values close together; `best()` and `land()` are pure and exported (an optional grouping on a one-row-per-value column does not count; a file whose only categories are names prefers a chart that draws them), and `useText` lands through `land()`. The fixture matrix did not move; my.csv joined it. Tests: owndata.spec (a core test, a cold and a live drop on the Atlas landing on P1 with "Visitors by City").

### 8. The opening plate

Reproduced: cycle-plot opened on "1 warn" (the warning ships in the plate, and `skills/` is read-only, so clamps alone could not clean its badge), and its `Y1` under 814 put "622" on the subtitle. The selection was run again with the brief's criteria: candidates landscape, live "type", clean at rest (beeswarm, calendar-tiles, connected-path, marimekko, spotlight-stack, unit-chart); each number handle on the editor's first screen at 1440 (adapt_line to + 22) rendered natively under Pyodide's pins across a ±300 px drag (60 steps at the literal's own step), about 18,000 renders. Faults: an exception (a plate's assert included), a free-look ERROR or WARN, text on text (without the checker's letter exemption), two texts under 2 px apart, a text cut by the edge, data points under a text, a draw over 3x rest. Only beeswarm has all its faulting handles as named module-level constants; the others fault on literals inside functions or inline (and calendar-tiles and unit-chart would also silently falsify printed bin or age labels). The page now opens on beeswarm, with a per-plate `clamp` (catalog `plates.beeswarm.clamp`, checked by `plates.clamp_of`, applied by scrub.js to drags and Alt+Up/Down) holding W, H, X0, X1, R0, R1, MID, DOT and RAIL inside their fault-free ranges. One constant at a time nothing faults inside the bounds; with several moved at once, 29 of 144 pairwise corners and 55 of 302 random combinations still put dots under a text or draw a WARN (no ERROR, no text on text), and four-way corners can give an ERROR. Cost: the first view grew from 428 to 502 KB (the beeswarm picture is 129 KB). Tests: G2 (the opener clean at rest and clamped; every clamp names a constant of the plate; a native render at each of the 18 bounds has the plate's rest counts), plates.spec (a drag, Shift, moving back from a bound, Alt+Up/Down and a typed value), review.spec's chip test asserts "✓ clean" on the opener and keeps the warnings-behind-the-badge checks on a plate that ships warnings.

| candidate | rest | early handles: faults |
|---|---|---|
| beeswarm | clean | every faulting handle is a named constant: W, H, X0, X1 (cut at the edge), R0 (raises below 0, findings outside 0.22 to 0.31), R1, MID (texts on dots), DOT (findings above 0.055), RAIL |
| calendar-tiles | clean | `EDGES` raises for most values and its key's labels are hard-coded; literals in `tile()` and `outline()` raise |
| connected-path | clean | `MARK` raises for 91 values (16 of them the plate's own assert); literals in `path()` raise at every value |
| marimekko | clean | `LIFT`, inline label offsets and font sizes give findings |
| spotlight-stack | clean | `WINDOW` raises for 163 values and changes the title for 38; `add_axes` literals fault at every value |
| unit-chart | clean | `PER_ROW` cuts texts at every value; inline `// 5` and `clip(upper=13)` would falsify the age labels |
| cycle-plot (before) | 1 warn | `SPAN` 85 and 107 of 120 faulty, `Y0` 30, `Y1` 24 |

### 9. Data tab and caption

Reproduced (".CSV" at 390; the caption cut by an ellipsis at 1440). Under 600 px the data tab reads "data" (CSS `::after`; its text, `aria-label` and title stay the whole file name). The caption takes up to two lines at 1440 in a box two lines tall on every plate (the row under it never moves; only raincloud still ends in an ellipsis), three on a phone. Measured with the longer caption, the error state was 108 words at 1440 and 106 at 390, and a live chip's hint state 103 to 106 at 1440 (a state the gate never measured), so the caption steps back to one line beside an error, and at 1440 hides beside a hint, keeping its room; the cap of 100 stands. Tests: phone.spec (the tab at 390 and 1440 on the first paint and after a change of chart; caption limits on every plate; a hint hides it at 1440 with the row unmoved), review.spec item 12 (the two-line box), plates.spec "every state".

### 10. Smaller

- winter-sky "City sky": the key now lists only what is drawn (a third edit, `range(-1, 4)`: -1 to 3; the footnote says magnitude 4). Rendered and looked at.
- Reset returns the editor to the plate's first adaptable line. Test: second.spec.
- The panel's ground meets a gradient figure without a seam: atlas.js sets `--gt`/`--gb` where the contained picture's edges sit, so the bands above and below run flat in its edge colours (the largest step between neighbouring pixel rows at the edge is 2 to 3, was 9 on cycle-plot). Test: phone.spec.
- Chip hints at most 25 words: 29 of 66 rewritten, the audited numbers kept word for word or dropped (forest "Order by year" lost a clause saying the checker "now" notes near-identical colours; that WARN is there at rest). G2 renders every chip as before.
- Offline, a plate never seen online says "Not saved for offline." in the panel (`.out-gone`) instead of an empty picture. Test: phone.spec (Playwright offline after an online visit that never opened the plate).
- A visible cue for leaving the editor by keyboard: not wanted, left as is.

### Gates (final `demo/dist`)

Build `24d5cf8-74e42830c6` (skill at 24d5cf8; `git diff origin/skill/v3 -- skills/ data/` empty).

- G1 skill tests: 107 passed.
- G2 native parity: 333 passed (313 before; 20 new: the opener clean at rest and clamped, the clamps against their plates, and a native render at each of the 18 clamp bounds), its cold `--check` included.
- G3 real Pyodide: PASS: 56 pattern scripts, 29 plates (worst static picture against its Pyodide draw: mean 2.63 of 255, 0.84 % of pixels), 71 presets (winter-sky's new "City sky" among them), the proof sheet, the five Pyodide pins.
- G4 static checks: 38 PASS, 1 SKIP (R1, as before), 0 FAIL; CSP byte-identical; first view 515 KB (428 before: the beeswarm picture is 129 KB against cycle-plot's 57 KB, plus this round's script); total 20,348 KB in 331 files.
- G5: 105 passed, 0 failed, in one full run (18.0 min) on the final dist with nothing else running: browser 13, owndata 37, phone 6, plates 17, review 7, second 6, security 8, share 11. Changed assertions, each with its reason in a comment: review.spec item 12 (a two-line caption box), items 5 and 7 (`behind` and a blank badge after a Stop), item 13 and the chip test (typed `setText` calls say `source: "edit"`; the opener is clean, the warnings-behind-the-badge checks moved to a plate that ships warnings); plates.spec (proof enabled before Python; the scrub test opens climate-poster itself, since beeswarm's size is set through W and H).
- `uv run demo/build.py --check`: byte-identical, 331 shipped files.
- axe: no serious or critical violation in "every state" at 1440 and 390, in phone.spec, and in the six screenshot states below at both widths (the busy proof button, the chip note under a cold chip, the held bench and your CSV on the Atlas among them).
- Words: see `demo/README.md` (Copy): Atlas 95 (29) and 90 (29), Everyday 72 and 67, the mapper 66 and 61, a run plate drawing 80 (14) and 78 (14), an error 97 (18) and 88 (11), full size 17 and 3, proof 27 and 27.
- Flaky on the way: the clamp test failed once in a full run while other Playwright runs and screenshots shared the machine (the first drag did not take); alone it passed 6 of 6. The layout helper saw "reduced motion" fail once in 13 runs (the full view did not open after Enter) and pass 12; not traced. share.spec's "a new build replaces the old one" failed once because a server of this session still held DEMO_PORT + 1; it passed once the port was free.
- Screens: `screens/fix2-<state>-<width>.png` at 1440x900 and 390x844, deviceScaleFactor 2, from the final dist: first view, a cold chip tap, proof pressed cold, a link opened (held), your CSV dropped cold on the Atlas, the row after a proof on Everyday. Looked at, no console error in any. At 390 the Everyday row is two lines (the compare switch, then proof and the downloads) before and after a proof alike; on desktop a cold chip's hint waits behind "Loading Python…" (below).

### Not done, or only in part

- Offline, a plate whose code itself was never fetched (no service worker yet, or one that had not finished precaching) stops at "Could not load the code: Failed to fetch" and leaves the previous chart under the new plate's name; `selectEntry` returns before the picture changes. Not one of the review's items; found by the layout work.
- On desktop, a cold chip's hint waits behind "Loading Python…" in the run line (the note under the chips is for one-column layouts, as briefed).
- With several beeswarm constants moved at once a drag can still crowd the figure (see item 8); clamps hold each constant alone.
- Raincloud's caption still ends in an ellipsis at 1440 and three plates' captions at 390; at rest, raincloud's state counts 99 words at 1440, one under the cap.
- The lockdown and the enumeration were run in Chromium only, as before.

## Pre-publish sweep

Three checks ran on build `24d5cf8-74e42830c6` before publishing (Dec 23): a fresh review of the page, a run in Firefox and WebKit, and a comparison with the blog's own header, footer and head. They gave 23 items, all handled below. The work stopped at a usage limit on Dec 23 with the fixes uncommitted, and was finished, re-checked and committed on Dec 27. Tests are in `demo/tests/sweep.spec.mjs` unless another file is named.

### From the review

1. **Phone code strip.** On a chart with three tabs "+ csv" covered the data tab at 390 and clipped plain.py at 360. Tabs drop ".py" on a phone, "+ csv" is a plus under 380 px, and what still does not fit scrolls inside the tabs.
2. **Caption.** "Use when 100 to 5,000 individuals" read wrongly on 11 plates; every caption is now "Use when: …" (phone.spec reads all 29).
3. **"How it was built"** led to the post on the first version of the skill. The link is now "How it works", to that section of the skill's README.
4. **Everyday titles and subtitles.** All were read; eight said something odd ("8.0 averages 2.0x 4.0", "Record: +911.00", "I median is", "related to x"). Fixed in `catalog.yaml` with adapters and exact-count substitutions (G2 `test_everyday_subtitles_read_as_sentences`).
5. **Boundary (P6)** is off the playground: the template clips its own legend (see the notes below).
6. **Badges.** A warning that shipped code or a chip carries is a grey "2 notes"; amber "2 warn" is for the visitor's own edits or data.
7. **Python cannot load** (CDN blocked): one plain line in the run line and on the panel, the raw error under the row.
8. **Slow connections.** The run line names the stage and the megabytes in so far; Run counts "12 s so far", and its bar shows bytes received, never a guess.
9. **A dimmed picture says why**, on the panel in one column: code from a link, or kept edits after a reload.
10. **Stale states.** Stop says "Stopping…" then "Stopped."; Reset stops a long draw; no timing beside a traceback; the screen-reader status clears once an error is fixed.
11. **Small CSV files.** One number column draws a histogram, dates land on a line, and a measure is never taken for the series (775a001, owndata.spec).
12. **Install band** carries every command of the README's Install section, the plugin included (G4 compares them).
13. **Everyday opens on global temperature**, not on the FEMTO loss functions.

### From Firefox and WebKit

14. A mouse drag pans the full-size view (the native image drag cancelled it in every engine).
15. 16 px editor and selects on touch screens, so Safari on iOS does not zoom in and stay zoomed.
16. Offline, WebKit cannot start Python (its blob worker's `import()` passes the service worker by); the page says so, and the README's contract names Chromium and Firefox only.
17. The strip's scroller is no extra tab stop in Firefox; a traceback taller than its box takes focus.
18. The link button hands the clipboard a promise inside the click, so Safari does not refuse it; writeText and the address bar stay as fallbacks.
19. `crossbrowser.spec.mjs` and `playwright.cross.config.mjs` are committed; the command is in `demo/README.md`.

### Blog parity (blog commit 2d59bc1)

20. Head: favicons, "· Tim von Hahn" in the title, share-image alt text, twitter title and description, feed and LLM links.
21. Header: Search beside GitHub, a 71 px bar; the phone menu has the blog's labels, closes on Escape and keeps focus.
22. Footer: the feed link goes to `/feed/`.
23. G4 checks the blog's own rules on the built page (R1, SKIP until now).

### Found while re-running the checks (Dec 27)

- After a Stop, Run began counting "0 s so far" again and never ended: the worker's last byte count came after its last stage and restarted the counter. A byte count no longer starts it. Tests: sweep.spec item 10, review.spec item 5, plates.spec "a long draw stops".
- The first press on Everyday put the shelf back on Atlas for a moment, then moved it with a glow: the manifest's arrival announces the opening chart. That announcement no longer moves a shelf the visitor pressed. Test: sweep.spec items 5 and 13.
- A refused clipboard write was reported as an uncaught error before the fallback ran. Test: review.spec item 13.
- `playwright.config.mjs` matched `crossbrowser.spec` as `browser.spec`; the pattern is anchored.

### Gates (Dec 27, marlin shared with other heavy work)

- Final build `24d5cf8-2b07ffabbf`: 330 files, 19.9 MB, first view 525 KB. G1 exit 0. G3 PASS on this build.
- G2 on the final build: 341 passed, one failed, the byte-identical build check among the passes. The failure was a pattern in a new test that matched its own wanted text ("Colour I median"); it was corrected and that group passed on its own.
- G4: 46 PASS, no SKIP, no FAIL, CSP unchanged.
- G5 (Chromium): 129 passed (browser 13, owndata, phone, plates, review, second, security, share, sweep), run as groups side by side on `fcb53580aa`. Stale expectations were updated to the new wording, the page title, the Everyday opener and the worker's new function `initStages`. The final build differs by the fade on the phone's file tabs; phone.spec and sweep item 1 were run again on it.
- Cross-browser on `fcb53580aa`: Firefox desktop and phone passed 39, and the refused-clipboard test failed in both because its mock refused only `writeText`; with `write` refused too, both passed. WebKit desktop and iPhone size passed 41 with one skipped, on a rerun: the first attempt failed at once because the page was being rebuilt under it. No real iPhone was used.
- Screens: `screens/pub-<state>-<width>.png`. No second fresh review ran on the finished page: two rounds had already been done, and these were looked at by the builder.

### Notes for the skill's owner

`skills/` was not touched. P6's template re-adds its class legend with `ax.add_artist`, which clips it to the axes, so a tight save cuts its right edge on all three datasets; `set_clip_on(False)` on that legend, or `fig.add_artist`, would be the place to look. The checker writes "1 data points". A checker colour hint can name a colour the plate does not use.
