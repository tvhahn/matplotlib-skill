"""G2: native parity under Pyodide's pinned package versions.

    uv run --no-project --python 3.14 --with pytest --with matplotlib==3.10.8 \
        --with pandas==3.0.2 --with numpy==2.4.6 --with seaborn==0.13.2 \
        --with scipy==1.18.0 --with pillow==12.2.0 --with pyyaml \
        pytest demo/tests -q -W error::FutureWarning

scipy 1.18.0 and pillow 12.2.0 are the versions in Pyodide 314.0.8's pyodide-lock.json
(matplotlib writes its PNGs through Pillow; four plates import scipy).
"""

import json
import os
import subprocess
import sys
from pathlib import Path

import matplotlib
import pytest
import yaml

DEMO = Path(__file__).resolve().parent.parent
REPO = DEMO.parent
# G2_DIST=<out> checks a build made with --out <out> (default demo/dist).
DIST = Path(os.environ.get("G2_DIST") or DEMO / "dist").resolve()
SHIP = DIST / "matplotlib-demo"
sys.path[:0] = [str(REPO / "skills" / "matplotlib" / "scripts"), str(DEMO / "src"), str(DEMO)]

import build  # noqa: E402
from buildlib import plates as plates_mod  # noqa: E402
from buildlib import runtime as native_runtime  # noqa: E402

runtime = native_runtime()  # the shipped runtime.py, with Pyodide's font list

CATALOG = yaml.safe_load((DEMO / "catalog.yaml").read_text())
DATASETS = {d["name"]: d for d in yaml.safe_load((REPO / "data" / "datasets.yaml").read_text())}
MANIFEST = json.loads((SHIP / "manifest.json").read_text())
ENTRIES = {e["id"]: e for e in CATALOG["entries"]}
PLATES = {e["id"]: e for e in MANIFEST["entries"] if e.get("kind") == "plate"}


def run_variant(entry_id, variant, tmp_path):
    rec = next(e for e in MANIFEST["entries"] if e["id"] == entry_id)
    code = (SHIP / rec["variants"][variant]["script"]).read_text()
    (tmp_path / rec["data_as"]).parent.mkdir(parents=True, exist_ok=True)
    (tmp_path / rec["data_as"]).write_bytes((SHIP / rec["data"]).read_bytes())
    return runtime.render(code, str(tmp_path), name=f"{entry_id}-{variant}.py")


@pytest.mark.parametrize("entry_id", list(ENTRIES))
def test_skill_variant_clean_and_matches_manifest(entry_id, tmp_path):
    r = run_variant(entry_id, "skill", tmp_path)
    assert r["counts"]["ERROR"] == 0 and r["counts"]["STYLE"] == 0, r["issues"]
    rec = next(e for e in MANIFEST["entries"] if e["id"] == entry_id)
    assert r["issues"] == rec["variants"]["skill"]["issues"]
    assert len(r["files"]["png"]) > 1000


@pytest.mark.parametrize("entry_id", [i for i, e in ENTRIES.items() if e.get("before")])
def test_before_variant_is_theme_isolated(entry_id, tmp_path):
    """Rendered right after the skill variant, 'before' must still look like defaults."""
    run_variant(entry_id, "skill", tmp_path)
    assert matplotlib.rcParams["axes.facecolor"] == "white"
    r = run_variant(entry_id, "before", tmp_path)
    msgs = " ".join(i["message"] for i in r["issues"])
    # Defaults leave spines or tick marks on (a heatmap has no spines, but has ticks).
    assert "visible spines" in msgs or "tick marks visible" in msgs
    # And the reset itself really restores matplotlib's defaults.
    runtime.reset_style()
    assert matplotlib.rcParams["axes.grid"] is False
    assert matplotlib.rcParams["axes.spines.top"] is True
    assert matplotlib.rcParams["font.family"] == ["sans-serif"]


