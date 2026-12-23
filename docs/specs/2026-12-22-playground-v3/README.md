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
