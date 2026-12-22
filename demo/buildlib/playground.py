"""Template values for the page: the intro, the playground and the install band.

Reads ctx.entries (set by buildlib.entries), their native PNGs in ctx.native_dir and the
first entry's shipped files. Ships the strip thumbnails (img/thumbs/) and img/og.png.
Its manifest part: strip (the group ids in strip order) and palettes (the skill's named
palettes with seaborn's colours, for the editor's palette popover).

Manifest fields read, with defaults so an older catalog still builds:
  playground (default true)  entries with false are left out of the picker
  featured / hero            the first of these (else the first playground entry) opens first
  group                      picker group; default the pattern file's stem
  variants.before            optional: without it the plain.py tab and the switch are hidden
  variants.*.prerender       the build-time image

The strip has one thumbnail per group: the group's first playground entry, which is
also the entry a click on it opens (app.js picks the same one). Its label comes from
catalog strip_labels; a group without one fails the build.
"""

import html
import io
import re
from pathlib import PurePosixPath

from buildlib import BuildError, badge_text, issues_html

esc = html.escape
THUMB_BOX = (240, 150)  # strip thumbnails fit inside this, in pixels (shown at about half)


def group_of(e):
    return e.get("group") or PurePosixPath(e.get("pattern_file") or e["pattern"]).stem


def playground_entries(entries):
    return [e for e in entries if e.get("playground", True)]


def first_entry(entries):
    pg = playground_entries(entries)
    return (next((e for e in pg if e.get("featured")), None)
            or next((e for e in pg if e.get("hero")), None) or pg[0])


def image(e, variant):
    """(src, width, height) of the build-time image for a variant, or None."""
    v = e["variants"].get(variant)
    if not v or not v.get("prerender"):
        return None
    w, h = v.get("size_px") or [0, 0]
    return v["prerender"], w, h


def data_name(e):
    return PurePosixPath(e["data_as"]).name


def thumb_png(native_png):
    """A small palette PNG of a native render, fitted inside THUMB_BOX. Deterministic."""
    from PIL import Image

    im = Image.open(io.BytesIO(native_png)).convert("RGB")
    im.thumbnail(THUMB_BOX, Image.Resampling.LANCZOS)
    out = io.BytesIO()
    im.quantize(256).save(out, format="PNG", optimize=True)
    return out.getvalue(), im.size


