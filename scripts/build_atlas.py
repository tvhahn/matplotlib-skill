# /// script
# requires-python = ">=3.11"
# dependencies = [
#     "matplotlib",
#     "seaborn",
#     "numpy",
#     "pandas",
#     "scipy",
#     "pillow",
# ]
# ///
"""Render the atlas and rebuild its picture index, or drop plates from it.

Every plate is skills/matplotlib/atlas/<slug>.py. This runs each one, saves a
web-sized picture beside it, and writes the two files the skill opens first:
index.jpg (every plate on one sheet) and index.md (what each is for, taken from
the plate's own docstring).

Usage:
    uv run scripts/build_atlas.py                      # render all, rebuild index
    uv run scripts/build_atlas.py --only bump,ridgeline
    uv run scripts/build_atlas.py --index              # rebuild the index only
    uv run scripts/build_atlas.py --drop horizon,bump  # remove plates for good
"""

import argparse
import ast
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

REPO = Path(__file__).resolve().parent.parent
SKILL = REPO / "skills" / "matplotlib"
ATLAS = SKILL / "atlas"
DATA = REPO / "data" / "raw" / "atlas"
FIELDS = ("Use when", "Avoid when", "Technique", "Adapt")
PICTURE_W = 1100  # px; readable when a model opens one plate
CELL, COLS = (372, 330), 5  # px; keeps the whole index under one image read


def plates():
    return sorted(p for p in ATLAS.glob("*.py"))


def describe(path):
    """Split a plate's docstring into title, claim and the four fields."""
    doc = ast.get_docstring(ast.parse(path.read_text())) or ""
    head, _, rest = doc.partition("\n\n")
    title, _, claim = " ".join(head.split()).partition(": ")
    info = {"title": title, "claim": claim}
    for name in FIELDS:
        m = re.search(rf"^{name}:\s*(.+?)(?=^\w[\w ]*:|\Z)", rest, re.S | re.M)
        info[name] = " ".join(m.group(1).split()) if m else ""
    return info


def render(path):
    proc = subprocess.run(
        [sys.executable, str(path)], cwd=REPO, capture_output=True, text=True
    )
    png = REPO / "figures" / f"{path.stem}.png"
    if proc.returncode or not png.exists():
        return path.stem, (proc.stderr or "no figure written").strip()[-600:]
    img = Image.open(png).convert("RGB")
    if img.width > PICTURE_W:
        size = (PICTURE_W, round(img.height * PICTURE_W / img.width))
        img = img.resize(size, Image.LANCZOS)
    img.save(ATLAS / f"{path.stem}.jpg", quality=86, optimize=True)
    return path.stem, None


def build_index():
    items = plates()
    rows = -(-len(items) // COLS)
    w, h = CELL
    page = Image.new("RGB", (COLS * w, rows * h), "white")
    draw = ImageDraw.Draw(page)
    font = ImageFont.truetype(str(SKILL / "fonts" / "SourceSans3-Semibold.ttf"), 18)
    for i, path in enumerate(items):
        x, y = i % COLS * w, i // COLS * h
        draw.text((x + 10, y + 6), path.stem, fill=(50, 50, 50), font=font)
        pic = ATLAS / f"{path.stem}.jpg"
        if pic.exists():
            img = Image.open(pic)
            img.thumbnail((w - 20, h - 40), Image.LANCZOS)
            page.paste(img, (x + 10, y + 32))
            box = [x + 9, y + 31, x + 10 + img.width, y + 32 + img.height]
            draw.rectangle(box, outline=(215, 215, 215))
    page.save(ATLAS / "index.jpg", quality=88, optimize=True)

    lines = [
        "# Atlas index",
        "",
        "Built by `scripts/build_atlas.py` from each plate's docstring. "
        "`index.jpg` shows them all.",
        "",
        "| Plate | Form | Use when | Technique worth stealing |",
        "|---|---|---|---|",
    ]
    for path in items:
        d = describe(path)
        cells = [f"`{path.stem}.py`", d["title"], d["Use when"], d["Technique"]]
        lines.append("| " + " | ".join(c.replace("|", "\\|") for c in cells) + " |")
    (ATLAS / "index.md").write_text("\n".join(lines) + "\n")
    print(f"index: {len(items)} plates")


def drop(slugs):
    known = {p.stem for p in plates()}
    for slug in slugs:
        if slug not in known:
            sys.exit(f"no plate called {slug!r}; have: {', '.join(sorted(known))}")
    for slug in slugs:
        mine = [*ATLAS.glob(f"{slug}.*"), *DATA.glob(f"{slug}[.-]*")]
        for path in mine:
            path.unlink()
            print(f"removed {path.relative_to(REPO)}")


def main():
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--only", help="comma-separated slugs to render")
    ap.add_argument("--index", action="store_true", help="skip rendering")
    ap.add_argument("--drop", help="comma-separated slugs to delete")
    args = ap.parse_args()

    failed = []
    if args.drop:
        drop(args.drop.split(","))
    elif not args.index:
        todo = plates()
        if args.only:
            todo = [p for p in todo if p.stem in set(args.only.split(","))]
        with ThreadPoolExecutor(max_workers=6) as pool:
            for slug, err in pool.map(render, todo):
                print(f"{'FAIL' if err else 'ok  '} {slug} {err or ''}")
                failed += [slug] if err else []
    build_index()
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
