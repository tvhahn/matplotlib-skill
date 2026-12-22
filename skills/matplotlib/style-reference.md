# Style reference

## Contents
- The house look (default)
- Type and the headline block
- Colour: ground, palettes, choosing
- Lines, grid, frames
- Labels, notes and legends
- Page shapes
- Posters
- Print sizes
- Other looks: classic, night, the subject's own

## The house look (default)

Quiet greys, dark ink for the claim, one or two decided colours, no box around the plot. This block is the starting point for everyday charts; put in the real path of this skill, and it falls back to DejaVu Sans where the fonts are absent. The hexes here and below are examples: take the accent from the subject, and give a showpiece its own ground, ink and type.

```python
# --- Look ---
FONTS = Path("/ABSOLUTE/PATH/TO/THIS/SKILL/fonts")
for ttf in FONTS.glob("*.ttf"):
    font_manager.fontManager.addfont(ttf)
have = {f.name for f in font_manager.fontManager.ttflist}
SANS = "Source Sans 3" if "Source Sans 3" in have else "DejaVu Sans"
INK, TEXT, QUIET, RULE = "#1b1f24", "#4b5158", "#6b7178", "#dcdfe2"
plt.rcParams.update({
    "font.family": SANS, "font.size": 11,
    "text.color": TEXT, "axes.labelcolor": TEXT, "axes.edgecolor": RULE,
    "xtick.labelcolor": TEXT, "ytick.labelcolor": TEXT,
    "xtick.major.size": 0, "ytick.major.size": 0,
    "axes.spines.top": False, "axes.spines.right": False,
    "axes.spines.left": False, "axes.spines.bottom": False,
    "axes.grid": False, "grid.color": RULE, "grid.linewidth": 0.8,
    "axes.axisbelow": True, "pdf.fonttype": 42, "svg.fonttype": "none",
})
```

Fonts in `fonts/`: Source Sans 3 (weights "light", "normal", "semibold", "bold", and italic), Source Serif 4 and "Source Serif 4 Display" (normal, semibold, italic) for headlines with an editorial voice. Pick one voice per figure. Do not call `sns.set_theme()` after this block: it resets all of it.

## Type and the headline block

Sizes for a figure about 9 to 11 inches wide; scale with the page.

| Role | Size | Weight and colour |
|---|---|---|
| Claim (title) | 18 to 24 (showpiece 28 to 48) | semibold or bold, `INK` |
| Line under it | 12 to 13.5 | normal, `TEXT` |
| Direct labels, value labels | 10.5 to 12 | semibold, in the series colour or `INK` |
| Axis text, notes | 9.5 to 11 | normal, `TEXT` |
| Source, small print | 8.5 to 9 | normal, `QUIET` |

At least a 1.5x step between the claim and everything else. If the title and the labels look alike from across the room, the hierarchy is not there yet.

The headline sits on the page, not on the axes: flush left with the leftmost thing on the figure (usually the tick or category labels), with room under it.

```python
def headline(fig, title, sub=None, source=None, x=0.02, top=0.97, size=20, gap=6):
    """Claim, scope line and source on one left edge. Returns the top for the axes."""
    def below(t, pts):                       # figure fraction `pts` points under text t
        box = t.get_window_extent(fig.canvas.get_renderer())
        return (box.y0 - pts * fig.dpi / 72) / fig.bbox.height
    y = below(fig.text(x, top, title, size=size, weight="semibold", color=INK,
                       va="top", linespacing=1.1), gap)
    if sub:
        y = below(fig.text(x, y, sub, size=12.5, va="top", linespacing=1.35), 0)
    if source:
        fig.text(x, 0.015, source, size=8.5, color=QUIET, va="bottom")
    return y - 0.6 * size / (fig.get_size_inches()[1] * 72)

top = headline(fig, ...)
fig.subplots_adjust(top=top, bottom=0.10, left=..., right=...)
# with layout="constrained", which ignores fig.text, instead:
# fig.get_layout_engine().set(rect=(0, 0.06, 1, top - 0.06))
```

