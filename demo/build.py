# /// script
# requires-python = "==3.14.*"
# dependencies = [
#     "matplotlib==3.10.8",
#     "numpy==2.4.6",
#     "pandas==3.0.2",
#     "seaborn==0.13.2",
#     "scipy==1.18.0",
#     "pillow==12.2.0",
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

Shipped files are UTF-8 text, except .woff2, .png and .npz files under fonts/, img/
and data/ (G4 enforces the allowlist; dist/ is built and committed on marlin with
ordinary git). Seaborn still ships as a JSON bundle of its pinned wheel's files.
"""

import sys

sys.dont_write_bytecode = True  # no __pycache__ in src/ or buildlib/: it would change the build id

import argparse  # noqa: E402
import filecmp  # noqa: E402
import hashlib  # noqa: E402
import html  # noqa: E402
import importlib  # noqa: E402
import json  # noqa: E402
import re  # noqa: E402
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

# Section modules, run in this order. "entries" runs first and sets ctx.entries (the
# pattern entries); "plates" puts the atlas plates in front of them (the strip shows
# plates first) and its own manifest part ({"fonts"}) is stored as manifest["plates"].
# buildlib/ also holds evidence, steps, critic and gallery: the sections of the 10x
# page, kept as source but not run, since the page is now the playground alone.
MODULES = ("entries", "plates", "playground")

# src/css/*.css, concatenated in this order into site.css. A file in neither CSS_ORDER
# nor CSS_UNUSED fails the build. CSS_UNUSED: the 10x page's sections, not shipped.
CSS_ORDER = ("theme.css", "base.css", "sections.css", "playground.css", "owndata.css", "share.css", "atlas.css", "proof.css")
CSS_UNUSED = ("steps.css", "checker.css", "gallery.css")

# src/js/*.js ship flat beside index.html under their own names. Every file gets a
# deferred <script> tag, except JS_UNTAGGED (worker.js is fetched by app.js as
# "worker.js" and started from a blob: URL; proof-sheet.js is loaded by proof.js on the
# first press of "proof", off the first view). JS_FIRST come first, in this order (app.js
# needs window.DemoEditor from editor.js when it runs); every other file follows in
# sorted order, so a feature script (scrub.js, ...) can use window.Playground at once.
JS_UNTAGGED = ("worker.js", "proof-sheet.js")
JS_FIRST = ("page.js", "editor.js", "app.js")
# The 10x page's section scripts, kept as source but not shipped.
JS_UNUSED = ("gallery.js", "steps.js")

# Self-hosted fonts, shipped to fonts/ (site.css loads them as url(fonts/...)). From
# `npm pack @fontsource-variable/inter@5.3.0 @fontsource-variable/jetbrains-mono@5.3.0`,
# the versions in feelit_tim's astro/package-lock.json, whose tarball integrity matched
# the lockfile's (inter sha512-OupL48va..., jetbrains-mono sha512-F32xpS2N...). The
# woff2 files are the packages' files/*-latin-wght-normal.woff2, the .txt files their
# LICENSE (OFL-1.1). G4 pins the same sha256 values.
VENDOR_FONTS = DEMO / "vendor" / "fonts"
FONTS = {
    "inter-latin-wght-normal.woff2":
        "3100e775e8616cd2611beecfa23a4263d7037586789b43f035236a2e6fbd4c62",
    "jetbrains-mono-latin-wght-normal.woff2":
        "18be452724bfdc236c074ca94a249a7f41a86752c7d04ab258ce9ed5651f6a7e",
    "inter-OFL.txt": "3b0a5fca3d17942cde889069889dedbbbd075e9b599968c82a95f4d944e9b345",
    "jetbrains-mono-OFL.txt":
        "403581b69dac5cff4079205e01c6b467e56af449ecbd7247693ddb1baafa005b",
}
SITE = "https://www.tvhahn.com/matplotlib-demo/"
OG_IMAGE = "img/og.png"  # shipped by buildlib.playground (optional: no file, no tags)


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
    unlisted = [n for n in present if n not in CSS_ORDER and n not in CSS_UNUSED]
    if unlisted:
        raise BuildError(f"src/css/{', '.join(unlisted)} not in CSS_ORDER in build.py")
    parts = []
    for name in CSS_ORDER:
        p = css_dir / name
        if not p.is_file():
            raise BuildError(f"src/css/{name} is in CSS_ORDER but missing")
        text = strip_css_comments(p.read_text(), name)
        if text.strip():
            parts.append(f"/* ---- css/{name} ---- */\n" + text.rstrip("\n") + "\n")
    return "\n".join(parts)


# The first view (G4, 600 KB) counts site.css and the tagged scripts as shipped, and a
# third of their bytes were comments: the contracts and the reasons, which stay in src/.
# site.css loses its comments; a tagged script loses its whole-line // comments and
# opens with one line naming its commented source. Nothing else changes: no renaming,
# no trailing comments (a // in a string or URL stays), no whitespace games.
JS_SOURCE_NOTE = "// Commented source: demo/src/js/{name} in the matplotlib-skill repository.\n"


def strip_css_comments(text, name):
    if re.search(r"""["'][^"'\n]*/\*""", text):
        raise BuildError(f"src/css/{name}: a string holds '/*'; comments cannot be stripped safely")
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return re.sub(r"\n[ \t]*(?:\n[ \t]*)+", "\n", re.sub(r"[ \t]+\n", "\n", text)).lstrip("\n")


def strip_js_comments(text, name):
    """Drop whole-line // comments. Safe only while no template literal or string spans
    lines (a line inside one could start with //): every line must hold an even number
    of backticks, and no line may end in a backslash, or the build fails."""
    lines = text.split("\n")
    for n, line in enumerate(lines, 1):
        if line.count("`") % 2 or line.rstrip().endswith("\\"):
            raise BuildError(f"src/js/{name}:{n}: a literal spans lines; comments cannot be stripped safely")
    kept = [ln for ln in lines if not re.match(r"[ \t]*//", ln)]
    return JS_SOURCE_NOTE.format(name=name) + "\n".join(kept)


def js_files():
    """(all src/js names to ship, names that get a deferred <script> tag, in order)."""
    names = sorted(p.name for p in (SRC / "js").glob("*.js") if p.name not in JS_UNUSED)
    tagged = [n for n in JS_FIRST if n in names]
    tagged += [n for n in names if n not in JS_UNTAGGED and n not in JS_FIRST]
    return names, tagged


# --------------------------------------------------------------------------- fonts, og

def ship_fonts(ctx):
    present = sorted(p.name for p in VENDOR_FONTS.iterdir() if p.is_file())
    if present != sorted(FONTS):
        raise BuildError(f"vendor/fonts/ holds {present}, expected {sorted(FONTS)}")
    for name, pin in FONTS.items():
        data = (VENDOR_FONTS / name).read_bytes()
        if sha256(data) != pin:
            raise BuildError(f"vendor/fonts/{name}: sha256 mismatch")
        ctx.ship(f"fonts/{name}", data)


def og_image_meta(ctx):
    """The og:image tags, only when a module shipped img/og.png (a PNG; size from IHDR)."""
    path = ctx.ship_dir / OG_IMAGE
    if not path.is_file():
        return ""
    head = path.read_bytes()[:24]
    if head[:8] != b"\x89PNG\r\n\x1a\n":
        raise BuildError(f"{OG_IMAGE} is not a PNG")
    w, h = int.from_bytes(head[16:20], "big"), int.from_bytes(head[20:24], "big")
    url = SITE + OG_IMAGE
    # The card shows the page's title beside the first chart's picture (playground.og_image).
    first = next((e for e in ctx.entries if e.get("featured")), None)
    what = ""
    if first is not None:
        form = (first.get("form") or first.get("label") or "").lower()
        claim = first.get("claim") or ""
        what = f" beside a {form} chart from the skill's atlas" + (f": {claim}" if claim else "")
    alt = html.escape(f"“A playground for matplotlib.”{what}.", quote=True)
    return "\n".join([
        f'<meta property="og:image" content="{url}">',
        f'<meta property="og:image:width" content="{w}">',
        f'<meta property="og:image:height" content="{h}">',
        f'<meta property="og:image:alt" content="{alt}">',
        '<meta name="twitter:card" content="summary_large_image">',
        f'<meta name="twitter:image" content="{url}">',
        f'<meta name="twitter:image:alt" content="{alt}">',
    ])


# --------------------------------------------------------------------------- build

DIGEST_META = '<meta name="files-digest" content="{}">'


def blank_page(page, digest):
    """index.html with its files-digest emptied: what manifest files["index.html"] hashes
    (the page carries the manifest's digest, so its own hash cannot include it)."""
    meta = DIGEST_META.format(digest)
    if page.count(meta) != 1:
        raise BuildError("index.html must carry the files-digest meta exactly once")
    return page.replace(meta, DIGEST_META.format(""))


def mark_first(ctx):
    """catalog first_entry (any entry id) is the page's first chart: featured, and the
    only featured one. Without it, the pattern hero is (as before plates)."""
    first = ctx.catalog.get("first_entry")
    ids = [e["id"] for e in ctx.entries]
    if len(set(ids)) != len(ids):
        raise BuildError("entry ids repeat (a plate slug equal to a pattern entry id?)")
    if first is None:
        first = next(e["id"] for e in ctx.entries if e.get("hero"))
    if first not in ids:
        raise BuildError(f"catalog first_entry: no entry {first!r}")
    for e in ctx.entries:
        e["featured"] = e["id"] == first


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
        if name == "plates":
            ctx.entries = res["manifest"].pop("entries") + ctx.entries
            mark_first(ctx)
        if "manifest" in res:
            module_manifest[name] = res["manifest"]
        if name == "entries":
            ctx.entries = res["manifest"]
    entries = ctx.entries

    # Python and data that run in the browser.
    (ship / "py").mkdir(exist_ok=True)
    shutil.copy(SRC / "runtime.py", ship / "py" / "runtime.py")
    shutil.copy(SKILL / "scripts" / "check_figure.py", ship / "py" / "check_figure.py")
    # The proof control runs the skill's proof.py as it is (fetched when first used).
    shutil.copy(SKILL / "scripts" / "proof.py", ship / "py" / "proof.py")
    if (ship / "py" / "proof.py").read_bytes() != (SKILL / "scripts" / "proof.py").read_bytes():
        raise BuildError("py/proof.py is not the skill's scripts/proof.py byte for byte")
    wheel = catalog["seaborn_wheel"]
    bundle_name = f"wheels/{wheel['file'].removesuffix('.whl')}.json"
    ctx.ship(bundle_name, seaborn_bundle(wheel))
    js_names, js_tagged = js_files()
    for f in js_names:
        if f in js_tagged:
            ctx.ship(f, strip_js_comments((SRC / "js" / f).read_text(), f))
        else:
            ctx.ship(f, (SRC / "js" / f).read_bytes())
    # The service worker (share.js registers it) must sit at the folder root: its scope.
    ctx.ship("sw.js", (SRC / "sw.js").read_bytes())
    ctx.ship("site.css", site_css())
    ship_fonts(ctx)

    # Build id: pinned skill commit + digest of the demo sources and shipped content.
    # (A demo commit hash can't name itself, since dist/ is committed with the source.)
    src_digest = hashlib.sha256()
    sources = [*SRC.rglob("*"), *(DEMO / "buildlib").rglob("*"), *DEMO.glob("*.yaml"),
               DEMO / "build.py"]
    for p in sorted(sources):
        if p.is_file() and "__pycache__" not in p.parts:
            src_digest.update(p.relative_to(DEMO).as_posix().encode() + b"\0" + p.read_bytes())
    for p in sorted(ship.rglob("*")):
        if p.is_file():
            src_digest.update(p.relative_to(ship).as_posix().encode() + b"\0" + p.read_bytes())
    build_id = f"{skill_commit[:7]}-{src_digest.hexdigest()[:10]}"

    # The service worker's root of trust (sw.js header): the sha256 of manifest.json, which
    # holds the hash of every shipped file and the Pyodide pins. index.html carries it, so
    # the manifest holds the hash of index.html with that digest emptied (blank_page):
    # the page is written blank first, hashed, then written again with the digest.
    pins = dict(catalog["pyodide_files"])

    vers = runtime().versions()
    values = {
        "FILES_DIGEST": "",
        "CSP": CSP, "BUILD_ID": build_id, "PYODIDE": catalog["pyodide"],
        "PYODIDE_CDN": PYODIDE_CDN.format(v=catalog["pyodide"]),
        "SKILL_COMMIT": skill_commit, "SKILL_COMMIT_SHORT": skill_commit[:7],
        "NATIVE_PY": vers["python"], "NATIVE_MPL": vers["matplotlib"],
        "SCRIPTS": "\n".join(f'<script src="{n}" defer></script>' for n in js_tagged),
        # The footer's copyright year: the HEAD commit's year, so a rebuild is byte-identical.
        "FOOTER_YEAR": git("log", "-1", "--format=%cd", "--date=format:%Y"),
        "OG_IMAGE_META": og_image_meta(ctx),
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
        "pyodide_files": pins,
        # every shipped file's sha256; index.html's is of its blank form (blank_page)
        "files": files,
    }
    manifest_bytes = (json.dumps(manifest, indent=1, ensure_ascii=False) + "\n").encode()
    (ship / "manifest.json").write_bytes(manifest_bytes)
    digest = sha256(manifest_bytes)
    (ship / "index.html").write_text(fill(page, {**values, "FILES_DIGEST": digest}))
    if sha256(blank_page((ship / "index.html").read_text(), digest).encode()) != files["index.html"]:
        raise BuildError("index.html differs from its blank form by more than the digest")

    hub_values = dict(values, SHIPPED_FILES=len(files) + 1,
                      SHIPPED_BYTES=f"{sum((ship / f).stat().st_size for f in files) / 1024:.0f}")
    (out / "index.html").write_text(fill((SRC / "hub.html").read_text(), hub_values))
    return manifest


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=DIST, help="output dir (default demo/dist)")
    ap.add_argument("--check", action="store_true",
                    help="rebuild into a temp dir and diff against --out (implies --no-cache)")
    ap.add_argument("--no-cache", action="store_true",
                    help="render every plate natively; neither read nor write demo/.cache/renders")
    args = ap.parse_args()
    out = args.out.resolve()
    if args.check or args.no_cache:
        import buildlib
        buildlib.render_cache = False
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
                    print(f"  {e['id']:<20} {v:<7} {badge_text(r['counts']):<28} {r['size_px']}")
    except BuildError as err:
        print(f"BUILD FAILED: {err}", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
