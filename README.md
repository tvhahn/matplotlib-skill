# matplotlib -- Claude Code Skill

Static figures from Claude Code that people stop at: from a quick bar chart to a poster or a journal figure, in plain matplotlib, with the script to reproduce them.

<table>
<tr>
<td width="33%"><img src="skills/matplotlib/atlas/streamgraph.jpg" width="100%" alt="Streamgraph of US girls' names" /></td>
<td width="33%"><img src="skills/matplotlib/atlas/relief-map.jpg" width="100%" alt="Cut-paper relief map of Mount Baker" /></td>
<td width="33%"><img src="skills/matplotlib/atlas/birth-wheel.jpg" width="100%" alt="Polar chart of US births by day" /></td>
</tr>
<tr>
<td width="33%"><img src="skills/matplotlib/atlas/quake-globe.jpg" width="100%" alt="Ten years of earthquakes on two hemispheres" /></td>
<td width="33%"><img src="skills/matplotlib/atlas/spotlight-stack.jpg" width="100%" alt="UK electricity by source" /></td>
<td width="33%"><img src="skills/matplotlib/atlas/elegant-scatter.jpg" width="100%" alt="Height and weight of Olympic athletes" /></td>
</tr>
</table>

Every picture here is one self-contained script in [`skills/matplotlib/atlas/`](skills/matplotlib/atlas/), on real data.

## Usage

```
> what's the story in births.csv?
> make a poster of the climate record
> bar chart of collision rates by state
> Figure 1 for the paper, Nature column width
```

The skill finds the claim in the data, picks the form that shows it, checks the result, and saves PDF and PNG to `./figures/`.

## What is in it

| Part | What it does |
|---|---|
| [`atlas/`](skills/matplotlib/atlas/index.md) | 27 finished figures: a picture to choose a form from and a script to take the technique from |
| `style-reference.md` | The house look: type, colour, layout, sizes for print. The skill's original look is kept as "classic" |
| `scripts/proof.py` | One command that runs the chart script, lints it, lists every number a reader will take as fact, and builds a proof sheet (full size, phone width, greyscale, colour-blind) |
| `patterns/` | 13 templates for everyday charts |

<img src="skills/matplotlib/atlas/index.jpg" width="100%" alt="All 27 atlas figures" />

The atlas owes its idea and several techniques to Nicolas P. Rougier's [Scientific Visualization: Python + Matplotlib](https://github.com/rougier/scientific-visualization-book); each script names what it borrowed.

## Does it help?

Yes, for the current top model, and the older version of this skill did not on open requests. Two blind judges compared charts made with no skill, the previous version and this one:

| Cases won by version 3 | Against no skill | Against the previous version |
|---|---|---|
| 12 open and showpiece requests | 9 (lost 2, tied 1) | 12 |
| 8 everyday charts | 8 | 8 |

<img src="docs/benchmarks/2026-12-skill-v3/three-ways.jpg" width="100%" alt="Three requests drawn with no skill, the previous version and version 3" />

Method, limits and raw judgements: [`docs/benchmarks/2026-12-skill-v3/`](docs/benchmarks/2026-12-skill-v3/README.md).

## Install

### Clone (auto-discovered by Claude Code)

```bash
git clone https://github.com/tvhahn/matplotlib-skill.git
cd matplotlib-skill
# Claude Code auto-discovers skills/matplotlib/SKILL.md when working in this repo
```

### Global install (available in all projects)

```bash
ln -s /path/to/matplotlib-skill/skills/matplotlib ~/.claude/skills/matplotlib
```

### Per-session (no symlink needed)

```bash
claude --add-dir /path/to/matplotlib-skill
```

### Plugin install

```bash
/plugin marketplace add tvhahn/matplotlib-skill
/plugin install matplotlib
```

## 13 Chart Patterns

Templates for everyday charts, shown in the classic look. Say "in the classic look" to get it.

<table>
<tr>
<td align="center"><img src="docs/gallery/comparisons/p1-skill_1.png" width="100%" /><br/><b>P1</b> Horizontal Bar</td>
<td align="center"><img src="docs/gallery/01-final-improvement/P2-vertical-bar.png" width="100%" /><br/><b>P2</b> Vertical Bar</td>
<td align="center"><img src="docs/gallery/comparisons/p3-skill_1.png" width="100%" /><br/><b>P3</b> Time Series</td>
</tr>
<tr>
<td align="center"><img src="docs/gallery/01-final-improvement/skill-p4.png" width="100%" /><br/><b>P4</b> Violin + Strip</td>
<td align="center"><img src="docs/gallery/01-final-improvement/P5-lollipop.png" width="100%" /><br/><b>P5</b> Lollipop</td>
<td align="center"><img src="docs/gallery/01-final-improvement/P6-decision-boundary.png" width="100%" /><br/><b>P6</b> Decision Boundary</td>
</tr>
<tr>
<td align="center"><img src="docs/gallery/01-final-improvement/P7-heatmap.png" width="100%" /><br/><b>P7</b> Heatmap</td>
<td align="center"><img src="docs/gallery/01-final-improvement/P8-multi-panel.png" width="100%" /><br/><b>P8</b> Multi-Panel</td>
<td align="center"><img src="docs/gallery/01-final-improvement/P9-pr-roc.png" width="100%" /><br/><b>P9</b> PR/ROC</td>
</tr>
<tr>
<td align="center"><img src="docs/gallery/51-next-patterns/P10-0-slope-healthexp-1980-2020.png" width="100%" /><br/><b>P10</b> Slope / Dumbbell</td>
<td align="center"><img src="docs/gallery/51-next-patterns/P11-0-stacked-seattle-weather.png" width="100%" /><br/><b>P11</b> Stacked Bar</td>
<td align="center"><img src="docs/gallery/51-next-patterns/P12-0-band-fmri.png" width="100%" /><br/><b>P12</b> Band / Area</td>
</tr>
<tr>
<td align="center"><img src="docs/gallery/51-next-patterns/P12-1-area-iowa.png" width="100%" /><br/><b>P12</b> Stacked Area</td>
<td align="center"><img src="docs/gallery/51-next-patterns/P13-0-confusion-penguins.png" width="100%" /><br/><b>P13</b> Confusion Matrix</td>
<td align="center"><img src="docs/gallery/51-next-patterns/P13-1-calibration-cancer-10bins.png" width="100%" /><br/><b>P13</b> Calibration</td>
</tr>
</table>

