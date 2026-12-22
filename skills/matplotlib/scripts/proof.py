# /// script
# requires-python = ">=3.11"
# dependencies = [
#     "matplotlib",
#     "seaborn",
#     "numpy",
#     "pandas",
#     "pillow",
# ]
# ///
"""Run a chart script once, lint its figures, and build a proof sheet to look at.

A figure read back whole is shrunk to fit, which hides small collisions and
says nothing about how it reads in grey, to a colour-blind reader, or on a
phone. The proof sheet puts those views on one image:

    left     the whole figure
    right    phone width, greyscale, deuteranopia
    bottom   the busiest regions at full resolution

Usage:
    uv run proof.py chart.py                 # lint + proof sheet
    uv run proof.py chart.py --look classic  # also hold it to the classic look
    uv run proof.py chart.py --out DIR       # where to put the sheets

Prints the check_figure.py report, the saved size, every number printed in
the figure (to be checked against the data), and the path of each sheet.
Exit code is 1 if the script failed or any ERROR was found.
"""

import argparse
import io
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_figure as cf  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib.text import Text  # noqa: E402
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

SHEET_W = 1500  # wide enough to read, small enough not to be downsampled again
PHONE_W = 380  # a chart in a phone's text column, CSS pixels
N_CROPS = 3
CROP = (480, 300)
INK, RULE, PAPER = (70, 70, 70), (205, 205, 205), (255, 255, 255)

# Machado, Oliveira & Fernandes (2009), severity 1.0, applied in linear RGB.
DEUTERANOPIA = np.array(
    [
        [0.367322, 0.860646, -0.227968],
        [0.280085, 0.672501, 0.047413],
        [-0.011820, 0.042940, 0.968881],
    ]
)


