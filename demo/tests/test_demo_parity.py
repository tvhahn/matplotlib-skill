"""G2: native parity under Pyodide's pinned package versions.

    uv run --no-project --python 3.14 --with pytest --with matplotlib==3.10.8 \
        --with pandas==3.0.2 --with numpy==2.4.6 --with seaborn==0.13.2 --with pyyaml \
        pytest demo/tests -q -W error::FutureWarning
"""

import json
import subprocess
import sys
from pathlib import Path

import matplotlib
import pytest
import yaml

DEMO = Path(__file__).resolve().parent.parent
REPO = DEMO.parent
SHIP = DEMO / "dist" / "matplotlib-demo"
sys.path[:0] = [str(REPO / "skills" / "matplotlib" / "scripts"), str(DEMO / "src"), str(DEMO)]

import build  # noqa: E402
import runtime  # noqa: E402

CATALOG = yaml.safe_load((DEMO / "catalog.yaml").read_text())
DATASETS = {d["name"]: d for d in yaml.safe_load((REPO / "data" / "datasets.yaml").read_text())}
MANIFEST = json.loads((SHIP / "manifest.json").read_text())
ENTRIES = {e["id"]: e for e in CATALOG["entries"]}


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


PRESETS = [(e["id"], p["id"]) for e in MANIFEST["entries"] for p in e.get("presets", [])]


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


@pytest.mark.parametrize("n", [s["n"] for s in MANIFEST["steps"]["steps"]])
def test_step_script_matches_manifest(n, tmp_path):
    """Each step of the ladder renders with the checker messages the page shows."""
    step = MANIFEST["steps"]["steps"][n]
    rec = next(e for e in MANIFEST["entries"] if e["id"] == MANIFEST["steps"]["entry"])
    (tmp_path / rec["data_as"]).write_bytes((SHIP / rec["data"]).read_bytes())
    r = runtime.render((SHIP / step["script"]).read_text(), str(tmp_path), name=f"step-{n}.py")
    assert r["issues"] == step["issues"]
    assert r["counts"] == step["counts"]


def test_last_step_is_the_shipped_skill_script():
    steps = MANIFEST["steps"]
    rec = next(e for e in MANIFEST["entries"] if e["id"] == steps["entry"])
    assert (SHIP / steps["steps"][-1]["script"]).read_bytes() == (
        SHIP / rec["variants"]["skill"]["script"]).read_bytes()


@pytest.mark.parametrize("case", [f"{c['entry']}:{c['preset']}" for c in MANIFEST["critic"]])
def test_checker_case_messages_are_real(case, tmp_path):
    """The checker section quotes what check_figure.py says about the edited script."""
    from buildlib.entries import apply_edits

    c = next(x for x in MANIFEST["critic"] if f"{x['entry']}:{x['preset']}" == case)
    rec = next(e for e in MANIFEST["entries"] if e["id"] == c["entry"])
    cat = next(p for p in ENTRIES[c["entry"]]["presets"] if p["id"] == c["preset"])
    code = apply_edits((SHIP / rec["variants"]["skill"]["script"]).read_text(), cat["edits"], case)
    (tmp_path / rec["data_as"]).write_bytes((SHIP / rec["data"]).read_bytes())
    r = runtime.render(code, str(tmp_path), name=f"{case}.py")
    assert c["issues"] and r["issues"] == c["issues"]
    import html

    shown = html.unescape((SHIP / "index.html").read_text())
    for i in c["issues"]:
        assert i["message"] in shown, i["message"]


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
        assert hashlib.sha256((SHIP / rel).read_bytes()).hexdigest() == h, rel


def test_manifest_pins_the_committed_skill():
    head = subprocess.run(["git", "-C", str(REPO), "log", "-1", "--format=%H", "--", "skills/"],
                          capture_output=True, text=True, check=True).stdout.strip()
    assert MANIFEST["skill_commit"] == head
    assert MANIFEST["native_versions"] == runtime.versions()


def test_build_check_is_byte_identical():
    r = subprocess.run([sys.executable, str(DEMO / "build.py"), "--check"],
                       capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
