# /// script
# requires-python = "==3.14.*"
# dependencies = [
#     "matplotlib==3.10.8",
#     "numpy==2.4.6",
#     "pandas==3.0.2",
#     "seaborn==0.13.2",
#     "pyyaml",
# ]
# ///
"""Build the Pyodide demo into demo/dist/.

    uv run demo/build.py            # build
    uv run demo/build.py --check    # rebuild into a scratch dir and diff against dist/

Steps: extract each catalog entry's template block from skills/matplotlib/patterns/
(same regex as tests/test_patterns.py), apply the declared substitutions with exact
counts, prepend the data adapter, render both variants natively with the shipped
runtime.py (pinned to Pyodide's package versions), and write the static site,
manifest and preview hub.

Everything under dist/ is UTF-8 text on purpose: the only route from the build VM
to GitHub is a text-only snapshot push. So pre-renders are SVG, and seaborn ships
as a JSON bundle of its (pure-Python) wheel's files, with the wheel's sha256 pinned.
Native PNGs for the parity gates go to demo/.cache/ (not shipped, not committed).
"""

import argparse
import filecmp
import hashlib
import html
import json
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path

import yaml

DEMO = Path(__file__).resolve().parent
REPO = DEMO.parent
SKILL = REPO / "skills" / "matplotlib"
SRC = DEMO / "src"
CACHE = DEMO / ".cache"
BLOCK_RE = re.compile(r"```python\n(.*?)```", re.DOTALL)  # same as tests/test_patterns.py
SHIP = "matplotlib-demo"
PYODIDE_CDN = "https://cdn.jsdelivr.net/pyodide/v{v}/full/"
CSP = (
    "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net 'wasm-unsafe-eval'; "
    "connect-src 'self' https://cdn.jsdelivr.net; img-src 'self' blob: data:; "
    "worker-src 'self' blob:; style-src 'self'; object-src 'none'; base-uri 'none'; "
    "form-action 'none'"
)
VARIANTS = ("before", "skill")


class BuildError(Exception):
    pass


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def git(*args):
    return subprocess.run(["git", "-C", str(REPO), *args], capture_output=True, text=True,
                          check=True).stdout.strip()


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


# --------------------------------------------------------------------------- seaborn

def seaborn_bundle(spec):
    """JSON {path: text} of every file in the pinned wheel, after verifying its sha256."""
    whl = CACHE / spec["file"]
    if not whl.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(spec["url"]) as r:
            whl.write_bytes(r.read())
    data = whl.read_bytes()
    if sha256(data) != spec["sha256"]:
        raise BuildError(f"{whl.name}: sha256 mismatch")
    with zipfile.ZipFile(whl) as z:
        files = {n: z.read(n).decode("utf-8") for n in sorted(z.namelist())}
    bundle = {"wheel": spec["file"], "wheel_sha256": spec["sha256"], "files": files}
    return json.dumps(bundle, sort_keys=True, separators=(",", ":")).encode()


# --------------------------------------------------------------------------- render

def render_native(code, data_src, data_as, name):
    sys.path[:0] = [str(SKILL / "scripts"), str(SRC)]
    import runtime

    with tempfile.TemporaryDirectory() as tmp:
        shutil.copy(data_src, Path(tmp) / data_as)
        r = runtime.render(code, tmp, name=name, formats=("png", "svg"))
    if not r["ok"]:
        raise BuildError(f"{name} failed natively: {r['error']['message']}\n{r['error']['traceback']}")
    return r


# --------------------------------------------------------------------------- templating

def fill(template, values):
    def rep(m):
        key = m.group(1)
        if key not in values:
            raise BuildError(f"template placeholder {{{{{key}}}}} has no value")
        return str(values[key])
    return re.sub(r"\{\{([A-Z0-9_]+)\}\}", rep, template)


def badge_text(c):
    parts = [f"{c['ERROR']} error{'s' * (c['ERROR'] != 1)}", f"{c['STYLE']} style"]
    if c["WARN"]:
        parts.append(f"{c['WARN']} warn")
    mark = "✓ " if c["ERROR"] == 0 and c["STYLE"] == 0 else ""
    return mark + " · ".join(parts)


def issues_html(issues):
    if not issues:
        return '<li class="none">No issues.</li>'
    return "\n".join(
        f'<li><span class="sev sev-{i["severity"].lower()}">{i["severity"]}</span> '
        f'{html.escape(i["message"])}</li>' for i in issues)


# --------------------------------------------------------------------------- build

