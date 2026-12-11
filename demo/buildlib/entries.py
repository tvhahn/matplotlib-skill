"""Catalog entries: extract each template block, substitute, render natively, ship.

build(ctx) returns {"manifest": [entry records]}; the orchestrator stores the list as
manifest["entries"] (the key app.js and every gate read) and as ctx.entries.
"""

import re
import shutil

from buildlib import SKILL, SRC, BuildError, atomic_write, render_native

BLOCK_RE = re.compile(r"```python\n(.*?)```", re.DOTALL)  # same as tests/test_patterns.py
VARIANTS = ("before", "skill")


# --------------------------------------------------------------------------- scripts

def extract_block(pattern_file, idx):
    blocks = BLOCK_RE.findall((SKILL / "patterns" / pattern_file).read_text())
    if idx >= len(blocks):
        raise BuildError(f"{pattern_file}: block {idx} not found ({len(blocks)} blocks)")
    return blocks[idx]


def substitute(code, subs, entry_id):
    """Apply each declared substitution; its match count must equal `count` exactly."""
    for s in subs:
        found = code.count(s["old"])
        if found != s["count"]:
            raise BuildError(f"{entry_id}: substitution {s['old']!r} matched {found}x, "
                             f"catalog expects {s['count']}x")
        lines = code.split("\n")
        for i, line in enumerate(lines):
            if s["old"] in line:
                lines[i] = line.replace(s["old"], s["new"]) + f"  # demo: {s['note']}"
        code = "\n".join(lines)
    return code


def apply_edits(code, edits, where):
    """A preset: plain text replacements, each matching exactly `count` times."""
    for ed in edits:
        found = code.count(ed["old"])
        if found != ed["count"]:
            raise BuildError(f"{where}: edit {ed['old']!r} matched {found}x, "
                             f"catalog expects {ed['count']}x")
        code = code.replace(ed["old"], ed["new"])
    return code


def adapter_block(entry):
    adapter = (entry.get("adapter") or "").rstrip("\n")
    if not adapter:
        return ""
    return "# --- demo: data adapter (from catalog.yaml) ---\n" + adapter + "\n\n"


def chart_script(entry, dataset):
    """The skill variant: template block, adapted, with a header saying so."""
    body = substitute(extract_block(entry["pattern_file"], entry["block"]),
                      entry.get("substitutions", []), entry["id"])
    head = (
        f"# {entry['pattern']} template from skills/matplotlib/patterns/{entry['pattern_file']}"
        f" (block {entry['block']}),\n"
        f"# run on {dataset['file']}. Lines marked '# demo:' are the only changes.\n"
    )
    return head + adapter_block(entry) + body


def before_script(entry, dataset):
    head = f"# Plain matplotlib defaults on {dataset['file']}.\n"
    return head + adapter_block(entry) + (SRC / entry["before"]).read_text()


# --------------------------------------------------------------------------- build

def build(ctx):
    ship = ctx.ship_dir
    for d in ("py/charts", "py/before", "data", "img/prerender"):
        (ship / d).mkdir(parents=True, exist_ok=True)

    entries = []
    for e in ctx.catalog["entries"]:
        ds = ctx.datasets[e["dataset"]]
        data_src = ctx.repo / "data" / ds["file"]
        data_rel = f"data/{e['id']}/{e['data_as']}"
        (ship / data_rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(data_src, ship / data_rel)
        scripts = {"skill": chart_script(e, ds), "before": before_script(e, ds)}
        rec = {"id": e["id"], "pattern": e["pattern"], "hero": bool(e.get("hero")),
               "dataset": e["dataset"], "data": data_rel, "data_as": e["data_as"],
               "source": ds["source"], "license": ds["license"],
               "description": ds["description"], "variants": {}}
        for v in VARIANTS:
            rel = f"py/{'charts' if v == 'skill' else 'before'}/{e['id']}.py"
            (ship / rel).write_text(scripts[v])
            r = render_native(scripts[v], data_src, e["data_as"], f"{e['id']}-{v}.py")
            if v == "skill" and (r["counts"]["ERROR"] or r["counts"]["STYLE"]):
                raise BuildError(f"{e['id']} skill variant is not clean: {r['issues']}")
            img_rel = f"img/prerender/{e['id']}-{v}.svg"
            (ship / img_rel).write_bytes(r["files"]["svg"])
            atomic_write(ctx.native_dir / f"{e['id']}-{v}.png", r["files"]["png"])
            rec["variants"][v] = {"script": rel, "prerender": img_rel, "size_px": r["size_px"],
                                  "counts": r["counts"], "issues": r["issues"], "alt": r["alt"]}
        # Presets: each edit must apply exactly, and the edited script must still run.
        # Their checker counts are recorded so the browser gate can compare live == native.
        rec["label"] = e["label"]
        rec["pattern_file"] = e["pattern_file"]
        rec["presets"] = []
        for pr in e.get("presets", []):
            where = f"{e['id']} preset {pr['id']}"
            code = apply_edits(scripts["skill"], pr["edits"], where)
            r = render_native(code, data_src, e["data_as"], f"{e['id']}-skill.py")
            rec["presets"].append({"id": pr["id"], "label": pr["label"], "hint": pr["hint"],
                                   "edits": [{"old": x["old"], "new": x["new"]} for x in pr["edits"]],
                                   "counts": r["counts"]})
        entries.append(rec)

    return {"manifest": entries}
