# Packet D notes: checker rules C1 to C6 and other-charts.md

Plan: `docs/specs/2026-12-10-skill-next-patterns/plan.md` §4.5, §4.6, Packet D. Date: 2026-12-10.

## Checker rules as implemented

All six rules are WARN. C1 was planned as STYLE; the orchestrator moved it to WARN for this round, so no new rule can fail `tests/test_patterns.py`. `check_figure.inspect(fig)` still returns `{"size_in", "n_axes", "issues": [{"severity", "message"}]}`; the rules run in a new helper, `_colour_rules()`, called from `inspect()` before the style-invariant checks. No new dependencies (CIELAB and WCAG contrast are computed with numpy), so the Pyodide demo can ship the file unchanged.

| Rule | What it measures | Threshold | Message (start) |
|---|---|---|---|
| C1 | Colour of the suptitle, `supxlabel`/`supylabel`, every axes title (left, centre, right) and x/y label, colorbar labels included | more than 0.06 from dimgrey in any RGB channel; a label within ΔE 3 of a data colour in the figure is exempt (a label in its series colour) | `title 'T' (panel 0) is #000000 — titles and axis labels are color='dimgrey'` |
| C2 | Pairs of line or scatter series in one panel | CIE76 ΔE < 15 on the opaque colours, same mark type, line style and marker, same faintness (alpha < 0.6 or not); greys (LAB chroma < 10) exempt; a panel whose chromatic series form a sequential ramp (3+ colours, lightness stepping by 4+ L*, hue span ≤ 90°, e.g. cubehelix or `Blues_d`) is exempt; identical colours exempt unless both artists have legend labels (unnamed same-colour artists are one series drawn in pieces, such as dumbbell connectors) | `panel 0: series 'AMZN' and 'IBM' have nearly the same colour (ΔE 6) and style — pick more distinct colours or vary linestyle/marker` |
| C3 | Chromatic lines and markers in data coordinates (greys are reference lines, baselines or context, so `lightgrey` diagonals drawn with `ax.plot` pass; axhline/axvline, panel frames and bar fills are not checked); all text, including legend text | WCAG contrast < 1.6:1, alpha ignored, against white, or against the text's own bbox or the bar it sits in | `panel 0: lines or markers in ['#fee090'] have contrast under 1.6:1 on white — …` and `text 'x' (#dcdcdc) has contrast under 1.6:1 against its background — …` |
| C4 | Each `BarContainer`'s value axis (`orientation` decides x or y) | linear scale whose view interval leaves out 0; log axes skipped; a histogram's bin axis is never the value axis | `panel 0: bars on a y axis from 95 to 106 that leaves out zero — …` |
| C5 | Every visible text string in the figure | two or more unescaped `$` where a pair encloses a plain word (`$6 to $230`) or the closing `$` is followed by a digit (`$50-$100`); `$R^2$`, `$\bf{(a)}$`, `$10^3$` and `\$` pass | `text '…' has unescaped '$' pairs — matplotlib renders the span as math (italic, spaces dropped); write \$ for a literal dollar sign` |
| C6 | `ax.texts` (including `bar_label`) whose centre lies inside a bar rectangle, heatmap panels skipped | text box wider or taller than the bar by more than 1 px | `label '4.0%' (panel 0) is 35x14 px inside a 19x280 px bar segment — drop labels on thin segments or place them outside` |

Design choices that differ from a literal reading of the plan:

- C2 compares opaque colours and puts alpha in the style key. Comparing colours composited over white made P6's alpha-0.3 background mesh (red `#d73027` against orange `#fc8d59`, ΔE 33 opaque) read as ΔE 12 and flagged it.
- C3 ignores alpha, so faint grey context lines (`grey`, alpha 0.4) pass, as the plan's C2 test case requires; the rule targets the colour chosen, not the fade.
- C2 exempts sequential ramps: adjacent shades of a 6-step cubehelix are ΔE 12 to 14 apart and of `Blues_d` 9 to 14, so lines coloured by ordered magnitude, which `style-reference.md` allows, would otherwise be flagged. Two similar blues among other hues (the `x-stocks-line` defect) still are.
- C3 skips grey lines and markers: a ROC chance line or `y = x` diagonal in lightgrey (1.5:1) is drawn with `ax.plot`, not `axhline`. The cost: a pale grey data line passes.
- C5 does not flag every string with two `$`: the style reference prescribes `r"$R^2$"` and `r"$\bf{(a)}$"`, which a count-only rule would flag.

The module docstring lists C1 to C6, and the text report's all-clear line now reads "OK — no overlaps, collisions, colour or axis problems, or style drift found".

Known limits:

- C3's text background knows only white, the text's own bbox and bar rectangles. A white label on a pie wedge, a `fill_between` or `stackplot` area, or an image is compared against white and will WARN. Packet A's `x-planets-pie` prompt may hit this.
- C2 sees `Line2D` and scatter `PathCollection` marks only; `LineCollection` (`hlines`, `vlines`), fills and bars are not compared.
- C6 tests only text whose centre lies in a bar; a label hanging half outside a thin segment is not seen.

## Tests

