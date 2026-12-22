"""Synthetic figures that trigger, and must not trigger, checker rules C1-C7.

    uv run --no-project --with pytest --with matplotlib --with seaborn \
        --with pandas --with numpy --with pyyaml pytest tests/test_check_figure.py -q
"""

import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pytest  # noqa: E402

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "skills" / "matplotlib" / "scripts"))
import check_figure  # noqa: E402

# A phrase unique to each rule's message.
RULE = {
    "C1": "titles and axis labels are color='dimgrey'",
    "C2": "nearly the same colour",
    "C3": "contrast under",
    "C4": "leaves out zero",
    "C5": "unescaped '$' pairs",
    "C6": "bar segment",
    "C7": "start the axes lower",
}


def hits(fig, rule):
    report = check_figure.inspect(fig)
    plt.close(fig)
    return [i for i in report["issues"] if RULE[rule] in i["message"]]


def clean_axes(**kw):
    """A figure whose own titles and labels pass C1."""
    fig, ax = plt.subplots(figsize=(6, 4), dpi=100, **kw)
    ax.set_title("Title", color="dimgrey")
    ax.set_xlabel("x", color="dimgrey")
    ax.set_ylabel("y", color="dimgrey")
    return fig, ax


@pytest.fixture(autouse=True)
def _close():
    yield
    plt.close("all")


def test_inspect_return_shape_unchanged():
    fig, ax = clean_axes()
    ax.plot([0, 1], [0, 1])
    report = check_figure.inspect(fig)
    assert set(report) == {"size_in", "n_axes", "issues"}
    for issue in report["issues"]:
        assert set(issue) == {"severity", "message"}


# --- C1 titles and axis labels are dimgrey ---------------------------------


def test_c1_triggers_on_default_black_title_and_label():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1], color="#4575b4")
    ax.set_title("Default title")
    ax.set_ylabel("Value", color="dimgrey")
    found = hits(fig, "C1")
    assert len(found) == 1 and found[0]["severity"] == "WARN"
    assert "Default title" in found[0]["message"]


def test_c1_passes_dimgrey_labels_and_data_coloured_direct_label():
    fig, ax = clean_axes()
    ax.plot([0, 1], [0, 1], color="#d73027")
    ax.annotate("Series A", xy=(1, 1), xytext=(6, 0), textcoords="offset points",
                color="#d73027")  # fmt: skip
    ax.set_ylabel("Series A (units)", color="#d73027")  # label in a series colour
    assert not hits(fig, "C1")


# --- C2 two series in nearly the same colour --------------------------------


def test_c2_triggers_on_two_similar_blues():
    fig, ax = clean_axes()
    x = np.arange(10)
    ax.plot(x, x, color="#4575b4", label="AMZN")
    ax.plot(x, x + 3, color="#4a6fa5", label="IBM")
    found = hits(fig, "C2")
    assert len(found) == 1 and "'AMZN' and 'IBM'" in found[0]["message"]


def test_c2_triggers_on_two_groups_in_the_same_red():
    fig, ax = clean_axes()
    rng = np.random.default_rng(0)
    for name in ("Europe", "Africa"):
        ax.scatter(rng.random(20), rng.random(20), color="#d73027", label=name)
    assert len(hits(fig, "C2")) == 1


def test_c2_passes_grey_context_lines_and_distinct_highlights():
    fig, ax = clean_axes()
    x = np.arange(10)
    for k in range(8):  # "colour one or two, grey the rest"
        ax.plot(x, x * k / 4, color="grey", alpha=0.4, linewidth=1)
    for k in range(4):
        ax.plot(x, x * k / 3, color="#bdbdbd")
    ax.plot(x, x * 2.1, color="#d73027", label="Highlight")
    ax.plot(x, x * 2.3, color="#4575b4", label="Second")
    ax.plot(x, x * 2.2, color="#d73027", alpha=0.3)  # faint copy of the red
    assert not hits(fig, "C2")


def test_c2_passes_sequential_ramps_and_per_point_alpha():
    import seaborn as sns

    for pal in (
        sns.cubehelix_palette(6, rot=-0.25, light=0.7),
        sns.color_palette("Blues_d", 6),
    ):
        fig, ax = clean_axes()
        for k, c in enumerate(pal):  # lines coloured by ordered magnitude
            ax.plot(np.arange(5), np.arange(5) + k, color=c, label=f"level {k}")
        assert not hits(fig, "C2")

    fig, ax = clean_axes()
    rng = np.random.default_rng(0)
    for c in ("#d73027", "#4575b4"):  # alpha given per point must not crash
        ax.scatter(rng.random(5), rng.random(5), color=c, alpha=rng.random(5))
    assert not hits(fig, "C2")


def test_c2_passes_one_series_drawn_in_pieces():
    fig, ax = clean_axes()
    for k in range(5):  # dumbbell connectors: one unnamed artist per row
        ax.plot([1, 2 + k], [k, k], color="#4575b4")
    assert not hits(fig, "C2")


# --- C3 marks and text too pale on their background --------------------------


