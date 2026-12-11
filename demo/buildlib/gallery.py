"""The gallery (#gallery): every pattern file on real data, built from the manifest.

build(ctx) returns
  values:   GAL_EYEBROW_N, GAL_EYEBROW_M, GAL_FILTER, GAL_GROUPS (HTML for partials/gallery.html)
  manifest: {"groups": [{id, pid, name, use_for, entries, real}], "new": [ids], "counts"}

Groups follow the pattern files in order (P1 to P9, other-charts last); a group's name
and "Use for" line are read from the pattern file, never retyped. Real Claude Code
output listed under catalog real_outputs: is copied byte for byte (dedupe=True, so a
file the evidence section already shipped is reused) and placed first in its group.
Every figure gets exactly one source label (plan 5.7), set here.

Without JavaScript each tile is a link to its full image and the filter chips are
in-page links to the group headings; gallery.js turns them into the filter and the
<dialog> detail view.
"""

import html
import re
import struct

from buildlib import SKILL, BuildError

LABEL_SKILL = "CLAUDE CODE + SKILL"
LABEL_TEMPLATE = "TEMPLATE, RENDERED BY THIS BUILD"
WIDE = 2.4  # a tile this many times wider than tall spans two columns


def esc(s):
    return html.escape(str(s), quote=True)


def plain_md(s):
    """Markdown inline text as plain text: drop **, `, and link targets."""
    s = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", s)
    return re.sub(r"[*`]", "", s).strip()


def pattern_meta(pattern_file):
    text = (SKILL / "patterns" / pattern_file).read_text()
    h1 = re.search(r"^# (.+)$", text, re.M)
    use = re.search(r"^\*\*Use for:\*\*\s*(.+)$", text, re.M)
    if not h1:
        raise BuildError(f"gallery: {pattern_file} has no H1 to name its group")
    name = plain_md(h1.group(1))
    use_for = plain_md(use.group(1)) if use else ""
    if not use_for:  # other-charts.md says it in its first paragraph instead
        para = text[h1.end():].strip().split("\n\n", 1)[0]
        use_for = plain_md(" ".join(para.split()))
    return name, use_for


def png_size(data, name):
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise BuildError(f"gallery: {name} is not a PNG")
    return list(struct.unpack(">II", data[16:24]))


def checker_badge(c):
    if not (c["ERROR"] or c["WARN"] or c["STYLE"]):
        return "CHECKER: CLEAN"
    parts = [f"{c[k]} {k}" for k in ("ERROR", "WARN", "STYLE") if c[k]]
    return "CHECKER: " + ", ".join(parts)


def full_image(e):
    """The no-JS link target: the sharp pre-render if it is an SVG, else the tile PNG."""
    pre = e["variants"]["skill"]["prerender"]
    return pre if pre.endswith(".svg") else e["tile"]


def tile_html(e, new_label):
    w, h = e["tile_size"]
    alt = e["variants"]["skill"]["alt"] or e["label"]
    badges = [f'<span class="gal-badge">{checker_badge(e["variants"]["skill"]["counts"])}</span>']
    if e["new"]:
        # The row heading carries the long label; the tile says NEW (plan section 7).
        badges.insert(0, '<span class="gal-badge gal-badge--new">New</span>')
    run = ""
    if e["playground"]:
        run = (f'<a class="gal-run" href="#playground" data-run="{esc(e["id"])}">'
               f'Runs live<span class="visually-hidden">: {esc(e["label"])}</span></a>')
    return (
        f'<li class="gal-tile{" gal-tile--wide" if w > WIDE * h else ""}" data-entry="{esc(e["id"])}">\n'
        f'  <figure class="fig gal-fig">\n'
        f'    <a class="gal-open fig-matte" href="{esc(full_image(e))}" data-entry="{esc(e["id"])}">'
        f'<img src="{esc(e["tile"])}" width="{w}" height="{h}" loading="lazy" decoding="async" '
        f'alt="{esc(alt)}"></a>\n'
        f'    <figcaption>\n'
        f'      <span class="gal-src">{LABEL_TEMPLATE}</span>\n'
        f'      <span class="gal-ds">{esc(e["label"])}</span>\n'
        f'      <span class="gal-badges">{"".join(badges)}{run}</span>\n'
        f'    </figcaption>\n'
        f'  </figure>\n'
        f'</li>'
    )


def real_tile_html(r):
    w, h = r["size"]
    return (
        f'<li class="gal-tile gal-tile--real{" gal-tile--wide" if w > WIDE * h else ""}" '
        f'data-real="{esc(r["src"])}">\n'
        f'  <figure class="fig gal-fig">\n'
        f'    <a class="gal-open fig-matte" href="{esc(r["src"])}" data-real="{esc(r["src"])}">'
        f'<img src="{esc(r["src"])}" width="{w}" height="{h}" loading="lazy" decoding="async" '
        f'alt="{esc(r["caption"])}"></a>\n'
        f'    <figcaption>\n'
        f'      <span class="gal-src gal-src--claude">{r["label"]}</span>\n'
        f'      <span class="gal-ds">{esc(r["caption"])}</span>\n'
        f'    </figcaption>\n'
        f'  </figure>\n'
        f'</li>'
    )