- The title is a sentence with the finding in it, in sentence case: "Rent rose twice as fast as wages", not "Rent and Wages by Year".
- "X, but Y" and "three times as much" are good titles once. In a set of figures, vary the sentence.
- Units live once: in the scope line, or on the top tick label ("60%", "$500"), not on every number.
- Two weights and two or three sizes carry a figure. Italic for asides and names in nature, not for emphasis.
- Write literal dollars as `r"\$5"`: two bare `$` in one string start mathtext.
- Halo text that must cross marks: `path_effects=[pe.withStroke(linewidth=3, foreground=ground)]`.

## Colour: ground, palettes, choosing

Decide in this order: what is loudest, what is context (greys), what the ground is. Then pick hues.

| Colour encodes | Use |
|---|---|
| Nothing, or the one or two that matter | One decided colour for the point, `#b9bec4` to `#d5d8dc` for the rest |
| Up to six unordered groups | `CATEGORICAL` in order, labelled directly; different markers for points, solid lines for noisy series (dashes turn to jitter) |
| More than six groups | Highlight, facet, or label; colour has stopped working |
| Order or magnitude | One-hue or cubehelix ramp, trimmed so that the light end still shows on the ground; diverging and centred when there is a midpoint |

```python
ACCENT = "#bd0c0c"
CATEGORICAL = ["#d73027", "#4575b4", "#555555", "#fc8d59", "#91bfdb", "#1f253f"]
DIVERGING_COLORBLIND = ["#d73027", "#fc8d59", "#fee090", "#4575b4"]
pal = sns.cubehelix_palette(6, rot=-0.25, light=0.7)   # house ramp: teal to navy
TRAFFIC_LIGHT = ["#33a02c", "#fdbf6f", "#e31a1c"]      # pass, warn, fail
# maps: "Blues_d" and "rocket" (ranks), "RdBu_r" (signed), "inferno" (spectrograms)
```

A palette taken from the subject (ice, ore, kelp, a flag, a season) beats a stock one in a showpiece: choose three to five anchors, interpolate with `LinearSegmentedColormap.from_list`, and check that lightness runs one way.

The ground is part of the palette. White under the sans is the everyday default. A showpiece takes its ground from its own subject: night for the sky, the sea for a tide, a plain field of colour that is half of the comparison, white when the data brings the colour. Be ready to say in the hand-over why this data has this ground. A cream "paper" tint under a serif headline and a purple-to-blue gradient suit any subject, which is why generated design is full of them.

## Lines, grid, frames

- Grid on the value axis only, thin, behind the data, and none where values are printed. Three to five gridlines are enough.
- Give floating data a floor: a baseline (`ax.axhline(0, color=INK, lw=0.8)`) for bars and areas.
- Data lines 1.8 to 2.6 pt for the point, 0.8 to 1.2 for context. White separators (`ec="white", lw=0.8`) between touching fills.
- A light frame suits bounded axes (0 to 1) and point clouds that float.

## Labels, notes and legends

- End labels for lines, at the last point, in the line's colour, with the value when it matters. Push close labels apart (sort by y, enforce a gap of 1.2 line heights) and connect moved ones with a hairline.
- Group names inside their area or cluster when it fits, beside it when not.
- A note is a short sentence at the data with a thin leader (`arrowprops=dict(arrowstyle="-", color=QUIET, lw=0.7)`, or a curved `connectionstyle="arc3,rad=0.2"`), `ha` turned away from the data.
- In-text colour can replace a legend: draw the key word of the scope line in the series colour with a second `fig.text`, placed from the first one's `get_window_extent()`.
- When a legend is needed, put it in an empty corner or in one row above the plot, frame light or absent, entries in the order the eye meets the data.
- An unusual form gets a small "how to read" key, drawn with one real example.

## Page shapes

Fit the page to the data: ranked rows about 0.4 inches each, time series long (10.5 x 5.5), scatter nearly square (9 x 7), heat-map cells near square, small multiples three to five across on shared scales with axis text on the outer edge only.

