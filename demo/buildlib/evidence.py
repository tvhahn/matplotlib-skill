"""Hero evidence, install listing and story values (Packet 3).

Contract: build(ctx) -> {"values": {KEY: str}, "manifest": json}; see buildlib/__init__.py.

- EVIDENCE_PAIRS: the #top pair switcher. Three visually hidden radios, then one block of
  two figures per pair, then the chips (labels for the radios), all siblings inside one
  fieldset so sections.css can show the checked pair with `:checked ~` and no JavaScript.
  Images are the real Claude Code PNGs from docs/gallery/comparisons/, copied byte for
  byte to img/claude/ (dedupe=True: the gallery ships some of the same files and gets
  these paths back). Only the first pair is eager.
- INSTALL_LISTING: the files of skills/matplotlib/ that Claude reads or runs, each with
  its line count (newline count, as `wc -l` reports it), read at build time.

Source labels (plan 5.7) are set here from the file name, never typed in a partial.
"""

import html
import io
import re
import struct

import yaml

from . import BuildError, sha256

LABEL_NO_SKILL = "CLAUDE CODE, NO SKILL"
LABEL_SKILL = "CLAUDE CODE + SKILL"
LABEL_TEMPLATE = "TEMPLATE, RENDERED BY THIS BUILD"


def source_label(path):
    """The plan-5.7 label for a real Claude output file in docs/gallery/."""
    p = str(path)
    name = p.rsplit("/", 1)[-1]
    if p.startswith("docs/gallery/comparisons/") and name.endswith("-no-skill_1.png"):
        return LABEL_NO_SKILL
    if (p.startswith("docs/gallery/comparisons/") and name.endswith("-skill_1.png")) or \
            p.startswith("docs/gallery/01-final-improvement/"):
        return LABEL_SKILL
    raise BuildError(f"evidence: no source label rule for {p}")


def png_size(data, name):
    if data[:8] != b"\x89PNG\r\n\x1a\n" or data[12:16] != b"IHDR":
        raise BuildError(f"evidence: {name} is not a PNG")
    return struct.unpack(">II", data[16:24])


def line_count(data):
    return data.count(b"\n")


def figure_html(ctx, spec, eager):
    rel = spec["file"]
    src = ctx.repo / rel
    if not src.is_file():
        raise BuildError(f"evidence: {rel} is missing")
    data = src.read_bytes()
    w, h = png_size(data, rel)
    path = ctx.ship(f"img/claude/{src.name}", data, dedupe=True)
    label = source_label(rel)
    for key in ("alt", "caption"):
        if not spec.get(key, "").strip():
            raise BuildError(f"evidence: {rel} needs a non-empty {key}")
    load = 'loading="eager" fetchpriority="high"' if eager else 'loading="lazy"'
    figure = (
        f'<figure class="fig pair-fig">\n'
        f'  <div class="fig-matte"><img src="{html.escape(path)}" width="{w}" height="{h}" '
        f'{load} decoding="async" alt="{html.escape(spec["alt"].strip())}"></div>\n'
        f'  <figcaption><span class="fig-label">{html.escape(label)}</span> '
        f'{html.escape(spec["caption"].strip())}</figcaption>\n'
        f'</figure>'
    )
    record = {"file": rel, "path": path, "sha256": sha256(data), "width": w, "height": h,
              "label": label, "caption": spec["caption"].strip()}
    return figure, record


def pairs_html(ctx, pairs):
    if not pairs:
        raise BuildError("evidence.yaml lists no pairs")
    radios, blocks, chips, records = [], [], [], []
    for i, pair in enumerate(pairs):
        pid = pair["id"]
        chip = html.escape(pair["chip"])
        checked = " checked" if i == 0 else ""
        radios.append(
            f'<input type="radio" class="pair-radio" name="pair" id="pair-{pid}"{checked}>')
        figs, recs = [], {}
        for side in ("no_skill", "skill"):
            fig, rec = figure_html(ctx, pair[side], eager=(i == 0))
            figs.append(fig)
            recs[side] = rec
        if recs["no_skill"]["label"] != LABEL_NO_SKILL or recs["skill"]["label"] != LABEL_SKILL:
            raise BuildError(f"evidence: pair {pid} must be a no-skill file, then a skill file")
        blocks.append(
            f'<div class="pair" id="pair-fig-{pid}" role="group" '
            f'aria-label="{chip}: Claude Code without the skill, then with it">\n'
            + "\n".join(figs) + "\n</div>")
        chips.append(f'<label class="ps-chip pair-chip" for="pair-{pid}">{chip}</label>')
        records.append({"id": pid, "chip": pair["chip"], **recs})
    out = (
        '<fieldset class="pairs">\n'
        '<legend class="pair-legend">Choose a pair of charts</legend>\n'
        + "\n".join(radios) + "\n"
        + "\n".join(blocks) + "\n"
        '<div class="pair-chips">\n<span class="ps-meta pair-chips-head">More pairs</span>\n'
        + "\n".join(chips) + "\n</div>\n"
        "</fieldset>"
    )
    return out, records


