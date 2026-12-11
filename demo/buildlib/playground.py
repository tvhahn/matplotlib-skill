"""Template values for the playground partial (src/partials/playground.html).

Reads ctx.entries (set by buildlib.entries) and the first entry's shipped files.

Manifest fields read, with defaults so an older catalog still builds:
  playground (default true)  entries with false are left out of the picker
  featured / hero            the first of these (else the first playground entry) opens first
  group                      picker group; default the pattern file's stem
  data_kind                  "csv" (default) or "npz"; npz gets a read-only listing tab
  variants.before            optional: without it the plain.py tab and thumbnail are hidden
  variants.*.prerender       the build-time image; tile / tile_size when it is missing
"""

import html
from pathlib import PurePosixPath

from buildlib import SKILL, badge_text, issues_html

esc = html.escape


def group_of(e):
    return e.get("group") or PurePosixPath(e.get("pattern_file") or e["pattern"]).stem


def pattern_name(pattern_file):
    """The pattern file's H1, read from the skill (never retyped)."""
    p = SKILL / "patterns" / (pattern_file or "")
    if pattern_file and p.is_file():
        for line in p.read_text().splitlines():
            if line.startswith("# "):
                return line[2:].strip()
    return ""


def playground_entries(entries):
    return [e for e in entries if e.get("playground", True)]


def first_entry(entries):
    pg = playground_entries(entries)
    return (next((e for e in pg if e.get("featured")), None)
            or next((e for e in pg if e.get("hero")), None) or pg[0])


def image(e, variant):
    """(src, width, height) of the build-time image for a variant, or None."""
    v = e["variants"].get(variant)
    if not v:
        return None
    src = v.get("prerender") or (e.get("tile") if variant == "skill" else None)
    size = v.get("size_px") or e.get("tile_size") or [0, 0]
    return (src, size[0], size[1]) if src else None


def vs_count(v):
    """The thumbnail's count, as app.js writes it: "✓ clean" or "N issue(s)"."""
    if not v:
        return '<span id="{id}" class="vs-count"></span>'
    n = v["counts"]["ERROR"] + v["counts"]["STYLE"]
    text = "✓ clean" if n == 0 else f"{n} issue{'s' * (n != 1)}"
    return f'<span id="{{id}}" class="vs-count{" clean" * (n == 0)}">{text}</span>'


def data_name(e):
    return PurePosixPath(e["data_as"]).name


def build(ctx):
    entries = ctx.entries
    pg = playground_entries(entries)
    hero = first_entry(entries)
    skill = hero["variants"]["skill"]
    s_src, s_w, s_h = image(hero, "skill")
    before = image(hero, "before")
    if before:
        b_img = (f'<img id="vs-before" src="{before[0]}" width="{before[1]}" height="{before[2]}" '
                 'alt="" loading="lazy">')
    else:  # no plain.py for this entry: the thumbnail is hidden and has no source yet
        b_img = f'<img id="vs-before" width="{s_w}" height="{s_h}" alt="">'

    groups = {}
    for e in pg:
        groups.setdefault(group_of(e), []).append(e)
    chips = []
    for gid, members in groups.items():
        full = pattern_name(members[0].get("pattern_file")) or members[0]["label"]
        name = full.split(":")[0].strip()  # "Time Series: Bars with ..." -> "Time Series"
        pid = members[0]["pattern"]
        pid_html = "" if name.lower().startswith(pid.lower()) else f'<span class="pid">{esc(pid)}</span> '
        on = "true" if gid == group_of(hero) else "false"
        chips.append(f'<button type="button" class="ps-chip pg-chip" data-group="{esc(gid)}" '
                     f'aria-pressed="{on}" title="{esc(full)}">{pid_html}{esc(name)}</button>')
    options = "\n".join(
        f'<option value="{esc(e["id"])}"{" selected" if e is hero else ""}>{esc(e["label"])}</option>'
        for e in groups[group_of(hero)])

    values = {
        "HERO_ID": hero["id"],
        "SKILL_SRC": s_src, "SKILL_W": s_w, "SKILL_H": s_h,
        "VS_BEFORE_IMG": b_img,
        "VS_SKILL_COUNT": vs_count(skill).format(id="vs-skill-count"),
        "VS_BEFORE_COUNT": vs_count(hero["variants"].get("before")).format(id="vs-before-count"),
        "BEFORE_HIDDEN": "" if before else " hidden",
        "SKILL_ALT": esc(skill.get("alt", "")),
        "SKILL_BADGE": badge_text(skill["counts"]),
        "SKILL_ISSUES": issues_html(skill["issues"]),
        "SKILL_CODE": esc((ctx.ship_dir / skill["script"]).read_text()),
        "SKILL_LINES": len((ctx.ship_dir / skill["script"]).read_text().rstrip("\n").split("\n")),
        "DATA_NAME": esc(data_name(hero)),
        "PG_PATTERN_CHIPS": "\n".join(chips),
        "PG_ENTRY_OPTIONS": options,
        "PRESET_BUTTONS": "\n".join(
            f'<button type="button" class="ps-chip preset" data-preset="{p["id"]}">{esc(p["label"])}</button>'
            for p in hero.get("presets", [])),
        "SOURCE": esc(hero["source"]), "LICENSE": esc(hero["license"]),
    }
    return {"values": values}
