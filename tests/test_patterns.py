"""Execute every pattern template against real data and lint the figure.

Each ```python block in skills/matplotlib/patterns/*.md is code the model copies,
so it must run and produce a figure free of overlaps and style drift. Blocks use
generic names ("data.csv", df with category/value columns); fixtures supply
those from data/raw/. A pattern's fixture lives in
tests/pattern_fixtures/<stem>.py, which defines setup(idx, tmp, RAW) -> dict of
globals; P1-P9 still use the built-in fixtures in setup_data().

    uv run --no-project --with pytest --with matplotlib --with seaborn --with pandas \
        --with numpy --with pyyaml pytest tests/test_patterns.py -q

Rendered PNGs are written to logs/pattern-renders/ for eyeballing.
"""

import importlib.util
import os
import re
import shutil
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import pytest  # noqa: E402
import seaborn as sns  # noqa: E402

REPO = Path(__file__).resolve().parent.parent
SKILL = Path(os.environ.get("MPL_SKILL_DIR", REPO / "skills" / "matplotlib"))
RAW = REPO / "data" / "raw"
RENDERS = REPO / "logs" / "pattern-renders"
sys.path.insert(0, str(REPO / "skills" / "matplotlib" / "scripts"))
import check_figure  # noqa: E402

BLOCK_RE = re.compile(r"```python\n(.*?)```", re.DOTALL)
PATTERN_RE = re.compile(r"P(\d+)-")
FIXTURES = Path(__file__).resolve().parent / "pattern_fixtures"


def blocks():
    for md in sorted((SKILL / "patterns").glob("*.md")):
        for i, code in enumerate(BLOCK_RE.findall(md.read_text())):
            yield pytest.param(md.stem, i, code, id=f"{md.stem}-{i}")


def pattern_number(stem):
    """Return the pattern number of a file stem ("P10-slope" -> 10), else None."""
    m = PATTERN_RE.match(stem)
    return int(m.group(1)) if m else None


def load_fixture_module(stem):
    """Load tests/pattern_fixtures/<stem>.py by path, or return None if absent."""
    path = FIXTURES / f"{stem}.py"
    if not path.exists():
        return None
    name = "pattern_fixture_" + re.sub(r"\W", "_", stem)
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def setup_data(stem, idx, tmp):
    """Write the files a template reads and return extra globals it expects.

    A fixture module at tests/pattern_fixtures/<stem>.py takes precedence: its
    ``setup(idx, tmp, RAW)`` writes into ``tmp`` and returns a dict of globals.
    Otherwise the built-in fixtures below are chosen by exact pattern number, so
    P10-P13 never fall into the P1 branch.
    """
    module = load_fixture_module(stem)
    if module is not None:
        return module.setup(idx, tmp, RAW) or {}
    g = {}
    n = pattern_number(stem)
    if n == 1:
        d = pd.read_csv(RAW / "public/car_crashes.csv").nlargest(10, "total")
        g["df"] = d.rename(columns={"abbrev": "category", "total": "value"})[
            ["category", "value"]
        ]
    elif n == 2:
        d = pd.read_csv(RAW / "public/diamonds.csv")
        g["raw"] = d.rename(columns={"clarity": "category", "carat": "value"})
    elif n == 3:
        shutil.copy(RAW / "precomputed/p3/co2_concentration.csv", tmp / "data.csv")
    elif n == 4:
        d = pd.read_csv(RAW / "public/diamonds.csv")
        d.rename(columns={"price": "value", "color": "category"}).to_csv(
            tmp / "data.csv", index=False
        )
    elif n == 5:
        shutil.copy(RAW / "precomputed/p5/healthexp.csv", tmp / "data.csv")
    elif n == 6:
        shutil.copy(RAW / "precomputed/p6/penguins.npz", tmp / "data.npz")
    elif n == 7 and idx == 0:
        shutil.copy(RAW / "precomputed/p7/diamonds.csv", tmp / "data.csv")
    elif n == 7:
        rng = np.random.default_rng(0)
        g.update(
            time_axis=np.linspace(0, 30, 120),
            freq_axis=np.linspace(0, 5000, 80),
            bins=np.arange(20),
            data=rng.gamma(2, 1, (80, 120)),
            binned_data=rng.gamma(2, 1, (20, 120)),
        )
    elif n == 8:
        d = pd.read_csv(RAW / "public/fmri.csv")
        s = d.groupby("timepoint")["signal"].mean()
        g.update(
            all_values=s.values,
            x_data=s.index.values,
            y_data=s.values,
            x_last=s.index[-1],
            y_last=s.values[-1],
        )
        d.rename(columns={"region": "group", "timepoint": "x", "signal": "y"}).to_csv(
            tmp / "data.csv", index=False
        )
    elif n == 9:
        (tmp / "data/raw/precomputed/p9").mkdir(parents=True)
        shutil.copy(
            RAW / "precomputed/p9/penguins.npz",
            tmp / "data/raw/precomputed/p9/dataset.npz",
        )
    return g


@pytest.mark.parametrize("stem,idx,code", list(blocks()))
def test_template_runs_clean(stem, idx, code, tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    plt.close("all")
    ns = {"plt": plt, "sns": sns, "np": np, "pd": pd, "Path": Path}
    ns.update(setup_data(stem, idx, tmp_path))
    exec(compile(code, f"{stem}[{idx}]", "exec"), ns)

    fig = plt.gcf()
    report = check_figure.inspect(fig)
    RENDERS.mkdir(parents=True, exist_ok=True)
    fig.savefig(RENDERS / f"{stem}-{idx}.png", dpi=110, bbox_inches="tight")
    problems = [
        i["message"] for i in report["issues"] if i["severity"] in ("ERROR", "STYLE")
    ]
    assert not problems, "\n".join(problems)


def test_fixture_dispatch_is_exact(tmp_path):
    """A P10-numbered stem must not fall into P1's fixture (old startswith bug)."""
    assert pattern_number("P10-no-such-fixture") == 10
    assert pattern_number("P1-horizontal-bar") == 1
    assert pattern_number("other-charts") is None
    assert "df" in setup_data("P1-no-such-fixture", 0, tmp_path)
    assert "df" not in setup_data("P10-no-such-fixture", 0, tmp_path)
    assert not any(tmp_path.iterdir())


def test_skill_frontmatter():
    """name/description must parse as YAML and satisfy the Agent Skills limits."""
    import yaml

    text = (SKILL / "SKILL.md").read_text()
    front = yaml.safe_load(text.split("---")[1])
    assert re.fullmatch(r"[a-z0-9-]{1,64}", front["name"])
    desc = front["description"]
    assert 50 < len(desc) <= 1024 and "<" not in desc
    assert "Use when" in desc  # says when to trigger, not just what it does
