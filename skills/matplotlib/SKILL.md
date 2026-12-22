---
name: matplotlib
description: "Makes static charts and figures in Python with matplotlib/seaborn, from a quick bar chart to a poster or a journal figure: finds the claim in the data, picks the form that shows it, proofs the result, and leaves a reproducible script plus PDF/PNG. Use when the user wants data shown as an image: a named chart (bar, line, scatter, histogram, violin, heatmap, slope, stacked area, confusion matrix, PR/ROC, multi-panel), an ambitious one (ridgeline, streamgraph, alluvial, tile map, calendar, beeswarm, relief or star map, data poster, infographic), 'Figure 1' for a paper, an existing figure to fix or restyle, or an open question about a data file (csv, xlsx, parquet, npz: 'what does this show?', 'what's the story here?'). Also for terse requests that name only a chart and a file: make the chart. Not for interactive or web output (Plotly, Altair, D3, dashboards, HTML charts), slide decks, or diagrams without data."
argument-hint: "[what to show, e.g. 'how has birth seasonality changed? births.csv']"
allowed-tools: Bash, Write, Edit, Read, Glob, Grep
---

# Matplotlib

You can already make a competent chart. That is the floor. This skill is for the distance between competent and the one people stop at, remember, and trust: a form chosen because it shows the point, type and colour that look decided, and numbers that hold up. On an open or ambitious ask, put real effort into how the figure looks: a plain result is a miss even when nothing in it is wrong. On a quick ask, plain, correct and fast is the job.

The skill gives you four things you do not have on your own:

- **`atlas/`**: finished figures on real data, each a picture plus the script that drew it. Look at the pictures to choose a form; read the script to steal the technique.
- **`style-reference.md`**: the look (type, colour, layout, sizes for print).
- **`patterns/`**: fill-in templates for everyday charts, with the traps already handled.
- **`scripts/proof.py`**: runs your script, lints it, and builds a proof sheet that shows what a shrunken picture hides.

Paths here start at `${CLAUDE_SKILL_DIR}`, the folder that holds this file. If that shows as a variable name, use the folder's real path instead.

# How to work

## 1. Find the claim in the data

Load the file and look: columns, types, missing values, units, odd rows, natural orders. Explore until you can finish the sentence "This figure shows that ..." in two or three ways that are about different things: a level, a change, an exception, a spread. Keep the one the reader is least likely to know already and most likely to repeat to someone else; a summary of the axes is not a claim. A sharp claim does not replace the plain facts the reader came for: the peak, the total, the overall rise still have to be findable. If the data argues against the obvious story, say what it does say.

- Drop missing values only in the columns you plot (`dropna(subset=...)`).
- Keep natural orders (months, sizes, grades). Sort by value only when there is no natural order.
- Watch for total rows mixed in with their parts, partial last periods, and duplicated or relabelled groups.
- An open question about a data file wants a chart as the answer, with the words around it.

## 2. Decide how far to take it

| The ask | What to deliver |
|---|---|
| Says "quick", "just check", "rough" | One clean plot, PNG only, one look at it, done. Skip steps 3 and 4 |
| Names a chart type | That chart, done beautifully: a claim for a title, direct labels, a note where the reader would ask why |
| Names no chart type (a question, a file, "show me") | A figure designed for this data: a form chosen from the atlas, a page composed around the claim |
| Says "poster", "striking", "beautiful", "for the wall", "for the cover" | One picture, seen whole from across the room. Read "Posters" in the style reference: here the strongest shape beats the cleverest claim |
| Paper, journal, thesis | True size in millimetres, the journal's type sizes, panels that argue in order (Print sizes in the style reference) |

If the user names a chart type, draw that type; put the ambition into the execution. If their choice would mislead, draw it well and offer the better one in a sentence.

## 3. Choose the form with your eyes

When the ask names no chart type, or asks for something striking, look at `${CLAUDE_SKILL_DIR}/atlas/index.jpg` before you decide anything. It is one image, and it is there because first ideas repeat: asked eight times for the same climate poster, a top model without it drew the same dark bar chart eight times. `atlas/index.md` says what each plate is for. Settle on two candidate forms, one of them not the usual chart for this kind of data, and keep the one that shows the claim with less explaining. Then open that plate's picture and read its script.

A plate is a worked example, not a template: take its form, its technique or its way of labelling, and design the figure for the data in front of you. Its ground, palette, typeface and layout belong to its own subject; carried over to other data they are one more template.

For an everyday chart, the matching file is in `${CLAUDE_SKILL_DIR}/patterns/`. Read it when you want the traps handled; skip it when you do not need it.

