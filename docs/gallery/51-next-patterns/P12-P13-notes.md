# P12 and P13: Packet C notes (2026-12-10)

Packet C of `docs/specs/2026-12-10-skill-next-patterns/plan.md`: `patterns/P12-area-band.md` (block 0 line with band, block 1 stacked area) and `patterns/P13-confusion-calibration.md` (block 0 confusion matrix, block 1 calibration curve), their fixture modules in `tests/pattern_fixtures/`, and the demo hand-off files `demo-handoff/P12-*` and `demo-handoff/P13-*`.

## How the renders were made

Each block was extracted from the `.md` file, wrapped as a standalone script (imports, the block inside `main()`, PDF and PNG saves at `dpi=150, bbox_inches="tight"`) and run through `uv run skills/matplotlib/scripts/check_figure.py chart.py`. The robustness cases change only the data and these lines: the title, the axis-label placeholders `"X (units)"` and `"Value (units)"`, `n_label` (chickweight: `"chicks"`) and `n_bins` (calibration). No template code was changed per dataset. The checker at the time of the run already contained Packet D's rules C1 to C6 (docstring lists them; C1 reported as WARN).

## Checker results

All ten renders: 0 ERROR, 0 STYLE, 0 WARN ("OK — no overlaps, collisions, colour or axis problems, or style drift found").

| PNG | Block | Data | Subtitle the template produced |
|---|---|---|---|
| `P12-0-band-fmri.png` | P12 / 0 | `fmri`, parietal region, 2 events | stim peaks at 0.283 (x = 6); bands = 95% CI of the mean across 14 subjects |
| `P12-0-band-chickweight.png` | P12 / 0 (robustness) | `chickweight`, 4 diets | Diet 3 peaks at 270 (x = 21); bands = 95% CI of the mean across 9–20 chicks |
| `P12-1-area-iowa.png` | P12 / 1 | `iowa_electricity`, 2001–2017 | Renewables grew from 3.5% to 38.8% of the total between 2001 and 2017 |
| `P12-1-area-seattle-48-months.png` | P12 / 1 (robustness) | `seattle_weather`, days per calendar month by weather type, 48 months, 5 layers | snow fell from 22.6% to 0.0% of the total between Jan 2012 and Dec 2015 |
| `P12-1-area-seattle-month-of-year.png` | P12 / 1 (robustness, extra) | `seattle_weather`, days per month of year summed over 2012–2015, 12 points | rain grew from 49.2% to 61.3% of the total between 1 and 12 |
| `P13-0-confusion-penguins.png` | P13 / 0 | `precomputed_p13_penguins_predictions` | Accuracy 80% on 342 predictions; 71% of Chinstrap (48 of 68) are predicted as Adelie |
| `P13-0-confusion-cancer-binary.png` | P13 / 0 (robustness) | `precomputed_p13_breast_cancer_predictions`, thresholded at 0.5 | Accuracy 76% on 569 predictions; 42% of Malignant (90 of 212) are predicted as Benign |
| `P13-1-calibration-cancer-10bins.png` | P13 / 1 | `precomputed_p13_breast_cancer_predictions` | Scores of 0.40–0.50 (mean 0.44) are positive 57% of the time: predicted too low |
| `P13-1-calibration-cancer-5bins.png` | P13 / 1 (robustness) | same, `n_bins = 5` | Scores of 0.40–0.60 (mean 0.49) are positive 57% of the time: predicted too low |
| `P13-1-calibration-cancer-15bins.png` | P13 / 1 (robustness) | same, `n_bins = 15` | Scores of 0.47–0.53 (mean 0.51) are positive 67% of the time: predicted too low |

The `*-before-plain.png` files are the four demo before-scripts run on the same data with matplotlib defaults (after `rcdefaults()`). The checker flags them, as expected: non-dimgrey titles and labels (C1, WARN), visible spines (STYLE).

## Numbers checked against the data

**Confusion matrix.** A separate script executed block 0 and compared its `cm` with `pd.crosstab(y_true, y_pred)` reindexed to the same labels: equal for both datasets (`DataFrame.equals` is True). Penguins: Adelie 138 / 11 / 2, Chinstrap 48 / 15 / 5, Gentoo 0 / 1 / 122. Breast cancer at 0.5: Benign 311 / 46, Malignant 90 / 122. Unrounded row rates sum to 1.0 in every row. Printed percentages also sum to 100 in every row, because the template uses largest-remainder rounding: plain rounding of the Adelie row (91.4, 7.3, 1.3) prints 91 + 7 + 1 = 99, and one decimal fails on the Chinstrap row instead (70.6 + 22.1 + 7.4 = 100.1). With largest remainder the Adelie row prints 92 / 7 / 1 and the Chinstrap row 71 / 22 / 7.

**Expected calibration error.** ECE = Σ_b (n_b / N) · |observed positive rate_b − mean predicted probability_b|, over equal-width bins on [0, 1] (`np.digitize` on the inner edges, so p = 1.0 falls in the last bin; empty bins drop out). It is the calibration of the positive class (malignant), weighted by how many predictions fall in each bin. On `breast_cancer_predictions.csv` (569 rows): 0.0487 with 5 bins, 0.0487 with 10 bins, 0.0665 with 15 bins. A second, loop-based numpy implementation gives the same three values to four decimals. The value moves with the bin count (15 bins leave 2, 8 and 17 predictions in the top three bins), which is why the metric box prints the bin count beside it. The 10-bin curve's last bin holds 3 predictions; the subtitle ignores bins with fewer than max(10, 2% of N) predictions, so it names the 0.40–0.50 bin instead.