def build(ctx):
    entries = [e for e in ctx.entries if e["gallery"]]
    by_id = {e["id"]: e for e in entries}
    wn = ctx.catalog.get("whats_new") or {}
    new_label = wn.get("label", "New in this version")
    pattern_files = sorted(p.name for p in (SKILL / "patterns").glob("*.md"))
    # P1..P9 in numeric order, then anything else (other-charts.md) by name.
    pattern_files.sort(key=lambda f: (0, int(re.match(r"P(\d+)-", f).group(1)))
                       if re.match(r"P\d+-", f) else (1, f))

    real_by_group = {}
    for r in ctx.catalog.get("real_outputs") or []:
        src = ctx.repo / r["src"]
        if not src.is_file():
            raise BuildError(f"gallery: real output {r['src']} is missing")
        if not str(r.get("caption", "")).strip():
            raise BuildError(f"gallery: real output {r['src']} needs a caption")
        data = src.read_bytes()
        path = ctx.ship(f"img/claude/{src.name}", data, dedupe=True)
        real_by_group.setdefault(r["group"], []).append(
            {"src": path, "size": png_size(data, r["src"]), "caption": r["caption"],
             "label": LABEL_SKILL, "file": r["src"]})
    unknown = set(real_by_group) - {f.removesuffix(".md") for f in pattern_files}
    if unknown:
        raise BuildError(f"gallery: real_outputs name unknown groups {sorted(unknown)}")

    groups = []
    for f in pattern_files:
        gid = f.removesuffix(".md")
        name, use_for = pattern_meta(f)
        m = re.match(r"(P\d+)-", f)
        groups.append({"id": gid, "pid": m.group(1) if m else "Other", "name": name,
                       "use_for": use_for,
                       "entries": [e["id"] for e in entries if e["group"] == gid],
                       "real": real_by_group.get(gid, [])})
    new_ids = [e["id"] for e in entries if e["new"]]

    # ---- HTML
    chips = ['<a class="ps-chip gal-chip" href="#gallery" data-filter="all">All</a>']
    if new_ids:
        chips.append(f'<a class="ps-chip gal-chip" href="#gal-new" data-filter="new">New</a>')
    for g in groups:
        chips.append(f'<a class="ps-chip gal-chip" href="#gal-{esc(g["id"])}" '
                     f'data-filter="{esc(g["id"])}">{esc(g["pid"])}</a>')

    blocks = []
    if new_ids:
        tiles = "\n".join(tile_html(by_id[i], new_label) for i in new_ids)
        blocks.append(
            f'<section class="gal-group gal-group--new" id="gal-new" data-group="new" '
            f'aria-labelledby="gal-h-new">\n'
            f'<div class="gal-head"><h3 id="gal-h-new" class="gal-name">'
            f'<span class="gal-pid">NEW</span> {esc(new_label)}</h3></div>\n'
            f'<ul class="gal-grid" role="list">\n{tiles}\n</ul>\n</section>')
    for g in groups:
        tiles = [real_tile_html(r) for r in g["real"]]
        tiles += [tile_html(by_id[i], new_label) for i in g["entries"]]
        blocks.append(
            f'<section class="gal-group" id="gal-{esc(g["id"])}" data-group="{esc(g["id"])}" '
            f'aria-labelledby="gal-h-{esc(g["id"])}">\n'
            f'<div class="gal-head"><h3 id="gal-h-{esc(g["id"])}" class="gal-name">'
            f'<span class="gal-pid">{esc(g["pid"])}</span> {esc(g["name"])}</h3>\n'
            f'<p class="gal-use">Use for: {esc(g["use_for"])}</p></div>\n'
            f'<ul class="gal-grid" role="list">\n' + "\n".join(tiles) + '\n</ul>\n</section>')

    n_real = sum(len(g["real"]) for g in groups)
    counts = {"templates": len(entries), "real": n_real, "charts": len(entries) + n_real,
              "pattern_files": len(groups), "new": len(new_ids)}
    for g in groups:  # the manifest carries paths and sizes, not the HTML-only fields
        g["real"] = [{k: r[k] for k in ("src", "size", "caption", "label")} for r in g["real"]]
    return {
        "values": {
            "GAL_N": counts["charts"],
            "GAL_M": counts["pattern_files"],
            "GAL_FILTER": "\n".join(chips),
            "GAL_GROUPS": "\n".join(blocks),
        },
        "manifest": {"groups": groups, "new": new_ids, "new_label": new_label,
                     "counts": counts},
    }