def pattern_order(path):
    """P1, P2, ... P13 in numeric order, then other-charts.md and anything unnumbered."""
    m = re.match(r"P(\d+)-", path.name)
    return (0, int(m.group(1)), "") if m else (1, 0, path.name)


def listing(ctx):
    skill = ctx.skill
    files = [skill / "SKILL.md", skill / "style-reference.md",
             *sorted((skill / "patterns").glob("*.md"), key=pattern_order),
             skill / "scripts" / "check_figure.py"]
    rows, records = [], []
    for f in files:
        if not f.is_file():
            raise BuildError(f"evidence: {f.relative_to(ctx.repo)} is missing")
        rel = f.relative_to(skill).as_posix()
        n = line_count(f.read_bytes())
        records.append({"file": rel, "lines": n})
        rows.append(f'<li><span class="listing-file">{html.escape(rel)}</span>'
                    f'<span class="listing-lines">{n:,} lines</span></li>')
    total = sum(r["lines"] for r in records)
    ul = ('<ul class="listing" aria-label="Files in skills/matplotlib">\n'
          + "\n".join(rows) + "\n</ul>")
    return ul, records, total


def og_image(ctx, pair):
    """img/og.png, 1200x630: the first pair on the paper matte over the inlet ground.

    Drawn with matplotlib from the two shipped PNGs, so the build needs nothing new.
    PNG metadata is stripped to the essentials so the bytes depend only on the inputs.
    """
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.image as mpimg
    import matplotlib.patches as mpatches
    import matplotlib.pyplot as plt

    inlet, matte, lamp = "#0e151d", "#f4f1ea", "#f2ac7e"
    fig = plt.figure(figsize=(12, 6.3), dpi=100, facecolor=inlet)
    margin, gap, top = 0.04, 0.035, 0.72
    width = (1 - 2 * margin - gap) / 2
    label_y = top
    for i, side in enumerate(("no_skill", "skill")):
        img = mpimg.imread(ctx.repo / pair[side]["file"])
        x0 = margin + i * (width + gap)
        h_ax = width * 12 / 6.3 * img.shape[0] / img.shape[1]
        y0 = top - h_ax
        pad = 0.012
        fig.patches.append(mpatches.Rectangle(
            (x0 - pad, y0 - pad * 12 / 6.3), width + 2 * pad, h_ax + 2 * pad * 12 / 6.3,
            transform=fig.transFigure, facecolor=matte, edgecolor="none", zorder=0))
        ax = fig.add_axes((x0, y0, width, h_ax), zorder=2)
        ax.imshow(img, interpolation="antialiased")
        ax.set_axis_off()
        label_y = min(label_y, y0 - 0.075)
    for i, side in enumerate(("no_skill", "skill")):
        x0 = margin + i * (width + gap)
        fig.text(x0 - 0.012, label_y, f"FIG. {i + 1} \u00b7 {source_label(pair[side]['file'])}",
                 color=lamp, fontsize=13, family="DejaVu Sans Mono", ha="left", va="top")
    title = "Claude drew both of these charts. The second one used the skill."
    fig.text(margin - 0.012, 0.87, title,
             color="#f8fafc", fontsize=22, ha="left", va="center")
    buf = io.BytesIO()
    fig.savefig(buf, format="png", facecolor=inlet, metadata={"Software": None})
    plt.close(fig)
    data = buf.getvalue()
    w, h = png_size(data, "og.png")
    if (w, h) != (1200, 630):
        raise BuildError(f"evidence: og.png is {w}x{h}, want 1200x630")
    return ctx.ship("img/og.png", data)


NUMBER_WORDS = ("zero one two three four five six seven eight nine ten eleven twelve "
                "thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty").split()


def pattern_count_words(ctx):
    """The numbered pattern files (P1-*.md, P2-*.md, ...) in the skill, as the hero says it."""
    n = len(list((ctx.skill / "patterns").glob("P[0-9]*-*.md")))
    return NUMBER_WORDS[n] if n < len(NUMBER_WORDS) else str(n)


def build(ctx):
    spec = yaml.safe_load((ctx.demo / "evidence.yaml").read_text())
    pairs, pair_records = pairs_html(ctx, spec.get("pairs") or [])
    og = og_image(ctx, spec["pairs"][0])
    ul, files, total = listing(ctx)
    return {
        "values": {
            "EVIDENCE_PAIRS": pairs,
            "INSTALL_LISTING": ul,
            "INSTALL_FILE_COUNT": len(files),
            "INSTALL_LINE_TOTAL": f"{total:,}",
            "PATTERN_COUNT_WORDS": pattern_count_words(ctx),
        },
        "manifest": {"pairs": pair_records, "skill_files": files, "og_image": og},
    }
