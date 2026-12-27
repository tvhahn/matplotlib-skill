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
  variants.*.prerender       the build-time image (a plate's: buildlib.plates.picture, made
                             from the build's own native PNG, so the page does not change
                             when the live draw replaces it)
  thumb, thumb_size          a plate's strip thumbnail (buildlib.plates.thumb, same PNG)
  adapt_line                 a plate's first adaptable line (buildlib.plates.adapt_line);
                             HERO_ADAPT_LINE is the first entry's, 1 for a pattern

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
# Strip thumbnails that load with the page: as many as the atlas shelf shows at 1440 px
# (14; each is 4rem tall at its own width, 0.5rem apart, beside the shelf switch); the
# rest, and the everyday shelf's, are loading="lazy" and come as the strip scrolls.
STRIP_EAGER = 14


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


def badge_class(c):
    """The badge's colour class, as app.js showChecker sets it."""
    if c["ERROR"] or c["STYLE"]:
        return " dirty"
    return " noted" if c["WARN"] else " clean"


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


def split_ext(name):
    """("climate-poster", ".csv"); a name without a dot is all stem."""
    stem, dot, ext = name.rpartition(".")
    return (stem, dot + ext) if stem else (name, "")


def og_image(ctx, hero):
    """img/og.png, 1200x630: the title over the inlet ground, the first chart on the matte."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.image as mpimg
    import matplotlib.patches as mpatches
    import matplotlib.pyplot as plt

    from matplotlib import font_manager

    from buildlib.plates import FONTS

    inlet, matte = "#0e151d", "#f4f1ea"
    img = mpimg.imread(ctx.native_dir / f"{hero['id']}-skill.png")
    # Its own look, whatever the native renders before it left behind: matplotlib's
    # defaults and the skill's Source Sans 3 (a cached build skips those renders).
    for ttf in sorted(FONTS.glob("*.ttf")):
        font_manager.fontManager.addfont(ttf)
    with plt.style.context("default"), plt.rc_context({"font.family": "Source Sans 3"}):
        return _og_figure(ctx, img, inlet, matte, plt, mpatches)


def _og_figure(ctx, img, inlet, matte, plt, mpatches):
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


PALETTE_HEAD = "## Colour"  # the section whose heading starts so
PALETTE_LINE = "# maps:"
PALETTE_SWATCHES = 7


def palettes():
    """The skill's named maps, for the editor's palette popover (scrub.js).

    Names and their use come from the "# maps:" comment in the code block of the
    Colour section of style-reference.md (v3: `# maps: "Blues_d" and "rocket" (ranks),
    "RdBu_r" (signed), "inferno" (spectrograms)`): each comma-separated group is one or
    more quoted names and the use in brackets after them. The colours are computed here
    with seaborn, PALETTE_SWATCHES each. cmap is true when matplotlib knows the name as
    a colormap (so it also works as cmap=...); Blues_d is seaborn-only. The section's
    named hex lists (CATEGORICAL, ...) are not names a script can pass as a string, so
    they are not palettes here.
    """
    import matplotlib
    import seaborn as sns

    from buildlib import SKILL

    lines = (SKILL / "style-reference.md").read_text().splitlines()
    try:
        at = next(k for k, ln in enumerate(lines) if ln.startswith(PALETTE_HEAD))
    except StopIteration:
        raise BuildError(f"style-reference.md: no section {PALETTE_HEAD!r}") from None
    end = next((k for k in range(at + 1, len(lines)) if lines[k].startswith("## ")), len(lines))
    maps = [ln.strip() for ln in lines[at:end] if ln.strip().startswith(PALETTE_LINE)]
    if len(maps) != 1:
        raise BuildError(f"style-reference.md {PALETTE_HEAD}: expected one {PALETTE_LINE!r} line, "
                         f"found {len(maps)}")
    found = []
    for group in re.finditer(r'((?:"[A-Za-z_]+"(?:\s*(?:,|and)\s*)?)+)\s*\(([^)]+)\)',
                             maps[0][len(PALETTE_LINE):]):
        for name in re.findall(r'"([A-Za-z_]+)"', group.group(1)):
            found.append((name, group.group(2).strip()))
    if len(found) < 3:
        raise BuildError(f"style-reference.md: found only {len(found)} maps in {maps[0]!r}")
    return [{"name": name, "use": use,
             "colors": sns.color_palette(name, PALETTE_SWATCHES).as_hex(),
             "cmap": name in matplotlib.colormaps}
            for name, use in found]


def is_plate(e):
    return e.get("kind") == "plate"


def shelf_of(e):
    """The strip shelf an entry sits on: "atlas" (plates) or "everyday" (patterns)."""
    return "atlas" if is_plate(e) else "everyday"


def ground_of(e):
    """[top, bottom] ground of an entry's picture (plates: buildlib.plates.ground_of;
    the patterns draw on white). The page fills the chart panel with it."""
    return e.get("ground") or ["#ffffff", "#ffffff"]


def strip_html(ctx, groups, hero):
    """One thumbnail per group, plates first (the entries' order). A pattern group's
    label is catalog strip_labels (one missing fails the build) and its thumbnail is
    made from the native render; a plate's label is its `strip` and its thumbnail (WebP,
    from the plate's native PNG) was shipped by buildlib.plates. The first STRIP_EAGER thumbnails load with the page
    (about what a 1440 px wide window shows); the rest are loading="lazy"."""
    labels = ctx.catalog.get("strip_labels") or {}
    missing = [g for g, m in groups.items()
               if not is_plate(m[0]) and not str(labels.get(g, "")).strip()]
    if missing:
        raise BuildError(f"catalog strip_labels: no label for {', '.join(missing)}")
    buttons = []
    for k, (gid, members) in enumerate(groups.items()):
        lead = members[0]
        if is_plate(lead):
            src, (w, h), label = lead["thumb"], lead["thumb_size"], lead["strip"]
        else:
            data, (w, h) = thumb_png((ctx.native_dir / f"{lead['id']}-skill.png").read_bytes())
            src, label = ctx.ship(f"img/thumbs/{gid}.png", data), labels[gid]
        on = "true" if gid == group_of(hero) else "false"
        lazy = "" if k < STRIP_EAGER or gid == group_of(hero) else ' loading="lazy"'
        buttons.append(
            f'<button type="button" class="thumb" data-group="{esc(gid)}" aria-pressed="{on}" '
            f'data-shelf="{shelf_of(lead)}">'
            f'<span class="thumb-img"><img src="{esc(src)}" width="{w}" height="{h}" alt=""'
            f'{lazy} decoding="async"></span>'
            f'<span class="thumb-label">{esc(label)}</span></button>')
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

    plate = is_plate(hero)
    values = {
        "HERO_ID": hero["id"],
        # The chart the Everyday shelf opens on until another was open there: the
        # catalog's hero pattern entry (a chart a stranger reads at once).
        "EVERYDAY_ID": next((e["id"] for e in playground_entries(entries) if e.get("hero")), ""),
        # The editor's first adaptable line (1-based): a plate's adapt_line, else line 1.
        "HERO_ADAPT_LINE": hero.get("adapt_line", 1) if plate else 1,
        "SKILL_SRC": s_src, "SKILL_W": s_w, "SKILL_H": s_h,
        "SKILL_TAB": esc(f"{hero['id']}.py" if plate else "skill.py"),
        # The skill tab's name in two parts: on a phone ".py" is visually hidden (app.js
        # entryChrome does the same on every chart), so three tabs fit the strip.
        "SKILL_STEM": esc(hero["id"] if plate else "skill"),
        "BEFORE_HIDDEN": "" if before else " hidden",
        "ENTRY_HIDDEN": "" if len(members) > 1 else " hidden",
        "SKILL_ALT": esc(("" if plate else "With the skill: ") + skill.get("alt", "")),
        "SKILL_BADGE": badge_text(skill["counts"]),
        "BADGE_CLASS": badge_class(skill["counts"]),
        "SKILL_ISSUES": issues_html(skill["issues"]) if skill["issues"] else "",
        "ISSUES_HIDDEN": "" if skill["issues"] else " hidden",
        # Warnings alone wait behind the badge (app.js showChecker).
        "ISSUES_CLASS": " on-ask" if skill["issues"] and all(i["severity"] == "WARN" for i in skill["issues"]) else "",
        "BADGE_TABINDEX": ' tabindex="0"' if skill["issues"] and all(i["severity"] == "WARN" for i in skill["issues"]) else "",
        "SKILL_CODE": esc((ctx.ship_dir / skill["script"]).read_text()),
        "DATA_NAME": esc(data_name(hero) if hero.get("data_as") else "data"),
        # The data tab's name in two parts: on a phone only the extension shows (the
        # stem is visually hidden, still in the tab's name), so both tabs fit the strip.
        "DATA_STEM": esc(split_ext(data_name(hero) if hero.get("data_as") else "data")[0]),
        "DATA_EXT": esc(split_ext(data_name(hero) if hero.get("data_as") else "data")[1]),
        "DATA_HIDDEN": " hidden" if plate and hero.get("data_tab") == "none" else "",
        "DL_DATA_HIDDEN": "" if hero.get("data") else " hidden",
        "SVG_HIDDEN": " hidden" if plate and not hero.get("svg") else "",
        "PG_STRIP": strip_html(ctx, groups, hero),
        "PG_ENTRY_OPTIONS": options,
        "PRESET_BUTTONS": "\n".join(
            f'<button type="button" class="ps-chip preset" data-preset="{esc(p["id"])}" aria-pressed="false" '
            f'title="{esc(p["hint"])}">{esc(p["label"])}</button>'
            for p in hero.get("presets", [])),
        "PRESETS_HIDDEN": "" if hero.get("presets") else " hidden",
        # The bench (atlas.js): the shelf the first entry sits on, its ground, its name.
        "SHELF": shelf_of(hero),
        "ATLAS_CHECKED": " checked" if plate else "",
        "EVERYDAY_CHECKED": "" if plate else " checked",
        "HERO_GROUND": " ".join(ground_of(hero)),
        "HERO_FORM": esc(hero.get("form") or hero.get("label") or ""),
        "HERO_FORM_HIDDEN": "" if plate else " hidden",
        "HERO_USE": esc(f"Use when: {hero['use_when']}" if plate and hero.get("use_when") else ""),
    }
    return {"values": values, "manifest": {"strip": list(groups), "palettes": palettes()}}
