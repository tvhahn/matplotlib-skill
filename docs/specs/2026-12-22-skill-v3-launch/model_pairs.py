# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow"]
# ///
"""docs/readme/models.jpg and models-more.jpg: three smaller models, without and with.

Needs the benchmark runs in logs/bench (local only): ds100-*, luna-all-*, haiku-all-*.
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[3]
BENCH, OUT = ROOT / "logs/bench", ROOT / "docs/readme"
FONTS = ROOT / "skills/matplotlib/fonts"
GROUND, INK, QUIET, RED = "#eef0f2", "#1b1f24", "#6b7178", "#bd0c0c"
W, PAD, GAP = 2000, 36, 28

MODELS = {
    "DeepSeek V4.1 Flash": ("ds100-{}", "deepseek--deepseek-v4.1-flash"),
    "GPT-6 Luna": ("luna-all-{}", "gpt-6-luna"),
    "Haiku 5.5": ("haiku-all-{}", "claude-haiku-5-5"),
}


def font(size, bold=False):
    name = "Semibold" if bold else "Regular"
    return ImageFont.truetype(FONTS / f"SourceSans3-{name}.ttf", size)


def chart(model, case, side):
    label, folder = MODELS[model]
    run = BENCH / label.format(side) / folder / case
    png = max(run.glob("*.png"), key=lambda p: p.stat().st_size)
    return Image.open(png).convert("RGB")


def fit(im, w, h):
    k = min(w / im.width, h / im.height)
    return im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)


def sheet(rows, target):
    """rows: (model, case, request, height of the charts)."""
    w = (W - 2 * PAD - GAP) // 2
    page = Image.new("RGB", (W, 9000), GROUND)
    d, y = ImageDraw.Draw(page), PAD
    for model, case, ask, tall in rows:
        d.text((PAD, y), model, font=font(60, True), fill=INK)
        x = PAD + d.textlength(model, font=font(60, True)) + 24
        d.text((x, y + 14), ask, font=font(42), fill=QUIET)
        y += 92
        ims = [fit(chart(model, case, s), w, tall) for s in ("noskill", "skill")]
        h = max(i.height for i in ims)
        for k, (im, word) in enumerate(zip(ims, ("Without", "With the skill"))):
            x = PAD + k * (w + GAP)
            d.text((x, y), word, font=font(48, True), fill=RED if k else QUIET)
            page.paste(im, (x, y + 68))
        y += 68 + h + 64
    page.crop((0, 0, W, y - 64 + PAD)).save(OUT / target, quality=84, optimize=True)
    print(target, page.width, y)


sheet(
    [
        (
            "DeepSeek V4.1 Flash",
            "f-bike-heatmap",
            "“heatmap of bike crossings by hour of day and day of week…”",
            640,
        ),
        (
            "GPT-6 Luna",
            "f-shop-monthly",
            "“bar chart of monthly sales from [the shop file]”",
            640,
        ),
        (
            "Haiku 5.5",
            "g-uk-election",
            "“make me a chart from [the 2024 UK election file]”",
            640,
        ),
    ],
    "models.jpg",
)
sheet(
    [
        (
            "DeepSeek V4.1 Flash",
            "f-plane-etiquette",
            "“whats the rudest thing you can do on a plane…”",
            1100,
        ),
        (
            "GPT-6 Luna",
            "g-refugee-cover",
            "“we need a cover image for our annual report…”",
            1100,
        ),
        (
            "Haiku 5.5",
            "g-hummingbird-gift",
            "“my mum is obsessed with hummingbirds…”",
            1100,
        ),
    ],
    "models-more.jpg",
)
