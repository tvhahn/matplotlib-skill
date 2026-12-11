# Skill next patterns: plan (2026-12-10)

Status: plan only, nothing implemented. Branch `skill/next-patterns` (worktree `/home/tim/Documents/matplotlib-skill-patterns`). Review gate: Tim approves the pattern set and the open questions in section 7 before any packet starts.

## 1. Summary

The skill has nine full patterns plus four short templates in `other-charts.md`. It covers ranking, distribution, correlation, two ML charts and small multiples well. It has no template for three of the most common analytical questions: how a composition splits (stacked and 100% bars, stacked area), how values changed between two points (slope, dumbbell), and how uncertain a line is (mean with a confidence band). It also has no template for the two classifier charts that data scientists request most after PR/ROC: the confusion matrix and the calibration curve. This plan adds four patterns (P10 to P13, seven template blocks), five small additions to `other-charts.md`, and six checker rules. It splits the work into four packets with separate files.

## 2. What I read and what I did not find

- Read in the worktree: `CLAUDE.md`, `README.md`, `CONTRIBUTING.md`, `skills/matplotlib/SKILL.md`, `style-reference.md`, `patterns/other-charts.md`, the Signature sections of P4, P5, P7 and P8, `scripts/check_figure.py` (`inspect()` in full), `tests/test_patterns.py`, `data/datasets.yaml`, `scripts/benchmark_prompts.yaml`, `docs/benchmarks/2026-10-skill-v2/README.md` and the v2 judge files, `docs/specs/2026-03-23-strategic-direction/README.md`.
- Read in `/home/tim/Documents/matplotlib-skill` (branch `demo/pyodide`): `demo/catalog.yaml` and the `demo/src/before/` listing, to learn what a catalog entry needs.
- Inspiration repos that exist under `/home/tim/Documents`: `Beautiful-Plots` (three folders: Decision Boundary, Lollipop, Violin, all already patterns), `weibull-knowledge-informed-ml`, `arxiv-code-search`, `ml-tool-wear`. Plot calls across them: 193 `plot`, 32 `scatter`, 30 `pcolormesh`, 18 `barplot`, 5 `fill_between`, 4 `violinplot`, 4 `stripplot`, 3 `regplot`, 3 `boxplot`. The figure functions are percentage bars, an early-stop distribution, a correlation bar chart, spectrograms, a Weibull PDF/CDF example, k-fold PR/ROC curves, and multi-panel predicted-versus-true RUL figures. The charts in those repos that the skill does not template are: lines with a filled band, a fitted line through a scatter, and box plots.
- "That other repo we looked at": not identified. Tim said it in the session that started this work, and the orchestrator there did not know the referent either. `docs/idea-garden/` is an empty stub (one README line) in this worktree, in `matplotlib-chart-skill` and in `matplotlib-skill`. No spec names an external repo with chart ideas. The Claude Code session logs for the `matplotlib-chart-skill` project contain no GitHub links other than dataset sources and Tim's own repos; I did not complete a search of the logs of other projects. The only earlier written ideas for more charts are the README wishlist (stacked/100% bar, `fill_between` area, slope chart) and the March strategic-direction panel (scatter first, since delivered in `other-charts.md`). This is an open question for Tim (section 7).
- `/home/tim/Documents/matplotlib-chart-skill/gallery-archive/` has folders 00 to 50; none is about a new chart type. There is no `logs/` folder there.

## 3. Gaps

### 3.1 Measured (v2 benchmark, October 2026)

The benchmark has 12 prompts: 8 pattern prompts and 4 off-pattern prompts (line, scatter, histogram, grouped comparison). The off-pattern prompts score lower and the judges' defects repeat:

