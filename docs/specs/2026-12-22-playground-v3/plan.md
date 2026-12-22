# Playground on skill v3: plan

Tim's ask (2026-12-22): the skill has moved to version 3; rebuild the playground from the skill as it is on GitHub, thoroughly, with several subagents and a Fable review at the end.

## Source

`origin/skill/v3` at 1c41ae4, merged into `demo/pyodide` as bc28f2e (clean merge). Master on GitHub is still v2. The plates are discovered from `skills/matplotlib/atlas/*.py` at build time, so a later merge of new plates needs no page work. `skills/` is read-only for this work.

## What v3 is, for the page

- An atlas of 27 finished figures on real data (`atlas/<slug>.py` + `.jpg`), each with a docstring that says what form it is and when to use it (`atlas/index.md`).
- A house look: Source Sans 3 and Source Serif 4 from `skills/matplotlib/fonts/`, grounds and palettes chosen per subject.
- The thirteen patterns, unchanged, now called the classic look.
- `scripts/proof.py`: a proof sheet (whole figure, phone width, greyscale, colour-blind, busiest regions) and the list of printed numbers. `check_figure.py` now judges text against its real ground.

## Spike result (2026-12-22, Pyodide 314.0.8 in Node, plates run unmodified)

The plates find the repo with `Path(__file__).resolve().parents[3]`, register the fonts themselves, read `data/raw/atlas/*` or `data/raw/public/*`, and save `figures/<slug>.png` and `.pdf` without a tight bbox. With the repo layout mirrored in the Pyodide file system and `__file__` set, 26 of 27 ran as written (the 27th, paper-composite, only lacked `data/raw/weibull/`, which the spike had not mounted). Draw time is 0.2 to 0.6 s for 17 plates, 0.8 to 3.3 s for 7 (alluvial 3.3, winter-sky 2.8, daylight-carpet 2.1, quake-globe 1.4, state-tiles 1.2, horizon 1.0, streamgraph 0.9). Two need scipy: relief-map 16.6 s and phase-field 39.5 s. PNGs are 150 KB to 2.9 MB. Fonts are 11 TTFs, about 3.5 MB. Plate data is about 3.2 MB in all.

## Design

The page stays the minimal playground: one screen, under 75 visible words, no new sections. What changes is what is on the bench.

1. **The atlas is the front of the page.** A two-way switch over the strip, `Atlas` and `Everyday`. Atlas (default) holds the 27 plates; Everyday holds the classic patterns as they are today, with their plain-matplotlib comparison, presets and own-data mapping.
2. **Plates run as written.** The editor shows the plate's script byte for byte. The runtime mirrors the repo layout, sets `__file__`, and shows the PNG the script itself saved (no re-crop, the script's own ground). The PDF save is skipped in the browser. The downloaded `.py` is the file from the skill.
3. **Lazy by plate.** First view ships one plate's picture and script. Fonts load with Python. A plate's data loads when the plate is opened. scipy loads only for the two plates that import it. Budgets: first view stays where it is; each plate's lazy cost and the total are measured and recorded.
4. **Live where it is honest.** Live typing and scrubbing stay on for plates that draw in about a second; slower plates redraw on a longer pause; the two scipy plates draw on Run only, with a longer watchdog and the static picture until then.
5. **Proof.** One new control, `proof`, beside png/svg/py: the v3 proof sheet for the chart on the bench, built in the browser if Pillow loads in Pyodide at a fair cost, else left out and recorded.
6. **Things to try.** Each plate gets one or two presets that show its technique (exact-count edits, checked by the build), and its numbers scrub like any others.
7. **Copy.** The skill is for coding agents, not Claude Code only (Tim, 2026-12-22). The subtitle, the install line and the "Get the skill" target follow the v3 README.
8. **Own data.** Plates take no CSV (no `roles:`); they dim, as P6 and P9 do.

## Packets

- **A, foundation (first, alone):** build, runtime, worker, manifest, checker hookup, palettes parser, budgets, G2 to G4. Ends with every plate drawing in the page through a plain strip.
- **B, the bench (after A, parallel with C):** the Atlas/Everyday switch, plate-aware chart panel (tall and wide pages, dark grounds, full-size view), copy, phone.
- **C, try and proof (after A, parallel with B):** presets for every plate, scrub quality on plates, the proof control.
- **D, integration:** all gates, G5 tests for the new behaviour, axe, screenshots at 1440 and 390, README and spec record, dist.
- **Review:** a fresh Fable agent reviews the built page and the diff without my conclusions; findings are fixed before the preview is updated.

## Not doing

Restyling the patterns to the house look (the skill has not), changing anything under `skills/`, publishing to tvhahn.com.