| Pattern | When to use |
|---------|-------------|
| P1 Horizontal Bar | Ranked percentages, category comparisons |
| P2 Vertical Bar | Comparisons across categories, ranked values |
| P3 Time Series | Time series with rolling average |
| P4 Violin + Strip | Distribution comparisons |
| P5 Lollipop | Min/max/avg ranges, model comparison |
| P6 Decision Boundary | Classification boundaries, probability maps |
| P7 Heatmap | Correlation matrices, spectrograms |
| P8 Multi-Panel | Multi-panel grid layouts (2x2, 3x2, 3x3) |
| P9 PR/ROC | PR/ROC classification evaluation curves |
| P10 Slope / Dumbbell | Change between two points per item: before/after, first/last year |
| P11 Stacked Bar | Parts of a whole per category or period; 100% stacked shares |
| P12 Band / Area | Lines with a confidence band; stacked area over time |
| P13 Confusion / Calibration | Confusion matrices; calibration (reliability) curves |
| Other charts | Line, scatter, histogram, grouped bar, fit line, dot and interval (`patterns/other-charts.md`) |

## Design Philosophy

> *Above all else, show the data. Annotate the insight, not just the axis. When in doubt, remove.*

<details>
<summary>Full principles</summary>

1. Above all else, show the data
2. Every element earns its ink
3. Prefer position over color, color over size
4. Grey is a color. White space is a feature.
5. Despine, degrid, then add back only what the reader needs
6. Annotate the insight, not just the axis
7. Encode meaning twice -- never rely on color alone
8. Consistency across panels; variety across charts
9. The reader should never do arithmetic
10. When in doubt, remove

</details>

## How This Skill Was Built

Built through 50 iterations of automated evaluation -- an AI refining its own visual taste. [Read the story on my blog &rarr;](https://www.tvhahn.com/posts/building-a-claude-code-skill/)

## Datasets

Ships with 39 datasets for testing and demos, plus the atlas data in `data/raw/atlas/` (each with a `.source.md` that gives its source and licence):
- **10 source project datasets** from Tim's research (bearing RUL predictions, arxiv paper labels, classifier comparisons, tool wear)
- **29 public reference datasets** (penguins, gapminder, tips, iris, titanic, and more)

See [`data/datasets.yaml`](data/datasets.yaml) for the full manifest with attribution, licenses, and pattern mappings.

## Verification

Every chart the skill makes goes through `scripts/proof.py`. Its checker runs the script and measures text collisions, legends covering data, labels spilling into other panels and low contrast, which are easy to miss in a downsized PNG.

```bash
# Multi-model benchmark in isolated clean rooms (no Docker; needs the claude CLI)
uv run scripts/benchmark.py --label mytest --models claude-opus-5-6
uv run scripts/judge_pairs.py logs/bench/mytest logs/bench/other   # blind A/B between two runs

# Every pattern template runs on real data and passes the checker; checker rule tests
uv run --no-project --with pytest --with matplotlib --with seaborn --with pandas --with numpy --with scipy --with pyyaml --with pillow \
    pytest tests/ -q

# Generate charts in a Docker clean room (Docker required)
scripts/chart-test-container.sh --quick            # 5 prompts, random from pools
scripts/chart-test-container.sh                    # all 13 prompts, random from pools
scripts/chart-test-container.sh --fixed            # all 13 prompts, original defaults

# Static analysis (fast, no Docker)
uv run scripts/evaluate_skill.py --check-renders
```

## Contributing

Contributions are welcome — whether it's improving an existing pattern or adding an entirely new chart type. Some ideas to get started:

- **Improve a pattern:** Refine annotations, spacing, or palette choices in any of the 13 existing patterns
- **Add a new chart type:** Line, scatter, histogram, grouped bar, fit line and dot-and-interval have short templates in `other-charts.md`; a waterfall chart is the next candidate for a full pattern
- **Add an atlas plate:** One figure on real data that teaches a form the atlas lacks
- **Add datasets:** New public datasets that pair well with existing or new patterns

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines on modifying patterns, adding new ones, and running tests.

## License

[MIT](LICENSE) for the code. The fonts in `skills/matplotlib/fonts/` are under the SIL Open Font License. Atlas data keeps its own licence, stated beside each file in `data/raw/atlas/`; the star positions in `winter-sky.csv` (HYG database) are CC BY-SA 4.0, and the New York 311 counts carry no stated licence.
