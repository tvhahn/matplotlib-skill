# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Table of small charts: people live longer on both sides of peak carbon.

Use when: 10 to 25 items share several measures of different kinds, and the reader wants
    to look up one row as well as compare a column.
Avoid when: one measure carries the story (draw one ranked chart), or on a phone.
Technique: the whole page is one axes in inches, and small functions map data into boxes
    on it, so that every mark and every baseline comes from the same row grid; each
    column gets the form that fits its question (shape: line, change: bar from zero or
    dot range); the column that carries the claim is the darkest one.
Adapt: list the columns as questions first, then give each one a box in COL.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager as fm

ROOT = Path(__file__).resolve().parents[3]
for f in (ROOT / "skills/matplotlib/fonts").glob("*.ttf"):
    fm.fontManager.addfont(f)
plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
plt.rcParams.update({"font.size": 11, "pdf.fonttype": 42})
SERIF = ["Source Serif 4 Display", "DejaVu Serif"]
INK, SOFT, HAIR = "#1c2321", "#5f6b67", "#d9dfdc"
LIFE, BEFORE, MONEY, CARBON = "#0b6e64", "#8dbcb5", "#a87411", "#4a4f55"
PEAK = "#c8321e"
PAST = 0.10  # "past its peak": more than 10% below the highest year since 1950
CRISIS = 5  # a fall of more than this many years of life expectancy gets a mark

df = pd.read_csv(ROOT / "data/raw/atlas/spark-table.csv")
data = {c: g.set_index("year") for c, g in df.groupby("country")}


def summary(g):
    """The numbers of one row; every series ends in its own last year."""
    life, co2 = g.life_expectancy.dropna(), g.co2_per_person.dropna()
    gdp = g.gdp_per_person.dropna()
    return {
        "life": life.iloc[-1],
        "gain": life.iloc[-1] - life[1990],
        "co2": co2.iloc[-1],
        "drop": 1 - co2.iloc[-1] / co2.max(),
        "g0": gdp[1990],
        "g1": gdp.iloc[-1],
    }


t = pd.DataFrame({c: summary(g) for c, g in data.items()}).T
world, t = t.loc["World"], t.drop("World").sort_values("life", ascending=False)
past, rising = t[t["drop"] > PAST], t[t["drop"] <= PAST]
assert len(past) == len(rising) == 9 and (t.gain > 0).all()  # the subtitle says so

W, H, STEP = 10.6, 14.95, 0.5
COL = {
    "name": 0.5,
    "life": (2.05, 3.75),
    "life_n": 4.2,
    "gain_n": 4.88,
    "gain": (4.96, 5.76),
    "money": (6.2, 7.6),
    "co2": (8.05, 8.98),
    "bar": (9.13, 9.72),
}
fig = plt.figure(figsize=(W, H), facecolor="white")
page = fig.add_axes((0, 0, 1, 1), xlim=(0, W), ylim=(0, H))
page.axis("off")


def scale(v, lo, hi, a, b):
    """Map data from lo..hi onto page inches a..b."""
    return a + (np.asarray(v, float) - lo) / (hi - lo) * (b - a)


def money(v):
    return scale(np.log10(v), 3, 5, *COL["money"])


def rule(y, color=HAIR, lw=0.6):
    ends = [COL["name"], W - 0.5]
    page.plot(ends, [y, y], color=color, lw=lw, solid_capstyle="butt", zorder=0)


def bar(col, value, top, y, color):
    """A bar from zero, standing on the text baseline."""
    a, b = scale([0, value], 0, top, *COL[col])
    page.fill([a, b, b, a], [y - 0.01, y - 0.01, y + 0.15, y + 0.15], color=color, lw=0)
    return b


def row(name, r, y):
    """One line of the table. y is the text baseline; the charts stand on it."""
    g = data[name]
    page.text(COL["name"], y, name, weight=600, color=INK, size=11.5)

    # Life expectancy: one scale for all, because the level is the point. The scale
    # does not start at zero, so this is a line and never a filled area.
    s = g.life_expectancy.dropna()
    x = scale(s.index, 1950, 2025, *COL["life"])
    yy = scale(s, 10, 85, y - 0.1, y + 0.26)
    since = s.index >= 1990
    page.plot(x, yy, color=BEFORE, lw=1.4, solid_joinstyle="round")
    page.plot(x[since], yy[since], color=LIFE, lw=2.2, solid_joinstyle="round")
    page.plot(x[-1], yy[-1], "o", ms=4, color=LIFE)
    fall = (s.cummax() - s).to_numpy()
    if fall.max() > CRISIS:
        k = int(fall.argmax())
        page.plot(x[k], yy[k], "o", ms=3.6, mfc="white", mec=PEAK, mew=1, zorder=5)
        spot = x[k] + 0.07, max(yy[k] - 0.05, y - 0.05)  # clear of the rule below
        page.text(*spot, s.index[k], size=8, color=PEAK, va="center")
    page.text(COL["life_n"], y, f"{r.life:.1f}", ha="right", color=LIFE)

    # The claim: the only column in full ink, with a bar from zero.
    page.text(COL["gain_n"], y, f"+{r.gain:.1f}", ha="right", color=INK, weight=700)
    bar("gain", r.gain, 20, y, LIFE)

    # Income: where it was, where it is, on a log scale.
    a, b, m = money(r.g0), money(r.g1), y + 0.07
    page.plot([a, b], [m, m], color=MONEY, lw=1.8, alpha=0.45, solid_capstyle="butt")
    page.plot(a, m, "o", ms=4.5, mfc="white", mec=MONEY, mew=1.1)
    page.plot(b, m, "o", ms=5, color=MONEY)

    # Carbon: each line on its own scale to show when it turned; the bar gives the size.
    s = g.co2_per_person.dropna()
    x = scale(s.index, 1950, 2025, *COL["co2"])
    yy = scale(s, 0, s.max(), y - 0.02, y + 0.26)
    page.plot(x, yy, color=CARBON, lw=1.2, solid_joinstyle="round")
    k = int(np.argmax(s))
    page.plot(x[k], yy[k], "o", ms=4, color=PEAK, zorder=5)
    end = bar("bar", r.co2, 15, y, CARBON)
    page.text(end + 0.06, y, f"{r.co2:.1f}", color=INK)


