# matplotlib-skill

## Project Purpose

This repo is the **source of truth** for Tim's `matplotlib` Claude Code skill AND a gallery documenting its evolution for a blog article about iteratively building a Claude Code skill.

The skill makes static matplotlib/seaborn figures, from a quick bar chart to a poster or a journal figure. Version 3 (`docs/specs/2026-12-21-skill-v3/`) gives the model judgement and examples instead of a fixed look: an atlas of finished figures to choose a form from, a house look (Source Sans, dark ink, quiet greys), and a proof sheet to check the result. Tim's original look (whitegrid, DejaVu Sans, dimgrey, despined) is kept as the **classic** look, in the patterns and on request.

## Blog Article

This repo doubles as evidence for a blog article. See `docs/blog/building-a-claude-code-skill.md` for the blog post draft.

### Key Paths

- `skills/matplotlib/atlas/` — 27 plates: one self-contained script and one `.jpg` each, plus `index.jpg` and `index.md`, all built by `scripts/build_atlas.py`. Data in `data/raw/atlas/`; `<slug>.source.md` there holds source, licence and how each number was checked. The brief for a new plate is `docs/specs/2026-12-21-skill-v3/atlas-brief.md`
- `skills/matplotlib/` — SKILL.md, style-reference.md, patterns/P1–P13 + other-charts.md, fonts/ (SIL OFL), scripts/check_figure.py (linter) and scripts/proof.py (lint, facts and proof sheet in one call) (canonical; `.claude/skills/matplotlib` is a symlink)
- `data/` — datasets.yaml manifest, raw/ datasets
- `scripts/` — benchmark.py (+ benchmark_prompts.yaml for everyday asks, benchmark_prompts_ambitious.yaml for open and showpiece ones, judge_rubric.md), judge_pairs.py (blind A/B judging of two runs), audit_numbers.py (fact check of printed numbers), build_atlas.py, chart-test-container.sh, evaluate_skill.py
- `tests/test_patterns.py` — executes every pattern template on real data and lints the figure; per-pattern fixtures in `tests/pattern_fixtures/<stem>.py`
- `tests/test_check_figure.py` — synthetic trigger/pass figures for the checker's colour, axis and page-text rules (C1–C7)
- `tests/test_atlas.py` — every plate runs, has its docstring fields, picture and source note, and has no checker ERROR
- `docs/gallery/` — key iteration snapshots (00-original-inspiration, 50-template-improvements-v2, 51-next-patterns, TEMPLATE.md)
- `gallery-archive/` — all 51 iteration entries (local-only, git-excluded via `.git/info/exclude`)

## Skill Discovery

- **In-repo:** Claude Code finds `skills/matplotlib/SKILL.md` (also via symlink at `.claude/skills/matplotlib/SKILL.md`)
- **Global:** Two-hop symlink from `~/.claude/skills/` → `~/dotfiles/` → this repo (edits propagate instantly)
- **Rule:** Never edit skill files in dotfiles or `~/.claude/skills/` directly

## Gallery Workflow

Each `gallery-archive/NN-name/` folder captures the skill's output at a specific iteration point. To create a new gallery entry:

1. Make skill changes in `skills/matplotlib/`
2. Run `scripts/chart-test-container.sh --quick` (or full run without `--quick`) to generate charts in a clean room
3. Create `gallery-archive/NN-name/` folder (next sequential number)
4. Copy relevant PNGs from `logs/clean-room/latest/` into the gallery folder
5. Write `README.md` following `docs/gallery/TEMPLATE.md`
6. No commit needed — `gallery-archive/` is git-excluded

**Note:** `gallery-archive/` is excluded from git via `.git/info/exclude` (local-only, not shared on clone). It contains all 51 development iterations. Only the folders under `docs/gallery/` are tracked in git (00-original-inspiration, 01-final-improvement, comparisons, 51-next-patterns; referenced by the blog post and README).

## Style Rules

The default look is the house look in `skills/matplotlib/style-reference.md`. It is a starting point, not a uniform: a showpiece takes its ground, palette and type from its subject. What does not bend: the title is a claim that survives an attack, printed numbers are checked, bars start at zero, colour survives greyscale.