def og_image(ctx, hero):
    """img/og.png, 1200x630: the title over the inlet ground, the first chart on the matte."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.image as mpimg
    import matplotlib.patches as mpatches
    import matplotlib.pyplot as plt

    inlet, matte = "#0e151d", "#f4f1ea"
    img = mpimg.imread(ctx.native_dir / f"{hero['id']}-skill.png")
    fig = plt.figure(figsize=(12, 6.3), dpi=100, facecolor=inlet)
    fig.text(0.05, 0.5, "A playground\nfor matplotlib.", color="#f8fafc", fontsize=40,
             ha="left", va="center", linespacing=1.15)
    h, w = img.shape[:2]
    aspect = h / w * 12 / 6.3  # axes height per unit of axes width, in figure fractions
    ax_w = min(0.46, 0.84 / aspect)
    ax_h = ax_w * aspect
    ax = fig.add_axes((0.5, 0.5 - ax_h / 2, ax_w, ax_h), zorder=2)  # above the matte
    ax.imshow(img, interpolation="antialiased")
    ax.set_axis_off()
    pad = 0.012
    fig.patches.append(mpatches.Rectangle(
        (0.5 - pad, 0.5 - ax_h / 2 - pad * 12 / 6.3), ax_w + 2 * pad, ax_h + 2 * pad * 12 / 6.3,
        transform=fig.transFigure, facecolor=matte, edgecolor="none", zorder=0))
    buf = io.BytesIO()
    fig.savefig(buf, format="png", facecolor=inlet, metadata={"Software": None})
    plt.close(fig)
    return ctx.ship("img/og.png", buf.getvalue())


PALETTE_HEAD = "# Named seaborn/matplotlib maps:"
PALETTE_SWATCHES = 7


def palettes():
    """The skill's named palettes, for the editor's palette popover (scrub.js).

    Names and their use come from the comment block in style-reference.md that starts
    with PALETTE_HEAD (two columns of `"name"  use`); the colours are computed here with
    seaborn, PALETTE_SWATCHES each. cmap is true when matplotlib knows the name as a
    colormap (so it also works as cmap=...); Blues_d is seaborn-only.
    """
    import matplotlib
    import seaborn as sns

    from buildlib import SKILL

    lines = (SKILL / "style-reference.md").read_text().splitlines()
    try:
        at = lines.index(PALETTE_HEAD)
    except ValueError:
        raise BuildError(f"style-reference.md: no line {PALETTE_HEAD!r}") from None
    found = []
    for line in lines[at + 1:]:
        if not line.startswith("# "):
            break
        for m in re.finditer(r'"([A-Za-z_]+)"\s+(.+?)(?=\s{2,}"|$)', line[2:]):
            found.append((m.group(1), m.group(2).strip()))
    if len(found) < 3:
        raise BuildError(f"style-reference.md: found only {len(found)} palettes after {PALETTE_HEAD!r}")
    return [{"name": name, "use": use,
             "colors": sns.color_palette(name, PALETTE_SWATCHES).as_hex(),
             "cmap": name in matplotlib.colormaps}
            for name, use in found]


def strip_html(ctx, groups, hero):
    labels = ctx.catalog.get("strip_labels") or {}
    missing = [g for g in groups if not str(labels.get(g, "")).strip()]
    if missing:
        raise BuildError(f"catalog strip_labels: no label for {', '.join(missing)}")
    buttons = []
    for gid, members in groups.items():
        lead = members[0]
        data, (w, h) = thumb_png((ctx.native_dir / f"{lead['id']}-skill.png").read_bytes())
        src = ctx.ship(f"img/thumbs/{gid}.png", data)
        on = "true" if gid == group_of(hero) else "false"
        buttons.append(
            f'<button type="button" class="thumb" data-group="{esc(gid)}" aria-pressed="{on}">'
            f'<span class="thumb-img"><img src="{esc(src)}" width="{w}" height="{h}" alt="" '
            f'decoding="async"></span>'
            f'<span class="thumb-label">{esc(labels[gid])}</span></button>')
    return "\n".join(buttons)


def build(ctx):
    entries = ctx.entries
    pg = playground_entries(entries)
    hero = first_entry(entries)
    skill = hero["variants"]["skill"]
    s_src, s_w, s_h = image(hero, "skill")
    before = image(hero, "before")

    groups = {}
    for e in pg:
        groups.setdefault(group_of(e), []).append(e)
    members = groups[group_of(hero)]
    options = "\n".join(
        f'<option value="{esc(e["id"])}"{" selected" if e is hero else ""}>{esc(e["label"])}</option>'
        for e in members)
    og_image(ctx, hero)

    values = {
        "HERO_ID": hero["id"],
        "SKILL_SRC": s_src, "SKILL_W": s_w, "SKILL_H": s_h,
        "BEFORE_HIDDEN": "" if before else " hidden",
        "ENTRY_HIDDEN": "" if len(members) > 1 else " hidden",
        "SKILL_ALT": esc(skill.get("alt", "")),
        "SKILL_BADGE": badge_text(skill["counts"]),
        "SKILL_ISSUES": issues_html(skill["issues"]) if skill["issues"] else "",
        "ISSUES_HIDDEN": "" if skill["issues"] else " hidden",
        "SKILL_CODE": esc((ctx.ship_dir / skill["script"]).read_text()),
        "DATA_NAME": esc(data_name(hero)),
        "PG_STRIP": strip_html(ctx, groups, hero),
        "PG_ENTRY_OPTIONS": options,
        "PRESET_BUTTONS": "\n".join(
            f'<button type="button" class="ps-chip preset" data-preset="{esc(p["id"])}" '
            f'title="{esc(p["hint"])}">{esc(p["label"])}</button>'
            for p in hero.get("presets", [])),
        "PRESETS_HIDDEN": "" if hero.get("presets") else " hidden",
    }
    return {"values": values, "manifest": {"strip": list(groups), "palettes": palettes()}}
