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
"""Build the Pyodide demo into demo/dist/ (or --out DIR).

    uv run demo/build.py                  # build into demo/dist/
    uv run demo/build.py --out DIR        # build into DIR (scratch builds, parallel work)
    uv run demo/build.py --check          # rebuild into a temp dir and diff against dist/
    uv run demo/build.py --out DIR --check    # ... diff against DIR instead

This file is the orchestrator. It loads catalog.yaml, runs each section module in
buildlib/ in MODULES order (each exposes build(ctx) -> dict; contract in
buildlib/__init__.py), ships the browser runtime, concatenates src/css/ into site.css
in CSS_ORDER, copies src/js/*.js, assembles index.html from src/index.html and its
{{> partial}} markers, and writes the manifest and the preview hub.

Writes go only to the output dir, plus demo/.cache/: the seaborn wheel (atomic) and
native PNGs for the parity gates (.cache/native for demo/dist, .cache/builds/<hash>/
native for any other --out, the temp dir for --check), so builds can run side by side.

Everything under dist/ is UTF-8 text on purpose: the only route from the build VM
to GitHub is a text-only snapshot push. So pre-renders are SVG, and seaborn ships
as a JSON bundle of its (pure-Python) wheel's files, with the wheel's sha256 pinned.
"""

import sys

sys.dont_write_bytecode = True  # no __pycache__ in src/ or buildlib/: it would change the build id

import argparse  # noqa: E402
import filecmp  # noqa: E402
import hashlib  # noqa: E402
import importlib  # noqa: E402
import json  # noqa: E402
import shutil  # noqa: E402
import tempfile  # noqa: E402
import urllib.request  # noqa: E402
import zipfile  # noqa: E402
from pathlib import Path  # noqa: E402

import yaml  # noqa: E402

from buildlib import (  # noqa: E402,F401  (BuildError and badge_text are re-exported)
    CACHE, DEMO, REPO, SHIP, SKILL, SRC, BuildError, Ctx, atomic_write, badge_text,
    expand_partials, fill, git, runtime, sha256,
)
from buildlib.entries import extract_block, substitute  # noqa: E402,F401  (tests use these)

DIST = DEMO / "dist"
PYODIDE_CDN = "https://cdn.jsdelivr.net/pyodide/v{v}/full/"
CSP = (
    "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net 'wasm-unsafe-eval'; "
    "connect-src 'self' https://cdn.jsdelivr.net; img-src 'self' blob: data:; "
    "worker-src 'self' blob:; style-src 'self'; object-src 'none'; base-uri 'none'; "
    "form-action 'none'"
)

# Section modules, run in this order. "entries" runs first and sets ctx.entries.
MODULES = ("entries", "evidence", "steps", "critic", "gallery", "playground")

# src/css/*.css, concatenated in this order into site.css. A file not listed fails the build.
CSS_ORDER = ("theme.css", "base.css", "sections.css", "steps.css", "checker.css",
             "gallery.css", "playground.css")

# src/js/*.js ship flat beside index.html under their own names. Every file gets a
# deferred <script> tag, in sorted order, except: JS_UNTAGGED (worker.js is fetched by
# app.js as "worker.js" and started from a blob: URL) and JS_LAST, which come last in
# this order (app.js needs window.DemoEditor from editor.js when it runs).
JS_UNTAGGED = ("worker.js",)
JS_LAST = ("editor.js", "app.js")


# --------------------------------------------------------------------------- seaborn

def seaborn_bundle(spec):
    """JSON {path: text} of every file in the pinned wheel, after verifying its sha256."""
    whl = CACHE / spec["file"]
    if not whl.exists():
        with urllib.request.urlopen(spec["url"]) as r:
            atomic_write(whl, r.read())
    data = whl.read_bytes()
    if sha256(data) != spec["sha256"]:
        raise BuildError(f"{whl.name}: sha256 mismatch")
    with zipfile.ZipFile(whl) as z:
        files = {n: z.read(n).decode("utf-8") for n in sorted(z.namelist())}
    bundle = {"wheel": spec["file"], "wheel_sha256": spec["sha256"], "files": files}
    return json.dumps(bundle, sort_keys=True, separators=(",", ":")).encode()


# --------------------------------------------------------------------------- css, js

def site_css():
    css_dir = SRC / "css"
    present = sorted(p.name for p in css_dir.glob("*.css"))
    unlisted = [n for n in present if n not in CSS_ORDER]
    if unlisted:
        raise BuildError(f"src/css/{', '.join(unlisted)} not in CSS_ORDER in build.py")
    parts = []
    for name in CSS_ORDER:
        p = css_dir / name
        if not p.is_file():
            raise BuildError(f"src/css/{name} is in CSS_ORDER but missing")
        text = p.read_text()
        if text.strip():
            parts.append(f"/* ---- css/{name} ---- */\n" + text.rstrip("\n") + "\n")
    return "\n".join(parts)


def js_files():
    """(all src/js names to ship, names that get a deferred <script> tag, in order)."""
    names = sorted(p.name for p in (SRC / "js").glob("*.js"))
    tagged = [n for n in names if n not in JS_UNTAGGED and n not in JS_LAST]
    tagged += [n for n in JS_LAST if n in names]
    return names, tagged


# --------------------------------------------------------------------------- build

def native_dir_for(out):
    if out == DIST.resolve():
        return CACHE / "native"
    return CACHE / "builds" / hashlib.sha256(str(out).encode()).hexdigest()[:12] / "native"


