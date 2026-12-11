"""The checker cases (#checker): three one-line mistakes and the checker's messages.

Reads demo/critic.yaml. For each case (a catalog entry and one of its presets) this
module applies the preset's edits to the entry's shipped skill script, renders the
result natively, ships its SVG as img/checker/<entry>-<preset>.svg and records the
checker's messages. The clean figure is the entry's own skill pre-render.

Build rules (each a BuildError): the preset exists and each edit matches; the edited
script runs; the edited render has at least one checker issue (a critic with nothing
to say proves nothing); its counts equal the counts buildlib/entries.py recorded for the
same preset; the titles hold no em-dash. The diff shown is computed with difflib.
"""

import difflib
import html

import yaml

from buildlib import BuildError, atomic_write, render_native
from buildlib.steps import SOURCE_LABEL, checker_line, issues_list_html, no_em_dash, py_html


def apply_edits(code, edits, where):
    for ed in edits:
        if code.count(ed["old"]) < 1:
            raise BuildError(f"{where}: edit {ed['old']!r} does not match the shipped script")
        code = code.replace(ed["old"], ed["new"])
    return code


def line_diff(clean, edited):
    """[(sign, line)] for the lines the edit removed (-) and added (+), whole lines."""
    out = []
    a, b = clean.splitlines(), edited.splitlines()
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag != "equal":
            out += [("-", x) for x in a[i1:i2]] + [("+", x) for x in b[j1:j2]]
    return out


def diff_html(diff):
    rows = []
    for sign, line in diff:
        cls = "del" if sign == "-" else "add"
        label = "removed" if sign == "-" else "added"
        rows.append(f'<span class="diff-line diff-{cls}"><span class="diff-sign" aria-label="{label}">'
                    f'{sign}</span> {py_html(line.strip())}</span>')
    return "".join(rows)


def card_html(c):
    cid = c["dom_id"]
    ew, eh = c["edit_size"]
    cw, ch = c["clean_size"]
    return f"""<article class="case" aria-labelledby="{cid}-h">
  <fieldset class="case-set">
    <legend class="visually-hidden">{html.escape(c['title'])}: which figure to show</legend>
    <input class="case-radio case-radio-edit" type="radio" name="{cid}" id="{cid}-edit" checked>
    <input class="case-radio case-radio-clean" type="radio" name="{cid}" id="{cid}-clean">
    <div class="case-media">
      <div class="case-switch">
        <label class="ps-chip case-chip case-chip-edit" for="{cid}-edit">With the edit</label>
        <label class="ps-chip case-chip case-chip-clean" for="{cid}-clean">As the template writes it</label>
      </div>
      <figure class="fig case-fig case-fig-edit">
        <div class="fig-matte"><img src="{c['edit_img']}" alt="{html.escape(c['edit_alt'])}" width="{ew}" height="{eh}" loading="lazy" decoding="async"></div>
        <figcaption><span class="fig-label">{SOURCE_LABEL}</span> With the one-line edit.</figcaption>
      </figure>
      <figure class="fig case-fig case-fig-clean">
        <div class="fig-matte"><img src="{c['clean_img']}" alt="{html.escape(c['clean_alt'])}" width="{cw}" height="{ch}" loading="lazy" decoding="async"></div>
        <figcaption><span class="fig-label">{SOURCE_LABEL}</span> As the template writes it.</figcaption>
      </figure>
    </div>
    <div class="case-text">
      <h3 class="case-title" id="{cid}-h">{html.escape(c['title'])}</h3>
      <p class="case-meta ps-meta">{c['pattern']} \u00b7 {html.escape(c['label'])}</p>
      <div class="code-block case-diff">
        <div class="code-strip"><span class="code-strip-label">The edit \u00b7 {c['script_name']}</span></div>
        <pre tabindex="0" aria-label="The one-line edit"><code>{diff_html(c['diff'])}</code></pre>
      </div>
      <div class="case-report case-report-edit">
        <p class="chk-line">{html.escape(checker_line(c['counts']))}</p>
        {issues_list_html(c['issues'])}
      </div>
      <div class="case-report case-report-clean">
        <p class="chk-line">{html.escape(checker_line(c['clean_counts']))}</p>
        {issues_list_html(c['clean_issues'])}
      </div>
      <p class="case-run"><a class="ps-link" href="#playground" data-run="{c['entry']}:{c['preset']}">Run this in the playground</a></p>
    </div>
  </fieldset>
</article>"""


def build(ctx):
    cfg = yaml.safe_load((ctx.demo / "critic.yaml").read_text())
    by_id = {e["id"]: e for e in ctx.entries}
    cases = []
    for k, cc in enumerate(cfg["cases"]):
        where = f"critic.yaml case {k} ({cc['entry']}:{cc['preset']})"
        rec = by_id.get(cc["entry"])
        if rec is None:
            raise BuildError(f"{where}: entry is not in the catalog")
        preset = next((p for p in rec.get("presets", []) if p["id"] == cc["preset"]), None)
        if preset is None:
            raise BuildError(f"{where}: the entry has no preset {cc['preset']!r}")
        skill = rec["variants"]["skill"]
        clean = (ctx.ship_dir / skill["script"]).read_text()
        edited = apply_edits(clean, preset["edits"], where)
        r = render_native(edited, ctx.ship_dir / rec["data"], rec["data_as"],
                          f"{rec['id']}-skill.py")
        if not r["issues"]:
            raise BuildError(f"{where}: the edited chart has no checker issue; the section "
                             "must not show a critic with nothing to say")
        if preset.get("counts") is not None and preset["counts"] != r["counts"]:
            raise BuildError(f"{where}: counts {r['counts']} differ from the preset's recorded "
                             f"{preset['counts']}")
        diff = line_diff(clean, edited)
        if not diff:
            raise BuildError(f"{where}: the edit changes no line")
        dom_id = f"case-{rec['id']}-{preset['id']}".lower()
        img = ctx.ship(f"img/checker/{rec['id']}-{preset['id']}.svg", r["files"]["svg"])
        atomic_write(ctx.native_dir / f"checker-{rec['id']}-{preset['id']}.png", r["files"]["png"])
        chart = r["alt"] or rec["label"]
        cases.append({
            "entry": rec["id"], "preset": preset["id"], "dom_id": dom_id,
            "title": no_em_dash(cc["title"], where),
            "pattern": rec["pattern"], "label": rec["label"], "preset_label": preset["label"],
            "script_name": skill["script"].rsplit("/", 1)[-1],
            "edit_img": img, "edit_size": r["size_px"],
            "edit_alt": f"{chart}, with the edit ({cc['title'].lower()}).",
            "clean_img": skill["prerender"], "clean_size": skill["size_px"],
            "clean_alt": f"{chart}, as the template writes it.",
            "counts": r["counts"], "issues": r["issues"],
            "clean_counts": skill["counts"], "clean_issues": skill["issues"],
            "diff": diff,
        })

    values = {"CHECKER_CASES": "\n".join(card_html(c) for c in cases)}
    manifest = [{"entry": c["entry"], "preset": c["preset"], "title": c["title"],
                 "img": c["edit_img"], "clean_img": c["clean_img"], "size_px": c["edit_size"],
                 "counts": c["counts"], "issues": c["issues"],
                 "diff": [{"sign": s, "line": x} for s, x in c["diff"]]} for c in cases]
    return {"values": values, "manifest": manifest}
