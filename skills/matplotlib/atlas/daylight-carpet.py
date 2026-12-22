# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib", "numpy", "pandas"]
# ///
"""Carpet plot: Vancouver keeps summer time, so its midwinter sun rises after 9 am.

Use when: something repeats daily and drifts over the year (light, load, traffic).
Avoid when: only the daily total matters; a line of 365 values is quicker to read.
Technique: page and night share one colour, so the data needs no frame; an image whose
    colours are flat in the twilight bands and graded by day; the rule that was dropped
    drawn as a dashed ghost next to the one that was kept.
Adapt: replace `altitude` with your own day-by-hour array; for another place change LAT,
    LON and `utc_offset`, and check the local clock rules for that very year.
"""

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib import font_manager as fm
from matplotlib.colors import to_rgb

ROOT = Path(__file__).resolve().parents[3]
for f in (Path(__file__).resolve().parents[1] / "fonts").glob("*.ttf"):
    fm.fontManager.addfont(f)
plt.rcParams["font.family"] = ["Source Sans 3", "DejaVu Sans"]
plt.rcParams["pdf.fonttype"] = 42

LAT, LON = 49.28, -123.12
DAYS = 365 + 66  # to 7 March 2027: a full year on the new clock
FORWARD = pd.Timestamp("2026-03-08").day_of_year - 1  # the last clock change, 2 am
KEPT = pd.Timestamp("2026-11-01").day_of_year - 1  # when clocks used to go back

NIGHT, WHITE, SOFT = "#10183A", "#FBF6EA", "#A9B3D0"
BANDS = [  # sun altitude from (degrees), colour, name
    (-90, NIGHT, "Night"),
    (-18, "#1F2C5C", "Astronomical twilight"),
    (-12, "#38497F", "Nautical twilight"),
    (-6, "#7F7C9E", "Civil twilight"),
]
DAY = [(-0.833, "#F4A872"), (6, "#F9CB86"), (18, "#FBE4AE"), (40, "#FCF2D3"),
       (65, "#FFFBEF")]  # fmt: skip


# ---------------------------------------------------------------- the sun
def sun(day, clock, offset):
    """Sun altitude in degrees, by NOAA's solar calculator equations (after Meeus).

    `day` counts from 0 on 1 January 2026, `clock` is local time in hours."""
    t = (2461041.5 + day + (clock - offset) / 24 - 2451545) / 36525
    mean_long = np.radians((280.46646 + t * (36000.76983 + t * 0.0003032)) % 360)
    anomaly = np.radians(357.52911 + t * (35999.05029 - 0.0001537 * t))
    ecc = 0.016708634 - t * (0.000042037 + 0.0000001267 * t)
    centre = (1.914602 - t * (0.004817 + 0.000014 * t)) * np.sin(anomaly)
    centre += (0.019993 - 0.000101 * t) * np.sin(2 * anomaly)
    centre += 0.000289 * np.sin(3 * anomaly)
    node = np.radians(125.04 - 1934.136 * t)
    true_long = mean_long + np.radians(centre - 0.00569 - 0.00478 * np.sin(node))
    tilt = np.radians(23.439291 - 0.0130042 * t + 0.00256 * np.cos(node))
    decl = np.arcsin(np.sin(tilt) * np.sin(true_long))
    y = np.tan(tilt / 2) ** 2
    eq_time = 4 * np.degrees(  # minutes the sundial runs ahead of the clock
        y * np.sin(2 * mean_long) - 2 * ecc * np.sin(anomaly)
        + 4 * ecc * y * np.sin(anomaly) * np.cos(2 * mean_long)
        - 0.5 * y**2 * np.sin(4 * mean_long) - 1.25 * ecc**2 * np.sin(2 * anomaly)
    )  # fmt: skip
    minutes = clock * 60 + eq_time + 4 * LON - 60 * offset
    hour = np.radians(minutes / 4 - 180)
    lat = np.radians(LAT)
    sine = np.sin(lat) * np.sin(decl) + np.cos(lat) * np.cos(decl) * np.cos(hour)
    return np.degrees(np.arcsin(sine))