def build(out, native_dir=None):
    out = Path(out).resolve()
    native_dir = native_dir or native_dir_for(out)
    catalog = yaml.safe_load((DEMO / "catalog.yaml").read_text())
    datasets = {d["name"]: d for d in yaml.safe_load((REPO / "data" / "datasets.yaml").read_text())}
    if out.exists():
        if any(out.iterdir()) and not (out / SHIP / "manifest.json").is_file():
            raise BuildError(f"{out} is not empty and holds no earlier build; refusing to delete it")
        shutil.rmtree(out)
    ship = out / SHIP
    ship.mkdir(parents=True)
    native_dir.mkdir(parents=True, exist_ok=True)

    skill_commit = git("log", "-1", "--format=%H", "--", "skills/")
    if git("status", "--porcelain", "--", "skills/"):
        raise BuildError("skills/ has uncommitted changes; the demo pins a committed skill")

    ctx = Ctx(out=out, native_dir=native_dir, catalog=catalog, datasets=datasets,
              skill_commit=skill_commit)
    module_values, module_manifest = {}, {}
    for name in MODULES:
        res = importlib.import_module(f"buildlib.{name}").build(ctx) or {}
        extra = set(res) - {"values", "manifest"}
        if extra:
            raise BuildError(f"buildlib.{name}.build returned unknown keys {sorted(extra)}")
        for k, v in res.get("values", {}).items():
            if k in module_values:
                raise BuildError(f"template value {k} set by both {module_values[k][0]} and {name}")
            module_values[k] = (name, v)
        if "manifest" in res:
            module_manifest[name] = res["manifest"]
        if name == "entries":
            ctx.entries = res["manifest"]
    entries = ctx.entries

    # Python and data that run in the browser.
    (ship / "py").mkdir(exist_ok=True)
    shutil.copy(SRC / "runtime.py", ship / "py" / "runtime.py")
    shutil.copy(SKILL / "scripts" / "check_figure.py", ship / "py" / "check_figure.py")
    wheel = catalog["seaborn_wheel"]
    bundle_name = f"wheels/{wheel['file'].removesuffix('.whl')}.json"
    ctx.ship(bundle_name, seaborn_bundle(wheel))
    js_names, js_tagged = js_files()
    for f in js_names:
        ctx.ship(f, (SRC / "js" / f).read_bytes())
    ctx.ship("site.css", site_css())

    # Build id: pinned skill commit + digest of the demo sources and shipped content.
    # (A demo commit hash can't name itself, since dist/ is committed with the source.)
    src_digest = hashlib.sha256()
    sources = [*SRC.rglob("*"), *(DEMO / "buildlib").rglob("*"), DEMO / "catalog.yaml",
               DEMO / "build.py"]
    for p in sorted(sources):
        if p.is_file() and "__pycache__" not in p.parts:
            src_digest.update(p.relative_to(DEMO).as_posix().encode() + b"\0" + p.read_bytes())
    for p in sorted(ship.rglob("*")):
        if p.is_file():
            src_digest.update(p.relative_to(ship).as_posix().encode() + b"\0" + p.read_bytes())
    build_id = f"{skill_commit[:7]}-{src_digest.hexdigest()[:10]}"

    vers = runtime().versions()
    values = {
        "CSP": CSP, "BUILD_ID": build_id, "PYODIDE": catalog["pyodide"],
        "PYODIDE_CDN": PYODIDE_CDN.format(v=catalog["pyodide"]),
        "SKILL_COMMIT": skill_commit, "SKILL_COMMIT_SHORT": skill_commit[:7],
        "NATIVE_PY": vers["python"], "NATIVE_MPL": vers["matplotlib"],
        "SCRIPTS": "\n".join(f'<script src="{n}" defer></script>' for n in js_tagged),
    }
    for k, (name, v) in module_values.items():
        if k in values:
            raise BuildError(f"template value {k} from buildlib.{name} is reserved by build.py")
        values[k] = v
    page = expand_partials((SRC / "index.html").read_text(), SRC / "partials")
    (ship / "index.html").write_text(fill(page, values))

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
        **{k: v for k, v in module_manifest.items() if k != "entries"},
        "files": files,
    }
    (ship / "manifest.json").write_text(json.dumps(manifest, indent=1, ensure_ascii=False) + "\n")

    hub_values = dict(values, SHIPPED_FILES=len(files) + 1,
                      SHIPPED_BYTES=f"{sum((ship / f).stat().st_size for f in files) / 1024:.0f}")
    (out / "index.html").write_text(fill((SRC / "hub.html").read_text(), hub_values))
    return manifest


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=DIST, help="output dir (default demo/dist)")
    ap.add_argument("--check", action="store_true",
                    help="rebuild into a temp dir and diff against --out")
    args = ap.parse_args()
    out = args.out.resolve()
    try:
        if args.check:
            with tempfile.TemporaryDirectory() as tmp:
                m = build(Path(tmp) / "dist", native_dir=Path(tmp) / "native")
                cmp = filecmp.dircmp(out, Path(tmp) / "dist")
                diffs = []

                def walk(c, pre=""):
                    diffs.extend(pre + f for f in c.left_only + c.right_only + c.diff_files)
                    for name, sub in c.subdirs.items():
                        walk(sub, f"{pre}{name}/")
                walk(cmp)
                if diffs:
                    print(f"build --check: {out} differs from a fresh build:", *diffs, sep="\n  ")
                    sys.exit(1)
                print(f"build --check: OK, byte-identical ({len(m['files']) + 1} shipped files, "
                      f"build {m['build_id']})")
        else:
            m = build(out)
            print(f"built {m['build_id']} into {out}: {len(m['files']) + 1} shipped files")
            for e in m["entries"]:
                for v, r in e["variants"].items():
                    print(f"  {e['id']:<10} {v:<7} {badge_text(r['counts']):<28} {r['size_px']}")
    except BuildError as err:
        print(f"BUILD FAILED: {err}", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
