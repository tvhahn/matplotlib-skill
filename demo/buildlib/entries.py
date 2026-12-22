"""Catalog entries: extract each template block, substitute, render natively, ship.

build(ctx) returns {"manifest": [entry records]}; the orchestrator stores the list as
manifest["entries"] (the key app.js and every gate read) and as ctx.entries.

Catalog schema v2 (demo/catalog.yaml) and the build rules enforced here:

* Coverage: every skills/matplotlib/patterns/*.md file needs at least one gallery
  entry, and every python block in it needs one, unless the block is listed under
  `uncovered:` with a reason.
* Every entry's skill script must render with zero checker ERRORs.
* `new`: entries whose pattern file was added to git after `whats_new.baseline`
  are marked new (an entry may also set `new: true` by hand).
* Images: each variant ships one pre-render: the SVG when the skill SVG is at most
  SVG_MAX bytes, otherwise a palette-quantized PNG at TILE_DPI. (The playground's strip
  thumbnails are made by buildlib.playground from the native PNGs.)
* Data ships as the file it is (.csv or .npz), once per distinct file; `data_as` is the
  path the template reads, relative to the working directory (it may have folders).
"""

import io
import re
import shutil
import tempfile
from pathlib import Path

from buildlib import SKILL, SRC, BuildError, atomic_write, git, runtime

BLOCK_RE = re.compile(r"```python\n(.*?)```", re.DOTALL)  # same as tests/test_patterns.py
VARIANTS = ("before", "skill")
TILE_DPI = 100
SVG_MAX = 150 * 1024
ENTRY_KEYS = {
    "id", "pattern", "label", "pattern_file", "block", "dataset", "data_as", "adapter",
    "substitutions", "before", "presets", "gallery", "playground", "featured", "hero", "new",
    "roles",
}
ROLE_KEYS = {
    "fields", "hand", "agg", "repeats", "keep", "top", "rolling", "ends", "wide", "same",
    "replace", "alt", "chart",
}


# --------------------------------------------------------------------------- scripts

def pattern_blocks(pattern_file):
    return BLOCK_RE.findall((SKILL / "patterns" / pattern_file).read_text())


def extract_block(pattern_file, idx):
    blocks = pattern_blocks(pattern_file)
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


def own_roles(ctx, e):
    """The entry's `roles` for a visitor's own CSV (owndata.js), checked and carried into
    the manifest. The template block ships once, as is (py/own/), and each `replace`
    must match it exactly `count` times, so a change to the pattern breaks the build."""
    roles = e.get("roles")
    if not roles:
        return None
    if Path(e["data_as"]).suffix != ".csv":
        raise BuildError(f"{e['id']}: roles need a .csv entry")
    block = extract_block(e["pattern_file"], e["block"])

    def check(r, where):
        unknown = set(r) - ROLE_KEYS
        if unknown:
            raise BuildError(f"{where}: unknown roles keys {sorted(unknown)}")
        if not isinstance(r.get("fields"), dict) or not r["fields"]:
            raise BuildError(f"{where}: roles need fields")
        for rep in r.get("replace", []):
            found = block.count(rep["old"])
            if found != rep["count"]:
                raise BuildError(f"{where}: roles replace {rep['old']!r} matched {found}x, "
                                 f"catalog expects {rep['count']}x")
        if r.get("alt"):
            check(r["alt"], f"{where} alt")

    check(roles, e["id"])
    rel = ctx.ship(f"py/own/{Path(e['pattern_file']).stem}-{e['block']}.py", block, dedupe=True)
    return {**roles, "script": rel}


def pattern_id(pattern_file):
    m = re.match(r"(P\d+)-", pattern_file)
    return m.group(1) if m else "Other"


# --------------------------------------------------------------------------- render