@pytest.mark.parametrize("entry_id", list(ENTRIES))
def test_generated_script_is_template_plus_marked_substitutions(entry_id):
    e = ENTRIES[entry_id]
    block = build.extract_block(e["pattern_file"], e["block"])
    shipped = (SHIP / "py" / "charts" / f"{entry_id}.py").read_text()
    assert shipped.endswith(build.substitute(block, e.get("substitutions", []), entry_id))
    # Every line of the template survives unchanged unless it carries a '# demo:' marker.
    # (A multi-line substitution may keep its first line, so changed can be fewer.)
    shipped_lines = set(shipped.splitlines())
    changed = [ln for ln in block.splitlines() if ln not in shipped_lines]
    marked = [ln for ln in shipped.splitlines() if not ln.startswith("#") and "  # demo: " in ln]
    n_subs = sum(s["count"] for s in e.get("substitutions", []))
    assert len(marked) == n_subs and len(changed) <= n_subs
    olds = [s["old"] for s in e.get("substitutions", [])]
    assert all(any(o in ln for o in olds) for ln in changed), changed


PRESETS = [(e["id"], p["id"]) for e in MANIFEST["entries"] for p in e.get("presets", [])
           if e.get("kind") != "plate"]  # plate presets: test_plate_preset_* below


@pytest.mark.parametrize("entry_id,preset_id", PRESETS)
def test_preset_counts_match_manifest(entry_id, preset_id, tmp_path):
    """Every preset's edit, applied to the shipped skill script, gives the recorded counts."""
    from buildlib.entries import apply_edits

    rec = next(e for e in MANIFEST["entries"] if e["id"] == entry_id)
    pre = next(p for p in rec["presets"] if p["id"] == preset_id)
    cat = next(p for p in ENTRIES[entry_id]["presets"] if p["id"] == preset_id)
    code = apply_edits((SHIP / rec["variants"]["skill"]["script"]).read_text(), cat["edits"],
                       f"{entry_id}:{preset_id}")
    (tmp_path / rec["data_as"]).parent.mkdir(parents=True, exist_ok=True)
    (tmp_path / rec["data_as"]).write_bytes((SHIP / rec["data"]).read_bytes())
    r = runtime.render(code, str(tmp_path), name=f"{entry_id}-{preset_id}.py")
    assert r["counts"] == pre["counts"], r["issues"]


def test_substitution_count_mismatch_fails_the_build():
    e = ENTRIES["P1-femto"]
    block = build.extract_block(e["pattern_file"], e["block"])
    bad = [dict(e["substitutions"][0], count=2)]
    with pytest.raises(build.BuildError, match="matched 1x, catalog expects 2x"):
        build.substitute(block, bad, "P1-femto")
    with pytest.raises(build.BuildError, match="matched 0x"):
        build.substitute(block, [{"old": "NOT IN TEMPLATE", "new": "x", "count": 1, "note": "n"}], "x")


def test_shipped_checker_and_runtime_are_unchanged_copies():
    assert (SHIP / "py" / "check_figure.py").read_bytes() == (
        REPO / "skills" / "matplotlib" / "scripts" / "check_figure.py").read_bytes()
    assert (SHIP / "py" / "runtime.py").read_bytes() == (DEMO / "src" / "runtime.py").read_bytes()


def test_seaborn_bundle_matches_pinned_wheel():
    import hashlib
    import zipfile

    spec = CATALOG["seaborn_wheel"]
    whl = DEMO / ".cache" / spec["file"]
    assert hashlib.sha256(whl.read_bytes()).hexdigest() == spec["sha256"]
    bundle = json.loads((SHIP / MANIFEST["seaborn_bundle"]["path"]).read_text())
    with zipfile.ZipFile(whl) as z:
        assert bundle["files"] == {n: z.read(n).decode() for n in z.namelist()}
    assert bundle["wheel_sha256"] == spec["sha256"]


def test_manifest_hashes_match_shipped_files():
    import hashlib

    on_disk = {p.relative_to(SHIP).as_posix() for p in SHIP.rglob("*") if p.is_file()}
    assert on_disk - {"manifest.json"} == set(MANIFEST["files"])
    for rel, h in MANIFEST["files"].items():
        data = (SHIP / rel).read_bytes()
        if rel == "index.html":  # it carries the manifest's digest: hashed in its blank form
            digest = hashlib.sha256((SHIP / "manifest.json").read_bytes()).hexdigest()
            data = build.blank_page(data.decode(), digest).encode()
        assert hashlib.sha256(data).hexdigest() == h, rel