**Band.** The interval is mean ± 1.96 × standard error per series and x (pandas `sem`, no scipy). fmri parietal has 14 subjects at every timepoint for both events; chickweight has 9 to 20 chicks per diet and day (drop-outs), so the subtitle gives the range. **Stacked area.** Renewables share 1,437 / 40,651 = 3.5% in 2001 and 21,933 / 56,476 = 38.8% in 2017, matching the plan.

## Eyeball check against `style-reference.md`

I read each PNG at 150 DPI and the four fixture renders in `logs/pattern-renders/` (110 DPI).

- **Palette sources.** Band: `CATEGORICAL` in order (fmri stim `#d73027`, cue `#4575b4`; chickweight adds `#555555` and `#fc8d59`), bands the line colour at alpha 0.18, the 4th series dashed per the "line style from the 4th category" rule. Stacked area: accent `#4575b4` on the focus layer, the rest greys (`#969696`, `#bdbdbd`, `#d9d9d9`, `#737373`, `#e0e0e0`). Confusion matrix: cubehelix `rot=-0.25` (the house `pal` family) as a light-to-dark colormap, `light=0.95`; cell text colour chosen by seaborn for contrast (white on dark cells, near-black on light), as P7 does. Calibration: curve in cubehelix `pal[5]` (same as P9's average), diagonal `grey` dashed, histogram `#bdbdbd` (the emphasis grey).
- **Title and computed subtitle** present on all ten; every number in them is computed from the file (table above).
- **No legend** anywhere: direct labels at line ends (band), at the right edge with final share (area), axis titles "True"/"Predicted" (matrix), a direct "Perfectly calibrated" label (calibration).
- **Text colour.** Titles, subtitles, axis labels, tick labels and grey-layer labels dimgrey; series and focus-layer labels in their data colour; the diagonal label in `grey`.
- **Spines and ticks.** No spines, zero-length ticks on all panels. Panel frames (lightgrey, 0.8) on the band and both calibration panels; none on the area and the matrix, which define their own edges.
- **Signature items.** P12/0: band in line colour, no edge; band meaning and n in the subtitle; direct end labels; frame. P12/1: largest layer at the bottom; white layer edges; right-edge labels; y from 0. P13/0: true rows / predicted columns, labelled; row rate as colour with count and rate printed; square cells, white borders, no colour bar; largest confusion in subtitle. P13/1: grey diagonal; binned curve with markers; histogram on a shared x; frames, 0–1 axes, ECE box. All visible.

## Issues found and fixed while rendering

- Stacked area on `seattle_weather` (48 months): the template failed with `Unknown format code 'g' for object of type 'str'`. pandas 3.0 reads text columns as `str`, not `object`, so the `dtype == object` date check missed. The template now uses `pd.api.types.is_numeric_dtype`.
- Same case: the "snow" label disappeared. The upward nudge pushed it above the axes, and `annotate` hides annotations whose `xy` is outside the axes. The template now nudges up, then back down from the top of the y range, and passes `annotation_clip=False`.
- Calibration: the last marker at (0.93, 1.0) was cut in half by the axes edge (`clip_on=False` now); the 15-bin subtitle printed "0.5–0.5" with one decimal (now two); the top panel was 756 × 710 px and is now 756 × 746 px (figsize 6.5 × 8.4) without `set_aspect`, which would have broken the shared x with the histogram.
- "Under-/over-confident" was ambiguous for a bin below 0.5; the subtitle now says "predicted too low/too high".
- Calibration: the top panel had a full two-axis grid inside its frame (the "grid plus frame" defect the v2 judges flagged); it now uses `ax.grid(False)`, as P9 does. The histogram keeps its value-axis grid only.
- Band: the end labels could disappear at the top of the axes, as the stacked area's "snow" label did; they now use `annotation_clip=False` too.
- Stacked area: the subtitle printed only years (`%Y`), so the 48-month case read as if it compared annual shares. Dates now print as `%b %Y`; annual data passes integer years and still reads "between 2001 and 2017".
- Calibration: if no bin reaches the minimum size (tiny inputs), the subtitle falls back to all bins instead of raising.

## Limitations still visible

- The stacked area picks its accent layer from the first and last x only. On 48 noisy months that picks snow (22.6% of January 2012 days, none in December 2015): true, but not the story. Guidance now says to compare period averages or aggregate first for noisy or seasonal data. With month numbers as x the subtitle reads "between 1 and 12"; month names need a formatter.
- The band subtitle's default finding is the top series' peak. For monotonic growth (chickweight) that is just the last point ("peaks at 270 (x = 21)"). Guidance tells the model to swap in the finding the user asked about.
- With four bands (chickweight) the overlaps get muddy, as the guidance warns.
- The confusion-matrix subtitle is wider than a 2×2 or 3×3 matrix, so the figure has white space to the right of the cells. `bbox_inches="tight"` keeps it inside the image.
- File sizes: P12 is 8.5 KB and P13 is 8.0 KB. That is above the plan's 3–5 KB target, but each file holds two blocks; P8 and P9 are 6.7 and 5.7 KB.

## Figure sizes (for Packet A's sizing table)

Line with band and stacked area: (11, 6), like line charts. Confusion matrix: (max(6, 1.3 × n + 3), max(5, 1.1 × n + 2.2)). Calibration with histogram: (6.5, 8.4), which gives a square top panel.