# ---------------------------------------------------------------- headline
title = "Longer lives, on both sides of peak carbon"
page.text(0.5, H - 0.86, title, family=SERIF, size=30, weight=600, color=INK)
lo, hi, lo2, hi2 = (
    past.gain.min(),
    past.gain.max(),
    rising.gain.min(),
    rising.gain.max(),
)
subtitle = (
    f"In all eighteen countries, life expectancy rose after 1990: by {lo:.0f} to "
    f"{hi:.0f} years in the nine that are past their\npeak in carbon dioxide per "
    f"person, by {lo2:.0f} to {hi2:.0f} in the nine that are not."
)
kw = dict(size=12.5, color=SOFT, va="center", linespacing=1.05)
page.text(0.5, H - 1.36, subtitle, **kw)

# ---------------------------------------------------------------- header
y = y_top = H - 2.62
rule(y + 0.66, INK, 1.6)
for x, a, b, color in [
    (COL["life"][0], "Life expectancy", "at birth, 1950 to 2023", LIFE),
    (4.5, "Years gained", "1990 to 2023", INK),
    (COL["money"][0], "Income per person", "1990 to 2025, log", MONEY),
    (
        COL["co2"][0],
        "Carbon dioxide per person",
        "1950 to 2025, tonnes in 2025",
        CARBON,
    ),
]:
    page.text(x, y + 0.37, a, weight=600, color=color, size=11.5)
    page.text(x, y + 0.16, b, color=SOFT, size=9.5)
rule(y, INK, 0.7)

# ---------------------------------------------------------------- body
for name, g in [
    ("Past their peak in carbon dioxide per person", past),
    ("At their peak, or close to it", rising),
]:
    y -= 0.46
    head = page.text(COL["name"], y, name, family=SERIF, size=14, style="italic")
    head.set(color=INK, bbox=dict(fc="white", ec="none", pad=2))
    rule(y - 0.13)
    for country, r in g.iterrows():
        y -= STEP
        row(country, r, y)
        rule(y - 0.14)
    y -= 0.12
y -= 0.42
rule(y + 0.4, INK, 0.7)
row("World", world, y)
rule(y - 0.14, INK, 1.6)

# Faint uprights through the whole table, named at the foot.
uprights = [
    (money(1e3), r"\$1,000"),
    (money(1e4), r"\$10,000"),
    (money(1e5), r"\$100,000"),
]
uprights += [(scale(1990, 1950, 2025, *COL["life"]), "1990")]
for x, s in uprights:
    page.plot([x, x], [y - 0.14, y_top], color=HAIR, lw=0.7, zorder=-1)
    page.text(x, y - 0.33, s, size=8.5, color=SOFT, ha="center")

# ---------------------------------------------------------------- foot
f = y - 0.74
kw = dict(size=9.5, color=SOFT)
page.plot(COL["name"] + 0.05, f + 0.045, "o", ms=4, color=PEAK)
text = (
    "highest year for carbon dioxide per person. Each of these lines has its own "
    "height; the bars share one scale."
)
page.text(COL["name"] + 0.17, f, text, **kw)
page.plot(COL["name"] + 0.05, f - 0.155, "o", ms=4, mfc="white", mec=PEAK, mew=1)
text = (
    f"lowest year of a fall of more than {CRISIS} years in life expectancy: famine in "
    "China, mass killings in Indonesia, war in Bangladesh and\nVietnam, genocide in "
    "Rwanda, AIDS in Kenya and South Africa. The life expectancy lines share one scale."
)
page.text(COL["name"] + 0.17, f - 0.075, text, va="top", linespacing=1.05, **kw)
text = (
    f"Past its peak: more than {PAST:.0%} below the highest year since 1950. The "
    "countries were chosen for range and are not a sample. Income in 2021 "
    "international dollars.\nData: Our World in Data, from the UN and others "
    "(life), World Bank (income), Global Carbon Budget (carbon dioxide, no land use)."
)
kw = dict(size=8.5, color=SOFT, va="top", linespacing=1.05)
page.text(COL["name"], f - 0.55, text, **kw)

for ext in ("png", "pdf"):
    fig.savefig(ROOT / f"figures/spark-table.{ext}", dpi=150)