The classic look below applies to the pattern templates (and to `check_figure.py`'s STYLE findings, `proof.py --look classic`):

- `sns.set_theme(font_scale=1.0, style="whitegrid", font="DejaVu Sans")` -- identical in every pattern
- `sns.despine(left=True, bottom=True)` -- all spines removed
- Legends: `frameon=True, facecolor="white", framealpha=0.8, edgecolor="lightgrey"`
- Annotations: `color="dimgrey"`
- Standard output: 150 DPI, PDF+PNG dual save
- Publication output (on explicit request): 300 DPI, PDF+PNG dual save
- Exploratory output: 150 DPI, PNG-only

## Verification

```bash
# Primary (no Docker): multi-model benchmark in isolated clean rooms outside the repo
uv run scripts/benchmark.py --label v2                          # 12 prompts × Sonnet/Opus/Haiku
uv run scripts/benchmark.py --label quick --models claude-sonnet-5-5 --only p1-titanic,x-stocks-line
uv run scripts/benchmark.py --label noskill --no-skill --models claude-sonnet-5-5
uv run scripts/benchmark.py --label amb --models claude-opus-5-6 --prompts scripts/benchmark_prompts_ambitious.yaml
uv run scripts/benchmark.py --recheck logs/bench/v2             # re-score with current checker
uv run scripts/judge_pairs.py logs/bench/amb logs/bench/noskill # blind A/B, two judge models, sides swapped
uv run scripts/benchmark.py --label var --models claude-opus-5-6 --prompts scripts/benchmark_prompts_ambitious.yaml --only s-climate --repeat 8
uv run scripts/audit_numbers.py logs/bench/amb                  # recompute every number printed on the charts
# benchmark_prompts_fresh.yaml and _fresh2.yaml: 28 requests kept for testing; do not tune the skill on them
# a model name with a slash runs through OpenRouter inside Docker and costs money

# Pattern templates and checker rules must run clean (fast, no Claude calls)
uv run --no-project --with pytest --with matplotlib --with seaborn --with pandas --with numpy --with scipy --with pyyaml --with pillow \
    pytest tests/ -q

# Atlas: re-render plates and the index (run it last: the tests render with another matplotlib version)
uv run scripts/build_atlas.py                       # all; --only slug,slug; --drop slug,slug removes a plate

# Lint any chart script (also what the skill runs in its workflow)
uv run skills/matplotlib/scripts/check_figure.py path/to/chart.py

# Docker clean room (original harness)
scripts/chart-test-container.sh                    # all 13 prompts, random from pools
scripts/chart-test-container.sh --quick            # 5 prompts, random from pools
scripts/chart-test-container.sh --fixed            # all 13 prompts, original defaults
scripts/chart-test-container.sh --quick --fixed    # 5 prompts, original defaults
scripts/chart-test-container.sh --full-archive     # keep data/ in workspace archives

# Static analysis (fast, no Docker)
uv run scripts/evaluate_skill.py --check-renders

```

Quick consistency checks:

```bash
# All sns.set_theme calls should be identical
grep 'sns.set_theme' skills/matplotlib/patterns/*.md

# All patterns should use dpi=150
grep 'dpi=' skills/matplotlib/patterns/*.md
```

## Autonomous Commands

| Command | When to use | Key behavior |
|---------|------------|--------------|
| `/iterate-skill` | "What should I improve?" | Single eval→improve→gallery cycle |
| `/variation-analysis PN` | "Does this pattern pass quality checks?" | 3 parallel clean rooms per round, dataset variety |
| `/variation-analysis-single PN` | Single-dataset quality check | All runs use same prompt |
| `/variation-analysis-all [P1,P3,P5]` | Sweep multiple patterns | Per-pattern subagent isolation |
| `/autoresearch <tag>` | Fully autonomous loop | Branch `autoresearch/<tag>`, keep/revert per experiment |

**Guardrails:** max 5 rounds, no pattern deletions, `sns.set_theme` and `sns.despine` immutable inside the patterns. These commands were written for the pattern-only skill and tune the classic look.

**Autoresearch scoring (v2):** compliance (0/1 gate), visual (10-check tiered rubric with worst-of-3 floor), refinement (5-check graded 0–3), adaptiveness (5-check graded 0–3). Composite = compliance × (0.50 × visual + 0.25 × refinement + 0.25 × adaptiveness) × signature_penalty (quadratic). Evaluation delegated to Agent subagents for context efficiency. See `docs/specs/autoresearch-v2/` for full spec and `.claude/commands/autoresearch.md` for implementation.

**Circuit breakers:** 10 consecutive discards → next pattern; Docker failure → halt; pattern above 0.90 → skip (diminishing returns); all above threshold → patrol mode.

## Plan Verification — MANDATORY

**When implementing a plan that includes a "Verification" section, you MUST execute every verification step before considering the work complete.** This is non-negotiable. Do not skip verification because the code "looks right" or because you "just wrote it." Run the commands, check the output, and confirm each expected result. If a verification step fails, fix the issue and re-verify. Unverified work is unfinished work.

## Future Work

`patterns/other-charts.md` covers line, scatter, histogram, grouped bar, scatter with fit line and dot-and-interval with short templates, plus a table of requests to redirect (pie, dual axes, box, 3D, radar). The earlier wishlist is done: stacked/100% bar (P11), `fill_between` band and stacked area (P12) and slope chart (P10) shipped with P13 (confusion matrix, calibration) in `docs/specs/2026-12-10-skill-next-patterns/`. Ridgeline is in the atlas. Waterfall (contributions to a total) is the next candidate for a full pattern. The patterns still carry the classic look; restyling them to the house look is open.

Benchmark leakage: some atlas plates use the same datasets as the benchmark prompts. To test the skill itself, copy it, remove those plates with `build_atlas.py --drop`, and pass the copy with `--skill-dir`.

Benchmark isolation note: Claude Code discovers skills in ancestor directories, so clean rooms
must live outside this repo (benchmark.py uses /tmp/matplotlib-skill-bench).

## Reference

- @skills/matplotlib/SKILL.md — full skill workflow and persona
- @skills/matplotlib/style-reference.md — complete style specification
- @docs/gallery/TEMPLATE.md — gallery entry template
- @data/datasets.yaml — dataset manifest
- @docs/blog/building-a-claude-code-skill.md — blog post draft