- Line (`x-stocks-line`, scores 7, 8, 6): series tangled on a linear scale, two blues too similar, end labels crowding, one pale yellow line barely readable.
- Scatter (`x-gapminder-scatter`, 8, 7, 7): two continents drawn in the same red, a full two-axis grid plus a frame, labels sitting on dense clusters.
- Histogram (`x-taxis-hist`, 8, 9, 7): an unexplained spike, a nearly invisible reference line, a vague y label.
- Grouped bar (`x-titanic-grouped`, 8, 7, 7): a reference line through labels, redundant axis ticks next to value labels, a subtitle number that disagrees with a bar label.

These defects are in charts the skill already templates. They drive the `other-charts.md` and checker items in section 4, not the new patterns.

### 3.2 Not measured

No benchmark prompt asks for a stacked bar, an area chart, a slope chart, a confidence band, a confusion matrix or a calibration curve. "The skill handles these poorly" is therefore an expectation, not a result. What is certain is the routing: each of these requests lands on the `other-charts.md` row "anything else", which has no template for it, so the model improvises from the invariants alone. Packet A adds prompts for each and runs a baseline on the current skill before the new patterns merge, so the gap and the gain are both measured.

### 3.3 From common practice

Requests a data scientist makes often, grouped by the question asked:

| Question | Typical request | Today |
|---|---|---|
| Composition | "stacked bar of X by Y", "share of each source over time", "pie chart of…" | No template |
| Change between two points | "before vs after", "2019 vs 2024 by team", "which went up and which went down" | No template; P5 is min/avg/max, not before/after |
| Trend with uncertainty | "mean with confidence band", "learning curve with std across seeds", "forecast with interval" | No template; Tim's own repos use `fill_between` |
| Classifier quality | "confusion matrix", "calibration curve", "reliability diagram" | P9 covers PR/ROC only; P7 has no confusion-matrix guidance |
| Estimate with error | "bar chart with error bars", "mean ± CI by group" | No template |
| Fit | "scatter with regression line", "predicted vs actual" | Scatter template has no fit line |
| Group distributions | "histogram of X for A and B", "box plot" | Histogram is single-group; no box plot guidance |

## 4. Proposed additions, ranked by value

Ranking weighs request frequency, how far a hand-made default chart falls short, and how well the result shows on the demo page.

### 4.1 P11 Stacked bar (composition) — rank 1

- **File:** `patterns/P11-stacked-bar.md`, one block.
- **Use for:** Parts of a whole across categories or periods; 100% stacked shares; counts split by a second variable.
- **Signature:** (1) the segment the chart is about sits on the baseline and carries the accent colour, the others are greys or one sequential ramp; (2) white segment edges; (3) in-segment value labels only where the segment is large enough to hold them, computed from a threshold; (4) segment names as direct labels beside the last bar, in stack order, in place of a legend.
- **Guidance to include:** 100% when the question is share, absolute when it is volume; at most five segments, fold the rest into "Other"; horizontal when category names are long; a single 100% bar is the answer to a pie-chart request.
- **Test dataset:** `seattle_weather` (`data/raw/public/seattle_weather.csv`, exists): share of days by weather type per month, 12 bars by 5 segments. The data has a clear takeaway (sun is 23% of January days and 73% of July days) and two very small segments (snow, drizzle) that exercise the label threshold. The fixture writes a long-format `data.csv` with columns `category, segment, value`.
- **SKILL.md row:** `P11 | patterns/P11-stacked-bar.md | Parts of a whole per category or period: stacked and 100% stacked bars`.
- **Plain counterpart idea:** `df.pivot(...).plot(kind="bar", stacked=True)` with the default tab10 colours, a legend box over the bars, rotated month labels and no share labels.
- **Draft catalog adapter:** read `seattle_weather`, derive month from `date`, `pd.crosstab(month, weather, normalize="index")`, melt to `category, segment, value`.

### 4.2 P12 Area and uncertainty band (`fill_between`) — rank 2