def render(code, data_src, data_as, name, tile=False):
    """runtime.render plus a TILE_DPI PNG, with data staged at a nested data_as path.

    Same steps and order as runtime.render (run, inspect, save PNG then SVG at 150 DPI),
    so the PNG and SVG are byte-identical to what the browser's runtime produces.
    """
    rt = runtime()
    with tempfile.TemporaryDirectory() as tmp:
        dst = Path(tmp) / data_as
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(data_src, dst)
        # seaborn's stripplot jitter draws from numpy's global RNG; seed it so P4 renders
        # the same points every build (runtime.reset_style should seed it too, so the
        # browser matches; until it does, live P4 renders differ in jitter only).
        rt.np.random.seed(0)
        try:
            fig, _stdout, _ms = rt.run_script(code, tmp, name)
        except rt.ScriptError as err:
            raise BuildError(f"{name} failed natively: {err.info['message']}\n"
                             f"{err.info['traceback']}") from None
        report = rt.check_figure.inspect(fig)
        files = {fmt: rt.figure_bytes(fig, fmt) for fmt in ("png", "svg")}
        res = {"issues": report["issues"], "counts": rt.counts(report["issues"]),
               "alt": rt._figure_text(fig), "files": files,
               "size_px": list(rt.png_size(files["png"]))}
        if tile:
            buf = io.BytesIO()
            fig.savefig(buf, format="png", dpi=TILE_DPI, bbox_inches="tight",
                        metadata={"Software": None})
            res["tile"] = quantize_png(buf.getvalue())
            res["tile_size"] = list(rt.png_size(res["tile"]))
        rt.plt.close("all")
    return res


def quantize_png(png):
    """A 256-colour palette PNG of a tile: about a third of the bytes, the same picture
    to the eye (charts use few colours). Pillow ships with matplotlib; deterministic."""
    from PIL import Image

    im = Image.open(io.BytesIO(png)).convert("RGB").quantize(256)
    out = io.BytesIO()
    im.save(out, format="PNG", optimize=True)
    return out.getvalue()


def npz_listing(path):
    import numpy as np

    with np.load(path, allow_pickle=False) as d:
        return [{"name": k, "dtype": d[k].dtype.str, "shape": list(d[k].shape)} for k in d.files]


# --------------------------------------------------------------------------- rules

def check_coverage(catalog, entries):
    """Every pattern file has a gallery entry; every block has one or is listed uncovered."""
    files = sorted(p.name for p in (SKILL / "patterns").glob("*.md"))
    covered = {(e["pattern_file"], e["block"]) for e in entries if e.get("gallery", True)}
    uncovered = {}
    for u in catalog.get("uncovered") or []:
        if not str(u.get("reason", "")).strip():
            raise BuildError(f"uncovered: {u.get('pattern_file')} block {u.get('block')} "
                             "needs a reason")
        if u["pattern_file"] not in files or u["block"] >= len(pattern_blocks(u["pattern_file"])):
            raise BuildError(f"uncovered: {u['pattern_file']} block {u['block']} does not exist")
        if (u["pattern_file"], u["block"]) in covered:
            raise BuildError(f"uncovered: {u['pattern_file']} block {u['block']} has an entry; "
                             "remove it from uncovered:")
        uncovered[(u["pattern_file"], u["block"])] = u["reason"]
    problems = []
    for f in files:
        if not any(pf == f for pf, _ in covered):
            problems.append(f"{f} has no gallery entry")
            continue
        for i in range(len(pattern_blocks(f))):
            if (f, i) not in covered and (f, i) not in uncovered:
                problems.append(f"{f} block {i} has no gallery entry and is not under uncovered:")
    for e in entries:
        if e["pattern_file"] not in files:
            problems.append(f"{e['id']}: pattern file {e['pattern_file']} does not exist")
    if problems:
        raise BuildError("coverage: " + "; ".join(problems) +
                         ". Add an entry to demo/catalog.yaml (see demo/README.md).")


def added_pattern_files(catalog, upto):
    """Pattern files added to git after whats_new.baseline, up to the pinned skill commit."""
    wn = catalog.get("whats_new") or {}
    if not wn.get("baseline"):
        return set()
    out = git("log", "--diff-filter=A", "--format=", "--name-only",
              f"{wn['baseline']}..{upto}", "--", "skills/matplotlib/patterns/")
    return {Path(p).name for p in out.splitlines() if p.strip().endswith(".md")}


def validate(entries, datasets):
    seen = set()
    for e in entries:
        unknown = set(e) - ENTRY_KEYS
        if unknown:
            raise BuildError(f"{e.get('id')}: unknown catalog keys {sorted(unknown)}")
        for k in ("id", "label", "pattern_file", "block", "dataset", "data_as"):
            if k not in e:
                raise BuildError(f"{e.get('id')}: catalog entry needs {k}")
        if e["id"] in seen:
            raise BuildError(f"{e['id']}: duplicate entry id")
        seen.add(e["id"])
        if not re.fullmatch(r"[A-Za-z0-9-]+", e["id"]):
            raise BuildError(f"{e['id']}: ids are letters, digits and dashes")
        if e["dataset"] not in datasets:
            raise BuildError(f"{e['id']}: dataset {e['dataset']} is not in data/datasets.yaml")
        rel = Path(e["data_as"])
        if rel.is_absolute() or ".." in rel.parts or rel.suffix not in (".csv", ".npz"):
            raise BuildError(f"{e['id']}: data_as must be a relative .csv or .npz path")
        if Path(datasets[e["dataset"]]["file"]).suffix != rel.suffix:
            raise BuildError(f"{e['id']}: data_as {rel.suffix} does not match the dataset file")


