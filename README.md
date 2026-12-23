<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/banner-dark.jpg">
    <img src="docs/readme/banner-light.jpg" width="100%" alt="matplotlib — a skill for coding agents">
  </picture>
</h1>

<p align="center">
  Point your coding agent at a data file and describe what you want. You get a finished figure — PDF, PNG, and the plain matplotlib script that drew it.
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#usage">Usage</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#does-it-actually-help">Benchmarks</a> ·
  <a href="skills/matplotlib/atlas/index.md">29-figure atlas</a>
</p>

<img src="docs/readme/film.webp" width="100%" alt="Seven charts drawing themselves: a relief map of Mount Baker, pulsar pulses, girls' names, UK electricity, global temperature, earthquakes, and the winter sky" />

<sub>Seven of the skill's 29 built-in example figures, animated. Every frame is plain matplotlib.</sub>

---

<table>
<tr>
<td width="25%" valign="top"><img src="docs/readme/bob-ross.jpg" width="100%" alt="All 381 Bob Ross TV paintings procedurally redrawn as tiny canvases from their tagged elements, with the single painting containing a person highlighted" /><br/><sub>“what did bob ross actually paint?”</sub></td>
<td width="25%" valign="top"><img src="docs/readme/blossom.jpg" width="100%" alt="Twelve hundred years of cherry blossom dates in Kyoto, drawn as a tree whose trunk leans earlier over time" /><br/><sub>“I'd like a big print for our living room…”</sub></td>
<td width="25%" valign="top"><img src="docs/readme/hummingbirds.jpg" width="100%" alt="All 366 hummingbird species drawn to one scale from measured bill, wing, and tail dimensions, grouped by family" /><br/><sub>“my mum is obsessed with hummingbirds…”</sub></td>
<td width="25%" valign="top"><img src="docs/readme/refugees.jpg" width="100%" alt="Map of where the world's refugees come from and where they live, titled Most refugees live next door to home" /><br/><sub>“we need a cover image for our annual report…”</sub></td>
</tr>
</table>

<table>
<tr>
<td width="33%" valign="top"><img src="docs/readme/checkpoints.jpg" width="100%" alt="Six-panel paper figure of Pythia language model training accuracy across five tasks and late-training accuracy change by model size" /><br/><sub>“need a figure for our paper showing how accuracy changes during training…”</sub></td>
<td width="33%" valign="top"><img src="docs/readme/eggs.jpg" width="100%" alt="US egg prices since 1980 adjusted for inflation, titled No, eggs are back to a normal price" /><br/><sub>“are eggs still expensive?”</sub></td>
<td width="33%" valign="top"><img src="docs/readme/famine.jpg" width="100%" alt="Marimekko chart of 26 Irish counties before and after the famine, titled In ten years, one in five was gone" /><br/><sub>“I'm opening my talk on the irish famine with one picture… make it hit hard.”</sub></td>
</tr>
</table>

Opus 5.6 generated each of these with the skill in a single pass from the prompt underneath (some shortened for space) and one CSV file — plus a public-domain world map it fetched for the refugee cover. No manual edits; these are seven favorites from 28 unseen test prompts.

## Install

```bash
git clone https://github.com/tvhahn/matplotlib-skill.git

# Codex and other agents that read ~/.agents/skills
mkdir -p ~/.agents/skills && ln -s "$PWD/matplotlib-skill/skills/matplotlib" ~/.agents/skills/matplotlib

# Claude Code
mkdir -p ~/.claude/skills && ln -s "$PWD/matplotlib-skill/skills/matplotlib" ~/.claude/skills/matplotlib
```

In Claude Code, you can also install it as a plugin:

```
/plugin marketplace add tvhahn/matplotlib-skill
/plugin install matplotlib@matplotlib-skill
```

