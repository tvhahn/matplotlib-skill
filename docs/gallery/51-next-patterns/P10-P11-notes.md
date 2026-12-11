# P10 and P11: Packet B notes (2026-12-10)

Packet B of `docs/specs/2026-12-10-skill-next-patterns/plan.md`: P10 change between two points (slope chart, dumbbell) and P11 stacked bar. All PNGs in this folder are 150 DPI renders of the template blocks extracted from the pattern files, wrapped as standalone scripts (template + `fig.savefig(..., dpi=150, bbox_inches="tight")` to PDF and PNG) and run through `uv run skills/matplotlib/scripts/check_figure.py`. The titles read "Chart Title" because the templates are unedited; the demo hand-off substitutes real titles.

## Files

- `skills/matplotlib/patterns/P10-slope-dumbbell.md`: block 0 slope chart, block 1 dumbbell (8.2 KB, two blocks).
- `skills/matplotlib/patterns/P11-stacked-bar.md`: block 0 stacked bar (5.1 KB).
- `tests/pattern_fixtures/P10-slope-dumbbell.py`, `tests/pattern_fixtures/P11-stacked-bar.py`.
- `docs/specs/2026-12-10-skill-next-patterns/demo-handoff/P10-0-*`, `P10-1-*`, `P11-0-*`: a draft catalog entry (`*-catalog.yaml`, dataset name, adapter, substitutions with counts) and a plain-matplotlib before-script (`*-before.py`) per block.

## Computed subtitles on the test datasets

- P10 block 0, `healthexp` 1980 vs 2020: "USA: +3.3 from 1980 to 2020; the other 5 changed by +6.5 to +8.6"
- P10 block 1, `gapminder` 1952 vs 2007, twelve most populous with both years: "Vietnam changed most (+33.8), United States least (+9.8); median +24.7 from Start to End" ("from 1952 to 2007" once the demo substitutes `start_name, end_name`)
- P11 block 0, `seattle_weather` days by weather type per month: "Rain is 66% of the total in Feb and 13% in Jul"

Every number is computed in the template from `data.csv`: the change per item, the other items' min and max change, the median change, and the focus segment's min and max share with their categories.

Deviation from the plan text: the plan describes the Seattle takeaway as sun (23% of January days, 73% of July). The template's generic rule `focus = shares.mean().idxmax()` picks rain, whose average share is marginally the largest. Rain on the baseline in blue is an equally clear story, so the rule stays generic; the P11 catalog draft carries a `focus-sun` preset (`focus = "sun"`, count 1), which gives "Sun is 73% of the total in Jul and 23% in Jan". The plan also lists the 2020 USA value as the least gain; the template picks the smallest change by default, which is the USA on both the 1980 and 1970 data.

## Checker results (check_figure.py with Packet D's C1 to C6 active)

| Render | ERROR | STYLE | WARN |
|---|---|---|---|
| `P10-0-slope-healthexp-1980-2020.png` | 0 | 0 | 0 |
| `P10-1-dumbbell-gapminder-1952-2007.png` | 0 | 0 | 0 |
| `P11-0-stacked-seattle-weather.png` | 0 | 0 | 0 |
| `P10-0-robust-healthexp-1970-2020.png` | 0 | 0 | 0 |
| `P11-0-robust-titanic-class-survival.png` | 0 | 0 | 0 |
| `P11-0-robust-iowa-shares.png` | 0 | 0 | 0 |

The three demo drafts (adapter + substitutions applied to the block) also report 0/0/0, and the three before-scripts run under matplotlib, seaborn, pandas and numpy only.

## Robustness

- **Slope on `healthexp` 1970 to 2020, Canada dropped** (`P10-0-robust-healthexp-1970-2020.png`): Canada has no 1970 value and is removed with `dropna(subset=[1970, 2020])` on the pivot; five lines. The 1970 values sit within 1.6 years (70.6 to 72.2) and the dodge spreads the five left labels one line height apart, in value order. Subtitle: "USA: +6.1 from 1970 to 2020; the other 4 changed by +8.5 to +12.7".
- **Stacked bar on `titanic` class by survival** (`P11-0-robust-titanic-class-survival.png`): three bars, two segments. `focus` falls on "died" (largest average share); subtitle "Died is 76% of the total in Third and 37% in First". The single grey segment is light, so it carries no in-segment labels; "survived" is named beside the last bar.
- **Stacked bar on `iowa_electricity` shares by year** (`P11-0-robust-iowa-shares.png`): 17 bars, three segments, width 13.2 in. `focus` falls on fossil fuels; subtitle "Fossil fuels is 87% of the total in 2001 and 52% in 2017". Renewables are the mid grey and unlabelled inside the bars; a user telling the renewables story sets `focus = "Renewables"`.

## Eyeball checklist against style-reference.md

Read every PNG above at 150 DPI and the three `logs/pattern-renders/P10-*`/`P11-*` renders at 110 DPI.

**P10 block 0 (slope).** Colours: `ACCENT_RED` `#bd0c0c` for the highlighted line, its dots and labels; `#bdbdbd` (the style reference's emphasis grey) for every other line and dot. Title "Chart Title" left, semibold dimgrey; computed subtitle under it. No legend (labels at both ends). All other text dimgrey: period names, end labels. No spines, no ticks, no y axis, no grid. Signature: two x positions with period names above them (yes); name and value at both ends with computed dodge (yes, visible on the clustered 2020 and 1970 ends); one accent line, rest grey (yes); subtitle states the change (yes).

**P10 block 1 (dumbbell).** Colours: `#555555` (CATEGORICAL dark grey) hollow start dots, `#4575b4` (CATEGORICAL blue) filled end dots, grey range line at alpha 0.4 (supporting mark). Title and computed subtitle present. No legend: the period names sit once above the top row in the dot colours. Tick labels, x label and change labels dimgrey. No spines, no tick marks; x grid only (no value labels on the axis values). Signature: one row per item, sorted by change (yes); colour and fill distinguish periods, named once (yes); change at row end (yes); no legend (yes).

**P11 block 0 (stacked bar).** Colours: `#4575b4` for the focus segment, a `Greys_r` ramp (named in the palette list) for the rest, dark to light upward. Title and computed subtitle present. No legend: segment names beside the last bar, in stack order, focus name in the accent colour and semibold. Month labels dimgrey; in-segment shares white on the accent and on dark greys only. No spines, no tick marks, no y axis (shares printed), no grid. Bars start at zero. Signature: focus on the baseline in the accent (yes); white segment edges (yes); in-segment labels only where tall enough, threshold `min_h` from font size and axes height (yes: Dec snow 5% and the drizzle slivers carry none); direct segment names (yes, dodged on Seattle where snow, drizzle and fog are thin).

## Notes for the orchestrator

- The dodge in P10 block 0 is a small helper (`dodge`) because it runs once per side; P11 inlines the same forward-push for its one column of names.
- P10 is 8.2 KB, above the 3 to 5 KB target, because it holds two blocks (P12 and P13 are about 8 KB for the same reason).
- Figure-sizing rows for Packet A: slope (7, 6); dumbbell (10, 0.5 × n + 1.8); stacked bar (max(7, 0.6 × n + 3), 6).