def test_manifest_pins_the_committed_skill():
    head = subprocess.run(["git", "-C", str(REPO), "log", "-1", "--format=%H", "--", "skills/"],
                          capture_output=True, text=True, check=True).stdout.strip()
    assert MANIFEST["skill_commit"] == head
    assert MANIFEST["native_versions"] == runtime.versions()


def test_build_check_is_byte_identical():
    r = subprocess.run([sys.executable, str(DEMO / "build.py"), "--out", str(DIST), "--check"],
                       capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr


# --------------------------------------------------------------------------- atlas plates

def test_every_atlas_plate_is_an_entry_and_plates_come_first():
    stems = sorted(p.stem for p in (REPO / "skills" / "matplotlib" / "atlas").glob("*.py"))
    assert sorted(PLATES) == stems
    kinds = [e.get("kind", "pattern") for e in MANIFEST["entries"]]
    assert kinds == sorted(kinds, key=lambda k: k != "plate")
    assert MANIFEST["playground"]["strip"][: len(PLATES)] == [e["id"] for e in MANIFEST["entries"]
                                                               if e.get("kind") == "plate"]


@pytest.mark.parametrize("slug", list(PLATES))
def test_plate_script_is_the_plate_file_byte_for_byte(slug):
    rec = PLATES[slug]
    assert rec["run_path"] == f"skills/matplotlib/atlas/{slug}.py"
    assert (SHIP / rec["variants"]["skill"]["script"]).read_bytes() == (REPO / rec["run_path"]).read_bytes()


@pytest.mark.parametrize("slug", list(PLATES))
def test_plate_data_files_are_the_repo_files(slug):
    rec = PLATES[slug]
    code = (REPO / rec["run_path"]).read_text()
    assert [f["repo_path"] for f in rec["data_files"]] == plates_mod.data_paths(code, rec["run_path"])
    for f in rec["data_files"]:
        assert (SHIP / f["url"]).read_bytes() == (REPO / f["repo_path"]).read_bytes(), f
    main = rec["data_files"][0] if rec["data_files"] else None
    assert rec["data"] == (main and main["url"]) and rec["data_as"] == (main and main["repo_path"])
    assert rec["needs"] == plates_mod.needs_of(code)


@pytest.fixture(scope="module")
def mirror(tmp_path_factory):
    """One repo mirror for every plate, built from the shipped files (fonts, data). Its
    path must stay the same for all plates: see buildlib.plates.mirror_root."""
    root = tmp_path_factory.mktemp("mirror") / "repo"
    for f in MANIFEST["plates"]["fonts"]["files"]:
        (root / f["repo_path"]).parent.mkdir(parents=True, exist_ok=True)
        (root / f["repo_path"]).write_bytes((SHIP / f["url"]).read_bytes())
    (root / "figures").mkdir()
    return root


_native = {}  # slug -> the plate's native render (as written), drawn once per session


def native_plate(slug, mirror):
    """The plate's native render from the shipped files, drawn once and kept: the
    manifest test and the picture test below both read it."""
    if slug not in _native:
        rec = PLATES[slug]
        _stage(rec, mirror)
        code = (SHIP / rec["variants"]["skill"]["script"]).read_text()
        _native[slug] = runtime.render_plate(code, str(mirror), rec["run_path"])
    return _native[slug]


@pytest.mark.parametrize("slug", list(PLATES))
def test_plate_renders_natively_as_the_manifest_says(slug, mirror):
    rec = PLATES[slug]
    code = (SHIP / rec["variants"]["skill"]["script"]).read_text()
    r = native_plate(slug, mirror)
    assert r["ok"], r.get("error")
    assert r["issues"] == rec["variants"]["skill"]["issues"]
    assert r["counts"]["ERROR"] == 0 and r["counts"]["STYLE"] == 0
    assert r["size_px"] == rec["png"]["size_px"]
    assert r["fonts"] == rec["fonts"]
    if "Source Sans" in code or "Source Serif" in code:
        assert any(f.startswith(("SourceSans", "SourceSerif")) for f in r["fonts"]), r["fonts"]
    # The script's own PNG: its size is the figure's inches times its own dpi, no crop.
    assert len(r["files"]["png"]) == rec["png"]["bytes"]


# The static picture (variants.skill.prerender), the thumbnail and the ground are made
# from the plate's native PNG (buildlib.plates.picture, thumb, ground_of), so the page
# does not change when the live draw replaces the picture. The rule, the same as G3's
# (tests/headless.mjs STATIC_*, which holds the picture to the Pyodide draw): the native
# PNG resized (LANCZOS) to the picture's size, then a mean absolute difference (0-255,
# all pixels and channels) of at most STATIC_MAX_MEAN and at most STATIC_MAX_OFF of the
# pixels with a channel off by more than STATIC_OFF. Lossy encoding moves almost every
# pixel a little (95 % of pixels differ at JPEG q86), so a pixel counts as differing only
# beyond STATIC_OFF. Measured Dec 23, 2026 (WebP q85, 1100 px): worst mean 2.62, worst
# share 0.50 % against the native PNG (2.63 and 0.84 % against Pyodide's); the skill's own
# jpgs (matplotlib 3.11.2: other line spacing, the titles' leading among it) against the
# same PNG: mean 3.61 to 8.62, share 2.14 % to 6.01 % (28 plates; unit-chart 8.62 and
# 5.63 %, spotlight-stack 8.09 and 6.01 %; calendar-tiles' is a pixel shorter), so a
# change of that size fails.
STATIC_OFF = 32
STATIC_MAX_MEAN = 3.5
STATIC_MAX_OFF = 0.015


def static_distance(picture, png):
    """(mean abs diff, share of pixels off by > STATIC_OFF) between a decoded picture and
    a PNG resized to its size."""
    import io

    import numpy as np
    from PIL import Image

    pic = Image.open(io.BytesIO(picture)).convert("RGB")
    ref = Image.open(io.BytesIO(png)).convert("RGB").resize(pic.size, Image.Resampling.LANCZOS)
    d = np.abs(np.asarray(pic, np.int16) - np.asarray(ref, np.int16))
    return float(d.mean()), float((d.max(axis=-1) > STATIC_OFF).mean())


@pytest.mark.parametrize("slug", list(PLATES))
def test_plate_picture_thumb_and_ground_are_the_native_png(slug, mirror):
    import io

    from PIL import Image

    rec = PLATES[slug]
    r = native_plate(slug, mirror)
    assert r["ok"], r.get("error")
    png = r["files"]["png"]
    W, H = Image.open(io.BytesIO(png)).size
    pic = (SHIP / rec["variants"]["skill"]["prerender"]).read_bytes()
    with Image.open(io.BytesIO(pic)) as im:
        w, h = im.size
        assert im.format == "WEBP"
    # Its size: the PNG at most PICTURE_W wide, never enlarged, the PNG's aspect.
    assert [w, h] == rec["variants"]["skill"]["size_px"]
    assert w == min(W, plates_mod.PICTURE_W) and h == round(H * w / W), (W, H, w, h)
    mean, off = static_distance(pic, png)
    assert mean <= STATIC_MAX_MEAN and off <= STATIC_MAX_OFF, (mean, off)
    # The thumbnail: the same PNG inside THUMB_BOX, its aspect within a pixel.
    with Image.open(SHIP / rec["thumb"]) as t:
        tw, th = t.size
    assert [tw, th] == rec["thumb_size"]
    assert tw <= plates_mod.THUMB_BOX[0] and th <= plates_mod.THUMB_BOX[1]
    assert abs(th - H * tw / W) <= 1 and (tw == plates_mod.THUMB_BOX[0] or th == plates_mod.THUMB_BOX[1])
    assert rec["ground"] == plates_mod.ground_of(png)


# adapt_line: the first line the "Adapt:" paragraph points at (plates.adapt_line), read
# off the plate files: a name in backticks, or a bare word in capitals, assigned at module
# level (the earliest of them), else the first assignment after the docstring that does
# not find the repo from __file__ (ROOT's parents[3] is a handle that only breaks a plate).
ADAPT = {
    "climate-poster": (27, "FIRST = 2015"),   # `FIRST`
    "bump": (26, "TOP = 15"),                 # `TOP` (26) before `EUROPE`, `AFRICA`
    "horizon": (31, "BAND = 3.0"),            # `BAND`
    "birth-wheel": (64, 'ratio = df.groupby(["month", "day"])["ratio"].mean()'),  # `ratio`, `NOTES`
    "daylight-carpet": (30, "LAT, LON = 49.28"),  # LAT (capitals) before `altitude`
    "unit-chart": (36, "PER_ROW, BAND_GAP, ROW"),  # PER_ROW, in capitals, no backticks
    "arc-histogram": (38, "BIN = 15"),  # BIN; `spoke` is a def, not an assignment
    "cycle-plot": (32, "SKY = LinearSegmentedColormap"),  # nothing named: the first constant, not ROOT
}


@pytest.mark.parametrize("slug", list(ADAPT))
def test_adapt_line_is_read_off_the_plate_file(slug):
    line, text = ADAPT[slug]
    code = (REPO / "skills/matplotlib/atlas" / f"{slug}.py").read_text()
    assert PLATES[slug]["adapt_line"] == line == plates_mod.adapt_line(code)
    assert code.splitlines()[line - 1].startswith(text)


def test_adapt_line_of_every_plate_and_the_rule():
    for slug, rec in PLATES.items():
        assert rec["adapt_line"] == plates_mod.adapt_line((REPO / rec["run_path"]).read_text()), slug
    code = ('"""Form: claim.\n\nAdapt: `B` first, then `A`; `f` is a def.\n"""\n'
            "import os\nfrom pathlib import Path\n\nX = 1\nA = 2\nB, C = 3, 4\ndef f():\n    A = 5\n")
    assert plates_mod.adapt_line(code) == 9  # A (line 9) before B (line 10), whatever the order named
    assert plates_mod.adapt_line(code.replace("`B` first, then `A`", "B and A")) == 8  # no backticks: X


def _stage(rec, mirror):
    for f in rec["data_files"]:
        (mirror / f["repo_path"]).parent.mkdir(parents=True, exist_ok=True)
        (mirror / f["repo_path"]).write_bytes((SHIP / f["url"]).read_bytes())


# The opening plate (catalog first_entry, chosen by test in the second review, item 8):
# landscape, so it fills a wide panel; redrawn as you type; no checker finding at rest, so
# the first screen's badge is "✓ clean" (cycle-plot, the opener before, shipped "1 warn").
def test_opening_plate_is_clean_at_rest(mirror):
    first = next(e for e in MANIFEST["entries"] if e["featured"])
    assert first["id"] == CATALOG["first_entry"] and first.get("kind") == "plate"
    assert first["live"] == "type"
    w, h = first["png"]["size_px"]
    assert w > h
    clean = {"ERROR": 0, "WARN": 0, "STYLE": 0}
    assert first["variants"]["skill"]["counts"] == clean
    r = native_plate(first["id"], mirror)
    assert r["ok"] and r["counts"] == clean, r.get("issues")
    assert first["clamp"], "the opener's first screen of constants is clamped"


# Scrub bounds (catalog plates.<slug>.clamp; buildlib.plates.clamp_of, scrub.js): each
# names a constant of the plate, on a line scrub.js can map; a scrub stops at the bounds,
# so the plate drawn at every bound has no finding beyond the plate's own.
def _set_constant(code, name, value):
    """The plate with NAME's literal set to value, printed with the literal's decimals,
    as a scrub would leave it."""
    import ast
    import re

    node = next(n for n in ast.parse(code).body if name in plates_mod._assigned(n))
    lines = code.split("\n")
    line = lines[node.lineno - 1]
    m = plates_mod.CLAMP_LINE.match(line)
    names = [n.strip() for n in m.group(1).split(",")]
    lit = list(re.finditer(plates_mod.NUM, m.group(2)))[names.index(name)]
    text = lit.group(0)
    dec = len(text.split(".")[1]) if "." in text else 0
    at = m.start(2) + lit.start()
    lines[node.lineno - 1] = line[:at] + f"{value:.{dec}f}" + line[at + len(text):]
    return "\n".join(lines)


CLAMPS = [(slug, name, end) for slug, rec in PLATES.items() for name in rec["clamp"]
          for end in (0, 1)]


def test_clamps_name_constants_of_the_plate():
    from buildlib import BuildError

    for slug, rec in PLATES.items():
        conf = (CATALOG.get("plates") or {}).get(slug) or {}
        code = (REPO / rec["run_path"]).read_text()
        assert rec["clamp"] == plates_mod.clamp_of(slug, code, conf), slug
        for name, (lo, hi) in rec["clamp"].items():
            assert name in code and lo < hi
    code = '"""d"""\nN = 5  # x\nA, B = (1, -2.5)\nC = f(3)\n'
    assert plates_mod.clamp_of("t", code, {"clamp": {"N": [1, 9], "B": [-3.0, 0.0]}}) == {
        "N": [1, 9], "B": [-3.0, 0.0]}
    for bad in ({"C": [1, 9]}, {"Z": [1, 9]}, {"N": [6, 9]}, {"N": [1.5, 9]}, {"N": [9, 1]}):
        with pytest.raises(BuildError):
            plates_mod.clamp_of("t", code, {"clamp": bad})
    assert _set_constant(code, "B", -3.0).split("\n")[2] == "A, B = (1, -3.0)"


@pytest.mark.parametrize("slug,name,end", CLAMPS)
def test_plate_at_each_clamp_bound_has_no_finding(slug, name, end, mirror):
    rec = PLATES[slug]
    _stage(rec, mirror)
    code = _set_constant((SHIP / rec["variants"]["skill"]["script"]).read_text(), name,
                         rec["clamp"][name][end])
    r = runtime.render_plate(code, str(mirror), rec["run_path"])
    assert r["ok"], r.get("error")
    assert r["counts"] == rec["variants"]["skill"]["counts"], r["issues"]


# Plate presets: the build renders every one natively (buildlib.plates.plate_presets);
# here the ones of plates that redraw live are drawn again from the shipped files and the
# catalog (the four "run" plates' presets cost about 2 minutes more and are left to the build).
PLATE_PRESETS = [(e["id"], p["id"]) for e in PLATES.values() for p in e["presets"]
                 if e["live"] != "run"]


@pytest.mark.parametrize("slug,preset_id", PLATE_PRESETS)
def test_plate_preset_counts_match_manifest(slug, preset_id, mirror):
    from buildlib.entries import apply_edits

    rec = PLATES[slug]
    pre = next(p for p in rec["presets"] if p["id"] == preset_id)
    cat = next(p for p in CATALOG["plates"][slug]["presets"] if p["id"] == preset_id)
    assert pre["edits"] == [{"old": x["old"], "new": x["new"]} for x in cat["edits"]]
    _stage(rec, mirror)
    code = apply_edits((SHIP / rec["variants"]["skill"]["script"]).read_text(), cat["edits"],
                       f"{slug}:{preset_id}")
    r = runtime.render_plate(code, str(mirror), rec["run_path"])
    assert r["ok"], r.get("error")
    assert r["counts"] == pre["counts"] and r["counts"]["ERROR"] == 0, r["issues"]


def test_plate_presets_follow_the_catalog():
    """Presets are optional (a new plate needs none); declared ones all reach the page."""
    for slug, conf in (CATALOG.get("plates") or {}).items():
        want = [p["id"] for p in conf.get("presets") or []]
        assert [p["id"] for p in PLATES[slug]["presets"]] == want, slug
        for p in PLATES[slug]["presets"]:
            assert 2 <= len(p["label"].split()) <= 4, p["label"]


# The proof control: runtime.proof_sheet builds the sheet of a kept figure with the
# skill's own proof.py; it must equal proof.py's sheet of the same figure, built directly.
@pytest.mark.parametrize("slug", ["climate-poster", "forest", "spark-table"])
def test_proof_sheet_is_proof_py_on_the_kept_figure(slug, mirror, tmp_path):
    import proof
    from PIL import Image, ImageChops

    rec = PLATES[slug]
    _stage(rec, mirror)
    code = (SHIP / rec["variants"]["skill"]["script"]).read_text()
    key = f"{slug}/skill"
    assert runtime.render_plate(code, str(mirror), rec["run_path"], keep=key)["ok"]
    runtime.reset_style()  # a later draw resets rcParams; the sheet must not change
    got = runtime.proof_sheet(key, str(tmp_path / "page.png"))
    assert got["ok"]
    fig, rc, bbox = runtime._kept[key]
    with matplotlib.rc_context(rc):
        proof.sheet(fig, tmp_path / "direct.png")
        assert got["numbers"] == proof.printed_numbers(fig)
        assert got["saved_mm"] == list(proof.saved_size(fig, bbox))
    a, b = Image.open(tmp_path / "page.png"), Image.open(tmp_path / "direct.png")
    assert a.size == b.size == tuple(got["size_px"])
    assert ImageChops.difference(a.convert("RGB"), b.convert("RGB")).getbbox() is None


def test_proof_sheet_of_a_pattern_and_without_a_figure(tmp_path):
    rec = next(e for e in MANIFEST["entries"] if e["id"] == "P1-femto")
    (tmp_path / rec["data_as"]).write_bytes((SHIP / rec["data"]).read_bytes())
    code = (SHIP / rec["variants"]["skill"]["script"]).read_text()
    r = runtime.render(code, str(tmp_path), name="P1-femto-skill.py", keep="P1-femto/skill")
    assert r["ok"]
    got = runtime.proof_sheet("P1-femto/skill", str(tmp_path / "sheet.png"))
    assert got["ok"] and got["numbers"] and got["size_px"][0] == 1500
    assert runtime.proof_sheet("nothing/skill")["ok"] is False


def test_plate_error_keeps_the_structured_error_path(mirror):
    rel = "skills/matplotlib/atlas/broken.py"
    r = runtime.render_plate("x = 1\ny = undefined_name\n", str(mirror), rel)
    assert r["ok"] is False and r["error"]["type"] == "NameError" and r["error"]["line"] == 2


def test_plate_pdf_save_is_skipped_and_png_is_the_scripts_own(mirror):
    rel = "skills/matplotlib/atlas/probe.py"
    code = (
        "from pathlib import Path\nimport matplotlib.pyplot as plt\n"
        "ROOT = Path(__file__).resolve().parents[3]\n"
        "fig = plt.figure(figsize=(3, 2), facecolor='#102030')\nfig.text(0.1, 0.5, 'hi')\n"
        "for ext in ('png', 'pdf'):\n    fig.savefig(ROOT / f'figures/probe.{ext}', dpi=100, facecolor='#102030')\n"
    )
    (mirror / "figures" / "probe.pdf").unlink(missing_ok=True)
    r = runtime.render_plate(code, str(mirror), rel)
    assert r["ok"] and r["size_px"] == [300, 200]
    assert not (mirror / "figures" / "probe.pdf").exists()
    assert r["files"]["png"] == (mirror / "figures" / "probe.png").read_bytes()


def test_free_look_drops_style_and_the_classic_dimgrey_rule_only():
    issues = [{"severity": "STYLE", "message": "fonts ['Source Sans 3'] — expected DejaVu Sans"},
              {"severity": "WARN", "message": "title is not dimgrey — titles and axis labels are color='dimgrey'"},
              {"severity": "WARN", "message": "text has contrast 1.2:1"},
              {"severity": "ERROR", "message": "x overlaps y"}]
    assert [i["severity"] for i in runtime.free_look(issues)] == ["WARN", "ERROR"]


def test_data_paths_reads_names_and_fstrings():
    winter = (REPO / "skills/matplotlib/atlas/winter-sky.py").read_text()
    assert plates_mod.data_paths(winter, "skills/matplotlib/atlas/winter-sky.py") == [
        "data/raw/atlas/winter-sky.csv", "data/raw/atlas/winter-sky-lines.csv",
        "data/raw/atlas/winter-sky-milkyway.npz"]
    code = 'ROOT = Path(__file__).resolve().parents[3]\nfor n in ("femto", "ims"):\n' \
           '    pd.read_csv(ROOT / f"data/raw/weibull/{n}_results_summary_all.csv.gz")\n'
    assert plates_mod.data_paths(code, "skills/matplotlib/atlas/x.py") == [
        "data/raw/weibull/femto_results_summary_all.csv.gz",
        "data/raw/weibull/ims_results_summary_all.csv.gz"]


def test_palettes_are_the_named_maps_of_the_colour_section():
    from buildlib.playground import palettes

    assert [p["name"] for p in MANIFEST["playground"]["palettes"]] == ["Blues_d", "rocket", "RdBu_r", "inferno"]
    assert palettes() == MANIFEST["playground"]["palettes"]


# The service worker's root of trust (sw.js header): index.html carries the sha256 of
# manifest.json's bytes; sw.js believes a manifest only when it hashes to that digest, and
# a page only when it carries it and its blank form (the digest emptied) is the manifest's
# files["index.html"]. The pins are the catalog's.
def test_files_digest_in_the_page_vouches_for_the_manifest():
    import hashlib
    import re

    page = (SHIP / "index.html").read_text()
    metas = re.findall(r'<meta name="files-digest" content="([0-9a-f]*)">', page)
    assert len(metas) == 1 and len(metas[0]) == 64, metas
    digest = metas[0]
    assert hashlib.sha256((SHIP / "manifest.json").read_bytes()).hexdigest() == digest
    assert MANIFEST["pyodide_files"] == CATALOG["pyodide_files"]
    blank = build.blank_page(page, digest)
    assert blank.count('<meta name="files-digest" content="">') == 1
    assert hashlib.sha256(blank.encode()).hexdigest() == MANIFEST["files"]["index.html"]
    # Every shipped file is in the table, with its own hash (index.html: its blank form).
    shipped = {p.relative_to(SHIP).as_posix() for p in SHIP.rglob("*") if p.is_file()} - {"manifest.json"}
    assert shipped == set(MANIFEST["files"])
    for rel in shipped - {"index.html"}:
        assert hashlib.sha256((SHIP / rel).read_bytes()).hexdigest() == MANIFEST["files"][rel], rel


# Pre-publish sweep (docs/specs/2026-12-22-playground-v3/README.md, item 4): the Everyday
# titles and subtitles read as sentences. Each fix is the catalog's (an adapter or an
# exact-count substitution); the skill's templates are unchanged.
SWEEP_TEXTS = {
    "P2-mpg": ("8 cylinders averages", r"\d\.0 averages"),
    "P3-dow": ("Record: 911 (1965)", r"Record: \+"),
    "P3-co2": ("Record: 411.5 ppm (2019)", r"Record: \+"),
    "P4-diamonds": ("Colour I median is", r"(?<!Colour )\bI median"),
    "P5-diamonds": ("Colour I has the highest average", r"best average"),
    "P5-health": ("has the highest average", r"best average"),
    "P7-diamonds": ("related to length_mm", r"related to x "),
    "P12-fmri": ("(at 6 s)", r"\(x = "),
}


@pytest.mark.parametrize("entry_id", list(SWEEP_TEXTS))
def test_everyday_subtitles_read_as_sentences(entry_id, tmp_path):
    from matplotlib.text import Text
    rec = next(e for e in MANIFEST["entries"] if e["id"] == entry_id)
    code = (SHIP / rec["variants"]["skill"]["script"]).read_text()
    (tmp_path / rec["data_as"]).parent.mkdir(parents=True, exist_ok=True)
    (tmp_path / rec["data_as"]).write_bytes((SHIP / rec["data"]).read_bytes())
    fig, _, _ = runtime.run_script(code, str(tmp_path), name=f"{entry_id}.py")
    texts = [" ".join(t.get_text().split()) for t in fig.findobj(Text) if t.get_visible()]
    matplotlib.pyplot.close("all")
    want, never = SWEEP_TEXTS[entry_id]
    import re
    assert any(want in t for t in texts), texts
    assert not any(re.search(never, t) for t in texts), texts


def test_boundary_is_off_the_playground():
    # P6's class legend is re-added with ax.add_artist, which clips it to the axes, so a
    # tight save cuts it (the skill's template; a note for its owner in the spec).
    p6 = [e for e in CATALOG["entries"] if e["pattern_file"].startswith("P6-")]
    assert p6 and all(e.get("playground") is False for e in p6)
    assert "P6-decision-boundary" not in MANIFEST["playground"]["strip"]