Requires Python and works best with [uv](https://docs.astral.sh/uv/). The skill lives in a single folder using the open [Agent Skills](https://agentskills.io) format, so for any other coding agent, drop `skills/matplotlib` wherever it loads skills.

## Usage

```
> what's the story in births.csv?
> make a poster of the climate record
> quick histogram of latency_ms
> Figure 1 for the paper, Nature column width
```

Each run writes a PDF, a PNG, and a standalone Python script. Add **"quick"** to skip the extra review rounds when you just want a fast exploratory plot.

## How it works

Earlier versions of this skill enforced a single fixed look and a set of rigid chart templates. That worked well for older models, but it actually held frontier models back: on 12 open-ended prompts, plain Opus 5.6 beat the old skill 11–0 (with one tie).

So version 3 trades rigid rules for visual examples and self-checking. Instead of telling the model which spines and colors to use, it shows the model 29 finished figures to draw inspiration from, then makes it inspect its own output before handing it over.

### What's inside

The **[atlas](skills/matplotlib/atlas/index.md)** is a collection of 29 finished figures built on real datasets, each paired with the script that drew it. The model looks at the index sheet to pick a chart form that fits the story, then borrows techniques from the matching script. (The idea and several techniques owe a lot to Nicolas P. Rougier's [*Scientific Visualization: Python + Matplotlib*](https://github.com/rougier/scientific-visualization-book).)

<a href="skills/matplotlib/atlas/index.md"><img src="skills/matplotlib/atlas/index.jpg" width="100%" alt="Contact sheet of all 29 atlas figures" /></a>

Alongside the atlas, the skill includes:

- **[`style-reference.md`](skills/matplotlib/style-reference.md)** — Typography, color palettes, poster composition, and exact print dimensions for journals.
- **[`scripts/proof.py`](skills/matplotlib/scripts/proof.py)** — Runs the chart script, checks for overlapping labels and low contrast, lists every number printed on the figure for verification, and builds a proof sheet showing the chart at phone width, in grayscale, and under color-blind simulation.
- **13 everyday templates** — Fill-in patterns in `skills/matplotlib/patterns/` for standard workhorse charts, preserving the original seaborn "classic look" (ask for `"in the classic look"` if you want that aesthetic).

<details>
<summary><b>The 13 everyday patterns</b> (shown in the classic look)</summary>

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

Short templates for line, scatter, histogram, and grouped bar charts also live in [`skills/matplotlib/patterns/other-charts.md`](skills/matplotlib/patterns/other-charts.md).

</details>

<details>
<summary><b>Design philosophy</b> (9 core principles)</summary>

> *Above all else, show the data. Annotate the insight, not just the axis. Take the bold form, then make it easy to read.*

1. Above all else, show the data (Tufte)
2. The title is the claim, and the claim has to hold up
3. Annotate the insight, not just the axis (Cairo, Knaflic)
4. Gray is a color, and one thing is loudest (Muth)
5. The reader should never do arithmetic (Cleveland)
6. Encode meaning twice, and never rely on color alone (Wilke)
7. Take the bold form, then make it easy to read
8. Consistency across panels; variety across charts
9. When in doubt, remove (Tufte)

Most of these carried over from v1, baked directly into the workflow steps in [`SKILL.md`](skills/matplotlib/SKILL.md) rather than handed to the model as an abstract list. One old rule — *"Prefer position over color, color over size"* — was dropped because some of the best atlas figures break it on purpose.

</details>

<details>
<summary><b>How it was built</b></summary>

The first version came out of 50 rounds of automated evaluation — [the full write-up is on my blog](https://www.tvhahn.com/posts/building-a-claude-code-skill/).

</details>

## Does it actually help?

To test it fairly, I had a separate agent (with no knowledge of the skill) write 28 chart prompts on unseen datasets. Each model ran every prompt once with the skill and once without, and two judge models compared each pair blind.

| Model | Better with the skill | Better without | Tie |
|---|---|---|---|
| Opus 5.6 | **23** of 28 | 3 | 2 |
| Sonnet 5.6 | **22** of 28 | 4 | 2 |
| Haiku 5.5 | **17** of 20 | 3 | 0 |
| GPT-6 Luna (in Codex) | **15** of 19 | 3 | 1 |
| DeepSeek V4.1 Flash | **10** of 13 | 2 | 1 |

<sub>The last three totals are smaller because I only judged pairs where both runs produced a chart, and my DeepSeek API credit ran out after 16 prompts.</sub>

Here's what that difference looks like even on Opus 5.6 — same prompt, same CSV:

<img src="docs/readme/opus-pair.jpg" width="100%" alt="Opus 5.6 without and with the skill on Wikipedia sky pageviews: three log-scale line plots without the skill, versus a linear eclipse-vs-aurora comparison with an 18-month overview strip with the skill" />

### Tradeoffs and caveats

- **A good prompt gets you much of the way there.** Adding [one well-written paragraph of instructions](docs/benchmarks/2026-12-skill-v3/README.md#one-paragraph) closed a lot of the gap on Opus (the skill still won 9–6 with one tie on 16 prompts). If you don't want to install anything, just copy that paragraph.
- **It costs more and takes longer.** Because the agent inspects its own output and iterates, a chart costs about 1.5× as much on Opus and Sonnet, takes roughly 2× longer on Haiku and GPT-6 Luna, and about 3.5× longer on DeepSeek.
- **Numbers aren't more accurate.** Running an automated audit across printed numbers showed no real difference — serious errors are rare either way.
- **The judges are LLMs.** Pairs were judged by Fable 5.2 and Opus 5.6 (with sides swapped). Full methodology and raw scores are in the [benchmark notes](docs/benchmarks/2026-12-skill-v3/README.md).

### Smaller models: Haiku, GPT-6 Luna, and DeepSeek

I built the skill around Opus 5.6, but smaller and cheaper models actually saw the biggest jump — winning roughly 4 out of 5 pairs. Average judge scores (out of 10) rose from **5.9 to 7.4** for Haiku 5.5, **5.1 to 6.5** for GPT-6 Luna, and **5.8 to 7.2** for DeepSeek V4.1 Flash.

One winning pair from each:

<img src="docs/readme/models.jpg" width="100%" alt="Three pairs of charts without and with the skill: a bike heatmap by DeepSeek V4.1 Flash, a US federal budget slide by GPT-6 Luna, and the 2024 UK election by Haiku 5.5" />

<details>
<summary><b>Three more pairs</b>: Nairobi–Amsterdam pings, Cedar Key storm surge, and movie budgets</summary>

<img src="docs/readme/models-more.jpg" width="100%" alt="Three more pairs without and with the skill: a ping latency histogram by DeepSeek V4.1 Flash, Cedar Key water levels by GPT-6 Luna, and movie budgets vs. worldwide gross by Haiku 5.5" />

</details>

### Breaking out of defaults: one poster, eight tries

Even when a frontier model makes a great chart on its own, it tends to fall into the same default aesthetic every time. I sent the same climate poster prompt to Opus 5.6 eight times without the skill and eight times with it:

<img src="docs/readme/eight-times.jpg" width="100%" alt="One climate poster prompt drawn sixteen times: nearly identical dark bar charts without the skill, versus line, bar, and circular posters with it" />

Head-to-head, the judges actually preferred most of the plain posters (6–1, with one tie) — they're genuinely good posters. You just get the exact same dark bar chart every single time, whereas the skill pushes the model to explore different forms.

---

<details>
<summary><b>Data, tests, and benchmarks (for contributors)</b></summary>

The repo includes 41 test datasets ([manifest](data/datasets.yaml)), plus the atlas datasets in `data/raw/atlas/`, each with a `.source.md` note documenting its origin and license.

```bash
# Multi-model benchmark in isolated clean rooms (no Docker; needs the claude CLI)
uv run scripts/benchmark.py --label mytest --models claude-opus-5-6
uv run scripts/judge_pairs.py logs/bench/mytest logs/bench/other   # blind A/B between two runs
uv run scripts/audit_numbers.py logs/bench/mytest                  # recompute every printed number

# Run every pattern template on real data and test checker rules
uv run --no-project --with pytest --with matplotlib --with seaborn --with pandas --with numpy --with scipy --with pyyaml --with pillow \
    pytest tests/ -q
```

</details>

## Contributing

New atlas figures, patterns, and datasets are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) to get started.

## License

- **Code:** [MIT](LICENSE).
- **Fonts:** Files in `skills/matplotlib/fonts/` are under the SIL Open Font License.
- **Banner:** Star positions from David Nash's [HYG star database](https://codeberg.org/astronexus/hyg) (CC BY-SA 4.0); Milky Way outline from Olaf Frohn's [d3-celestial](https://github.com/ofrohn/d3-celestial) (BSD).
- **Header animation (`film.webp`):** Uses data under separate licenses, including pulsar traces (CC BY-NC-SA 4.0 — non-commercial use only), the HYG star database (CC BY-SA 4.0), and UK electricity data from Our World in Data (CC BY 4.0).
- **Atlas data:** Each file in `data/raw/atlas/` keeps its own license, documented in its companion `.source.md` file. Notably, `winter-sky.csv` (HYG database) is CC BY-SA 4.0, `pulsar-ridges.csv` is CC BY-NC-SA 4.0 (non-commercial use only), and the NYC 311 counts and ship logbook positions (`ship-tracks.npz`) carry no stated license.
