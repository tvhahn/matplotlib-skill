# Contributing

Thanks for your interest in improving the matplotlib skill.

## Quick Start

```bash
git clone https://github.com/tvhahn/matplotlib-skill.git
cd matplotlib-skill
uv sync
```

Skill files live in `skills/matplotlib/` (also available via symlink at `.claude/skills/matplotlib/`):
- `SKILL.md` -- persona, workflow, code generation rules
- `style-reference.md` -- the house look, the classic look, colour, print sizes
- `atlas/` -- finished figures on real data: one script and one picture each, plus an index
- `patterns/P1-horizontal-bar.md` through `patterns/P13-confusion-calibration.md` -- one file per chart type, plus `patterns/other-charts.md` for short templates
- `scripts/check_figure.py` -- the figure checker
- `scripts/proof.py` -- what the skill runs on every chart: checker, list of printed numbers, proof sheet

## Adding an Atlas Plate

1. Read `docs/specs/2026-12-21-skill-v3/atlas-brief.md`; it holds the docstring format, the rules for data and claims, and the quality bar
2. Add `skills/matplotlib/atlas/<slug>.py`, its data (`data/raw/atlas/<slug>.csv`) and `data/raw/atlas/<slug>.source.md` (source, licence, how each printed number was checked)
3. Run `uv run scripts/build_atlas.py --only <slug>`; it renders the picture and rebuilds `index.jpg` and `index.md`
4. Run `tests/test_atlas.py`

To remove a plate and its data: `uv run scripts/build_atlas.py --drop <slug>`.

## Modifying a Pattern

1. Edit the pattern file in `skills/matplotlib/patterns/`
2. Run a clean-room test: `scripts/chart-test-container.sh --quick`
3. Create a gallery entry in `docs/gallery/NN-name/` following `docs/gallery/TEMPLATE.md`
4. Include before/after PNGs in your PR

## Adding a New Pattern

1. Create `patterns/P{N}-{name}.md` following the structure of existing patterns: one ```` ```python ```` block per variant that reads generic names (`data.csv` with generic columns such as `category, value`), each followed by its **Signature** (2-4 fixed items) and **Guidance**
2. Add a fixture module `tests/pattern_fixtures/P{N}-{name}.py` that defines `setup(idx, tmp, RAW)`: for block `idx`, write the files the block reads into `tmp` (the working directory during the test) from `RAW` (`data/raw/`), and return a dict of any extra globals the block expects (or `{}`)
3. Register each dataset the fixture uses in `data/datasets.yaml`: add `N` to an existing entry's `patterns:` list, or add a new entry with file, source, licence, rows and description (new data goes in `data/raw/`; derived files come from `scripts/generate_precomputed.py`)
4. Run the pytest command under Testing; every block must give 0 ERROR and 0 STYLE. Then wrap each block as a standalone script (imports, the block, a `savefig(..., dpi=150, bbox_inches="tight")`) and run `uv run skills/matplotlib/scripts/check_figure.py <script>.py`; resolve every WARN too
5. Add a row to the pattern table in `SKILL.md` (and the chart name to its `description`, which must stay within 1,024 characters), and a row to the pattern table in `README.md`
6. Add a prompt pool to `scripts/chart-test-container.sh` (and to `ALL_POOLS`) and benchmark prompts with ground-truth checks to `scripts/benchmark_prompts.yaml`
7. Run a clean-room test: `scripts/chart-test-container.sh`

## Style Invariants

Inside the pattern templates (the classic look) these are immutable and must not change:

```python
sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")
sns.despine(left=True, bottom=True)
```

If you believe these should change, open an issue to discuss first.

## Testing

```bash
# Pattern templates and checker rules (fast, no Claude calls)
uv run --no-project --with pytest --with matplotlib --with seaborn --with pandas --with numpy --with scipy --with pyyaml --with pillow \
    pytest tests/ -q

# Docker clean room
scripts/chart-test-container.sh --quick            # 5 prompts, random from pools
scripts/chart-test-container.sh                    # all 13 prompts, random from pools
scripts/chart-test-container.sh --fixed            # all 13 prompts, original defaults

# Static analysis (fast, no Docker)
uv run scripts/evaluate_skill.py --check-renders
```

## Pull Requests

- One logical change per PR
- Include before/after PNGs for any visual change
- Run `scripts/chart-test-container.sh --quick` before submitting
- Keep commit messages concise and descriptive

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE).
