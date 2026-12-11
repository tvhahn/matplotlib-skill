# 51 -- Next Patterns: P10 to P13, Checker Rules C1 to C6

## What Changed

- Four new pattern files, seven template blocks: `P10-slope-dumbbell.md` (slope chart for eight items or fewer, dumbbell for more), `P11-stacked-bar.md` (stacked and 100% stacked bars), `P12-area-band.md` (line with a confidence band, stacked area) and `P13-confusion-calibration.md` (confusion matrix, calibration curve with a histogram).
- `other-charts.md` gained two blocks (scatter with fit line, dot and interval), more line/scatter/histogram guidance and a "Requests to redirect" table (pie, dual axes, box, 3D, radar). Its line-chart block now nudges end labels down from the top of the axes as well as up from the bottom, and passes `annotation_clip=False`; before, a label pushed above the axes disappeared.
- `check_figure.py` gained six WARN rules: C1 non-dimgrey titles and axis labels, C2 look-alike series colours, C3 marks or text too pale to read, C4 bars on an axis without zero, C5 `$` pairs that switch on mathtext, C6 labels too big for their bar segment. `tests/test_check_figure.py` has one triggering and one passing figure per rule.
- Harness: `tests/test_patterns.py` dispatches fixtures by exact pattern number and loads per-pattern fixture modules from `tests/pattern_fixtures/<stem>.py`. Two new prediction CSVs under `data/raw/precomputed/p13/` (out-of-fold Gaussian naive Bayes, fixed seed) and nine new benchmark prompts.
- SKILL.md: four table rows, two disambiguation sentences (confusion matrix is P13, not P7; before/after is P10, not P5), new chart names in the description, and the step-5 sentence lists what the new checker rules report. `style-reference.md` has six new figure-sizing rows.

## Why

Plan: `docs/specs/2026-12-10-skill-next-patterns/plan.md`. Requests for composition (stacked bars, stacked area), change between two points (slope, dumbbell), trends with uncertainty (confidence bands) and the two most common classifier charts after PR/ROC (confusion matrix, calibration curve) all fell through to the "anything else" row of `other-charts.md`, which has no template for them. The October v2 judges also named colour defects the checker could not measure ("AMZN and IBM blues too similar", a pale yellow line "barely readable", plain default-looking titles from Haiku), which C1 to C3 now catch.

## Prompt Used

No prompt. Every PNG here is a template block extracted from its pattern file, wrapped as a standalone script (imports, the block, PDF and PNG saves at `dpi=150, bbox_inches="tight"`) and run on its test dataset through `uv run skills/matplotlib/scripts/check_figure.py`. Some titles read "Chart Title" and some labels "Start"/"End" because the templates are unedited; the demo hand-off files in `docs/specs/2026-12-10-skill-next-patterns/demo-handoff/` substitute real names. The packet notes in this folder give the details: `P10-P11-notes.md`, `P12-P13-notes.md`, `checker-other-charts-notes.md`.

**Benchmark: not run.** The nine new benchmark prompts (`p10-*` to `p13-*`, `x-penguins-errorbars`, `x-planets-pie`) exist in `scripts/benchmark_prompts.yaml`, but neither the baseline on the old skill nor the run on the finished skill has been made. It calls the `claude` CLI and needs Tim's approval (about $15 to $20 for 90 runs at the October costs). There is therefore no baseline-versus-final table of checker ERROR counts and judge scores yet.

## Observations

Every block, wrapped as a standalone script with the merged checker (C1 to C6 active), reports 0 ERROR, 0 STYLE and 0 WARN:

| Block | Test dataset | Subtitle the template computed |
|---|---|---|
| P10 / 0 slope | `healthexp`, life expectancy 1980 vs 2020 | USA: +3.3 from 1980 to 2020; the other 5 changed by +6.5 to +8.6 |
| P10 / 1 dumbbell | `gapminder`, 12 most populous countries, 1952 vs 2007 | Vietnam changed most (+33.8), United States least (+9.8); median +24.7 |
| P11 / 0 stacked bar | `seattle_weather`, share of days by weather type per month | Rain is 66% of the total in Feb and 13% in Jul |
| P12 / 0 band | `fmri`, parietal region, two events | stim peaks at 0.283 (x = 6); bands = 95% CI of the mean across 14 subjects |
| P12 / 1 stacked area | `iowa_electricity`, 2001 to 2017 | Renewables grew from 3.5% to 38.8% of the total between 2001 and 2017 |
| P13 / 0 confusion matrix | `penguins_predictions.csv` | Accuracy 80% on 342 predictions; 71% of Chinstrap (48 of 68) are predicted as Adelie |
| P13 / 1 calibration | `breast_cancer_predictions.csv`, 10 bins | Scores of 0.40–0.50 (mean 0.44) are positive 57% of the time: predicted too low |
| other-charts / 4 fit line | `mpg`, horsepower vs mpg | metric box: slope −0.158, R² 0.61, n 392 |
| other-charts / 5 dot and interval | `penguins`, body mass by species and sex | Dot = mean; line = 95% confidence interval; n = 34 to 73 per group |