def _linear(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def _encode(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def recolour(img, matrix=None):
    """Greyscale by luminance, or a colour-vision simulation when given a matrix."""
    lin = _linear(np.asarray(img, float) / 255)
    if matrix is None:
        out = np.repeat((lin @ [0.2126, 0.7152, 0.0722])[..., None], 3, axis=2)
    else:
        out = lin @ matrix.T
    return Image.fromarray((_encode(out) * 255).round().astype("uint8"))


def fit(img, w=None, h=None):
    scale = min((w or 1e9) / img.width, (h or 1e9) / img.height)
    size = (max(1, round(img.width * scale)), max(1, round(img.height * scale)))
    return img.resize(size, Image.LANCZOS)


def busy_regions(fig, img, n=N_CROPS):
    """Pick the crop windows holding the most text and ink, without repeats."""
    r = fig.canvas.get_renderer()
    boxes = [
        Text.get_window_extent(t, r) for _, t, _ in cf._collect_texts(fig, cells=True)
    ]
    if not boxes:
        return []
    # The saved image is cropped (bbox tight) and rescaled; map through both.
    tight = fig.get_tightbbox(r).padded(0.1)
    sx = img.width / tight.width / fig.dpi
    pts = []
    for b in boxes:
        cx, cy = (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2
        pts.append(
            (
                (cx - tight.x0 * fig.dpi) * sx,
                img.height - (cy - tight.y0 * fig.dpi) * sx,
            )
        )
    pts = np.array(pts)
    grey = np.asarray(img.convert("L"), float)
    edges = np.abs(np.diff(grey, axis=1))[:-1] + np.abs(np.diff(grey, axis=0))[:, :-1]
    cw, ch = min(CROP[0], img.width), min(CROP[1], img.height)
    cands = []
    for x, y in pts:
        x0 = int(np.clip(x - cw / 2, 0, img.width - cw))
        y0 = int(np.clip(y - ch / 2, 0, img.height - ch))
        n_text = np.sum(
            (pts[:, 0] >= x0)
            & (pts[:, 0] <= x0 + cw)
            & (pts[:, 1] >= y0)
            & (pts[:, 1] <= y0 + ch)
        )
        ink = edges[y0 : y0 + ch, x0 : x0 + cw].mean()
        cands.append((n_text * (1 + ink), x0, y0))
    picked = []
    for _, x0, y0 in sorted(cands, reverse=True):
        if all(abs(x0 - a) > cw * 0.6 or abs(y0 - b) > ch * 0.6 for a, b in picked):
            picked.append((x0, y0))
        if len(picked) == n:
            break
    return [(x0, y0, x0 + cw, y0 + ch) for x0, y0 in picked]


def sheet(fig, path):
    buf = io.BytesIO()
    cf._orig_savefig(
        fig,
        buf,
        format="png",
        dpi=150,
        bbox_inches="tight",
        facecolor=fig.get_facecolor(),
    )
    full = Image.open(buf).convert("RGB")
    side_w, gap, cap = PHONE_W, 24, 22
    main = fit(full, w=SHEET_W - side_w - 3 * gap, h=1200)
    phone = fit(full, w=side_w, h=520)
    small = fit(full, w=side_w, h=300)
    side = [
        ("phone width", phone),
        ("greyscale", recolour(small)),
        ("deuteranopia", recolour(small, DEUTERANOPIA)),
    ]
    crops = [full.crop(b) for b in busy_regions(fig, full)]
    if crops:  # shrink only if three full-resolution crops do not fit
        cw = (SHEET_W - gap * (len(crops) + 1)) // len(crops)
        crops = [c if c.width <= cw else fit(c, w=cw) for c in crops]

    side_h = sum(im.height + cap + gap for _, im in side)
    top_h = max(main.height + cap + gap, side_h)
    crop_h = max((c.height for c in crops), default=0)
    H = gap + top_h + (crop_h + cap + gap if crops else 0)
    page = Image.new("RGB", (SHEET_W, H), PAPER)
    draw = ImageDraw.Draw(page)
    font = ImageFont.load_default(13)

    def put(im, x, y, label):
        draw.text((x, y), label, fill=INK, font=font)
        page.paste(im, (x, y + cap))
        draw.rectangle(
            [x - 1, y + cap - 1, x + im.width, y + cap + im.height], outline=RULE
        )

    put(main, gap, gap, f"whole figure ({full.width}x{full.height} px at 150 dpi)")
    y = gap
    for label, im in side:
        put(im, SHEET_W - side_w - gap, y, label)
        y += im.height + cap + gap
    x, y = gap, gap + top_h
    for i, c in enumerate(crops):
        put(c, x, y, f"busiest region {i + 1}, full resolution")
        x += c.width + gap
    page.save(path)


def printed_numbers(fig):
    """Every string with a digit in it that a reader would take as a fact."""
    seen = []
    for kind, t, _ in cf._collect_texts(fig, cells=True):
        text = " ".join(t.get_text().split())
        if "tick" in kind or not any(c.isdigit() for c in text):
            continue
        if text not in seen:
            seen.append(text)
    return seen


def saved_size(fig, bbox):
    """Size in mm of the file as saved: 'tight' trims or grows the page."""
    w, h = fig.get_size_inches()
    if bbox == "tight":
        box = fig.get_tightbbox(fig.canvas.get_renderer()).padded(0.1)
        w, h = box.width, box.height
    return round(w * 25.4), round(h * 25.4)


def main():
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("script")
    ap.add_argument(
        "--look",
        choices=["free", "classic"],
        default="free",
        help="'classic' also checks the skill's original look (DejaVu Sans, dimgrey)",
    )
    ap.add_argument("--out", help="directory for the proof sheets (default: temp)")
    args = ap.parse_args()
    cf.with_script_deps(args.script)

    run_error = cf.run_script(args.script)
    reports = cf.collect_reports(keep_figs=True)
    if args.look == "free":
        for rep in reports:
            rep["issues"] = [i for i in rep["issues"] if i["severity"] != "STYLE"]
            rep["issues"] = [
                i for i in rep["issues"] if "color='dimgrey'" not in i["message"]
            ]
    cf.print_report(run_error, reports)

    out = Path(args.out) if args.out else Path(tempfile.mkdtemp(prefix="proof-"))
    out.mkdir(parents=True, exist_ok=True)
    stem = Path(args.script).stem
    for k, rep in enumerate(reports):
        path = out / f"{stem}{'' if len(reports) == 1 else f'-{k + 1}'}-proof.png"
        fig = rep["fig"]
        saves = cf._saves.get(id(fig), [{}])
        w, h = saved_size(fig, saves[0].get("bbox_inches"))
        sizes = [t.get_fontsize() for _, t, _ in cf._collect_texts(fig, cells=True)]
        print(f"Saved size: {w} x {h} mm; smallest text {min(sizes, default=0):.1f} pt")
        facts = printed_numbers(fig)
        if facts:
            print("Numbers a reader will take as fact (recompute each a second way):")
            for f in facts:
                print(f"  - {f}")
        sheet(fig, path)
        print(f"Proof sheet: {path}")
    n_err = sum(i["severity"] == "ERROR" for r in reports for i in r["issues"])
    sys.exit(1 if (n_err or run_error or not reports) else 0)


if __name__ == "__main__":
    main()