| File | Use for |
|---|---|
| `P1-horizontal-bar.md`, `P2-vertical-bar.md` | One value per category |
| `P3-time-series.md` | Bars over time with a rolling mean (a plain line chart is in `other-charts.md`) |
| `P4-violin-strip.md` | Distributions across categories |
| `P5-lollipop.md` | Min, average, max per item |
| `P6-decision-boundary.md`, `P9-pr-roc.md`, `P13-confusion-calibration.md` | Classifier regions; PR and ROC curves; confusion matrices and calibration |
| `P7-heatmap.md` | Correlations, pivots, spectrograms |
| `P8-multi-panel.md` | One panel per group |
| `P10-slope-dumbbell.md` | Two points in time per item |
| `P11-stacked-bar.md`, `P12-area-band.md` | Parts of a whole; bands and stacked areas |
| `other-charts.md` | Line, scatter, histogram, grouped bar |

The templates carry the classic look. Take their geometry and take the styling from the style reference.

## 4. Compose

For anything but a quick plot, read `${CLAUDE_SKILL_DIR}/style-reference.md` once per session, then compose the page before the plot:

- **The title is the claim**, a sentence in dark ink at a size that wins. The line under it, quieter, says what is plotted, the units and the scope. One line of source at the foot.
- **One thing is loudest**, and the headline, the accent colour and the main note all point at it. Everything else is grey context, thin rules, light type. If two things compete, the figure has no point yet.
- **Draw the comparison** the reader would otherwise work out: the gap, the ratio, the expected value, the average, not just the two numbers.
- **Words go on the data.** Label lines, areas and groups where they are, in their own colour. A legend that must exist earns its room by also carrying numbers.
- **Notes answer what a reader would ask**: why the peak, what broke, who is the outlier. A cause ("the bridge closed in May") is worth more than "peak: 707", but one that is not in the file is a claim of its own: say in the hand-over where it comes from, or leave it out. Two or three, a poster perhaps four; never one per mark.
- **Colour means something.** Few hues, from the subject or the house palettes, the rest greys. A real category never gets the context grey. Keep it readable in greyscale and to a colour-blind reader.
- **Take the bold form and pay its cost.** A radial axis, an area, a dark ground or a fold each make something harder to read. Fix that thing: a stated zero, an inset or log scale for the crowded corner, a small "how to read" key. If the cost cannot be paid (big marks bury the peak behind their neighbours, a one-year event spreads over decades), it is the wrong form for this data, however good it looks.
- **Few words, large enough.** Cut a note before you shrink it. On a page 9 to 11 inches wide nothing but the source line goes under 10 pt, and the figure still reads at phone width.
- **Space is decided, not left over.** Shape the page to the data; no half-empty panels, no axis stretched for one outlier, no wide gutters. Title, scope line and source share one left edge.
- **Numbers are rounded to what the reader can use**: 63%, not 63.0%; $1.2M, not $1,187,204.
- **Honest scale**: bars from zero, area for quantities only, log axes named, uncertainty shown and its meaning stated.

## 5. Write the script

A single self-contained file in the user's working directory (not a temp folder), which reads the data from the file, computes every number it prints, and saves to `./figures/`. PEP 723 header with only the packages it uses (matplotlib, seaborn, numpy, pandas; scipy or scikit-learn if needed). Clear sections, helpers only where they earn it. Run it with `uv run chart.py`, or `python chart.py` without uv.

- Default: PDF and PNG at 150 dpi. Publication: 300 dpi. Quick: PNG only.
- In a notebook, write one flat cell ending in `plt.show()`. For "add a function", return `fig, ax` and save nothing.

## 6. Proof it

```bash
uv run ${CLAUDE_SKILL_DIR}/scripts/proof.py chart.py
```

One call runs the script, lists collisions and other faults, prints every number a reader will take as fact, and names a proof sheet: the whole figure, phone width, greyscale, colour-blind, and the busiest regions at full size. A quick plot gets one run and one look. For everything else:

1. Fix every ERROR. Fix each WARN, or know why it is deliberate.
2. **Check the numbers.** Recompute the listed ones from the file by a different route than the script used. A wrong number in a beautiful chart is the worst outcome available.
3. **Attack the claim.** Right numbers can still carry a title that says too much. Move the start year by one, swap the denominator, double the bandwidth or bin width, leave out the largest item, ask whether "most" or "every" survives, whether money is in constant prices, and whether a hand-picked set is being averaged. If the title does not survive, rewrite it; the true version is usually as good.
4. **Look as a stranger.** Where does the eye land first, and is that the claim? What is the weakest thing on the page? Which element is there only because matplotlib put it there?
5. **Take things away.** Go through every note, key, small panel, rule and effect you added and ask whether the claim would land as fast without it. If it would, it goes. Extra work on a figure tends to show up as extra things on it, and a crowded page is the usual way a strong one loses.
6. Fix the weakest thing and proof again. An everyday chart usually needs one or two rounds, a showpiece three to five. Stop when a round finds nothing worth changing, not when the linter is quiet.

## 7. Hand over

Give the claim in a sentence, the files, anything in the data the reader should know (gaps, exclusions, odd rows), and, when there was a real choice, the other form you considered.