`tests/test_check_figure.py` (new), 21 tests: one triggering and one passing synthetic figure per rule, plus a return-shape test. The passing cases are the ones the plan names: a data-coloured direct label and a y label in a series colour (C1); eight grey alpha-0.4 context lines, four `#bdbdbd` lines, a faint copy of the highlight red and unnamed dumbbell connectors, 6-step cubehelix and `Blues_d` ramps, and two scatters with per-point alpha arrays (C2; this case crashed an earlier draft); lightgrey axhline/axvline baselines, a dashed lightgrey `y = x` diagonal drawn with `ax.plot`, a `#bdbdbd` line, a white halo, white text on a navy bar and a lightgrey panel frame (C3); stacked bars, a log axis and a histogram far from zero (C4); real mathtext, escaped dollars and a single dollar (C5); a label that fits and `bar_label` edge labels (C6).

```bash
uv run --no-project --with pytest --with matplotlib --with seaborn --with pandas --with numpy --with pyyaml \
    pytest tests/test_patterns.py tests/test_check_figure.py -q
# 46 passed: 23 template blocks (14 existing, 7 in P10-P13, 2 appended here), the fixture-dispatch and frontmatter tests, 21 checker tests
```

## What the new rules flag in existing templates

Every block in `patterns/*.md`, run through `inspect()` with C1 to C6 active (P10 to P13 as they stood on 2026-12-10 during Packets B and C):

| Block | New-rule findings |
|---|---|
| P1-0, P2-0, P3-0 (CO2), P4-0, P5-0, P7-0, P7-1, P8-0 | none |
| P6-0 | C1 twice: `x label '$x_0$' (panel 0) is #262626` and `y label '$x_1$' (panel 0) is #262626` |
| P9-0 | none (its pre-existing WARN, legend covering fold curves, is unchanged) |
| P10-0, P10-1, P11-0, P12-0, P12-1, P13-0, P13-1 | none |
| other-charts 0 to 5 | none |

P6 fix, not made here (P6 is outside Packet D; the demo catalog does not pin P6):

- old: `ax.set_ylabel(r"$x_1$")` → new: `ax.set_ylabel(r"$x_1$", color="dimgrey")`
- old: `ax.set_xlabel(r"$x_0$")` → new: `ax.set_xlabel(r"$x_0$", color="dimgrey")`

## Stored October runs (`--recheck`)

Not run. No run folder exists: `logs/bench/` is absent in `/home/tim/Documents/matplotlib-chart-skill`, `/home/tim/Documents/matplotlib-skill` (only `logs/pattern-renders/`) and this worktree, and `/tmp/matplotlib-skill-bench` is gone. The tracked `docs/benchmarks/2026-10-skill-v2/judgements/runs-v2.json` keeps each run's old checker output and final message but not the chart scripts, so it cannot be re-scored. The synthetic tests stand alone; the counts per rule over the 36 v2 charts will come from Packet A's next benchmark run.

## other-charts.md

Blocks 0 to 3 are unchanged and keep their order; only text around them changed. Size 11,396 bytes (was 7,402).

- Heading and Contents name the three new sections; the intro is one line and says "no numbered pattern" instead of "no P1–P9 pattern".
- Line guidance: never two blues for two series; raise `min_gap` to one line height when end labels touch; more than ~10× apart, log axis or index to 100.
- Scatter guidance: more than six groups, never reuse a colour; trend lines point to the new block.
- Histogram guidance: 2–3 groups as shared-edge `step` outlines or one panel each, never overlapping filled bars; name the y axis by what is counted; explain spikes.
- Block 4, "Scatter with fit line": `np.polyfit` OLS, grey `#bdbdbd` points, `#4575b4` line, fit type, slope, R² and n in a top-right metric box, lightgrey panel frame. Fixture: `mpg`, horsepower → `x`, mpg → `y`. On that data: slope −0.158, R² 0.61, n 392.
- Block 5, "Dot and interval": mean ± 1.96 SE per group, dot plus `hlines` interval, sorted by mean, value label right of each interval, subtitle "Dot = mean; line = 95% confidence interval; n = 34 to 73 per group". Fixture: `penguins`, `species + " " + sex` → `group`, body mass → `value`, rows without sex dropped.
- "Requests to redirect" table: pie/donut, dual y axes, box plot, 3D bars, radar, then "if the user insists, make it and apply the invariants".

`tests/pattern_fixtures/other-charts.py`: block 3 is now `idx == 3` (was `else`); blocks 4 and 5 have their own branches; any other index raises `ValueError`.

Renders: `logs/pattern-renders/other-charts-4.png` and `other-charts-5.png`. Checked by eye: dimgrey title, labels, ticks and metric box; no spines or tick marks; the metric box sits in the empty top-right of the mpg cloud; dot-and-interval rows sorted, labels clear of the intervals.

## Demo handoff

`docs/specs/2026-12-10-skill-next-patterns/demo-handoff/`: `other-charts-4-catalog.yaml`, `other-charts-4-before.py`, `other-charts-5-catalog.yaml`, `other-charts-5-before.py`. Every substitution count was checked against the block text, each adapter was run on the raw CSV, and both before-scripts ran on the adapted `data.csv` with matplotlib, numpy and pandas only.

## SKILL.md step 5 (for Packet A)

Replace the first sentence of the "It reports…" paragraph with:

> It reports text collisions (titles, tick labels, annotations, legends), legends or labels covering data, annotations spilling into other panels, empty panels, tiny text, colour problems (non-dimgrey titles and labels, look-alike series colours, marks or text too pale to read), bars on an axis without zero, `$` pairs that turn on mathtext, labels too big for their bar segment, and style drift (spines, tick marks, legend frame, DPI).