- **File:** `patterns/P12-area-band.md`, two blocks.
- **Use for:** A line with a confidence or min–max band; stacked area for composition over continuous time.
- **Block 0, line with band.** Signature: (1) the band is the same hue as its line at low alpha, with no edge line; (2) the band's meaning is stated in the subtitle or a direct label ("band = 95% CI across 14 subjects"); (3) direct labels at line ends, no legend for four or fewer series; (4) panel frame. Test dataset: `fmri` (`data/raw/public/fmri.csv`, exists): mean signal by timepoint for the two events in the parietal region only (14 subjects per event; the file also has a frontal region, which the fixture filters out), with a 95% interval across subjects, computed in pandas (mean ± 1.96 × sem; no scipy). Fixture columns: `x, series, value`.
- **Block 1, stacked area.** Signature: (1) the largest or most stable series at the bottom; (2) thin white lines between layers; (3) layer names as direct labels inside the layers or at the right edge; (4) y axis starts at zero. Test dataset: `iowa_electricity` (`data/raw/public/iowa_electricity.csv`, exists): net generation by source, 2001 to 2017; renewables grow from 3.5% to 38.8% of the total. Fixture columns: `x, series, value`.
- **Guidance to include:** a stacked area needs three or more time points per series and no negative values; use P11 when x is categorical; use block 0 for learning curves across seeds and for forecasts with intervals.
- **SKILL.md row:** `P12 | patterns/P12-area-band.md | Lines with a confidence band; stacked area over time`.
- **Plain counterpart ideas:** block 0: `sns.lineplot` defaults with a legend titled by the column name and no statement of what the band is; block 1: `ax.stackplot` with default colours and a legend covering the top layer.

### 4.3 P10 Change between two points (slope and dumbbell) — rank 3

- **File:** `patterns/P10-slope-dumbbell.md`, two blocks.
- **Use for:** The same items measured at two points: before/after, first year/last year, model A/model B.
- **Block 0, slope chart (eight items or fewer).** Signature: (1) exactly two x positions with the period names above them, no y axis and no grid; (2) name and value labelled at both ends, with a computed vertical dodge so close values do not overlap; (3) one or two lines in `ACCENT_RED` or `#4575b4` and the rest grey; (4) the subtitle states the change that matters. Test dataset: `healthexp` (`data/raw/public/healthexp.csv`, exists): life expectancy in 1980 and 2020 for six countries. Use 1980, not 1970: Canada has no 1970 value. The 2020 values cluster (80.4, 81.1, 81.7, 82.3), so this dataset tests the dodge step; the USA rises least (73.7 to 77.0) and is the highlighted line. Fixture columns: `item, period, value`.
- **Block 1, dumbbell (more than eight items).** Signature: (1) one row per item, two dots joined by a line, sorted by the later value or by the change; (2) the two periods distinguished by colour and by filled versus hollow marker, named once in a direct label on the first row; (3) the change printed at the row end only when it is the point of the chart; (4) no legend. Test dataset: `gapminder` (`data/raw/public/gapminder.csv`, exists): life expectancy in 1952 and 2007 for the twelve most populous countries in 2007 that have a value in both years. The condition matters: Russia is in the top twelve by population and has no 1952 value, so the fixture drops incomplete rows with `dropna(subset=[...])` before ranking. Fixture columns: `item, start, end`.
- **Relation to P5:** P5 stays min/avg/max. Its table row gains nothing; the P10 row says "two points", which separates them.
- **SKILL.md row:** `P10 | patterns/P10-slope-dumbbell.md | Change between two points per item: slope chart (≤ 8 items), dumbbell (more)`.
- **Plain counterpart ideas:** block 0: six default-coloured lines with a legend and a full y axis, or a grouped bar of the two years; block 1: a grouped horizontal bar with 24 bars.

### 4.4 P13 Classifier diagnostics (confusion matrix and calibration) — rank 4