def build(out):
    catalog = yaml.safe_load((DEMO / "catalog.yaml").read_text())
    datasets = {d["name"]: d for d in yaml.safe_load((REPO / "data" / "datasets.yaml").read_text())}
    ship = out / SHIP
    if out.exists():
        shutil.rmtree(out)
    for d in ("py/charts", "py/before", "data", "wheels", "img/prerender"):
        (ship / d).mkdir(parents=True, exist_ok=True)
    native_dir = CACHE / "native"
    native_dir.mkdir(parents=True, exist_ok=True)

    skill_commit = git("log", "-1", "--format=%H", "--", "skills/")
    if git("status", "--porcelain", "--", "skills/"):
        raise BuildError("skills/ has uncommitted changes; the demo pins a committed skill")

    entries = []
    for e in catalog["entries"]:
        ds = datasets[e["dataset"]]
        data_src = REPO / "data" / ds["file"]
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
            (native_dir / f"{e['id']}-{v}.png").write_bytes(r["files"]["png"])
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

    # Python and data that run in the browser.
    shutil.copy(SRC / "runtime.py", ship / "py" / "runtime.py")
    shutil.copy(SKILL / "scripts" / "check_figure.py", ship / "py" / "check_figure.py")
    wheel = catalog["seaborn_wheel"]
    bundle_name = f"wheels/{wheel['file'].removesuffix('.whl')}.json"
    (ship / bundle_name).write_bytes(seaborn_bundle(wheel))
    for f in ("app.js", "editor.js", "worker.js", "style.css"):
        shutil.copy(SRC / f, ship / f)

    # Build id: pinned skill commit + digest of the demo sources and shipped content.
    # (A demo commit hash can't name itself, since dist/ is committed with the source.)
    src_digest = hashlib.sha256()
    for p in sorted([*SRC.rglob("*"), DEMO / "catalog.yaml", DEMO / "build.py"]):
        if p.is_file():
            src_digest.update(p.relative_to(DEMO).as_posix().encode() + b"\0" + p.read_bytes())
    for p in sorted(ship.rglob("*")):
        if p.is_file():
            src_digest.update(p.relative_to(ship).as_posix().encode() + b"\0" + p.read_bytes())
    build_id = f"{skill_commit[:7]}-{src_digest.hexdigest()[:10]}"

    hero = next(x for x in entries if x["hero"])
    import runtime  # already on sys.path from render_native
    vers = runtime.versions()
    values = {
        "CSP": CSP, "BUILD_ID": build_id, "PYODIDE": catalog["pyodide"],
        "PYODIDE_CDN": PYODIDE_CDN.format(v=catalog["pyodide"]),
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
        "SKILL_CODE": html.escape((ship / hero["variants"]["skill"]["script"]).read_text()),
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
        "SKILL_COMMIT": skill_commit, "SKILL_COMMIT_SHORT": skill_commit[:7],
        "NATIVE_PY": vers["python"], "NATIVE_MPL": vers["matplotlib"],
    }
    (ship / "index.html").write_text(fill((SRC / "index.html").read_text(), values))

    files = {p.relative_to(ship).as_posix(): sha256(p.read_bytes())
             for p in sorted(ship.rglob("*")) if p.is_file()}
    manifest = {
        "build_id": build_id,
        "skill_commit": skill_commit,
        "pyodide": catalog["pyodide"],
        "pyodide_cdn": PYODIDE_CDN.format(v=catalog["pyodide"]),
        "native_versions": vers,
        "seaborn_bundle": {"path": bundle_name, "wheel": wheel["file"],
                           "wheel_sha256": wheel["sha256"]},
        "entries": entries,
        "files": files,
    }
    (ship / "manifest.json").write_text(json.dumps(manifest, indent=1, ensure_ascii=False) + "\n")

    hub_values = dict(values, SHIPPED_FILES=len(files) + 1,
                      SHIPPED_BYTES=f"{sum((ship / f).stat().st_size for f in files) / 1024:.0f}")
    (out / "index.html").write_text(fill((SRC / "hub.html").read_text(), hub_values))
    return manifest


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="rebuild to a scratch dir and diff")
    args = ap.parse_args()
    dist = DEMO / "dist"
    try:
        if args.check:
            with tempfile.TemporaryDirectory() as tmp:
                m = build(Path(tmp) / "dist")
                cmp = filecmp.dircmp(dist, Path(tmp) / "dist")
                diffs = []

                def walk(c, pre=""):
                    diffs.extend(pre + f for f in c.left_only + c.right_only + c.diff_files)
                    for name, sub in c.subdirs.items():
                        walk(sub, f"{pre}{name}/")
                walk(cmp)
                if diffs:
                    print("build --check: dist/ differs from a fresh build:", *diffs, sep="\n  ")
                    sys.exit(1)
                print(f"build --check: OK, byte-identical ({len(m['files']) + 1} shipped files, "
                      f"build {m['build_id']})")
        else:
            m = build(dist)
            print(f"built {m['build_id']}: {len(m['files']) + 1} shipped files")
            for e in m["entries"]:
                for v, r in e["variants"].items():
                    print(f"  {e['id']:<10} {v:<7} {badge_text(r['counts']):<28} {r['size_px']}")
    except BuildError as err:
        print(f"BUILD FAILED: {err}", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
