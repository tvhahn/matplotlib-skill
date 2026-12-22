"""Each atlas plate runs, lints without an ERROR, and describes itself.

    uv run --no-project --with pytest --with matplotlib --with seaborn --with pandas \
        --with numpy --with scipy --with pyyaml --with pillow pytest tests/test_atlas.py -q
"""

import ast
import json
import subprocess
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
ATLAS = REPO / "skills" / "matplotlib" / "atlas"
CHECKER = REPO / "skills" / "matplotlib" / "scripts" / "check_figure.py"
PLATES = sorted(ATLAS.glob("*.py"))
FIELDS = ("Use when:", "Avoid when:", "Technique:", "Adapt:")


@pytest.mark.parametrize("path", PLATES, ids=lambda p: p.stem)
def test_plate_runs_and_lints(path):
    proc = subprocess.run(
        [sys.executable, str(CHECKER), "--json", str(path)],
        cwd=REPO,
        capture_output=True,
        text=True,
    )
    report = json.loads(proc.stdout[proc.stdout.index("{") :])
    assert report["run_error"] is None
    assert report["figures"], "no figure was saved"
    errors = [i["message"] for i in report["issues"] if i["severity"] == "ERROR"]
    assert not errors, errors


@pytest.mark.parametrize("path", PLATES, ids=lambda p: p.stem)
def test_plate_describes_itself(path):
    doc = ast.get_docstring(ast.parse(path.read_text())) or ""
    missing = [f for f in FIELDS if f not in doc]
    assert not missing, f"docstring lacks {missing}"
    assert (ATLAS / f"{path.stem}.jpg").exists(), "run scripts/build_atlas.py"
    assert f"`{path.name}`" in (ATLAS / "index.md").read_text()


def test_every_dataset_names_its_source():
    data = REPO / "data" / "raw" / "atlas"
    notes = {f.name.removesuffix(".source.md") for f in data.glob("*.source.md")}
    for f in data.glob("*"):
        if f.suffix in {".csv", ".npz", ".json"}:  # quake-globe-land: quake-globe
            assert any(f.stem == n or f.stem.startswith(f"{n}-") for n in notes), f.name