- **File:** `patterns/P13-confusion-calibration.md`, two blocks.
- **Use for:** Confusion matrices; calibration (reliability) curves.
- **Block 0, confusion matrix.** Signature: (1) rows are true classes and columns are predicted classes, labelled "True" and "Predicted"; (2) colour encodes the row-normalised rate on one sequential light-to-dark map, and each cell prints the count with the rate beneath; (3) square cells, white cell borders, no colour bar when the rates are printed; (4) the subtitle names the largest off-diagonal confusion, computed from the data. Built with `pd.crosstab`, no sklearn.
- **Block 1, calibration curve.** Signature: (1) the diagonal "perfectly calibrated" reference in grey; (2) the binned curve with markers, bins computed with numpy; (3) a short histogram of predicted probabilities under the curve on a shared x axis; (4) panel frame, equal 0–1 axes, expected calibration error in a metric box.
- **Test datasets (new CSVs, no `.npz`):** `data/raw/precomputed/p13/penguins_predictions.csv` (`y_true, y_pred`, three species) and `data/raw/precomputed/p13/breast_cancer_predictions.csv` (`y_true, y_prob`). Both come from a new `generate_p13()` in `scripts/generate_precomputed.py`, which already imports sklearn and already loads both source files for P6 and P9: out-of-fold predictions from 5-fold cross-validation with a fixed seed. Use a deliberately simple model (for example Gaussian naive Bayes on two features) so the matrix has off-diagonal cells and the calibration curve departs from the diagonal. The templates and the test use only pandas and numpy.
- **Why a new file and not P7 or P9:** a model reads one pattern file per request. Adding a confusion block to P7 or a calibration block to P9 would add those tokens to every heatmap and every PR/ROC request.
- **SKILL.md row:** `P13 | patterns/P13-confusion-calibration.md | Confusion matrices; calibration (reliability) curves`. Add to the disambiguation lines under the table: "A confusion matrix is P13, not P7."
- **Plain counterpart ideas:** block 0: `sns.heatmap(cm, annot=True)` with the default rocket map, raw counts only and a colour bar; block 1: one default line and a dashed diagonal with a legend in the plot area.

### 4.5 `other-charts.md` upgrades — rank 5

All new blocks are appended after the existing four, in the order below, because `tests/test_patterns.py` and the demo catalog address blocks by index. Existing block code changes only where listed, and every such change is flagged for the demo branch.

1. **Line chart guidance (text only):** when series ranges differ by more than about 10×, use a log axis or index each series to 100 at the start; when end labels are closer than one line height, dodge them with the same step P10 uses; with more than six series, colour one or two and grey the rest. Source: the three `x-stocks-line` judgements.
2. **Scatter guidance and one appended block (index 4), "Scatter with fit line":** OLS line from `np.polyfit`, slope and R² in the metric box, grey points with the line in `#4575b4`. Test dataset: `mpg` (horsepower versus mpg), columns `x, y`. Guidance text: with more than six groups, do not reuse a hue; highlight or facet. Source: `x-gapminder-scatter` judgements, and `regplot` and predicted-versus-true figures in Tim's repos.
3. **Histogram guidance (text only):** for two or three groups, use shared bin edges with `histtype="step"` outlines or stacked small panels, never overlapping filled bars; name the y axis by what is counted; annotate any spike. Source: `x-taxis-hist` judgements.
4. **One appended block (index 5), "Dot and interval":** mean with a 95% interval per group as a dot and a horizontal line, sorted, for requests worded "bar chart with error bars". Test dataset: `penguins` (body mass by species and sex), columns `group, value`. Signature: dot plus interval, not a bar plus whiskers; the interval's meaning stated in the subtitle.
5. **A "Requests to redirect" table (text only, about six rows):** pie or donut → P1 for more than four slices, or a single 100% bar from P11; dual y axes → two stacked panels with a shared x axis (P8); box plot → P4 with `sns.boxplot` (white fill, grey strip) in place of the violin; 3D bars → P7 heatmap or P8; radar → P1 small multiples. One closing sentence: if the user insists on the original chart type, make it and apply the invariants.

