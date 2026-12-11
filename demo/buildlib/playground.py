"""Template values for the playground partial (src/partials/playground.html).

Reads ctx.entries (set by buildlib.entries) and the hero entry's shipped files.
"""

import html

from buildlib import badge_text, issues_html


def build(ctx):
    entries = ctx.entries
    hero = next(x for x in entries if x["hero"])
    values = {
        "HERO_ID": hero["id"],
        "BEFORE_SRC": hero["variants"]["before"]["prerender"],
        "SKILL_SRC": hero["variants"]["skill"]["prerender"],
        "BEFORE_ALT": html.escape(hero["variants"]["before"]["alt"]),
        "SKILL_ALT": html.escape(hero["variants"]["skill"]["alt"]),
        "SKILL_W": hero["variants"]["skill"]["size_px"][0],
        "SKILL_H": hero["variants"]["skill"]["size_px"][1],
        "BEFORE_W": hero["variants"]["before"]["size_px"][0],
        "BEFORE_H": hero["variants"]["before"]["size_px"][1],
        "SKILL_BADGE": badge_text(hero["variants"]["skill"]["counts"]),
        "SKILL_ISSUES": issues_html(hero["variants"]["skill"]["issues"]),
        "SKILL_CODE": html.escape((ctx.ship_dir / hero["variants"]["skill"]["script"]).read_text()),
        "HERO_DATA": hero["data"],
        "PATTERN_BUTTONS": "\n".join(
            f'<button type="button" class="pat" data-entry="{x["id"]}" '
            f'aria-pressed="{"true" if x["hero"] else "false"}">'
            f'<span class="pid">{x["pattern"]}</span> {html.escape(x["label"])}</button>'
            for x in entries),
        "PRESET_BUTTONS": "\n".join(
            f'<button type="button" class="preset" data-preset="{p["id"]}">{html.escape(p["label"])}</button>'
            for p in hero["presets"]),
        "SOURCE": html.escape(hero["source"]), "LICENSE": html.escape(hero["license"]),
    }
    return {"values": values}