def utc_offset(day):
    """UTC-8 until 8 March 2026, then UTC-7 for good (BC Interpretation Act)."""
    return np.where(np.asarray(day) < FORWARD, -8, -7)


def rise_set(day, offset):
    """Clock hours when the sun's upper edge meets the horizon (altitude -0.833)."""
    clock = np.arange(0, 24, 1 / 60)
    alt = sun(day, clock, offset) + 0.833
    i = np.flatnonzero(np.diff(np.sign(alt)))  # the minutes in which it crosses
    return clock[i] + alt[i] / (alt[i] - alt[i + 1]) / 60


def hm(hours, sep=":"):
    total = round(hours * 60)
    return f"{total // 60}{sep}{total % 60:02d}"


edges = np.array([rise_set(d, utc_offset(d)) for d in range(DAYS)])
length = edges[:, 1] - edges[:, 0]
shortest = int(length.argmin())
longest = np.flatnonzero(length > length.max() - 1 / 3600)  # may tie, to the second
winter = range(300, DAYS)  # late October 2026 to early March 2027
late = [d for d in winter if edges[d, 0] > 9]
bright = [d for d in range(100, 260) if sun(d, np.arange(0, 24, 0.05), -7).min() > -18]


def date(day):
    return f"{pd.Timestamp('2026-01-01') + pd.Timedelta(days=int(day)):%-d %B}"


# ---------------------------------------------------------------- the carpet
x = (np.arange(DAYS * 6) + 0.5) / 6
y = (np.arange(1440) + 0.5) / 60
altitude = sun(x[None] - 0.5, y[:, None], utc_offset(np.floor(x))[None])
stops, tones = zip(*DAY)
rgb = np.stack(
    [np.interp(altitude, stops, [to_rgb(c)[k] for c in tones]) for k in range(3)], -1
)
for i, (low, colour, _) in enumerate(BANDS):
    high = BANDS[i + 1][0] if i + 1 < len(BANDS) else DAY[0][0]
    rgb[(altitude >= low) & (altitude < high)] = to_rgb(colour)
rgb[(y >= 2) & (y < 3), FORWARD * 6 : FORWARD * 6 + 6] = to_rgb(NIGHT)  # never happened

fig = plt.figure(figsize=(14.5, 10.4), facecolor=NIGHT)
ax = fig.add_axes([0.065, 0.095, 0.79, 0.715], facecolor="none")
ax.imshow(rgb, extent=(0, DAYS, 0, 24), origin="lower", aspect="auto")
ax.set(xlim=(0, DAYS), ylim=(0, 24))
ax.spines[:].set_visible(False)
ax.tick_params(length=0, colors=SOFT, labelsize=11.5)
ax.set_yticks([0, 3, 6, 9, 12, 15, 18, 21, 24], ["midnight", "3 am", "6 am", "9 am",
              "noon", "3 pm", "6 pm", "9 pm", "midnight"])  # fmt: skip
firsts = pd.date_range("2026-01-01", "2027-03-01", freq="MS")
starts = np.array([(m - firsts[0]).days for m in firsts])
ax.set_xticks(starts[:-1] + 15, [f"{m:%b}" + f"\n{m:%Y}" * (m.month == 1)
              for m in firsts[:-1]])  # fmt: skip
ax.set_xticks(starts, minor=True)
ax.tick_params(axis="x", which="minor", length=6, color="#5B6488")
for hour in (6, 12, 18):
    ax.axhline(hour, color="#5B5570", lw=0.6, alpha=0.35)

# ---------------------------------------------------------------- the rule that ended
INK = "#2B2A45"
days = np.arange(KEPT, DAYS)
for k in (0, 1):
    ax.plot(days + 0.5, edges[days, k] - 1, color=WHITE if k == 0 else INK, lw=1.4,
            ls=(0, (3, 2.4)))  # fmt: skip
note = dict(size=12, color=INK, va="top")
ax.text(
    FORWARD + 5, 15.1, f"{date(FORWARD)}\nClocks go forward\nfor the last time", **note
)
ax.plot([FORWARD, FORWARD], edges[FORWARD], color=INK, lw=0.9)
ax.text(KEPT - 5, 15.1, f"{date(KEPT)}\nClocks would have\ngone back. They did not.",
        ha="right", **note)  # fmt: skip