## Posters

A poster is not a bigger article figure. Someone walks past it, sees one shape, and only then comes close. In blind comparisons, clever analytical charts on poster requests lost to simpler ones that were understood at once.

- **One picture.** Take the largest, simplest pattern in the data and let it fill the page as one unbroken form, edge to edge where the data allows. Decade rows, side tables, paired panels and "how to read" keys turn it back into a report. One small strip of supporting data at the foot is the most it carries.
- **It works before a word is read.** Shrink it to a thumbnail 200 pixels wide with the text hidden: the pattern should still be obvious. If the form needs explaining, choose the form that does not.
- **It is still a chart.** Label enough values that the shape can be read as numbers. Fill from a real zero, never from the edge of the page: a slab of colour that stands for nothing outweighs the data.
- **Light does the ranking.** Quiet data sits close to the ground in lightness and what matters stands far from it: thin and dim to thick and bright, along one ramp. If the calm stretches weigh as much on the page as the event, the event is lost. A dark or saturated ground gives light the most room. On a pale ground the quiet data still needs real colour, because pale marks on a pale page look washed out, not calm.
- **Few, very large words.** A title of two to eight words at 5 to 10% of the page height each line, short enough to remember, about the whole picture rather than one derived statistic. One or two sentences under it. Three to five labels on the data at 11 pt or more. Method and source in small type at the bottom edge.
- **A page.** Portrait 12 x 16 or 18 x 24 unless the data is wide, 200 dpi, wide even margins, everything on the same left edge.

## Print sizes

Draw at true size and save **without** `bbox_inches="tight"`, which changes the width. Check the journal's current guide; as of late 2026:

| Journal | Widths in mm | Type and panel letters |
|---|---|---|
| Nature | 89 (one column), 183 (two); height up to 170 | 5 to 7 pt, Arial or Helvetica; letters 8 pt bold, a, b, c |
| Science | 57 (one of three columns), 121 (two), 184 (three) | about 7 pt, not below 5, Helvetica; letters 10 pt bold, A, B, C |
| Science Advances | 90, 184 | as Science |
| Cell Press | 85, 114 (one and a half), 174 | 6 to 8 pt, Arial; letters A, B, C |
| PNAS | 87, 114 (one and a half), 178 | 6 to 12 pt; letters A, B, C |
| IEEE | 88.9, 182 | see the journal's guide |

```python
MM = 1 / 25.4
fig = plt.figure(figsize=(183 * MM, 110 * MM), layout="constrained")  # height to suit
axs = fig.subplot_mosaic("AAB\nCDB")                    # shape the page by argument
for key, ax in axs.items():
    ax.text(-0.12, 1.04, key.lower(), transform=ax.transAxes, size=8, weight="bold")
```

A journal figure does not use the house block. Turn the left and bottom spines and the ticks back on, use Arial or Helvetica, keep text black and key colour with a swatch or marker, and leave out background grids; `atlas/paper-composite.py` has the full settings. Lines 0.5 to 1 pt, one colour per group across every panel, `n` and the meaning of every interval stated, vector PDF with live text. The claim goes in the caption, so panels carry short descriptive titles or none: give the user a draft caption.

## Other looks

**Classic**: the skill's original look. Use it when the user asks for the classic or whitegrid look, or is adding to a set already in it: `sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")`, `sns.despine(left=True, bottom=True)`, all text `"dimgrey"`, semibold left title 12 to 16 pt with the takeaway beneath, legend `frameon=True, facecolor="white", framealpha=0.8, edgecolor="lightgrey", labelcolor="dimgrey"`. Lint it with `proof.py --look classic`.

**Night**: for data that is itself light or dark (sky, depth, heat, power use). A ground with a hue in it (`#0d1524`, not black), text at about 85% white, luminous marks with small size or low alpha, hardly any grid. Set `facecolor` in `savefig`.

**The user's own**: when they show an existing figure, brand or slide, match it: read its fonts, colours and proportions first.