### 4.6 Checker rules — rank 6

`inspect()` today checks text collisions, legends and annotations on data, panel overlap, tiny text, empty panels, spines, tick marks, fonts, legend frame, and the save kwargs. It does not check colour or axis integrity. Proposed rules, each tied to a judged defect or a written invariant:

| # | Rule | Severity | Source |
|---|---|---|---|
| C1 | Title or axis-label colour is not dimgrey | STYLE | Invariant 4 in `style-reference.md` is not checked; Haiku produced "plain, default-looking" titles |
| C2 | Two line or scatter series in one panel have nearly the same colour (CIELAB distance under a threshold) and the same line style and marker | WARN | "AMZN and IBM blues too similar", "Europe and Africa both red" |
| C3 | A line, marker or text colour has contrast under about 1.6:1 against white | WARN | "AMZN pale yellow line barely readable"; the `#fee090` caution in `style-reference.md` |
| C4 | A linear value axis with bars does not include zero | WARN | Step 6 of SKILL.md asks for this by eye only |
| C5 | A text string holds two or more unescaped `$` | WARN | The mathtext trap already described in `style-reference.md` |
| C6 | A text placed inside a bar segment is wider or taller than the segment | WARN | Needed for P11 in-segment labels |

Known risks to test: C4 must judge the axis limits, not each rectangle's `bottom`, so stacked segments pass; it must skip log axes and histograms' x axis, and P3 on the CO2 data must still pass. C1 must exempt annotations and direct labels drawn in a data colour. C2 must exempt every deliberate grey context series, opaque or not: the "colour one or two, grey the rest" convention (P10 slope lines, the line-chart guidance) puts several identical grey lines in one panel on purpose, as do the fold curves in P9 and the individual chicks in P8. The rule applies to chromatic series only. C3 must apply to data marks and text only, not to reference lines, baselines or panel frames: `lightgrey`, which `style-reference.md` prescribes for baselines and frames, has a contrast of 1.5:1 against white and would be flagged; `#fee090` is 1.29:1 and `#bdbdbd` is 1.88:1, so a 1.6:1 threshold catches the yellow and passes the emphasis grey. Only C1 is STYLE, so only C1 can fail `tests/test_patterns.py`; the others report as WARN and are resolved in the workflow's step 5.

### 4.7 Considered and deferred

- **Ridgeline:** strong on a showcase page (`seattle_weather` daily maximum temperature by month works), but requested less often than the four above, and its overlapping axes will trip the checker's panel-overlap and per-panel spine rules. First candidate for the next round, after the checker learns to recognise it.
- **Waterfall:** a business chart with no natural dataset in `data/`; would need a new synthetic CSV.
- **Small-multiple lines:** P8 already does this (the chickweight benchmark scored 9). No new pattern.
- **Pair plot, bubble chart, box plot as a full pattern:** covered by the redirect table or by one guidance line.

## 5. Constraints