ax.plot([KEPT, KEPT], edges[KEPT], color=INK, lw=0.9)
ax.text(longest.mean() + 0.5, 15.1,
        f"{' and '.join(date(d) for d in longest)}\n"
        f"Longest: {hm(length.max(), ' h ')} min of sun", ha="center",
        **note)  # fmt: skip
ax.text(bright[-1] + 8, 1.3,
        f"No full night from\n{date(bright[0])} to {date(bright[-1])}",
        size=11, color=SOFT, va="center")  # fmt: skip

# ---------------------------------------------------------------- the claim, marked
rise, down = edges[shortest]
ax.plot([shortest + 0.5] * 2, [rise, down], color=INK, lw=0.9)
ax.text(shortest + 5, 15.1, f"{date(shortest)}\n"
        f"Shortest: {hm(length[shortest], ' h ')} min of sun\nSunrise {hm(rise)}, "
        f"not {hm(rise - 1)}", **note)  # fmt: skip
span = [late[0], late[-1] + 1]
ax.plot(span, [9, 9], color=WHITE, lw=2.4, solid_capstyle="butt")
for end in span:
    ax.plot([end, end], [8.75, 9.25], color=WHITE, lw=1.4)
ax.annotate(f"Sunrise after 9 am,\n{date(late[0])} to {date(late[-1])}",
            (np.mean(span), 8.95), (np.mean(span), 4.6), ha="center", va="top",
            size=12.5, weight="semibold", color=WHITE,
            arrowprops=dict(arrowstyle="-", color=WHITE, lw=0.9))  # fmt: skip
for k, day, dy, ink in [(0, KEPT + 14, -1.5, WHITE), (1, KEPT + 26, -1.35, INK)]:
    ax.text(day, edges[day, k] - 1 + dy, f"{'sunset' if k else 'sunrise'},\nold clock",
            size=11, color=ink, ha="center", va="center", style="italic")  # fmt: skip

# ---------------------------------------------------------------- right margin: the key
hours = np.arange(12, 24, 0.01)
last = sun(DAYS - 1, hours, -7)
rows = [(edges[-1, 0], "Sunrise", "#F4A872"), (edges[-1, 1], "Sunset", "#F4A872"),
        (13.3, "Day: the paler,\nthe higher the sun", "#FBE4AE"),
        (22, "Night", SOFT)]  # fmt: skip
for (low, _, name), high in zip(BANDS[1:], [-12, -6, -0.833]):
    rows.append((hours[(last >= low) & (last < high)].mean(), name, SOFT))
for hour, name, ink in rows:
    drop = -9 if name == "Sunset" else 0  # clear of the thin twilight bands above it
    ax.annotate(name, (DAYS, hour), (8, drop), textcoords="offset points", size=11,
                va="center", color=ink, annotation_clip=False)  # fmt: skip

# ---------------------------------------------------------------- words
fig.text(0.02, 0.925, "The year Vancouver’s clocks stopped changing", size=40,
         color=WHITE, family="Source Serif 4 Display", weight=600)  # fmt: skip
fig.text(0.02, 0.905, "British Columbia went to daylight time in March 2026 and is "
         f"staying there. This winter the sun rises after 9 am from\n"
         f"{date(late[0])} to {date(late[-1])}. On the old clock the latest was "
         f"{hm(max(rise_set(d, -8)[0] for d in winter))}.",
         size=14, color=SOFT, va="top")  # fmt: skip
fig.text(0.02, 0.022, "Sun altitude computed with the NOAA solar equations for "
         "49.28° N, 123.12° W. Clock time is UTC\N{MINUS SIGN}8 to 8 March, then "
         "UTC\N{MINUS SIGN}7 (BC Interpretation Act, as amended). Sunrise and sunset "
         "at \N{MINUS SIGN}0.833°.",
         size=9, color="#8791B4")  # fmt: skip

for ext in ("png", "pdf"):
    out_path = ROOT / "figures" / f"daylight-carpet.{ext}"
    out_path.parent.mkdir(exist_ok=True)
    fig.savefig(out_path, dpi=150, facecolor=NIGHT)
