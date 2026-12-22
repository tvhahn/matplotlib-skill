# Skill v3: atlas, house look, proof sheet

Built overnight on 2026-12-21, on branch `skill/v3`, cut from `skill/next-patterns`. Status: waiting for Tim's keep or drop on each part.

## Why

The skill was a set of rules plus nine, then thirteen, templates. On everyday charts it still helped the current top model a little. On open requests ("what's the story in this file?", "make a poster") the same model drew better charts without it. The rules held it to grey text, a white grid, DejaVu Sans and the nearest template. Results are in [`docs/benchmarks/2026-12-skill-v3/`](../../benchmarks/2026-12-skill-v3/README.md).

## What changed

| Part | Where | To undo it alone |
|---|---|---|
| Skill text and the house look | `SKILL.md`, `style-reference.md`, one commit | revert that commit |
| Atlas of 27 plates | `skills/matplotlib/atlas/`, `data/raw/atlas/`, one commit per plate | `uv run scripts/build_atlas.py --drop slug,slug` |
| Proof sheet and fact list | `skills/matplotlib/scripts/proof.py` | revert; the checker still works alone |
| Checker judges text against its real background, and rule C7 | `check_figure.py` | revert |
| Fonts (Source Sans 3, Source Serif 4) | `skills/matplotlib/fonts/` | the look falls back to DejaVu Sans |
| Ambitious prompts and blind judge | `scripts/benchmark_prompts_ambitious.yaml`, `scripts/judge_pairs.py` | revert |

## Decisions

- **Show, then tell.** A model that reads images and code learns more from a finished figure and its script than from a rule about it.
- **The atlas is for choosing a form, not for copying.** Each plate says when to use it and when not to.
- **The old look stays as "classic".** The thirteen patterns still use it.
- **Inspiration:** Nicolas P. Rougier's *Scientific Visualization: Python + Matplotlib*. Techniques borrowed from it are credited in the plate's docstring.

## How it was checked

Independent critics scored every plate and the skill text; builders then revised all of them. The critics recomputed each printed number. That found real errors, since fixed: a summit marker 450 m off on the relief map, a birth wheel that left out Thanksgiving, Memorial Day and Labor Day, and a comparison of dollars across eras. The tests run every plate and pattern through the checker.

## Open

- The patterns are not restyled to the house look.
- A waterfall chart is the next form to add.
- The benchmark used one author model. Smaller models were not tested with v3.

The brief that every plate follows is [`atlas-brief.md`](atlas-brief.md).