- `sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")` and `sns.despine(left=True, bottom=True)` are immutable. The invariants and palette definitions in `style-reference.md` do not change. The only edit to that file is four new rows in the "Figure sizing" table.
- Every new ```python block must pass `tests/test_patterns.py`: it runs under matplotlib, seaborn, pandas and numpy only (no sklearn, no scipy), reads generic names (`data.csv` with generic columns), and produces a figure with 0 ERROR and 0 STYLE from `check_figure.inspect()`.
- New pattern files follow the existing shape: "Apply style-reference invariants", one template per block, then **Signature** (two to four items) and **Guidance**. Target 3 to 5 KB per file, the size of P1 to P9.
- SKILL.md stays lean: four table rows, one or two disambiguation lines, and chart names added to the frontmatter description. The description is 609 characters now; `test_skill_frontmatter` caps it at 1024 and requires "Use when". Budget: at most 150 more characters (for example "stacked bar, slope, area, confusion matrix, calibration"). No change to the workflow steps.
- `tests/test_patterns.py` dispatches fixtures with `stem.startswith("P1")`, which also matches `P10` to `P13`. The dispatch must change before any new pattern file lands (Packet A, phase 1).
- `other-charts.md` block indices 0 to 3 are fixed; the test's `else` branch currently hands tips data to every index above 2, so each appended block needs its own fixture.
- Demo coupling: `demo/catalog.yaml` on `demo/pyodide` pins `pattern_file`, `block` and exact substitution counts for P1, P3, P5 and P7 block 0. This plan does not edit those four blocks. If C1 or any other rule forces an edit to an existing template, the packet reports the exact old and new text so the demo catalog can be updated.
- New datasets are CSV, registered in `data/datasets.yaml` with source, licence and pattern numbers, because the demo catalog's `dataset:` field must be a manifest name.
- Markdown in the repo is one paragraph per line. No commits to `master`; work stays on `skill/next-patterns`. The benchmark calls the `claude` CLI and costs money; it runs only with Tim's approval.

## 6. Work packets

Four packets for Opus engineers. Files do not overlap between packets. Sequence: A phase 1 first; then B, C and D in parallel; then A phase 2.

The pytest command for every packet, from `CLAUDE.md`:

```bash
uv run --no-project --with pytest --with matplotlib --with seaborn --with pandas --with numpy \
    pytest tests/test_patterns.py -q