def test_c3_triggers_on_pale_yellow_line_and_pale_text():
    fig, ax = clean_axes()
    ax.plot([0, 1], [0, 1], color="#fee090")
    ax.text(0.2, 0.8, "faint note", color="gainsboro")
    found = hits(fig, "C3")
    assert len(found) == 2
    assert any("#fee090" in i["message"] for i in found)
    assert any("faint note" in i["message"] for i in found)


def test_c3_passes_reference_lines_emphasis_grey_and_white_on_dark_bar():
    fig, ax = clean_axes()
    ax.axhline(0, color="lightgrey", linewidth=0.8)  # baseline
    ax.axvline(0.5, color="lightgrey")
    ax.plot([0, 1], [0.2, 0.9], color="#bdbdbd")  # emphasis grey, 1.88:1
    ax.plot([0, 1], [0, 1], color="lightgrey", linestyle="--")  # y = x diagonal
    ax.plot([0, 1], [0.1, 0.5], color="white", linewidth=4)  # halo
    ax.bar([2], [1], width=0.8, color="#1f253f")
    ax.text(2, 0.5, "50%", color="white", ha="center", va="center")
    ax.patch.set_edgecolor("lightgrey")  # panel frame
    assert not hits(fig, "C3")


# --- C4 bars on a value axis without zero -----------------------------------


def test_c4_triggers_on_truncated_vertical_and_horizontal_bars():
    fig, ax = clean_axes()
    ax.bar(["a", "b", "c"], [100, 104, 108])
    ax.set_ylim(95, 110)
    assert len(hits(fig, "C4")) == 1

    fig, ax = clean_axes()
    ax.barh(["a", "b", "c"], [60, 70, 80])
    ax.set_xlim(50, 85)
    found = hits(fig, "C4")
    assert len(found) == 1 and "x axis" in found[0]["message"]


def test_c4_passes_stacked_bars_log_axis_and_histogram():
    fig, ax = clean_axes()
    cats = ["a", "b", "c"]
    low = np.array([40, 50, 60])
    ax.bar(cats, low)
    ax.bar(cats, [30, 20, 10], bottom=low)  # segments start above zero
    ax.bar(cats, [30, 30, 30], bottom=low + [30, 20, 10])
    assert not hits(fig, "C4")

    fig, ax = clean_axes()
    ax.bar(["a", "b"], [10, 10_000])
    ax.set_yscale("log")
    assert not hits(fig, "C4")

    fig, ax = clean_axes()
    ax.hist(np.random.default_rng(0).normal(150, 10, 500), bins=20)  # x far from 0
    assert not hits(fig, "C4")


# --- C5 currency dollars that switch on mathtext ----------------------------


@pytest.mark.parametrize("text", ["Fares from $6 to $230", "Range $50-$100"])
def test_c5_triggers_on_currency_pairs(text):
    fig, ax = clean_axes()
    ax.plot([0, 1], [0, 1])
    ax.text(0.1, 0.9, text, color="dimgrey")
    assert len(hits(fig, "C5")) == 1


@pytest.mark.parametrize(
    "text",
    [
        r"RMSE = 0.12, $R^2$ = 0.91",
        r"$\bf{(a)}$  Panel title",
        r"Fares from \$6 to \$230",
        "Median fare $14",
        r"$10^3$ samples",
    ],
)
def test_c5_passes_real_math_and_escaped_dollars(text):
    fig, ax = clean_axes()
    ax.plot([0, 1], [0, 1])
    ax.text(0.1, 0.9, text, color="dimgrey")
    assert not hits(fig, "C5")


# --- C6 a label that does not fit inside its bar segment --------------------


def test_c6_triggers_on_label_wider_than_thin_segment():
    fig, ax = clean_axes()
    ax.barh(["a"], [0.96], color="#4575b4")
    ax.barh(["a"], [0.04], left=0.96, color="#fc8d59")
    ax.set_xlim(0, 1)
    ax.text(0.98, 0, "4.0%", ha="center", va="center", color="#1f253f")
    found = hits(fig, "C6")
    assert len(found) == 1 and "4.0%" in found[0]["message"]


def test_c6_passes_label_that_fits_and_edge_labels_outside():
    fig, ax = clean_axes()
    bars = ax.barh(["a", "b"], [0.6, 0.3], color="#4575b4")
    ax.set_xlim(0, 1)
    ax.text(0.3, 0, "60%", ha="center", va="center", color="white")
    ax.bar_label(bars, labels=["", "30%"], padding=3, color="dimgrey")
    assert not hits(fig, "C6")


# --- C7 page text that runs into a panel's marks -----------------------------


def bars_with_scope_line(y, **text_kw):
    fig, ax = clean_axes()
    ax.set_title("")
    ax.bar(range(5), [3, 5, 6, 5, 4], color="#4575b4")
    fig.subplots_adjust(top=0.8)
    fig.text(0.02, y, "A scope line as wide as the page, " * 2, size=12, **text_kw)
    return fig


def test_c7_triggers_on_scope_line_over_the_bars():
    assert len(hits(bars_with_scope_line(0.70), "C7")) == 1


def test_c7_passes_scope_line_above_the_axes_or_with_a_halo():
    assert not hits(bars_with_scope_line(0.90), "C7")
    boxed = bars_with_scope_line(0.70, bbox=dict(fc="white", ec="none"))
    assert not hits(boxed, "C7")