Robustness renders, all with no ERROR (and 0 WARN in the packet runs): slope on `healthexp` 1970 to 2020 with Canada dropped (`P10-0-robust-healthexp-1970-2020.png`); stacked bar on `titanic` class by survival and on `iowa_electricity` shares by year (`P11-0-robust-*.png`); band on `chickweight`, four diets (`P12-0-band-chickweight.png`); stacked area on `seattle_weather` by month, 48 months and 12 months of year (`P12-1-area-seattle-*.png`); confusion matrix on the thresholded cancer predictions (`P13-0-confusion-cancer-binary.png`); calibration with 5 and 15 bins (`P13-1-calibration-cancer-5bins.png`, `-15bins.png`). The `*-before-plain.png` files are the plain-matplotlib counterparts from the demo hand-off.

Numbers checked against the data: the confusion-matrix counts equal `pd.crosstab` on the CSV, and the printed row rates sum to 100% (largest-remainder rounding). Expected calibration error = Σ (n_b / N) · |observed rate_b − mean predicted_b| over equal-width bins: 0.0487 with 5 and 10 bins, 0.0665 with 15 bins; a second implementation agrees.

Deviations from the plan: P11 picks its focus segment as the largest average share, which on Seattle is rain, not sun (the plan's 23% January / 73% July story); the demo catalog draft has a `focus-sun` preset. C1 shipped as WARN, not STYLE, so no new rule can fail the pattern tests; it flagged P6's default-black `$x_0$`/`$x_1$` axis labels, which commit 4f6da02 coloured dimgrey.

Known limits: the stacked area picks its accent layer from the first and last x only, so on 48 noisy months it picks snow; the band's default finding is the top series' peak, which on monotonic growth is the last point; four overlapping bands get muddy; C3 compares text on a `fill_between`, `stackplot` or pie wedge against white and can WARN falsely; the confusion-matrix subtitle is wider than a 2×2 or 3×3 matrix, which leaves white space on the right.

## Before vs After

- **Before:** `P12-0-before-plain.png`, `P12-1-before-plain.png`, `P13-0-before-plain.png`, `P13-1-before-plain.png` in this folder (library defaults on the same data). P10 and P11 have before-scripts in `demo-handoff/` but no PNG here.
- **After:** the block renders listed under Observations.

## Visual Evaluation

### P10 / 0 Slope chart (`P10-0-slope-healthexp-1980-2020.png`)
- **Observe:** Six lines from a 1980 column to a 2020 column, five in light grey and the USA in dark red with a thicker line. Name and value labels sit at both ends; on the left, the six values within 3.2 years are spread into a readable stack. No axes, no grid; the period names stand above the columns.
- **Compare:** Matches the style reference: `#bdbdbd` context grey with `ACCENT_RED` for the one line that matters, dimgrey text, computed subtitle under a semibold left title, no legend.
- **Judge:** Publishable once the title is set. The eye goes straight to the red line and the subtitle says why. The left label stack is tight (Great Britain and Germany are one line height apart); a little more height would help with more items.
- **Verdict:** PUBLISH

### P10 / 1 Dumbbell (`P10-1-dumbbell-gapminder-1952-2007.png`)
- **Observe:** Twelve rows sorted by change, a hollow dark-grey start dot and a filled blue end dot per row joined by a grey bar, the change printed after each end dot. "Start" and "End" are named once above the top row in their dot colours. Vertical gridlines only.
- **Compare:** Two `CATEGORICAL` colours plus fill encode the periods twice; no legend; x grid only because the axis carries the values. Labels and ticks dimgrey.
- **Judge:** Clear and readable. The period names are template placeholders ("from Start to End" in the subtitle) until the demo substitutes the years. The grey connectors are heavy enough to compete slightly with the dots.
- **Verdict:** PUBLISH

### P11 / 0 Stacked bar (`P11-0-stacked-seattle-weather.png`)
- **Observe:** Twelve 100% bars, rain on the baseline in blue, the other four weather types in greys stacked above, white edges between segments. Shares are printed in white inside the large segments only; segment names sit beside the December bar in stack order, rain in blue and semibold.
- **Compare:** Signature present: focus segment on the baseline in the accent, white edges, threshold-based in-segment labels, direct names instead of a legend. No y axis because shares are printed.
- **Judge:** Reads well; the seasonal swing in rain is obvious. The dark-grey "sun" segment is nearly as heavy as the blue, so it competes with the focus; a lighter grey ramp would push it back. The snow/drizzle/fog names are close together but do not touch.
- **Verdict:** POLISH

### P12 / 0 Line with band (`P12-0-band-fmri.png`)
- **Observe:** Two lines (stim red, cue blue) with same-hue bands at low alpha and no band edges, a lightgrey panel frame, end labels at the right in the line colours, horizontal gridlines.
- **Compare:** `CATEGORICAL` in order; band meaning and subject count in the subtitle; direct labels; panel frame. All Signature items visible.
- **Judge:** Publishable. The stim peak and its interval stand out first. Where the two bands overlap (timepoints 0 to 3 and 9 to 11) the colours mix but stay legible with two series.
- **Verdict:** PUBLISH

### P12 / 1 Stacked area (`P12-1-area-iowa.png`)
- **Observe:** Three layers (fossil fuels at the bottom in mid grey, renewables in blue, nuclear in light grey) with thin white lines between them, y from zero, labels with the final share at the right edge.
- **Compare:** Largest layer at the bottom, accent on the focus layer, greys for the rest, right-edge labels, no legend, no panel frame (the area defines its own edge).
- **Judge:** Publishable. Renewables' growth is the first thing you see and the subtitle quantifies it.
- **Verdict:** PUBLISH

### P13 / 0 Confusion matrix (`P13-0-confusion-penguins.png`)
- **Observe:** A 3×3 grid of square cells on a light-to-dark cubehelix map, white borders, count and row rate printed in each cell, "True" on the rows and "Predicted" on the columns, no colour bar. The Chinstrap-as-Adelie cell (71%) is visibly dark off the diagonal.
- **Compare:** Signature present; the subtitle names the largest confusion, computed from the data. Cell text colour is chosen for contrast, as in P7.
- **Judge:** Publishable. The subtitle is wider than the matrix, which leaves white space on the right of the image.
- **Verdict:** PUBLISH

### P13 / 1 Calibration curve (`P13-1-calibration-cancer-10bins.png`)
- **Observe:** A square framed panel with a grey dashed diagonal labelled "Perfectly calibrated", a dark navy binned curve with markers, an ECE metric box top left, and a short grey histogram of predicted probabilities underneath on the shared 0–1 x axis.
- **Compare:** Grey reference, markers, histogram, frames, equal 0–1 axes and the metric box are all present; the top panel has no grid, the histogram a value-axis grid only.
- **Judge:** Publishable. The subtitle runs slightly past the right edge of the panels, which `bbox_inches="tight"` keeps in the image.
- **Verdict:** PUBLISH

## Files Modified

- `skills/matplotlib/SKILL.md`, `skills/matplotlib/style-reference.md` (Figure sizing)
- `skills/matplotlib/patterns/P10-slope-dumbbell.md`, `P11-stacked-bar.md`, `P12-area-band.md`, `P13-confusion-calibration.md` (new), `other-charts.md`
- `skills/matplotlib/scripts/check_figure.py`
- `tests/test_patterns.py`, `tests/test_check_figure.py` (new), `tests/pattern_fixtures/*.py` (new)
- `scripts/generate_precomputed.py`, `data/raw/precomputed/p13/*.csv` (new), `data/datasets.yaml`, `scripts/benchmark_prompts.yaml`, `scripts/chart-test-container.sh`
- `README.md`, `CLAUDE.md`, `CONTRIBUTING.md`

## Lessons Learned

- Computing the subtitle from the data is what makes a template generic: each block states its finding with numbers it derived, so the same code tells a different, correct story on a robustness dataset.
- Direct labels need two-way nudging. Pushing labels up from the bottom alone moves them out of the axes when the series end near the top, and `annotate` hides an annotation whose anchor is outside the axes. Both P12 and the `other-charts.md` line block now push up, then down from the top, with `annotation_clip=False`.
- Colour rules need exemptions to be usable: sequential ramps, faint grey context lines, a label in its own series colour and `$R^2$` mathtext are all correct practice that a naive rule would flag.
- Without the benchmark, the gain from these patterns is still an expectation; the next step is the approved baseline-versus-final run.