```

Each pattern packet also hands the demo three things per block, saved under `docs/specs/2026-12-10-skill-next-patterns/demo-handoff/`: the dataset name in `datasets.yaml`, a draft catalog `adapter:` snippet that maps the dataset to the template's generic columns, and a runnable "plain matplotlib" counterpart script named `<pattern>-<block>-before.py` (what a competent person would write by hand with library defaults, on the same data).

### Packet A — Harness, data and integration

**Owns:** `tests/test_patterns.py`, `scripts/chart-test-container.sh`, `scripts/generate_precomputed.py`, `data/raw/precomputed/p13/*.csv`, `data/datasets.yaml`, `skills/matplotlib/SKILL.md`, the "Figure sizing" table in `skills/matplotlib/style-reference.md`, `scripts/benchmark_prompts.yaml`, `README.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `docs/gallery/51-next-patterns/README.md`.

**Phase 1 (before B, C, D start):**

1. Replace the `startswith` chain with an exact match on the pattern number (`re.match(r"P(\d+)-", stem)`), and add a hook: if `tests/pattern_fixtures/<stem>.py` exists, the test loads it by path with `importlib` (the file names contain hyphens) and calls its `setup(idx, tmp, RAW)` to get the globals; otherwise it uses the existing built-in fixtures. Each pattern packet then adds only its own fixture module. Move the `other-charts` fixtures into `tests/pattern_fixtures/other-charts.py` unchanged, so Packet D owns that file from then on.
2. Add `generate_p13()` and add the two prediction CSVs. `main()` in that script runs every generator, so run `generate_p13()` alone or confirm afterwards that nothing under `precomputed/p3` to `p9` changed; register them, and the new pattern numbers on `seattle_weather`, `fmri`, `iowa_electricity`, `healthexp`, `gapminder`, `mpg` and `penguins`, in `datasets.yaml`.
3. Add benchmark prompts with ground-truth checks: `p10-healthexp-slope`, `p10-gapminder-dumbbell`, `p11-seattle-stacked`, `p12-fmri-band`, `p12-iowa-area`, `p13-penguins-confusion`, `p13-cancer-calibration`, `x-penguins-errorbars`, `x-planets-pie` (a pie request; the check is that shares are readable and correct, whichever form is chosen). With Tim's approval, run them on the current skill as the baseline: `uv run scripts/benchmark.py --label next-baseline --only <ids>`.

**Phase 2 (after B, C, D):** add the four table rows and disambiguation lines to SKILL.md; extend the description within the 1024-character limit; add four figure-sizing rows; update the README pattern grid and table, the "Future Work" paragraph in `CLAUDE.md` (the wishlist is done; ridgeline and waterfall are next), and the "Adding a New Pattern" steps in `CONTRIBUTING.md` (fixture module, checker, datasets manifest); write the gallery README from the packets' notes, following `docs/gallery/TEMPLATE.md`; with approval, re-run the new prompts and the original twelve on the finished skill.

**Acceptance:**

- The pytest command passes with all existing blocks (14) plus all new ones (7 pattern blocks and 2 `other-charts` blocks, 23 in total) and `test_skill_frontmatter`.
- `grep 'sns.set_theme' skills/matplotlib/patterns/*.md` shows one identical line in every file; `grep 'dpi=' skills/matplotlib/patterns/*.md` shows only 150.
- A deliberately misnamed fixture check: a `P10` block does not receive P1's `df` (assert in a test or show it in the report).
- Regenerating the P13 CSVs gives byte-identical files (fixed seed), and `git status` shows no change under `data/raw/precomputed/p3` to `p9`.
- After B, C and D merge: every one of the nine new blocks, wrapped as a standalone script, is re-run through `check_figure.py` with rules C1 to C6 active and gives 0 ERROR, 0 STYLE and 0 WARN. B and C test against the old checker while D is in progress, so this is the first run that combines them; Packet A owns it and sends any failure back to the packet that owns the file.
- Other files that enumerate P1 to P9 are either updated or listed as out of scope in the report: `scripts/chart-test-container.sh` and `scripts/chart-test-container-baseline.sh` (CONTRIBUTING tells contributors to add prompts there) and the commands in `.claude/commands/` (`iterate-skill`, `variation-analysis`, `variation-analysis-single`, `variation-analysis-all`, `autoresearch`). My recommendation: add P10 to P13 prompts to `chart-test-container.sh` only, and leave the baseline script and the autoresearch commands unchanged this round. `scripts/evaluate_skill.py`, `.claude-plugin/` and `src/` do not name pattern numbers.
- SKILL.md grows by no more than about 700 characters; the report states the before and after byte counts.
- If the benchmark runs: a table of checker ERROR counts and judge scores for the new prompts, baseline versus final, in the gallery README. If it does not run, the README says so.

### Packet B — P10 and P11

**Owns:** `skills/matplotlib/patterns/P10-slope-dumbbell.md`, `skills/matplotlib/patterns/P11-stacked-bar.md`, `tests/pattern_fixtures/P10-slope-dumbbell.py`, `tests/pattern_fixtures/P11-stacked-bar.py`, `demo-handoff/P10-*` and `demo-handoff/P11-*`, `docs/gallery/51-next-patterns/P10-P11-notes.md` with PNGs.

**Acceptance:**

- The pytest command passes for the three new blocks.
- Each template, wrapped as a standalone script on its test dataset, gives 0 ERROR, 0 STYLE and 0 WARN from `uv run skills/matplotlib/scripts/check_figure.py <script>.py`.
- Robustness, shown in the gallery note with a PNG each: the slope template on `healthexp` 1970 to 2020 with Canada dropped by `dropna(subset=...)` (five lines, close 1970 values), and the stacked template on `titanic` class by survival (three bars, two segments) and on `iowa_electricity` shares by year (17 bars, three segments). All three pass the checker with no ERROR.
- The engineer reads each PNG in `logs/pattern-renders/` and at 150 DPI against `style-reference.md` and lists in the note: palette source for every colour, title and computed subtitle present, no legend where direct labels exist, dimgrey text, no spines or tick marks, every Signature item visible.
- Every annotated number is computed from the data; the note quotes the subtitle each template produced on its test dataset.
- The three before-scripts run under the same four dependencies.

### Packet C — P12 and P13

**Owns:** `skills/matplotlib/patterns/P12-area-band.md`, `skills/matplotlib/patterns/P13-confusion-calibration.md`, `tests/pattern_fixtures/P12-area-band.py`, `tests/pattern_fixtures/P13-confusion-calibration.py`, `demo-handoff/P12-*` and `demo-handoff/P13-*`, `docs/gallery/51-next-patterns/P12-P13-notes.md` with PNGs.

**Depends on:** the two P13 CSVs from Packet A phase 1.

**Acceptance:**

- The pytest command passes for the four new blocks; none imports sklearn or scipy.
- Standalone-script checker run as in Packet B: 0 ERROR, 0 STYLE, 0 WARN.
- Robustness, with a PNG each: the band template on `chickweight` (weight by time for four diets, four bands); the stacked area on `seattle_weather` monthly day counts by weather type (five layers, two thin); the confusion matrix on a two-class crosstab from `breast_cancer_predictions.csv` thresholded at 0.5; the calibration curve with 5 bins and with 15 bins.
- The confusion-matrix counts equal `pd.crosstab` on the CSV and each row's rates sum to 100%; the note states the expected calibration error and how it is computed.
- Same eyeball checklist against `style-reference.md` as Packet B; four before-scripts run.

### Packet D — Checker rules and `other-charts.md`

**Owns:** `skills/matplotlib/scripts/check_figure.py`, new `tests/test_check_figure.py`, `skills/matplotlib/patterns/other-charts.md`, `tests/pattern_fixtures/other-charts.py`, `demo-handoff/other-charts-*`, `docs/gallery/51-next-patterns/checker-other-charts-notes.md`.

**Acceptance:**

- `tests/test_check_figure.py` has, for each rule C1 to C6, one small synthetic figure that triggers it and one that must not (stacked bars and a log axis for C4; a data-coloured direct label for C1; grey alpha-0.4 context lines for C2). Run with the same `uv run … pytest` environment.
- The pytest command passes for all 14 existing blocks and the two appended blocks with the new rules active. Any existing template that C1 flags is listed with its exact old and new text; a fix inside `other-charts.md` is made here, and a fix needed in P1 to P9 is reported to the orchestrator and not made here.
- `uv run scripts/benchmark.py --recheck <path>` on the stored October runs, if the run folder still exists on Tim's machine (`logs/bench/` is not in this worktree): a count of how many of the 36 v2 charts each new rule flags, with three flagged PNGs checked by eye for false positives. If the folder is gone, the note says so and the synthetic tests stand alone.
- Blocks 0 to 3 of `other-charts.md` keep their order; the file's Contents list and its first heading name the new sections; the file stays under about 11 KB.
- The checker's docstring and its text report list the new rules; the "It reports…" sentence in SKILL.md step 5 is handed to Packet A as a one-line edit.

### After the packets (orchestrator)

Review each packet's PNGs independently of the engineer's note, run the full pytest command once on the merged branch, confirm the two grep consistency checks, and decide with Tim whether `docs/gallery/51-next-patterns/` is tracked in git. The demo branch then adds one catalog entry per new block from `demo-handoff/`.

## 7. Open questions for Tim

1. Which repo is "that other repo we looked at"? I could not identify it (section 2). If it lists chart ideas, compare it against section 4.7 before the packets start.
2. Is the set right: P10 change, P11 stacked bar, P12 area and band, P13 confusion and calibration, with ridgeline and waterfall deferred? Ridgeline is the one I would swap in if the showcase page matters more than request frequency.
3. May Packet A run the benchmark on the new prompts (9 new prompts × 3 models × baseline and final is 54 runs, plus the original 12 prompts × 3 models once on the finished skill is 36 more; 90 runs at the October costs of $0.12 to $0.29 per chart is roughly $15 to $20, before judging)?
4. Should `docs/gallery/51-next-patterns/` be tracked in git, or kept local like `gallery-archive/`?
5. Is the new STYLE rule C1 (dimgrey titles and axis labels) acceptable, given that it can fail the pattern tests, or should it start as WARN?