# --------------------------------------------------------------------------- build

def build(ctx):
    catalog_entries = ctx.catalog["entries"]
    validate(catalog_entries, ctx.datasets)
    check_coverage(ctx.catalog, catalog_entries)
    new_files = added_pattern_files(ctx.catalog, ctx.skill_commit)
    if not any(e.get("hero") for e in catalog_entries):
        raise BuildError("catalog: one entry needs hero: true (the playground's first entry)")

    entries = []
    for e in catalog_entries:
        e = dict(e, pattern=e.get("pattern") or pattern_id(e["pattern_file"]))
        ds = ctx.datasets[e["dataset"]]
        data_src = ctx.repo / "data" / ds["file"]
        kind = Path(e["data_as"]).suffix.lstrip(".")
        data_rel = ctx.ship(f"data/{e['id']}/{Path(e['data_as']).name}", data_src.read_bytes(),
                            dedupe=True)
        scripts = {"skill": chart_script(e, ds)}
        if e.get("before"):
            scripts["before"] = before_script(e, ds)
        rec = {"id": e["id"], "pattern": e["pattern"], "hero": bool(e.get("hero")),
               "label": e["label"], "pattern_file": e["pattern_file"],
               "group": Path(e["pattern_file"]).stem, "block": e["block"],
               "dataset": e["dataset"], "data": data_rel, "data_as": e["data_as"],
               "data_kind": kind, "source": ds["source"], "license": ds["license"],
               "description": ds["description"],
               "playground": bool(e.get("playground", True)),
               "gallery": bool(e.get("gallery", True)),
               "featured": bool(e.get("featured", e.get("hero", False))),
               "new": bool(e.get("new")) or e["pattern_file"] in new_files,
               "variants": {}}
        if kind == "npz":
            rec["npz_listing"] = npz_listing(data_src)
        roles = own_roles(ctx, e)
        if roles:
            rec["roles"] = roles

        renders = {}
        for v in VARIANTS:
            if v not in scripts:
                continue
            rel = f"py/{'charts' if v == 'skill' else 'before'}/{e['id']}.py"
            ctx.ship(rel, scripts[v])
            renders[v] = render(scripts[v], data_src, e["data_as"], f"{e['id']}-{v}.py", tile=True)
            atomic_write(ctx.native_dir / f"{e['id']}-{v}.png", renders[v]["files"]["png"])
            rec["variants"][v] = {"script": rel}
        sk = renders["skill"]
        if sk["counts"]["ERROR"]:
            raise BuildError(f"{e['id']}: the skill script has checker ERRORs: "
                             + "; ".join(i["message"] for i in sk["issues"]
                                         if i["severity"] == "ERROR"))
        kind_img = "svg" if len(sk["files"]["svg"]) <= SVG_MAX else "png"
        rec["prerender_kind"] = kind_img
        for v, r in renders.items():
            if kind_img == "svg":
                pre = ctx.ship(f"img/prerender/{e['id']}-{v}.svg", r["files"]["svg"])
            else:
                pre = ctx.ship(f"img/prerender/{e['id']}-{v}.png", r["tile"])
            rec["variants"][v].update(prerender=pre, size_px=r["size_px"], counts=r["counts"],
                                      issues=r["issues"], alt=r["alt"])

        # Presets: each edit must apply exactly, and the edited script must still run.
        # Their checker counts are recorded so the browser gate can compare live == native.
        rec["presets"] = []
        for pr in e.get("presets", []):
            where = f"{e['id']} preset {pr['id']}"
            code = apply_edits(scripts["skill"], pr["edits"], where)
            r = render(code, data_src, e["data_as"], f"{e['id']}-skill.py")
            rec["presets"].append({"id": pr["id"], "label": pr["label"], "hint": pr["hint"],
                                   "edits": [{"old": x["old"], "new": x["new"]} for x in pr["edits"]],
                                   "counts": r["counts"]})
        entries.append(rec)

    return {"manifest": entries}
